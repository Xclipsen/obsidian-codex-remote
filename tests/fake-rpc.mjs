import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';

export class FakeRpc extends EventEmitter {
  constructor({ delay=1, failStart=false, authType='chatgpt',failUsage=false }={}) { super();this.delay=delay;this.failStart=failStart;this.authType=authType;this.failUsage=failUsage;this.calls=[];this.waiters=new Map();this.cancelled=false; }
  async start(){return this;}
  async request(method,params){
    this.calls.push({method,params});
    if(method==='account/read')return{account:this.authType?{type:this.authType}:null};
    if(method==='model/list')return{data:[{id:'demo',displayName:'Codex · Testmodus',isDefault:true,supportedReasoningEfforts:[{reasoningEffort:'medium'},{reasoningEffort:'high'}]}]};
    if(method==='account/rateLimits/read'){
      if(this.failUsage)throw new Error('Synthetic provider failure containing private details');
      const now=Math.floor(Date.now()/1000);
      return{accountId:'private-demo-account',rateLimits:{limitId:'codex',primary:{usedPercent:32,windowDurationMins:300,resetsAt:now+7200},secondary:{usedPercent:61,windowDurationMins:10080,resetsAt:now+345600}}};
    }
    if(method==='thread/start'||method==='thread/resume'){if(this.failStart)throw new Error('Test: Codex nicht verfügbar');return{thread:{id:params.threadId??'thread-test'}};}
    if(method==='turn/start'){
      this.threadId=params.threadId;this.turnId=randomUUID();this.cancelled=false;
      this.emit('message',{method:'turn/started',params:{threadId:this.threadId,turn:{id:this.turnId}}});
      void this.simulate();return{turn:{id:this.turnId}};
    }
    if(method==='turn/interrupt'){this.cancelled=true;this.emit('message',{method:'turn/completed',params:{threadId:this.threadId,turn:{id:this.turnId,status:'interrupted'}}});return{};}
    return{};
  }
  call(tool,args){return new Promise(resolve=>{const id=randomUUID();this.waiters.set(id,resolve);this.emit('message',{id,method:'item/tool/call',params:{threadId:this.threadId,turnId:this.turnId,tool,arguments:args}});});}
  respond(id,result){this.waiters.get(id)?.(result);this.waiters.delete(id);}
  send(message){this.respond(message.id,message.result??{});}
  async simulate(){
    const listed=await this.call('notes_list',{});if(this.cancelled)return;
    const paths=JSON.parse(listed.contentItems[0].text);
    if(!paths.length){this.complete();return;}
    const read=await this.call('notes_read',{path:paths[0]});if(!read.success){this.complete();return;}
    const note=JSON.parse(read.contentItems[0].text);
    const proposal=await this.call('notes_propose',{path:note.path,baseHash:note.hash,content:note.content+'\n## Nächster Schritt\n\nDie wichtigste offene Frage konkret beantworten.\n',explanation:'Ein klarer nächster Schritt ergänzt deine bestehende Notiz.'});
    const saved=proposal.success&&JSON.parse(proposal.contentItems[0].text).savedToVault;
    const message=proposal.success?(saved?'Ich habe einen nächsten Schritt in deiner Notiz ergänzt und direkt gespeichert.\n\nDu kannst jetzt die wichtigste offene Frage konkret beantworten. Die Änderung findest du unten im Verlauf.':'Ich habe deine Notiz gelesen. Sie verbindet Wissen mit einer konkreten Handlung.\n\nUnter dem Chat findest du einen Änderungsvorschlag. Prüfe ihn, bevor du ihn in deinem Vault speicherst.'):'Die Notiz wurde gelesen; ein Vorschlag konnte nicht erstellt werden.';
    const id=randomUUID();
    for(const word of message.split(/(?<=\s)/)){
      if(this.cancelled)return;
      this.emit('message',{method:'item/agentMessage/delta',params:{threadId:this.threadId,itemId:id,delta:word}});
      await new Promise(resolve=>setTimeout(resolve,this.delay));
    }
    this.emit('message',{method:'item/completed',params:{threadId:this.threadId,item:{id,type:'agentMessage',text:message}}});this.complete();
  }
  complete(){if(!this.cancelled)this.emit('message',{method:'turn/completed',params:{threadId:this.threadId,turn:{id:this.turnId,status:'completed'}}});}
  close(){this.closed=true;this.cancelled=true;for(const resolve of this.waiters.values())resolve({success:false,contentItems:[{text:'[]'}]});this.waiters.clear();}
}
