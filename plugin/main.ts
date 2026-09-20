import { Plugin,ItemView,PluginSettingTab,Setting,Modal,FuzzySuggestModal,TFile,MarkdownView,MarkdownRenderer,Notice,normalizePath,Component } from 'obsidian';
import { BridgeClient } from './client';
import { ChatUI,renderDiff,type Host } from './ui';
import type { NoteContext,Proposal,TurnInput,PermissionMode } from '../shared/types';
import { notePath,replacement } from '../shared/paths.mjs';

const VIEW='codex-remote-chat';
interface Settings { serverUrl:string; secretId:string }
interface Ack { sessionId:string; proposalId:string; decision:'applied'|'rejected' }
type Pending={sessionId:string;input:TurnInput}|null;

export default class CodexRemote extends Plugin {
  settings:Settings={serverUrl:'',secretId:''};
  client:BridgeClient|null=null;
  lastNote:MarkdownView|null=null;
  private flushing=false;
  async onload(){
    this.settings=Object.assign(this.settings,await this.loadData());
    this.lastNote=this.app.workspace.getActiveViewOfType(MarkdownView);
    this.registerEvent(this.app.workspace.on('active-leaf-change',leaf=>{if(leaf?.view instanceof MarkdownView)this.lastNote=leaf.view;}));
    // Credentials and device state deliberately stay outside the synced data.json.
    this.registerView(VIEW,leaf=>new ChatView(leaf,this));
    this.addRibbonIcon('messages-square','Codex Remote öffnen',()=>void this.openChat());
    this.addCommand({id:'open-chat',name:'Chat öffnen',callback:()=>void this.openChat()});
    this.addCommand({id:'edit-selection',name:'Auswahl mit Codex bearbeiten',editorCallback:(editor,view)=>{
      if(!view.file)return;const selected=editor.getSelection();
      void this.openChat({path:view.file.path,content:editor.getValue()},selected?`Überarbeite diese markierte Textstelle. Schlage die Änderung in der angehängten Notiz vor:\n\n${selected}`:'Hilf mir, die angehängte Notiz zu überarbeiten.');
    }});
    this.addSettingTab(new RemoteSettings(this.app,this));this.configure();
    this.registerInterval(window.setInterval(()=>void this.flushAcks(),5000));
  }
  configure(){
    this.client=null;
    if(!this.settings.serverUrl||!this.settings.secretId)return;
    try{
      this.client=new BridgeClient(this.settings.serverUrl,async(url,method,body)=>{
        const token=this.app.secretStorage.getSecret(this.settings.secretId);
        if(!token)throw new Error('Verbindungsschlüssel fehlt. In Codex Remote einstellen.');
        const {requestUrl}=await import('obsidian');
        const response=await requestUrl({url,method,body,headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},throw:false});
        let json:unknown=null;try{json=response.json;}catch{/* 204 has no JSON body */}
        return{status:response.status,json};
      });
    }catch{/* Show a useful validation error when testing the connection in settings. */}
  }
  async openChat(note?:NoteContext,prompt?:string){
    let leaf=this.app.workspace.getLeavesOfType(VIEW)[0];
    if(!leaf){leaf=this.app.workspace.getRightLeaf(false)??this.app.workspace.getLeaf(true);await leaf.setViewState({type:VIEW,active:true});}
    await this.app.workspace.revealLeaf(leaf);
    if(note&&(leaf.view instanceof ChatView))leaf.view.ui?.attachContext(note,prompt);
  }
  async refresh(){this.configure();for(const leaf of this.app.workspace.getLeavesOfType(VIEW))if(leaf.view instanceof ChatView)await leaf.view.reconnect();}
  getLocal<T>(key:string,fallback:T):T{return(this.app.loadLocalStorage(this.manifest.id+':'+key) as T|null)??fallback;}
  setLocal(key:string,value:unknown){this.app.saveLocalStorage(this.manifest.id+':'+key,value);}
  async ack(ack:Ack){
    const queue=this.getLocal<Ack[]>('acks',[]).filter(x=>x.proposalId!==ack.proposalId);queue.push(ack);this.setLocal('acks',queue);
    await this.flushAcks();
  }
  async flushAcks(){
    if(this.flushing||!this.client)return;this.flushing=true;
    try{for(const ack of this.getLocal<Ack[]>('acks',[])){
      await this.client.decide(ack.sessionId,ack.proposalId,ack.decision);
      this.setLocal('acks',this.getLocal<Ack[]>('acks',[]).filter(x=>x.proposalId!==ack.proposalId));
    }}catch{/* Retry after reconnect; the local note is already saved. */}finally{this.flushing=false;}
  }
}

class ChatView extends ItemView {
  ui:ChatUI|null=null;
  private rendered=new Component();
  private renderers=new Map<HTMLElement,Component>();
  constructor(leaf:ConstructorParameters<typeof ItemView>[0],private plugin:CodexRemote){super(leaf);}
  getViewType(){return VIEW;}
  getDisplayText(){return 'Codex Remote';}
  getIcon(){return 'messages-square';}
  async onOpen(){
    this.contentEl.empty();this.addChild(this.rendered);
    const host:Host={
      renderMarkdown:async(text,element)=>{
        const component=new Component();this.rendered.addChild(component);this.renderers.set(element,component);
        await MarkdownRenderer.render(this.app,text,element,'',component);
        element.addEventListener('click',e=>{const link=(e.target as HTMLElement).closest('a.internal-link');
          if(link){e.preventDefault();void this.app.workspace.openLinkText(link.getAttribute('data-href')??link.textContent??'','',false);}});
      },
      releaseMarkdown:element=>{const component=this.renderers.get(element);if(component)this.rendered.removeChild(component);this.renderers.delete(element);},
      activeNote:async()=>{
        const editor=this.app.workspace.getActiveViewOfType(MarkdownView)??this.plugin.lastNote;
        const file=editor?.file??this.app.workspace.getActiveFile();if(!file||file.extension!=='md')return null;
        return{path:file.path,content:editor?.file?.path===file.path?editor.editor.getValue():await this.app.vault.read(file)};
      },
      pickNotes:()=>new Promise(resolve=>new NotePicker(this.app,resolve).open()),
      review:p=>new Promise(resolve=>new ReviewModal(this.app,p,resolve).open()),
      apply:async(sessionId,p)=>{
        const target=normalizePath(notePath(p.path));const file=this.app.vault.getAbstractFileByPath(target);
        // An open editor can contain changes that Vault.process has not seen yet.
        const editors=this.app.workspace.getLeavesOfType('markdown').map(leaf=>leaf.view).filter((view):view is MarkdownView=>view instanceof MarkdownView&&view.file?.path===target);
        const checkEditors=()=>{
          for(const view of editors){
            const current=view.editor.getValue();
            if(current!==p.before&&current!==p.after)throw new Error('Die Notiz wurde im Editor inzwischen geändert. Bitte erneut anhängen und einen neuen Vorschlag anfordern.');
          }
        };
        checkEditors();for(const view of editors)await view.save();
        if(p.before===null){
          if(file){if(!(file instanceof TFile)||await this.app.vault.read(file)!==p.after)throw new Error('Unter diesem Namen existiert bereits eine andere Notiz.');}
          else{const parts=target.split('/');parts.pop();let folder='';for(const part of parts){folder=folder?folder+'/'+part:part;if(!this.app.vault.getAbstractFileByPath(folder))await this.app.vault.createFolder(folder);}await this.app.vault.create(target,p.after);}
        }else{
          if(!(file instanceof TFile))throw new Error('Die zu ändernde Notiz existiert auf diesem Gerät nicht. Bitte synchronisieren.');
          await this.app.vault.process(file,current=>{checkEditors();return current===p.after?current:replacement(current,p.before,p.after);});
        }
        // Save acknowledgement locally before attempting network delivery.
        await this.plugin.ack({sessionId,proposalId:p.id,decision:'applied'});
        new Notice('Im Vault gespeichert. Remotely Save übernimmt die Synchronisierung.');
      },
      acknowledge:async(sessionId,proposalId,decision)=>this.plugin.ack({sessionId,proposalId,decision}),
      settings:()=>{new Notice('Einstellungen → Codex Remote: Serveradresse und Verbindungsschlüssel eintragen.');},
      lastSession:(id?:string)=>{if(id)this.plugin.setLocal('lastSession',id);return this.plugin.getLocal<string|null>('lastSession',null);},
      saveDraft:d=>this.plugin.setLocal('draft',d),loadDraft:()=>this.plugin.getLocal('draft',''),
      pending:(p?:Pending)=>{if(p!==undefined)this.plugin.setLocal('pending',p);return this.plugin.getLocal<Pending>('pending',null);},
      permissionMode:(mode?:PermissionMode)=>{if(mode)this.plugin.setLocal('permissionMode',mode);return this.plugin.getLocal<PermissionMode>('permissionMode','review');},
      authorizeYolo:id=>{const ids=this.plugin.getLocal<string[]>('yoloRequests',[]);if(!ids.includes(id))this.plugin.setLocal('yoloRequests',[...ids,id].slice(-2000));},
      isYoloAuthorized:id=>!!id&&this.plugin.getLocal<string[]>('yoloRequests',[]).includes(id)
    };
    this.ui=new ChatUI(this.contentEl,host);if(this.plugin.client)await this.ui.connect(this.plugin.client);
  }
  async reconnect(){await this.onClose();await this.onOpen();}
  async onClose(){this.ui?.destroy();this.ui=null;this.removeChild(this.rendered);this.rendered=new Component();this.renderers.clear();}
}
class NotePicker extends FuzzySuggestModal<string> {
  private settled=false;
  constructor(app:ItemView['app'],private done:(value:NoteContext[])=>void){super(app);this.setPlaceholder('Notiz oder Ordner suchen …');}
  getItems(){const paths=this.app.vault.getMarkdownFiles().map(f=>f.path).filter(p=>{try{notePath(p);return true;}catch{return false;}});const folders=new Set(paths.flatMap(p=>{const parts=p.split('/');parts.pop();return parts.map((_,i)=>parts.slice(0,i+1).join('/')+'/');}));return[...folders,...paths];}
  getItemText(item:string){return item;}
  async onChooseItem(item:string){this.settled=true;
    const files=this.app.vault.getMarkdownFiles().filter(f=>item.endsWith('/')?f.path.startsWith(item):f.path===item);
    if(files.length>20){new Notice('Bitte einen kleineren Ordner mit höchstens 20 Notizen auswählen.');this.done([]);return;}
    try{this.done(await Promise.all(files.map(async f=>({path:notePath(f.path),content:await this.app.vault.read(f)}))));}catch{new Notice('Notizen konnten nicht geladen werden.');this.done([]);}
  }
  onClose(){window.setTimeout(()=>{if(!this.settled)this.done([]);},0);}
}
class ReviewModal extends Modal {
  private accepted=false;
  constructor(app:ItemView['app'],private proposal:Proposal,private done:(accept:boolean)=>void){super(app);}
  onOpen(){this.titleEl.textContent='Änderung prüfen';this.modalEl.classList.add('cr-review-modal');renderDiff(this.contentEl,this.proposal);
    new Setting(this.contentEl).addButton(b=>b.setButtonText('Abbrechen').onClick(()=>this.close())).addButton(b=>b.setButtonText('Im Vault speichern').setCta().onClick(()=>{this.accepted=true;this.close();}));}
  onClose(){this.done(this.accepted);this.contentEl.empty();}
}
class RemoteSettings extends PluginSettingTab {
  constructor(app:ItemView['app'],private plugin:CodexRemote){super(app,plugin);}
  display(){
    this.containerEl.empty();this.containerEl.createEl('h2',{text:'Codex Remote'});
    this.containerEl.createEl('p',{text:'Verbinde Obsidian mit deinem privaten Codex-Server. Auf dem iPad muss Tailscale verbunden sein.'});
    new Setting(this.containerEl).setName('Serveradresse').setDesc('HTTPS-Adresse des Vermittlungsdienstes.').addText(t=>t.setPlaceholder('https://ionos.…ts.net:8448').setValue(this.plugin.settings.serverUrl).onChange(async value=>{this.plugin.settings.serverUrl=value.trim();await this.plugin.saveData(this.plugin.settings);}));
    new Setting(this.containerEl).setName('Verbindungsschlüssel').setDesc('Wird im Obsidian-Schlüsselspeicher dieses Geräts gespeichert. Beim ersten Einrichten auf jedem Gerät eintragen.').addText(t=>{
      t.inputEl.type='password';t.setPlaceholder(this.plugin.settings.secretId?'Gespeichert – zum Ändern neu eingeben':'Schlüssel vom Server');
      t.onChange(value=>{if(!value.trim())return;
        if(!this.plugin.settings.secretId)this.plugin.settings.secretId='codex-remote-'+crypto.randomUUID();
        this.app.secretStorage.setSecret(this.plugin.settings.secretId,value.trim());void this.plugin.saveData(this.plugin.settings);
      });
    });
    new Setting(this.containerEl).setName('Verbindung prüfen').addButton(b=>b.setButtonText('Verbinden').setCta().onClick(async()=>{
      b.setDisabled(true);try{this.plugin.configure();if(!this.plugin.client)throw new Error('Gültige HTTPS-Adresse und Schlüssel eintragen.');
        const info=await this.plugin.client.info();if(!info.authenticated||info.authType!=='chatgpt')throw new Error('Codex muss auf dem Server mit deinem ChatGPT-Abo angemeldet werden.');
        new Notice(`Verbunden mit ${info.vault} · ${info.authType==='chatgpt'?'ChatGPT-Abo':info.authType??'Codex'}`);await this.plugin.refresh();
      }catch(e){new Notice(e instanceof Error?e.message:'Verbindung fehlgeschlagen.');}finally{b.setDisabled(false);}
    }));
  }
}
