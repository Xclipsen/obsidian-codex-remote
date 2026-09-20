import test from 'node:test';
import assert from 'node:assert/strict';
import { AutoSave } from '../shared/autosave.mjs';
import { replacement } from '../shared/paths.mjs';

const proposal=(id,extra={})=>({id,path:'Idee.md',before:'old',after:'new',status:'pending',permissionMode:'yolo',requestId:'local-request',...extra});
function harness(options={}){
  let content=options.content??'old';let enabled=true;const applied=[],acks=[],errors=[];
  const queue=new AutoSave({
    enabled:()=>enabled,
    authorized:id=>id==='local-request',
    apply:async(_id,p)=>{content=replacement(content,p.before,p.after);applied.push(p.id);if(options.onApply)await options.onApply(p);},
    acknowledge:async(_id,id)=>{acks.push(id);if(options.failAck)throw new Error('offline');},
    onError:(p,e)=>errors.push({id:p.id,message:e.message})
  });
  return{queue,applied,acks,errors,content:()=>content,disable:()=>{enabled=false;}};
}
test('YOLO applies authorized edits, preserving the change record',async()=>{
  const h=harness();const p=proposal('p');await h.queue.process({id:'session',proposals:[p]});
  assert.equal(h.content(),'new');assert.equal(p.status,'applied');assert.deepEqual(h.acks,['p']);
});
test('YOLO never adopts review-mode, legacy, or other-device proposals',async()=>{
  const h=harness();await h.queue.process({id:'session',proposals:[proposal('review',{permissionMode:'review'}),proposal('legacy',{permissionMode:undefined}),proposal('remote',{requestId:'other-device'})]});
  assert.equal(h.content(),'old');assert.equal(h.applied.length,0);
});
test('disabling YOLO prevents automatic writes',async()=>{
  const h=harness();h.disable();await h.queue.process({id:'session',proposals:[proposal('p')]});assert.equal(h.applied.length,0);
});
test('YOLO preserves concurrent note edits and leaves the proposal for manual review',async()=>{
  const h=harness({content:'user change'});const p=proposal('p');const s={id:'session',proposals:[p]};
  await h.queue.process(s);await h.queue.process(s);
  assert.equal(h.content(),'user change');assert.equal(p.status,'pending');assert.equal(h.acks.length,0);assert.equal(h.errors.length,1);
});
test('lost acknowledgement and duplicate polls never apply an edit twice',async()=>{
  const h=harness({failAck:true});const p=proposal('p');await h.queue.process({id:'session',proposals:[p]});
  await h.queue.process({id:'session',proposals:[proposal('p')]});
  assert.equal(h.content(),'new');assert.deepEqual(h.applied,['p']);assert.equal(h.errors.length,1);
});
test('turning YOLO off during a batch stops subsequent edits',async()=>{
  let h;h=harness({onApply:()=>h.disable()});
  await h.queue.process({id:'session',proposals:[proposal('one'),proposal('two',{before:'new',after:'newer'})]});
  assert.deepEqual(h.applied,['one']);assert.equal(h.content(),'new');
});
test('overlapping refreshes cannot write the same proposal concurrently',async()=>{
  let release;const gate=new Promise(resolve=>{release=resolve;});const h=harness({onApply:()=>gate});
  const first=h.queue.process({id:'session',proposals:[proposal('p')]});
  await h.queue.process({id:'session',proposals:[proposal('p')]});release();await first;
  assert.deepEqual(h.applied,['p']);
});
