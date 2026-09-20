// Run on IONOS against the temporary synthetic-vault override, never against a real vault.
import assert from 'node:assert/strict';
import { readFile,writeFile } from 'node:fs/promises';
import { createHash,randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const root='/var/lib/obsidian-codex-remote';
const token=(await readFile(root+'/bridge-token','utf8')).trim();
const base='http://127.0.0.1:8789/v1';
const fixture=root+'/test-vault/Verbindungstest.md';
async function api(path,body){
  const response=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(55000)});
  const data=await response.json();if(!response.ok)throw new Error(data.error??'HTTP '+response.status);return data;
}
const info=await api('/info');
assert.equal(info.vault,'test-vault','Refuse to run outside the synthetic test vault');
assert.equal(info.authType,'chatgpt','Complete the isolated account login first');
const model=info.models.find(m=>m.id==='gpt-5.6-luna')?.id??info.models.find(m=>m.isDefault)?.id;
console.log('Live test: isolated fixture, ChatGPT authentication, model '+model);

async function wait(id,check,timeout=180000){
  const until=Date.now()+timeout;
  while(Date.now()<until){
    const session=await api('/sessions/'+id);
    if(session.status==='error')throw new Error(session.messages.filter(m=>m.role==='system').at(-1)?.text??'Turn failed');
    if(await check(session))return session;
    await delay(400);
  }
  await api('/sessions/'+id+'/cancel',{});throw new Error('Live test timed out; cancellation requested');
}
async function apply(id,p){
  assert.equal(p.path,'Verbindungstest.md');assert.equal(p.status,'pending');
  const current=await readFile(fixture,'utf8');assert.equal(current,p.before);
  assert.equal(createHash('sha256').update(current).digest('hex'),p.baseHash);
  await writeFile(fixture,p.after,{mode:0o600});
  await api('/sessions/'+id+'/proposals/'+p.id,{decision:'applied'});
}

for(const permissionMode of ['review','yolo']){
  const before=await readFile(fixture,'utf8');const session=await api('/sessions',{});const requestId=randomUUID();
  const marker='Verbindung erfolgreich: '+permissionMode;
  const input={requestId,model,permissionMode,context:[],text:`Technischer Verbindungstest mit künstlichen Daten. Lies ausschließlich Verbindungstest.md mit notes_read. Behalte ihren vollständigen Inhalt und ergänze am Ende eine neue Zeile mit exakt "${marker}". Erstelle dafür genau einen Änderungsvorschlag mit notes_propose. Verwende ausschließlich die notes-Werkzeuge. Antworte danach kurz entsprechend dem Werkzeugergebnis.`};
  await api('/sessions/'+session.id+'/turns',input);
  const seen=new Set();
  const completed=await wait(session.id,async s=>{
    for(const p of s.proposals){
      assert.equal(p.requestId,requestId);assert.equal(p.permissionMode,permissionMode);
      if(permissionMode==='yolo'&&p.status==='pending'&&!seen.has(p.id)){
        assert.equal(await readFile(fixture,'utf8'),before,'Bridge changed the fixture before device acknowledgement');
        seen.add(p.id);await apply(s.id,p);
      }
    }
    return s.status==='idle';
  });
  assert.equal(completed.proposals.length,1);const p=completed.proposals[0];
  assert.ok(p.after.includes(marker));assert.ok(completed.messages.some(m=>m.role==='assistant'&&m.text.trim()));
  if(permissionMode==='review'){
    assert.equal(await readFile(fixture,'utf8'),before,'Review mode wrote source notes');
    await apply(completed.id,p);
  }
  const retry=await api('/sessions/'+session.id+'/turns',input);
  assert.equal(retry.messages.filter(m=>m.role==='user').length,1,'Retry duplicated a model turn');
  console.log(JSON.stringify({mode:permissionMode,status:'passed',proposalCount:1,tools:completed.activities.map(a=>a.tool)}));
}

const stopped=await api('/sessions',{});
await api('/sessions/'+stopped.id+'/turns',{requestId:randomUUID(),model,context:[],text:'Technischer Abbruchtest ohne Dateizugriffe. Schreibe eine ausführliche Liste mit 100 nummerierten deutschen Beispielsätzen über Bäume. Beginne direkt mit der Liste.'});
await wait(stopped.id,s=>s.status==='running'&&s.messages.some(m=>m.role==='assistant'&&m.text.length>10));
await api('/sessions/'+stopped.id+'/cancel',{});
const interrupted=await wait(stopped.id,s=>s.status!=='running');
assert.equal(interrupted.status,'interrupted');
console.log('Live interruption: passed');
console.log('PASS: real model, note tools, review, YOLO, retry and interruption. Only synthetic data used.');
