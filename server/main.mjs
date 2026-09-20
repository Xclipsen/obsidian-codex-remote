import { mkdir,readFile,realpath } from 'node:fs/promises';
import path from 'node:path';
import { Vault } from './vault.mjs';
import { Store } from './store.mjs';
import { Hub } from './hub.mjs';
import { CodexRpc } from './rpc.mjs';
import { createApi } from './http.mjs';

for (const key of ['VAULT_PATH','STATE_DIR','CODEX_HOME','BRIDGE_TOKEN_FILE']) {
  if (!process.env[key]) throw new Error(`${key} fehlt. Siehe README.md.`);
}
if (process.getuid?.() === 0) throw new Error('Den Dienst als eigenen unprivilegierten Benutzer starten.');
const vault = await new Vault(process.env.VAULT_PATH).init();
const state = path.resolve(process.env.STATE_DIR);
const codexHome = await realpath(process.env.CODEX_HOME);
for (const dir of [state,codexHome]) {
  if (dir === vault.root || dir.startsWith(vault.root + path.sep) || vault.root.startsWith(dir + path.sep)) throw new Error('Vault, Zustandsordner und Codex-Profil müssen getrennt sein.');
}
const cwd = path.join(state,'work'); await mkdir(cwd,{recursive:true,mode:0o700});
const store = await new Store(path.join(state,'sessions')).init();
const hub = new Hub({store,vault,cwd,rpcFactory:()=>new CodexRpc({cwd,codexHome,command:process.env.CODEX_BIN ?? 'codex'})});
const token=(await readFile(process.env.BRIDGE_TOKEN_FILE,'utf8')).trim();
const api=createApi({hub,token});
const port=Number(process.env.PORT ?? 8789);
api.listen(port,'127.0.0.1',()=>console.log(`Codex Remote: http://127.0.0.1:${port} (nur lokal, HTTPS-Proxy erforderlich)`));
const shutdown=async()=>{api.close();api.closeAllConnections();await hub.close();process.exit(0);};
process.once('SIGINT',shutdown);process.once('SIGTERM',shutdown);
