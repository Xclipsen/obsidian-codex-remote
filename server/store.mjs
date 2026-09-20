import { mkdir, readFile, writeFile, rename, readdir } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export class Store {
  constructor(root) { this.root = path.resolve(root); this.sessions = new Map(); this.writes = new Map(); }
  async init() {
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    for (const name of await readdir(this.root)) {
      if (!/^[a-f0-9-]{36}\.json$/.test(name)) continue;
      const session = JSON.parse(await readFile(path.join(this.root, name), 'utf8'));
      if (session.id + '.json' !== name) throw new Error('Ungültige Sitzungsdatei.');
      this.sessions.set(session.id, session);
      if (session.status === 'running') {
        session.status = 'interrupted'; session.activeTurn = null;
        session.messages.push({ id: randomUUID(), role: 'system', text: 'Der Server wurde neu gestartet. Du kannst den Chat fortsetzen.' });
        await this.save(session);
      }
    }
    return this;
  }
  get(id) { const s = this.sessions.get(id); if (!s) throw Object.assign(new Error('Chat nicht gefunden.'), { status: 404 }); return s; }
  list() { return [...this.sessions.values()].sort((a,b) => b.updated - a.updated).map(({ id,title,status,updated }) => ({ id,title,status,updated })); }
  async create() {
    const s = { id: randomUUID(), title: 'Neuer Chat', updated: Date.now(), revision: 0, status: 'idle', threadId: null, activeTurn: null, messages: [], proposals: [], activities: [], context: [], requests: [] };
    this.sessions.set(s.id, s); await this.save(s); return s;
  }
  async save(s) {
    s.updated = Date.now(); s.revision++;
    const data = JSON.stringify(s);
    const previous = this.writes.get(s.id) ?? Promise.resolve();
    const write = previous.catch(() => {}).then(async () => {
      const destination = path.join(this.root, s.id + '.json');
      const temporary = destination + '.tmp';
      await writeFile(temporary, data, { mode: 0o600 });
      await rename(temporary, destination);
    });
    this.writes.set(s.id, write); await write;
  }
  public(s) {
    const { context, requests, threadId, activeTurn, ...result } = s;
    return result;
  }
  async flush() { await Promise.all(this.writes.values()); }
}
