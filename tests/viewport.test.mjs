import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { runInNewContext } from 'node:vm';

const {outputFiles}=await build({entryPoints:['plugin/viewport.ts'],bundle:true,format:'cjs',platform:'browser',write:false});

function fixture({footer=0,mobile=true}={}){
  let cssHeight=0,observer;
  const classes=new Set(),frames=new Map();let nextFrame=0;
  const win=new EventTarget();win.visualViewport=Object.assign(new EventTarget(),{height:800,offsetTop:0});
  win.getComputedStyle=()=>({getPropertyValue:()=>cssHeight+'px'});
  win.requestAnimationFrame=callback=>{frames.set(++nextFrame,callback);return nextFrame;};
  win.cancelAnimationFrame=id=>frames.delete(id);
  const probe={setAttribute(){},getBoundingClientRect:()=>({height:800}),remove(){this.removed=true;}};
  const doc={defaultView:win,body:{classList:{contains:()=>mobile}},documentElement:{},createElement:()=>probe};
  const root={ownerDocument:doc,isConnected:true,append(){},
    closest:()=>footer?{getBoundingClientRect:()=>({bottom:800})}:null,
    parentElement:{getBoundingClientRect:()=>({bottom:800-footer})},
    getBoundingClientRect:()=>({top:100}),
    style:{maxHeight:'',removeProperty(){this.maxHeight='';}},
    classList:{toggle:(name,on)=>on?classes.add(name):classes.delete(name),remove:name=>classes.delete(name)}
  };
  class ResizeObserver { observe(){} disconnect(){this.disconnected=true;} }
  class MutationObserver extends ResizeObserver { constructor(callback){super();this.callback=callback;observer=this;} }
  const module={exports:{}};
  runInNewContext(outputFiles[0].text,{module,exports:module.exports,ResizeObserver,MutationObserver});
  const dispose=module.exports.fitMobileViewport(root);
  const emit=(name,properties={})=>win.dispatchEvent(Object.assign(new Event(name),properties));
  const flush=()=>{const pending=[...frames.values()];frames.clear();for(const callback of pending)callback();};
  return{root,win,probe,classes,dispose,emit,flush,frames,
    setCssHeight:value=>{cssHeight=value;observer.callback();}};
}

test('keyboard will-show moves the composer before the host resize or did-show event',()=>{
  const f=fixture({footer:48});assert.equal(f.root.style.maxHeight,'652px');
  f.emit('keyboardWillShow',{keyboardHeight:350});
  assert.equal(f.root.style.maxHeight,'302px');
  assert.ok(f.classes.has('cr-keyboard-open'));f.dispose();
});

test('visual viewport and native keyboard height never subtract the keyboard twice',()=>{
  const f=fixture();f.win.visualViewport.height=450;
  f.emit('keyboardWillShow',{detail:{keyboardHeight:350}});f.flush();
  assert.equal(f.root.style.maxHeight,'350px');
  f.setCssHeight(350);f.emit('keyboardDidShow');f.flush();
  assert.equal(f.root.style.maxHeight,'350px');
  f.win.visualViewport.height=800;f.emit('keyboardWillHide');f.flush();
  assert.equal(f.root.style.maxHeight,'700px');assert.equal(f.classes.has('cr-keyboard-open'),false);f.dispose();
});

test('keyboard events without dimensions follow the host CSS height immediately',()=>{
  const f=fixture();f.emit('keyboardWillShow');f.setCssHeight(300);f.flush();
  assert.equal(f.root.style.maxHeight,'400px');
  f.setCssHeight(0);f.emit('keyboardDidHide');f.flush();
  assert.equal(f.root.style.maxHeight,'700px');f.dispose();
});

test('closing a chat cleans up its viewport listeners and styles; desktop is untouched',()=>{
  const f=fixture();f.emit('keyboardWillShow',{keyboardHeight:300});f.dispose();
  assert.equal(f.frames.size,0);assert.equal(f.root.style.maxHeight,'');assert.equal(f.probe.removed,true);
  f.emit('keyboardWillShow',{keyboardHeight:400});f.win.visualViewport.dispatchEvent(new Event('resize'));f.flush();
  assert.equal(f.root.style.maxHeight,'');
  const desktop=fixture({mobile:false});desktop.emit('keyboardWillShow',{keyboardHeight:300});
  assert.equal(desktop.root.style.maxHeight,'');desktop.dispose();
});
