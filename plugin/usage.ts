import type {Api,Usage,UsageWindow} from '../shared/types';
import {ApiError} from './client';
import {icon,type IconName} from './icons';

function element<K extends keyof HTMLElementTagNameMap>(tag:K,cls='',text=''){
  const node=document.createElement(tag);node.className=cls;node.textContent=text;return node;
}
function action(name:IconName,label:string,run:()=>void,cls='cr-icon'){
  const button=element('button',cls);button.type='button';button.title=label;button.setAttribute('aria-label',label);button.append(icon(name));button.onclick=run;return button;
}
function windowLabel(window:UsageWindow,index:number){
  const mins=window.windowDurationMins;
  if(!mins)return index===0?'Current limit':'Additional limit';
  if(mins%1440===0)return `${mins/1440} ${mins===1440?'day':'days'}`;
  if(mins%60===0)return `${mins/60} ${mins===60?'hour':'hours'}`;
  return `${mins} minutes`;
}

export class UsageMenu {
  private panel=element('section','cr-popover');
  private generation=0;
  private disposed=false;
  private outside=(event:Event)=>{
    const target=event.target as Node|null;
    if(!this.panel.hidden&&target&&!this.panel.contains(target)&&!this.trigger.contains(target))this.close();
  };
  private key=(event:KeyboardEvent)=>{
    if(!this.panel.hidden&&event.key==='Escape'){event.preventDefault();this.close(true);}
  };
  constructor(private root:HTMLElement,private trigger:HTMLButtonElement,private api:()=>Api|null,private settings:()=>void){
    this.panel.hidden=true;this.panel.setAttribute('role','dialog');
    this.trigger.setAttribute('aria-haspopup','dialog');this.trigger.setAttribute('aria-expanded','false');
    root.append(this.panel);
    root.ownerDocument.addEventListener('pointerdown',this.outside);
    root.ownerDocument.addEventListener('focusin',this.outside);
    root.ownerDocument.addEventListener('keydown',this.key);
  }
  toggle(){
    if(!this.panel.hidden){this.close();return;}
    this.panel.hidden=false;this.trigger.setAttribute('aria-expanded','true');this.panel.setAttribute('aria-label','Chat settings');
    const usage=action('usage','Show usage',()=>this.showUsage(),'cr-menu-item');usage.append(element('span','','Show usage'));
    const settings=action('settings','Connection settings',()=>{this.close();this.settings();},'cr-menu-item');settings.append(element('span','','Connection settings'));
    this.panel.replaceChildren(usage,settings);usage.focus();
  }
  private showUsage(){
    this.panel.setAttribute('aria-label','Codex usage');
    const heading=element('div','cr-usage-header');heading.append(element('strong','','Usage'));
    const buttons=element('div','cr-usage-actions');
    const content=element('div','cr-usage-content');content.setAttribute('aria-live','polite');
    const refresh=action('retry','Refresh usage',()=>void this.load(content,refresh));
    const close=action('close','Close usage',()=>this.close(true));
    buttons.append(refresh,close);heading.append(buttons);this.panel.replaceChildren(heading,content);close.focus();
    void this.load(content,refresh);
  }
  private async load(content:HTMLElement,refresh:HTMLButtonElement){
    const generation=++this.generation;refresh.disabled=true;content.setAttribute('aria-busy','true');
    const loading=element('div','cr-usage-loading');loading.setAttribute('role','status');loading.setAttribute('aria-label','Loading usage');
    loading.append(element('span'),element('span'),element('span'));content.replaceChildren(loading);
    try{
      const api=this.api();if(!api)throw new Error('Connect to your server first.');
      const usage=await api.usage();
      if(this.disposed||generation!==this.generation)return;
      this.render(content,usage);
    }catch(error){
      if(this.disposed||generation!==this.generation)return;
      const text=error instanceof ApiError&&error.status===404?'Update your bridge server to view usage.':error instanceof Error?error.message:'Could not load usage.';
      const notice=element('p','cr-usage-error',text);notice.setAttribute('role','alert');content.replaceChildren(notice);
    }finally{if(generation===this.generation){refresh.disabled=false;content.removeAttribute('aria-busy');}}
  }
  private render(content:HTMLElement,usage:Usage){
    content.replaceChildren();
    const percent=(value:number)=>new Intl.NumberFormat('en-GB',{maximumFractionDigits:1}).format(value)+'%';
    if(!usage.limits.length)content.append(element('p','cr-usage-empty','Codex is not reporting usage data right now.'));
    for(const limit of usage.limits){
      const group=element('div','cr-usage-group');group.append(element('div','cr-usage-name',limit.name));
      limit.windows.forEach((window,index)=>{
        const row=element('div','cr-usage-window');const label=windowLabel(window,index);
        const remaining=Math.min(100,Math.max(0,100-window.usedPercent));
        const title=element('div','cr-usage-title');title.append(element('span','',label),element('strong','',percent(remaining)+' remaining'));
        const meter=element('div','cr-usage-meter');meter.setAttribute('role','meter');meter.setAttribute('aria-label',limit.name+' · '+label+' remaining');
        for(const [key,value] of Object.entries({'aria-valuenow':String(remaining),'aria-valuemin':'0','aria-valuemax':'100'}))meter.setAttribute(key,value);
        meter.dataset.level=remaining<=5?'high':remaining<=20?'medium':'low';const fill=element('span');fill.style.width=remaining+'%';meter.append(fill);
        row.append(title,meter);
        if(window.resetsAt){
          const reset=new Date(window.resetsAt*1000);
          if(Number.isFinite(reset.getTime()))row.append(element('div','cr-usage-reset','Resets: '+reset.toLocaleString('en-GB',{weekday:'short',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})));
        }
        group.append(row);
      });content.append(group);
    }
    const checked=new Date(usage.checkedAt);
    content.append(element('div','cr-usage-footnote','Account-wide'+(Number.isFinite(checked.getTime())?' · Updated '+checked.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}):'')));
  }
  private close(focus=false){this.generation++;this.panel.hidden=true;this.trigger.setAttribute('aria-expanded','false');if(focus)this.trigger.focus();}
  destroy(){this.disposed=true;this.close();this.panel.remove();this.root.ownerDocument.removeEventListener('pointerdown',this.outside);this.root.ownerDocument.removeEventListener('focusin',this.outside);this.root.ownerDocument.removeEventListener('keydown',this.key);}
}
