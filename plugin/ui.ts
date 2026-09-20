import type {Api,NoteContext,Session,Proposal,ServerInfo,TurnInput,PermissionMode,ModelPreferences} from '../shared/types';
import { icon,type IconName } from './icons';
import { ApiError } from './client';
import { AutoSave } from '../shared/autosave.mjs';
import { fitMobileViewport } from './viewport';
import { UsageMenu } from './usage';

export interface Host {
  renderMarkdown(text:string,element:HTMLElement):Promise<void>;
  releaseMarkdown?(element:HTMLElement):void;
  activeNote():Promise<NoteContext|null>;
  pickNotes():Promise<NoteContext[]>;
  review(proposal:Proposal):Promise<boolean>;
  apply(sessionId:string,proposal:Proposal):Promise<void>;
  acknowledge(sessionId:string,proposalId:string,decision:'applied'|'rejected'):Promise<void>;
  settings():void;
  lastSession(id?:string):string|null;
  saveDraft(draft:string):void;
  loadDraft():string;
  pending(value?:{sessionId:string;input:TurnInput}|null):{sessionId:string;input:TurnInput}|null;
  permissionMode(value?:PermissionMode):PermissionMode;
  modelPreferences(value?:ModelPreferences):ModelPreferences;
  authorizeYolo(requestId:string):void;
  isYoloAuthorized(requestId:string|undefined):boolean;
}
function el<K extends keyof HTMLElementTagNameMap>(tag:K,cls='',text=''):HTMLElementTagNameMap[K] {
  const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;
}
function button(text:string,cls:string,fn:()=>void,title?:string) {
  const b=el('button',cls,text);b.type='button';if(title){b.title=title;b.setAttribute('aria-label',title);}b.onclick=fn;return b;
}
function iconButton(name:IconName,title:string,fn:()=>void,cls='cr-icon') {
  const b=button('',cls,fn,title);b.append(icon(name));return b;
}
function selectControl(select:HTMLSelectElement,cls:string) {
  const wrap=el('div','cr-select '+cls);wrap.append(select,icon('chevron'));return wrap;
}
function diffCounts(p:Proposal){
  const before=(p.before??'').split('\n'),after=p.after.split('\n');let start=0,end=0;
  while(start<before.length&&start<after.length&&before[start]===after[start])start++;
  while(end<before.length-start&&end<after.length-start&&before[before.length-end-1]===after[after.length-end-1])end++;
  return {added:after.length-start-end,removed:p.before===null?0:before.length-start-end};
}
export function renderDiff(root:HTMLElement,p:Proposal) {
  root.append(el('div','cr-diff-path',p.path),el('p','cr-diff-reason',p.explanation));
  const a=(p.before??'').split('\n'),b=p.after.split('\n');
  let start=0,end=0;
  while(start<a.length&&start<b.length&&a[start]===b[start])start++;
  while(end<a.length-start&&end<b.length-start&&a[a.length-1-end]===b[b.length-1-end])end++;
  const pre=el('pre','cr-diff');
  const add=(text:string,cls:string)=>pre.append(el('div',cls,text||' '));
  if(start>3)add(`… ${start-3} unchanged lines`,'cr-diff-context');
  a.slice(Math.max(0,start-3),start).forEach(x=>add('  '+x,'cr-diff-context'));
  if(p.before!==null)a.slice(start,a.length-end).forEach(x=>add('− '+x,'cr-diff-remove'));
  b.slice(start,b.length-end).forEach(x=>add('+ '+x,'cr-diff-add'));
  b.slice(b.length-end,b.length-end+3).forEach(x=>add('  '+x,'cr-diff-context'));
  if(end>3)add(`… ${end-3} unchanged lines`,'cr-diff-context');
  root.append(pre);
}

export class ChatUI {
  private session:Session|null=null;
  private api:Api|null=null;
  private info:ServerInfo|null=null;
  private context:NoteContext[]=[];
  private timer:ReturnType<typeof setTimeout>|undefined;
  private stopped=false;
  private switching=0;
  private rendering=0;
  private busy=false;
  private retry=0;
  private actionPending=new Set<string>();
  private messageCache=new Map<string,{text:string;element:HTMLElement;body:HTMLElement}>();
  private transcript=el('div','cr-transcript');
  private status=el('span','cr-status','Disconnected');
  private error=el('div','cr-error');
  private input=el('textarea','cr-input');
  private attachmentRow=el('div','cr-attachments');
  private sessions=el('select','cr-session-select');
  private models=el('select','cr-model');
  private efforts=el('select','cr-effort');
  private sendButton:HTMLButtonElement;
  private modeButton:HTMLButtonElement;
  private autoSave:AutoSave;
  private cleanupViewport:()=>void;
  private usageMenu:UsageMenu;
  constructor(private root:HTMLElement,private host:Host) {
    this.autoSave=new AutoSave({enabled:()=>!this.stopped&&host.permissionMode()==='yolo',authorized:(id:string|undefined)=>host.isYoloAuthorized(id),apply:(id:string,p:Proposal)=>host.apply(id,p),acknowledge:(id:string,p:string,decision:'applied')=>host.acknowledge(id,p,decision),onError:(p:Proposal,e:unknown)=>this.showError(`YOLO paused for ${p.path}: ${this.message(e)}`)});
    root.classList.add('cr-root');
    const head=el('header','cr-header');
    const brand=el('div','cr-brand');brand.append(icon('chat'));brand.title='Codex Remote';
    const actions=el('div','cr-head-actions');
    const settings=iconButton('settings','Chat settings',()=>this.usageMenu.toggle());
    actions.append(iconButton('plus','New chat',()=>void this.newSession()),settings);
    this.sessions.setAttribute('aria-label','Chat history');this.sessions.append(new Option('New chat',''));
    this.sessions.onchange=()=>void this.select(this.sessions.value);head.append(brand,selectControl(this.sessions,'cr-history'),actions);
    this.error.setAttribute('role','alert');this.error.hidden=true;
    this.transcript.setAttribute('aria-label','Chat messages');
    const bottom=el('div','cr-bottom');
    const box=el('div','cr-composer');
    this.input.placeholder='Ask Codex …';this.input.rows=1;this.input.setAttribute('aria-label','Message');this.input.value=host.loadDraft();
    this.input.oninput=()=>{host.saveDraft(this.input.value);this.resizeInput();this.updateControls();};
    this.input.onkeydown=e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();void this.send();}};
    const toolbar=el('div','cr-toolbar');const contextButtons=el('div','cr-context-buttons');
    contextButtons.append(iconButton('plus','Attach note or folder',()=>void this.attach()));
    const current=button('','cr-context-button',()=>void this.attachActive(),'Attach current note');current.append(icon('file'),el('span','','Note'));contextButtons.append(current);
    this.modeButton=button('','cr-mode',()=>{host.permissionMode(host.permissionMode()==='yolo'?'review':'yolo');this.updateMode();void this.draw();});this.updateMode();
    this.sendButton=iconButton('arrow','Send message',()=>void this.send(),'cr-send');
    const options=el('div','cr-options');
    this.models.setAttribute('aria-label','Model');this.models.title='Model';this.models.append(new Option('Codex',''));
    this.efforts.setAttribute('aria-label','Reasoning effort');this.efforts.title='Reasoning effort';this.efforts.append(new Option('Default',''));
    this.models.onchange=()=>{this.host.modelPreferences({...this.host.modelPreferences(),model:this.models.value});this.updateEfforts();};
    this.efforts.onchange=()=>{const saved=this.host.modelPreferences();this.host.modelPreferences({...saved,efforts:{...saved.efforts,[this.models.value]:this.efforts.value}});};
    options.append(selectControl(this.models,'cr-model-control'),selectControl(this.efforts,'cr-effort-control'));
    const sendActions=el('div','cr-send-actions');sendActions.append(this.modeButton,this.sendButton);
    toolbar.append(contextButtons,sendActions);box.append(this.attachmentRow,this.input,toolbar);
    const footer=el('div','cr-footnote');this.status.setAttribute('role','status');footer.append(options,this.status);
    bottom.append(box,footer);root.append(head,this.error,this.transcript,bottom);this.welcome();this.resizeInput();this.updateControls();
    this.cleanupViewport=fitMobileViewport(root);
    this.usageMenu=new UsageMenu(root,settings,()=>this.api,()=>host.settings());
  }
  private welcome() {
    this.transcript.replaceChildren();const w=el('div','cr-welcome');
    const mark=el('div','cr-welcome-mark');mark.append(icon('chat'));
    w.append(mark,el('h2','','Room for your thoughts.'),el('p','','Ask your notes. Connect ideas.\nTake the next step.'));
    const prompts=el('div','cr-prompts');
    const choices:[IconName,string,string][]=[['file','Summarize note','Summarize the attached note.'],['link','Find connections','Which of my notes are related? Show specific connections with sources.'],['edit','Develop an idea','Help me develop an idea from my notes.']];
    for(const [name,label,prompt] of choices){const b=button('','cr-prompt',()=>{this.input.value=prompt;this.input.focus();this.host.saveDraft(prompt);this.resizeInput();this.updateControls();});b.append(icon(name),el('span','',label),icon('chevron'));prompts.append(b);}
    w.append(prompts);this.transcript.append(w);
  }
  async connect(api:Api) {
    this.api=api;this.showError('');this.status.textContent='Connecting …';
    try {
      this.info=await api.info();
      if(this.info.protocol!==1)throw new Error('The plugin and server use different protocol versions.');
      if(!this.info.authenticated)throw new Error('Codex is not signed in on the server.');
      if(this.info.authType!=='chatgpt')throw new Error('Sign in to Codex on the server with your ChatGPT subscription.');
      this.status.textContent='Connected';this.status.dataset.connected='true';
      this.status.title='Connected to '+this.info.vault;this.models.replaceChildren(new Option('Codex · Default',''));
      for(const m of this.info.models)this.models.append(new Option(m.name,m.id));
      const savedModel=this.host.modelPreferences().model;
      this.models.value=this.info.models.some(m=>m.id===savedModel)?savedModel:'';
      this.updateEfforts();await this.refreshSessions();
      const pending=this.host.pending();const last=pending?.sessionId??this.host.lastSession();
      if(last)await this.select(last);else await this.newSession();
      if(pending)this.showError('A request may already have been sent. Retry will safely check the same request.');
      this.updateControls();this.schedule();
    } catch(e) { this.showError(this.message(e));this.status.textContent='Disconnected';this.status.dataset.connected='false'; }
  }
  private updateEfforts() {
    const model=this.info?.models.find(m=>m.id===this.models.value)??this.info?.models.find(m=>m.isDefault);
    this.efforts.replaceChildren(new Option('Default',''));
    for(const value of model?.efforts??[])this.efforts.append(new Option(({minimal:'Minimal',low:'Low',medium:'Medium',high:'High',xhigh:'Extra high',max:'Max',ultra:'Ultra'} as Record<string,string>)[value]??value,value));
    const savedEffort=this.host.modelPreferences().efforts[this.models.value];
    this.efforts.value=savedEffort&&model?.efforts.includes(savedEffort)?savedEffort:'';
  }
  private async refreshSessions() {
    if(!this.api)return;const items=await this.api.list();this.sessions.replaceChildren();
    for(const s of items)this.sessions.append(new Option(s.title==='Neuer Chat'?'New chat':s.title,s.id));
    if(this.session)this.sessions.value=this.session.id;
  }
  async newSession() {
    if(!this.api||this.busy)return;
    if(this.host.pending()){this.showError('Retry the pending request first.');return;}
    try { const s=await this.api.create();await this.refreshSessions();await this.select(s.id); } catch(e){this.showError(this.message(e));}
  }
  async select(id:string) {
    if(!this.api||!id)return;const generation=++this.switching;
    try { const s=await this.api.get(id);if(generation!==this.switching||this.stopped)return;
      if(s){this.clearMessageCache();this.session=s;this.context=[];this.drawAttachments();this.sessions.value=id;this.host.lastSession(id);await this.draw();}
    } catch(e){this.showError(this.message(e));}
  }
  private schedule() {
    if(this.stopped)return;clearTimeout(this.timer);
    this.timer=setTimeout(()=>void this.poll(),this.retry?Math.min(15000,1000*2**this.retry):this.session?.status==='running'?600:2000);
  }
  private async poll() {
    try {
      const id=this.session?.id;
      if(this.api&&id){const s=await this.api.get(id,this.session?.revision);if(s&&this.session?.id===id){this.session=s;await this.draw();}}
      this.retry=0;this.status.textContent=this.session?.status==='running'?'Working …':'Connected';this.status.dataset.connected='true';
    } catch {this.retry++;this.status.textContent='Reconnecting …';this.status.dataset.connected='false';}
    finally{this.schedule();}
  }
  private async draw() {
    const s=this.session;if(!s||this.stopped)return;const generation=++this.rendering;
    await this.autoSave.process(s);if(generation!==this.rendering||this.stopped)return;
    const atBottom=this.transcript.scrollHeight-this.transcript.scrollTop-this.transcript.clientHeight<100;
    if(!s.messages.length){this.welcome();this.updateControls();return;}
    const fragment=document.createDocumentFragment();
    for(const m of s.messages){
      const cached=this.messageCache.get(m.id);if(cached?.text===m.text){fragment.append(cached.element);continue;}
      if(cached)this.host.releaseMarkdown?.(cached.body);
      const article=el('article','cr-message cr-'+m.role);const label=el('div','cr-message-label',m.role==='user'?'You':m.role==='assistant'?'Codex':'Notice');
      if(m.role==='assistant')label.prepend(icon('chat'));article.append(label);
      const body=el('div','cr-message-body');if(m.role==='assistant')await this.host.renderMarkdown(m.text,body);else body.textContent=m.text;
      if(generation!==this.rendering||this.stopped){this.host.releaseMarkdown?.(body);return;}
      article.append(body);if(m.attachments?.length){const attached=el('div','cr-attached-label',m.attachments.join(' · '));attached.prepend(icon('file'));article.append(attached);}
      this.messageCache.set(m.id,{text:m.text,element:article,body});
      fragment.append(article);
    }
    if(s.activities.length){const details=el('details','cr-activities');details.open=this.transcript.querySelector('details')?.open??false;details.append(el('summary','',`${s.activities.length} ${s.activities.length===1?'step':'steps'} ${s.status==='running'?'':'completed'}`.trim()));
      for(const a of s.activities.slice(-20))details.append(el('div','cr-activity',`${({notes_list:'Notes',notes_search:'Search',notes_read:'Read',notes_propose:'Proposal'} as Record<string,string>)[a.tool]??a.tool} · ${a.detail}`));fragment.append(details);}
    for(const p of s.proposals){
      const card=el('div','cr-proposal');card.dataset.status=p.status;
      const heading=el('div','cr-proposal-heading');heading.append(icon('file'),el('strong','cr-proposal-path',p.path));
      const counts=diffCounts(p);const stats=el('span','cr-diff-stats');stats.append(el('span','cr-added','+'+counts.added),el('span','cr-removed','−'+counts.removed));heading.append(stats);
      card.append(heading,el('p','',p.explanation));
      if(p.status==='pending'){
        const actions=el('div','cr-proposal-actions');const review=button('Review change','cr-primary',()=>void this.review(s.id,p));const reject=button('Reject','cr-secondary',()=>void this.reject(s.id,p));
        review.disabled=reject.disabled=this.actionPending.has(p.id)||this.autoSave.active.has(p.id);actions.append(review,reject);card.append(actions);
      }else{const tag=el('span','cr-proposal-tag',p.status==='applied'?(p.permissionMode==='yolo'?'Saved automatically · YOLO':'Saved to vault'):'Rejected');tag.prepend(icon(p.status==='applied'?'check':'close'));card.append(tag);}fragment.append(card);
    }
    if(s.status==='running'){
      const working=el('div','cr-working');working.setAttribute('role','status');
      const dots=el('span','cr-working-dots');dots.setAttribute('aria-hidden','true');
      for(let i=0;i<3;i++)dots.append(el('span'));
      working.append(dots,el('span','',s.messages.at(-1)?.role==='assistant'?'Writing response …':'Codex is thinking …'));fragment.append(working);
    }
    if(generation!==this.rendering||this.stopped)return;
    this.transcript.replaceChildren(fragment);if(atBottom)this.transcript.scrollTop=this.transcript.scrollHeight;
    this.updateControls();
  }
  private updateControls(){
    const retry=this.host.pending();const running=this.session?.status==='running';this.sendButton.replaceChildren(icon(retry?'retry':running?'stop':'arrow'));
    const title=retry?'Retry':running?'Stop task':'Send message';this.sendButton.setAttribute('aria-label',title);this.sendButton.title=title;
    this.sendButton.disabled=!this.api||this.busy||(!retry&&!running&&!this.input.value.trim());this.sessions.disabled=this.busy||!!retry;
  }
  async send(){
    if(!this.api||!this.session||this.busy)return;
    const retry=this.host.pending();
    if(!retry&&this.session.status==='running'){try{await this.api.cancel(this.session.id);}catch(e){this.showError(this.message(e));}return;}
    if(!retry&&!this.input.value.trim())return;
    this.busy=true;this.showError('');this.updateControls();
    const pending=retry??{sessionId:this.session.id,input:{requestId:crypto.randomUUID(),text:this.input.value.trim(),context:this.context,model:this.models.value||undefined,effort:this.efforts.value||undefined,permissionMode:this.host.permissionMode()}};
    if(pending.input.permissionMode==='yolo')this.host.authorizeYolo(pending.input.requestId);
    this.host.pending(pending);
    try {
      const s=await this.api.turn(pending.sessionId,pending.input);this.host.pending(null);
      this.input.value='';this.resizeInput();this.host.saveDraft('');this.context=[];this.drawAttachments();
      if(this.session.id===s.id){this.session=s;await this.draw();}else await this.select(s.id);
      await this.refreshSessions();
    } catch(e){if(e instanceof ApiError&&[400,401,403,404,409,413,429].includes(e.status)){this.host.pending(null);this.showError(this.message(e));}else this.showError(this.message(e)+' Use Retry to send the same request again.');}
    finally{this.busy=false;this.updateControls();this.schedule();}
  }
  private async attach(){try{this.addContext(await this.host.pickNotes());}catch(e){this.showError(this.message(e));}}
  private async attachActive(){try{const note=await this.host.activeNote();if(note)this.addContext([note]);else this.showError('Open a Markdown note first.');}catch(e){this.showError(this.message(e));}}
  attachContext(note:NoteContext,prompt?:string){this.addContext([note]);if(prompt){this.input.value=prompt;this.host.saveDraft(prompt);this.input.focus();this.resizeInput();this.updateControls();}}
  private addContext(notes:NoteContext[]){
    const map=new Map(this.context.map(n=>[n.path,n]));for(const n of notes)map.set(n.path,n);
    if(map.size>20)throw new Error('Attach no more than 20 notes.');this.context=[...map.values()];this.drawAttachments();
  }
  private drawAttachments(){this.attachmentRow.replaceChildren();for(const note of this.context){const b=button('','cr-attachment',()=>{this.context=this.context.filter(n=>n.path!==note.path);this.drawAttachments();},'Remove attachment: '+note.path);b.append(icon('file'),el('span','',note.path.replace(/\.md$/,'')),icon('close'));this.attachmentRow.append(b);}}
  private async review(sessionId:string,p:Proposal){
    if(this.actionPending.has(p.id)||this.autoSave.active.has(p.id))return;this.actionPending.add(p.id);
    try{if(await this.host.review(p)){await this.host.apply(sessionId,p);p.status='applied';await this.host.acknowledge(sessionId,p.id,'applied');}await this.draw();}
    catch(e){this.showError(this.message(e));}finally{this.actionPending.delete(p.id);await this.draw();}
  }
  private async reject(sessionId:string,p:Proposal){
    if(this.actionPending.has(p.id)||this.autoSave.active.has(p.id))return;this.actionPending.add(p.id);
    try{await this.host.acknowledge(sessionId,p.id,'rejected');p.status='rejected';}catch(e){this.showError(this.message(e));}
    finally{this.actionPending.delete(p.id);await this.draw();}
  }
  private showError(text:string){this.error.textContent=text;this.error.hidden=!text;}
  private updateMode(){
    const yolo=this.host.permissionMode()==='yolo';this.modeButton.replaceChildren(icon(yolo?'bolt':'shield'),el('span','',yolo?'YOLO':'Review'));
    this.modeButton.dataset.mode=yolo?'yolo':'review';this.modeButton.setAttribute('aria-pressed',String(yolo));
    this.modeButton.setAttribute('aria-label',yolo?'Turn off YOLO':'Turn on YOLO');
    this.modeButton.title=yolo?'YOLO: changes from these messages are saved automatically. Click to turn off.':'Review changes before saving. Click to enable YOLO.';
  }
  private message(e:unknown){return e instanceof Error?e.message:'Connection failed.';}
  private resizeInput(){this.input.style.height='48px';if(this.input.value)this.input.style.height=Math.min(160,Math.max(48,this.input.scrollHeight))+'px';}
  private clearMessageCache(){for(const m of this.messageCache.values())this.host.releaseMarkdown?.(m.body);this.messageCache.clear();}
  destroy(){this.stopped=true;this.switching++;this.rendering++;clearTimeout(this.timer);this.usageMenu.destroy();this.cleanupViewport();this.clearMessageCache();this.root.replaceChildren();}
}
