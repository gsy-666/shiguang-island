/** Phone chrome reuses the live HUD buttons, including their handlers and state. */
export class MobileInterface {
 constructor(game) {
  this.game=game;this.root=game.root;this.header=this.root.querySelector('.header-actions');
  this.document=this.root.ownerDocument;this.window=this.document.defaultView||globalThis.window;
  this.pointer=this.window?.matchMedia?.('(pointer: coarse)');this.enabled=false;this.open=false;this.disposed=false;
  this.owner=game.owner;this.slots=new Map();this.listeners=[];
  this.look=this.root.querySelector('#touch-look');this.lookLabel=this.look?.textContent;
  this.toggle=this.document.createElement('button');this.toggle.id='mobile-menu-toggle';this.toggle.type='button';
  this.toggle.setAttribute('aria-controls','mobile-action-menu');this.toggle.setAttribute('aria-expanded','false');
  this.toggle.setAttribute('aria-label','打开小岛菜单');this.toggle.hidden=true;
  this.toggle.innerHTML='<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" aria-hidden="true"><path d="M5 8h18M5 14h13M5 20h18"/><circle cx="22" cy="14" r="1"/></svg><span>菜单</span>';
  this.menu=this.document.createElement('div');this.menu.id='mobile-action-menu';this.menu.hidden=true;
  this.menu.setAttribute('role','group');this.menu.setAttribute('aria-label','小岛菜单');
  this.listen(this.toggle,'click',()=>this.setOpen(!this.open));
  this.listen(this.menu,'click',event=>{
   const button=event.target.closest?.('button');
   if(button&&this.menu.contains(button)&&!button.disabled)this.clear();
  });
  this.listen(this.document,'pointerdown',event=>{
   if(this.open&&!this.menu.contains(event.target)&&!this.toggle.contains(event.target))this.clear();
  },true);
  this.listen(this.window,'keydown',event=>{
   if(!this.open||event.key!=='Escape')return;
   event.preventDefault();event.stopImmediatePropagation();this.clear();this.toggle.focus({preventScroll:true});
  },true);
  this.listen(this.window,'blur',()=>this.clear());
  this.listen(this.window,'orientationchange',()=>this.clear());
  this.listen(this.document,'visibilitychange',()=>{if(this.document.hidden)this.clear()});
  const changed=()=>this.sync();
  if(this.pointer?.addEventListener)this.listen(this.pointer,'change',changed);
  else if(this.pointer?.addListener){this.pointer.addListener(changed);this.listeners.push(()=>this.pointer.removeListener(changed))}
  const Observer=this.window?.MutationObserver;
  if(Observer){this.observer=new Observer(()=>{if(this.enabled)this.collect()});this.observer.observe(this.header,{childList:true})}
  this.sync();
 }
 listen(target,name,handler,options) {
  target?.addEventListener?.(name,handler,options);
  this.listeners.push(()=>target?.removeEventListener?.(name,handler,options));
 }
 collect() {
  // Comments retain each button's desktop position; late HUD modules work too.
  for(const button of [...this.header.children]){
   if(button.tagName!=='BUTTON'||button.id==='pause'||button===this.toggle)continue;
   this.slots.get(button)?.remove();
   const slot=this.document.createComment('mobile action: '+button.id);
   button.before(slot);this.slots.set(button,slot);this.menu.append(button);
  }
 }
 restore() {
  for(const [button,slot] of this.slots){
   if(slot.parentNode&&button.parentNode===this.menu)slot.replaceWith(button);
   else slot.remove();
  }
  this.slots.clear();
 }
 setOpen(value) {
  const allowed=this.enabled&&this.game.owner==='play'&&!this.game.orientationSuspended&&!this.game.cinematic?.active&&!this.document.hidden;
  const open=!!value&&allowed;
  if(open===this.open)return;
  // Release a thumb held on the joystick before covering its controls.
  // resetInput may call clear(); set the open state after that callback returns.
  if(open)this.game.resetInput?.();
  this.open=open;this.menu.hidden=!open;
  this.toggle.setAttribute('aria-expanded',String(open));
  this.toggle.setAttribute('aria-label',open?'收起小岛菜单':'打开小岛菜单');
  this.root.classList.toggle('manor-mobile-menu-open',open);
 }
 sync() {
  if(this.disposed)return;
  const enabled=!!this.pointer?.matches||Number(this.window?.navigator?.maxTouchPoints||0)>0;
  if(enabled!==this.enabled){
   this.clear();this.enabled=enabled;this.root.classList.toggle('manor-mobile',enabled);
   if(enabled){
    if(this.look)this.look.textContent='拖动\n看四周';
    const pause=this.header.querySelector('#pause');
    if(pause)pause.before(this.toggle);else this.header.append(this.toggle);
    this.header.append(this.menu);this.toggle.hidden=false;this.collect();
   }else{this.restore();this.toggle.remove();this.menu.remove();if(this.look)this.look.textContent=this.lookLabel}
  }
  if(!enabled)return;
  this.collect();
  const blocked=this.game.owner!=='play'||this.game.orientationSuspended||this.game.cinematic?.active||this.document.hidden;
  if(this.owner!==this.game.owner||blocked)this.clear();
  this.owner=this.game.owner;this.toggle.disabled=!!blocked;
  this.root.classList.toggle('manor-mobile-at-sea',!!this.game.cruise?.aboard&&this.game.owner==='play');
 }
 clear() { this.setOpen(false) }
 dispose() {
  this.clear();this.disposed=true;this.observer?.disconnect();this.restore();
  this.toggle.remove();this.menu.remove();for(const remove of this.listeners)remove();
  if(this.look)this.look.textContent=this.lookLabel;
  this.root.classList.remove('manor-mobile','manor-mobile-menu-open','manor-mobile-at-sea');
 }
}
