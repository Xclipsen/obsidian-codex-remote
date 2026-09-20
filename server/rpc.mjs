import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { EventEmitter } from 'node:events';

export class CodexRpc extends EventEmitter {
  constructor({ command = 'codex', cwd, codexHome, timeout = 45000 }) {
    super(); this.options = { command,cwd,codexHome,timeout }; this.pending = new Map(); this.nextId = 1;
  }
  async start() {
    const { command, cwd, codexHome } = this.options;
    this.child = spawn(command, ['app-server', '--stdio', '-c', 'features.shell_tool=false', '-c', 'features.unified_exec=false', '-c', 'features.code_mode=false', '-c', 'features.apply_patch_freeform=false', '-c', 'web_search="disabled"'], {
      cwd, env: { PATH: process.env.PATH, HOME: process.env.HOME, LANG: 'C.UTF-8', CODEX_HOME: codexHome }, stdio: ['pipe','pipe','pipe']
    });
    this.child.on('error', error => this.fail(error));
    this.child.stdin.on('error', error => this.fail(error));
    this.child.on('exit', () => this.fail(new Error('Codex-Verbindung wurde beendet.')));
    // Drain stderr without persisting provider diagnostics or credentials.
    this.child.stderr.resume();
    this.lines = createInterface({ input: this.child.stdout });
    this.lines.on('line', line => {
      let message; try { message = JSON.parse(line); } catch { return; }
      if (message.method) this.emit('message', message);
      else if (this.pending.has(message.id)) {
        const p = this.pending.get(message.id); this.pending.delete(message.id); clearTimeout(p.timer);
        if (message.error) p.reject(new Error(message.error.message)); else p.resolve(message.result);
      }
    });
    await this.request('initialize', { clientInfo: { name: 'obsidian_codex_remote', title: 'Obsidian Codex Remote', version: '0.1.0' }, capabilities: { experimentalApi: true } });
    this.send({ method: 'initialized', params: {} });
    return this;
  }
  send(message) {
    if (!this.child?.stdin.writable) throw new Error('Codex ist nicht verbunden.');
    this.child.stdin.write(JSON.stringify(message) + '\n');
  }
  request(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`Codex-Zeitüberschreitung: ${method}`)); }, this.options.timeout);
      this.pending.set(id, { resolve,reject,timer });
      try { this.send({ id,method,params }); } catch (e) { clearTimeout(timer); this.pending.delete(id); reject(e); }
    });
  }
  respond(id, result) { this.send({ id,result }); }
  fail(error) {
    if(this.failed)return;this.failed=true;
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(error); }
    this.pending.clear(); this.emit('disconnect', error);
  }
  close() { this.lines?.close(); this.child?.kill('SIGTERM'); }
}
