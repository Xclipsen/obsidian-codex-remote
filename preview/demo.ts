import { ChatUI,renderDiff,type Host } from '../plugin/ui';
import { BridgeClient } from '../plugin/client';
import type { NoteContext,Proposal,TurnInput,PermissionMode,ModelPreferences } from '../shared/types';
import { replacement } from '../shared/paths.mjs';
// Opt in to the same mobile layout and native keyboard-event handling as Obsidian.
if(new URLSearchParams(location.search).has('mobile'))document.body.classList.add('is-mobile');
const api=new BridgeClient(location.origin,async(url,method,body)=>{
  const r=await fetch(url,{method,body,headers:{Authorization:'Bearer demo-only-key-not-for-real-deployments','Content-Type':'application/json'}});
  return{status:r.status,json:r.status===204?null:await r.json()};
});
let note:NoteContext=JSON.parse(localStorage.getItem('demo-note')??'null')??{path:'Idee.md',content:'# Ein zweites Gedächtnis\n\nGedanken festhalten, Verbindungen entdecken und aus Wissen etwas machen.\n'};
const view=document.querySelector<HTMLElement>('#note')!;
const update=()=>{localStorage.setItem('demo-note',JSON.stringify(note));view.replaceChildren();for(const block of note.content.trim().split(/\n\n/)){const heading=block.match(/^(#{1,3}) (.*)$/);const element=document.createElement(heading?'h'+heading[1]!.length:'p');element.textContent=heading?heading[2]!:block;view.append(element);}};update();
const host:Host={
  renderMarkdown:async(text,element)=>{element.style.whiteSpace='pre-wrap';element.textContent=text;},
  activeNote:async()=>({...note}),pickNotes:async()=>[{...note}],
  review:(proposal:Proposal)=>new Promise(resolve=>{
    const overlay=document.createElement('dialog');overlay.className='demo-dialog';const title=document.createElement('h2');title.textContent='Review change';overlay.append(title);renderDiff(overlay,proposal);
    const footer=document.createElement('div');footer.className='demo-dialog-actions';
    const close=(value:boolean)=>{overlay.close();overlay.remove();resolve(value);};
    const cancel=document.createElement('button');cancel.textContent='Cancel';cancel.onclick=()=>close(false);
    const save=document.createElement('button');save.textContent='Save to vault';save.onclick=()=>close(true);footer.append(cancel,save);overlay.append(footer);overlay.oncancel=e=>{e.preventDefault();close(false);};document.body.append(overlay);overlay.showModal();
  }),
  apply:async(_session,p)=>{note.content=note.content===p.after?note.content:replacement(note.content,p.before,p.after);update();},
  acknowledge:async(session,id,decision)=>{await api.decide(session,id,decision);},
  settings:()=>alert('This is a local preview with sample notes and simulated Codex responses.'),
  lastSession:(id?:string)=>{if(id)localStorage.setItem('demo-last',id);return localStorage.getItem('demo-last');},
  saveDraft:d=>localStorage.setItem('demo-draft',d),loadDraft:()=>localStorage.getItem('demo-draft')??'',
  pending:(value?:{sessionId:string;input:TurnInput}|null)=>{if(value!==undefined)localStorage.setItem('demo-pending',JSON.stringify(value));return JSON.parse(localStorage.getItem('demo-pending')??'null');},
  permissionMode:(value?:PermissionMode)=>{if(value)localStorage.setItem('demo-mode',value);return localStorage.getItem('demo-mode')==='yolo'?'yolo':'review';},
  modelPreferences:(value?:ModelPreferences)=>{if(value)localStorage.setItem('demo-model-preferences',JSON.stringify(value));return JSON.parse(localStorage.getItem('demo-model-preferences')??'{"model":"","efforts":{}}');},
  authorizeYolo:id=>{const ids=JSON.parse(localStorage.getItem('demo-yolo-requests')??'[]');if(!ids.includes(id))localStorage.setItem('demo-yolo-requests',JSON.stringify([...ids,id]));},
  isYoloAuthorized:id=>JSON.parse(localStorage.getItem('demo-yolo-requests')??'[]').includes(id)
};
const ui=new ChatUI(document.querySelector('#chat')!,host);void ui.connect(api);
document.querySelector('#change-note')!.addEventListener('click',()=>{note.content+='\nDiese Ergänzung habe ich während der KI-Anfrage selbst geschrieben.\n';update();});
window.addEventListener('beforeunload',()=>ui.destroy());
