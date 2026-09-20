import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,writeFile,readFile,symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Vault } from '../server/vault.mjs';
import { Store } from '../server/store.mjs';
import { Hub } from '../server/hub.mjs';
import { createApi } from '../server/http.mjs';
import { notePath,replacement } from '../shared/paths.mjs';
import { FakeRpc } from './fake-rpc.mjs';

async function fixture(t,options={}){
  const root=await mkdtemp(path.join(tmpdir(),'codex-remote-test-'));
  const vaultRoot=path.join(root,'vault');await mkdir(vaultRoot);await writeFile(path.join(vaultRoot,'Idee.md'),'# Idee\n\nWissen verbinden.\n');
  const vault=await new Vault(vaultRoot).init();const store=await new Store(path.join(root,'state')).init();
  const instances=[];const hub=new Hub({store,vault,cwd:root,rpcFactory:()=>{const rpc=new FakeRpc(options);instances.push(rpc);return rpc;}});
  t.after(()=>hub.close());return{root,vault,store,hub,instances};
}
async function finish(store,id){
  for(let i=0;i<200;i++){if(store.get(id).status!=='running')return;await new Promise(r=>setTimeout(r,5));}
  throw new Error('Turn did not finish');
}
test('vault paths reject traversal, secrets and internal files',()=>{
  for(const value of ['../secret.md','/tmp/note.md','.obsidian/data.md','a/../x.md','a\\x.md','state/log.md','a/.git/x.md','x.txt','a//b.md','x\0.md'])assert.throws(()=>notePath(value));
  assert.equal(notePath('Schule/Überblick.md'),'Schule/Überblick.md');
});
test('compare-before-write preserves concurrent local edits',()=>{
  assert.equal(replacement('old','old','new'),'new');
  assert.throws(()=>replacement('user edit','old','new'),/has changed/);
});
test('vault excludes hidden files and symlinks, and never writes',async t=>{
  const{root,vault}=await fixture(t);await mkdir(path.join(vault.root,'.obsidian'));await writeFile(path.join(vault.root,'.obsidian','secret.md'),'secret');
  await writeFile(path.join(root,'outside.md'),'private');await symlink(path.join(root,'outside.md'),path.join(vault.root,'link.md'));
  await symlink(root,path.join(vault.root,'outside'));
  assert.deepEqual(await vault.list(),['Idee.md']);
  await assert.rejects(vault.read('link.md'),/Symbolic links/);await assert.rejects(vault.read('outside/outside.md'),/Symbolic links/);
  assert.equal((await vault.search('verbinden'))[0].path,'Idee.md');
});
test('attached device content wins over stale server content',async t=>{
  const{vault}=await fixture(t);const context=[{path:'Idee.md',content:'Noch nicht synchronisiert'}];
  assert.equal((await vault.read('Idee.md',context)).content,context[0].content);
  assert.equal((await vault.search('synchronisiert',context)).length,1);
});
test('proposals require a prior read and a matching base hash',async t=>{
  const{hub,store,vault}=await fixture(t);const s=await store.create();
  await assert.rejects(hub.tool(s,'notes_propose',{path:'Idee.md',baseHash:'fake',content:'new',explanation:'why'}),/Read the note first/);
  const read=await hub.tool(s,'notes_read',{path:'Idee.md'});
  await writeFile(path.join(vault.root,'Idee.md'),'concurrent server edit');
  await assert.rejects(hub.tool(s,'notes_propose',{path:'Idee.md',baseHash:read.hash,content:'new',explanation:'why'}),/has changed/);
  assert.equal(s.proposals.length,0);
});
test('new-note proposal refuses existing notes',async t=>{
  const{hub,store}=await fixture(t);const s=await store.create();
  await assert.rejects(hub.tool(s,'notes_propose',{path:'Idee.md',baseHash:'new',content:'new',explanation:'why'}),/already exists/);
  await hub.tool(s,'notes_propose',{path:'Neue Idee.md',baseHash:'new',content:'# Neu',explanation:'why'});
  assert.equal(s.proposals[0].before,null);
});
test('complete turn streams once, creates proposal, leaves source unchanged',async t=>{
  const{hub,store,vault,instances}=await fixture(t);const s=await store.create();const before=await readFile(path.join(vault.root,'Idee.md'),'utf8');
  const input={requestId:'request-0001',text:'Verbessere meine Notiz',context:[]};
  await hub.turn(s.id,input);await hub.turn(s.id,input);await finish(store,s.id);
  assert.equal(s.status,'idle');assert.equal(s.proposals.length,1);
  assert.equal(s.messages.filter(x=>x.role==='assistant').length,1);
  assert.equal(instances.flatMap(x=>x.calls).filter(x=>x.method==='turn/start').length,1);
  assert.equal(await readFile(path.join(vault.root,'Idee.md'),'utf8'),before);
  await hub.decision(s.id,s.proposals[0].id,'applied');await hub.decision(s.id,s.proposals[0].id,'applied');
  await assert.rejects(hub.decision(s.id,s.proposals[0].id,'rejected'),/already reviewed/);
  assert.equal(await readFile(path.join(vault.root,'Idee.md'),'utf8'),before);
});
test('active turns reject overlapping requests and support interruption',async t=>{
  const{hub,store}=await fixture(t,{delay:30});const s=await store.create();
  await hub.turn(s.id,{requestId:'request-0002',text:'Hallo'});
  await assert.rejects(hub.turn(s.id,{requestId:'request-0003',text:'Again'}),/still running/);
  await hub.cancel(s.id);await finish(store,s.id);assert.equal(s.status,'interrupted');
});
test('failed Codex startup records a recoverable error, retries do not duplicate work',async t=>{
  const{hub,store}=await fixture(t,{failStart:true});const s=await store.create();const input={requestId:'request-0004',text:'Hallo'};
  await hub.turn(s.id,input);await finish(store,s.id);assert.equal(s.status,'error');
  await hub.turn(s.id,input);assert.equal(s.messages.filter(m=>m.role==='user').length,1);
});
test('API-key authentication cannot start a model turn',async t=>{
  const{hub,store,instances}=await fixture(t,{authType:'apiKey'});const s=await store.create();
  await hub.turn(s.id,{requestId:'request-no-api-billing',text:'Hallo'});await finish(store,s.id);
  assert.equal(s.status,'error');assert.match(s.messages.at(-1).text,/ChatGPT subscription/);
  assert.equal(instances.flatMap(r=>r.calls).filter(c=>c.method==='turn/start').length,0);
});
test('YOLO waits for the originating device to confirm saving and updates its working context',async t=>{
  const{hub,store,vault}=await fixture(t);const s=await store.create();const original=(await vault.read('Idee.md')).content;
  await hub.turn(s.id,{requestId:'yolo-request-001',text:'Schreibe direkt',permissionMode:'yolo'});
  for(let i=0;i<100&&!s.proposals.length;i++)await new Promise(resolve=>setTimeout(resolve,5));
  const p=s.proposals[0];assert.ok(p);assert.equal(p.requestId,'yolo-request-001');assert.equal(p.permissionMode,'yolo');
  assert.equal((await vault.read('Idee.md')).content,original);
  await hub.decision(s.id,p.id,'applied');await finish(store,s.id);
  assert.equal(s.status,'idle');assert.equal((await hub.tool(s,'notes_read',{path:'Idee.md'})).content,p.after);
  assert.equal((await vault.read('Idee.md')).content,original);
});
test('unknown permission modes cannot create a turn',async t=>{
  const{hub,store}=await fixture(t);const s=await store.create();
  await assert.rejects(hub.turn(s.id,{requestId:'bad-mode-request',text:'Hi',permissionMode:'anything'}),/permission mode/);
  assert.equal(s.messages.length,0);
});
test('server restart retains history, proposals and request IDs, interrupts unfinished turns',async t=>{
  const{store}=await fixture(t);const s=await store.create();s.status='running';s.requests=['request-0005'];s.messages=[{id:'m',role:'user',text:'hello'}];await store.save(s);
  const recovered=await new Store(store.root).init();assert.equal(recovered.get(s.id).status,'interrupted');assert.deepEqual(recovered.get(s.id).requests,['request-0005']);assert.equal(recovered.get(s.id).messages[0].text,'hello');
});
test('authenticated HTTP API persists conversations and supports reconnect revisions',async t=>{
  const{hub,store}=await fixture(t);const token='test-connection-key-with-at-least-32-characters';
  const server=createApi({hub,token});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.close(r);server.closeAllConnections();}));
  const base=`http://127.0.0.1:${server.address().port}`;
  const call=(p,body,authorization='Bearer '+token)=>fetch(base+p,{method:body===undefined?'GET':'POST',headers:{Authorization:authorization,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  assert.equal((await call('/v1/sessions',undefined,'wrong')).status,401);
  assert.equal((await call('/v1/info')).status,200);
  assert.equal((await call('/v1/usage',undefined,'wrong')).status,401);
  const usage=await(await call('/v1/usage')).json();assert.equal(usage.limits[0].windows[0].usedPercent,32);assert.equal(usage.accountId,undefined);
  const created=await call('/v1/sessions',{});assert.equal(created.status,201);const s=await created.json();
  const input={requestId:'http-request-001',text:'Überarbeite die Idee'};
  assert.equal((await call(`/v1/sessions/${s.id}/turns`,input)).status,202);await finish(store,s.id);
  const updated=await(await call(`/v1/sessions/${s.id}`)).json();assert.equal(updated.proposals.length,1);assert.equal(updated.context,undefined);
  assert.equal((await call(`/v1/sessions/${s.id}?after=${updated.revision}`)).status,204);
  assert.equal((await call(`/v1/sessions/${s.id}/proposals/${updated.proposals[0].id}`,{decision:'rejected'})).status,200);
  assert.equal((await call('/v1/arbitrary-shell',{command:'pwd'})).status,404);
  assert.equal((await call('/v1/sessions',[])).status,400);
});

test('usage reads are shared, cached and never create a model turn',async t=>{
  const {hub,instances}=await fixture(t);
  const [first,second]=await Promise.all([hub.usage(),hub.usage()]);assert.equal(first,second);
  assert.equal(await hub.usage(),first);assert.equal(instances.length,1);assert.equal(instances[0].closed,true);
  assert.deepEqual(instances[0].calls.map(c=>c.method),['account/read','account/rateLimits/read']);
  hub.usageCache.checkedAt=0;await hub.usage();assert.equal(instances.length,2);
});

test('usage failures expose no provider details and remain retryable',async t=>{
  const {hub,instances}=await fixture(t,{failUsage:true});
  await assert.rejects(hub.usage(),{status:503,message:'Codex usage is currently unavailable. Check your sign-in and connection.'});
  assert.equal(hub.usageCache,null);assert.equal(hub.usagePending,null);assert.equal(instances[0].closed,true);
  await assert.rejects(hub.usage());assert.equal(instances.length,2);
});

test('usage requires the existing ChatGPT login',async t=>{
  const {hub,instances}=await fixture(t,{authType:'apiKey'});
  await assert.rejects(hub.usage(),{status:503});
  assert.deepEqual(instances[0].calls.map(c=>c.method),['account/read']);assert.equal(instances[0].closed,true);
});
