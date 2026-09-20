import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { CodexRpc } from '../server/rpc.mjs';
import { tools } from '../server/hub.mjs';
const root=path.resolve('.dev/smoke');const cwd=path.join(root,'work');const codexHome=path.join(root,'codex');
await mkdir(cwd,{recursive:true});await mkdir(codexHome,{recursive:true});
const rpc=new CodexRpc({cwd,codexHome,timeout:15000});
try{
  await rpc.start();
  const account=await rpc.request('account/read',{refreshToken:false});assert.equal(account.account,null);
  const result=await rpc.request('thread/start',{cwd,approvalPolicy:'never',sandbox:'read-only',ephemeral:true,dynamicTools:tools,developerInstructions:'Synthetic protocol test. Do not read any user files.'});
  assert.ok(result.thread.id);
  console.log('OK: installed Codex app-server initializes and accepts the thread + dynamic note tool schema. No model request, credentials or private notes used.');
}finally{rpc.close();}
