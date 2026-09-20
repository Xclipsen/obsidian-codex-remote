// Obsidian can keep its drawer at full height until the iOS keyboard animation
// finishes. Size only this view as soon as the native keyboard event arrives.
export function fitMobileViewport(root:HTMLElement):()=>void {
  const doc=root.ownerDocument,win=doc.defaultView;
  if(!win||!doc.body.classList.contains('is-mobile'))return()=>{};
  let keyboard:number|null=null,frame=0,disposed=false;
  const probe=doc.createElement('div');
  probe.className='cr-viewport-probe';probe.setAttribute('aria-hidden','true');root.append(probe);
  const cssKeyboard=()=>Math.max(0,parseFloat(win.getComputedStyle(doc.documentElement).getPropertyValue('--keyboard-height'))||0);
  const update=()=>{
    if(disposed||!root.isConnected)return;
    const viewport=win.visualViewport;
    const layoutHeight=probe.getBoundingClientRect().height;
    // The host's --keyboard-height uses the same 100vh coordinate system.
    // min() avoids subtracting the keyboard twice when visualViewport shrinks.
    const drawer=root.closest('.workspace-drawer');
    const footer=drawer&&root.parentElement?Math.max(0,drawer.getBoundingClientRect().bottom-root.parentElement.getBoundingClientRect().bottom):0;
    const bottom=Math.min(layoutHeight-(keyboard??cssKeyboard()),viewport?viewport.offsetTop+viewport.height:layoutHeight)-footer;
    const height=Math.max(0,Math.floor(bottom-root.getBoundingClientRect().top));
    const value=height+'px';
    if(root.style.maxHeight!==value)root.style.maxHeight=value;
    root.classList.toggle('cr-keyboard-open',(keyboard??cssKeyboard())>0||layoutHeight-bottom>120);
  };
  const schedule=()=>{if(!frame&&!disposed)frame=win.requestAnimationFrame(()=>{frame=0;update();});};
  const willShow=(event:Event)=>{
    const native=event as Event&{keyboardHeight?:number;detail?:{keyboardHeight?:number}};
    const height=native.keyboardHeight??native.detail?.keyboardHeight;
    keyboard=typeof height==='number'&&Number.isFinite(height)?Math.max(0,height):null;
    update();schedule();
  };
  const willHide=()=>{keyboard=0;update();schedule();};
  const didChange=()=>{keyboard=null;schedule();};
  win.addEventListener('keyboardWillShow',willShow);
  win.addEventListener('keyboardWillHide',willHide);
  win.addEventListener('keyboardDidShow',didChange);
  win.addEventListener('keyboardDidHide',didChange);
  win.addEventListener('resize',schedule);
  win.visualViewport?.addEventListener('resize',schedule);
  win.visualViewport?.addEventListener('scroll',schedule);
  const resize=new ResizeObserver(schedule);resize.observe(root);
  if(root.parentElement)resize.observe(root.parentElement);
  const nativeStyle=new MutationObserver(schedule);
  nativeStyle.observe(doc.documentElement,{attributes:true,attributeFilter:['style']});
  update();
  return()=>{
    disposed=true;win.cancelAnimationFrame(frame);resize.disconnect();nativeStyle.disconnect();
    win.removeEventListener('keyboardWillShow',willShow);win.removeEventListener('keyboardWillHide',willHide);
    win.removeEventListener('keyboardDidShow',didChange);win.removeEventListener('keyboardDidHide',didChange);
    win.removeEventListener('resize',schedule);
    win.visualViewport?.removeEventListener('resize',schedule);win.visualViewport?.removeEventListener('scroll',schedule);
    probe.remove();root.style.removeProperty('max-height');root.classList.remove('cr-keyboard-open');
  };
}
