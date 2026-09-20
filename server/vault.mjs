import { readdir, realpath, lstat, open } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { notePath } from '../shared/paths.mjs';

export const MAX_NOTE_BYTES = 256 * 1024;
export const hash = content => createHash('sha256').update(content).digest('hex');
export class Vault {
  constructor(root) { this.root = path.resolve(root); }
  async init() { this.root = await realpath(this.root); return this; }
  async list() {
    const found = [];
    const walk = async (dir, prefix = '') => {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.') || ['state', 'node_modules'].includes(entry.name.toLowerCase()) || entry.isSymbolicLink()) continue;
        const relative = prefix + entry.name;
        if (entry.isDirectory()) await walk(path.join(dir, entry.name), relative + '/');
        else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) found.push(notePath(relative));
        if (found.length > 5000) throw new Error('Vault ist für diesen Prototyp zu groß (max. 5000 Notizen).');
      }
    };
    await walk(this.root);
    return found.sort();
  }
  async read(relative, context = []) {
    relative = notePath(relative);
    const attached = context.find(n => n.path === relative);
    if (attached) return { path: relative, content: attached.content, hash: hash(attached.content), source: 'ipad' };
    // Reject symlinks in every component, including directories.
    let target = this.root;
    for (const part of relative.split('/')) {
      target = path.join(target, part);
      if ((await lstat(target)).isSymbolicLink()) throw new Error('Symbolische Links sind ausgeschlossen.');
    }
    const resolved = await realpath(target);
    if (!resolved.startsWith(this.root + path.sep)) throw new Error('Pfad außerhalb des Vaults.');
    const handle = await open(resolved, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > MAX_NOTE_BYTES) throw new Error('Notiz zu groß (max. 256 KB).');
      const content = await handle.readFile('utf8');
      if (Buffer.byteLength(content) > MAX_NOTE_BYTES) throw new Error('Notiz zu groß.');
      return { path: relative, content, hash: hash(content), source: 'server' };
    } finally { await handle.close(); }
  }
  async search(query, context = []) {
    const terms = String(query).toLocaleLowerCase().split(/\s+/u).filter(Boolean);
    if (!terms.length) return [];
    const names = new Set([...(await this.list()), ...context.map(n => notePath(n.path))]);
    const hits = [];
    for (const name of names) {
      let note;
      try { note = await this.read(name, context); } catch { continue; }
      const text = note.content.toLocaleLowerCase();
      const score = terms.reduce((sum, term) => sum + (name.toLocaleLowerCase().includes(term) ? 8 : 0) + (text.includes(term) ? 1 : 0), 0);
      if (score) {
        const start = Math.max(0, text.indexOf(terms[0]) - 70);
        hits.push({ path: name, score, excerpt: note.content.slice(start, start + 220) });
      }
    }
    return hits.sort((a,b) => b.score - a.score || a.path.localeCompare(b.path)).slice(0, 15);
  }
}
