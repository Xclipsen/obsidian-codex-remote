import { build } from 'esbuild';
import { mkdir,writeFile,readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { Store } from '../server/store.mjs';
import { Vault } from '../server/vault.mjs';
import { Hub } from '../server/hub.mjs';
import { createApi } from '../server/http.mjs';
import { FakeRpc } from '../tests/fake-rpc.mjs';
const root=path.resolve('.dev/preview');await mkdir(root+'/vault',{recursive:true});
await writeFile(root+'/vault/Idee.md','# Ein zweites Gedächtnis\n\nGedanken festhalten, Verbindungen entdecken und aus Wissen etwas machen.\n');
await build({entryPoints:['preview/demo.ts'],bundle:true,format:'esm',platform:'browser',target:'es2020',outfile:root+'/demo.js'});
const store=await new Store(root+'/sessions').init();const vault=await new Vault(root+'/vault').init();
const hub=new Hub({store,vault,cwd:root,rpcFactory:()=>new FakeRpc({delay:35})});
const api=createApi({hub,token:'demo-only-key-not-for-real-deployments'});
const files={'/':['preview/index.html','text/html'],'/demo.js':[root+'/demo.js','text/javascript'],'/styles.css':['plugin/styles.css','text/css']};
const server=createServer(async(req,res)=>{
  if(req.url.startsWith('/v1/')){api.emit('request',req,res);return;}
  const entry=files[new URL(req.url,'http://localhost').pathname];if(!entry){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':entry[1]+'; charset=utf-8','Cache-Control':'no-store'});res.end(await readFile(entry[0]));
});
server.listen(Number(process.env.PREVIEW_PORT??8790),'127.0.0.1',()=>console.log('Plugin preview: http://127.0.0.1:'+(process.env.PREVIEW_PORT??8790)+' (synthetic data only)'));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{server.close();server.closeAllConnections();await hub.close();process.exit(0);});
