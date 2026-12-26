// Each finger owns one control. A pause or dialog releases the whole touch
// session, while lifting the movement thumb must not interrupt looking around.
export function attachTouchControls(game){
 const root=game.root,stick=root.querySelector('#stick'),knob=stick.querySelector('i'),look=root.querySelector('#touch-look'),fast=root.querySelector('#fast');
 const controls=new Set(),claimed=new Map(),heldKeys=new Map(),pressedKeys=new Map(),listeners=[];
 let disposed=false;
 const available=()=>!disposed&&game.owner==='play'&&!game.orientationSuspended&&!game.cinematic?.active&&!game.mobileInterface?.open&&!globalThis.document?.hidden&&game.app.input.enabled!==false;
 const releaseCapture=(element,id)=>{try{if(element.hasPointerCapture(id))element.releasePointerCapture(id)}catch{}};
 const removeKeyOwner=(map,code,owner)=>{const set=map.get(code);if(set){set.delete(owner);if(!set.size)map.delete(code)}};
 const setFast=value=>{game.touchFast=value;fast.setAttribute('aria-pressed',String(value));fast.classList.toggle('on',value)};

 function pointerControl(element,{enabled=()=>true,start,move=()=>{},end=()=>{}}){
  let pointer=null;
  const control={element,enabled,
   release(){if(pointer===null)return;const id=pointer;pointer=null;claimed.delete(id);end();releaseCapture(element,id)},
   dispose(){control.release();controls.delete(control);for(const [name,handler]of Object.entries(handlers))if(element[name]===handler)element[name]=null},
  };
  const handlers={
   onpointerdown(e){
    if(!sync()||!enabled()||pointer!==null||claimed.has(e.pointerId)||e.pointerId==null||e.button!=null&&e.button!==0)return;
    e.preventDefault();pointer=e.pointerId;claimed.set(pointer,control);
    try{element.setPointerCapture(pointer)}catch{control.release();return}
    if(pointer!==null)start(e);
   },
   onpointermove(e){if(pointer!==e.pointerId)return;if(!sync()||!enabled()){control.release();return}move(e)},
   onpointerup(e){if(pointer===e.pointerId)control.release()},
   onpointercancel(e){if(pointer===e.pointerId)control.release()},
   onlostpointercapture(e){if(pointer===e.pointerId)control.release()},
  };
  for(const [name,handler]of Object.entries(handlers))element[name]=handler;
  controls.add(control);return control;
 }
 function clear(){
  for(const control of controls)control.release();
  heldKeys.clear();pressedKeys.clear();game.lookPoint=null;game.joy.x=game.joy.y=0;knob.style.transform='translate(0,0)';
  game.app.input.look.x=game.app.input.look.y=0;setFast(false);
 }
 function sync(){
  if(!available()){clear();return false}
  for(const control of controls)if(!control.enabled()){
   control.release();if(control.code)removeKeyOwner(pressedKeys,control.code,control);
  }
  return true;
 }
 const moveStick=e=>{
  const r=stick.getBoundingClientRect(),radius=Math.max(1,r.width*.36);
  game.joy.x=Math.max(-1,Math.min(1,(e.clientX-r.x-r.width/2)/radius));game.joy.y=Math.max(-1,Math.min(1,(r.y+r.height/2-e.clientY)/radius));
  knob.style.transform=`translate(${game.joy.x*25}px,${-game.joy.y*25}px)`;
 };
 pointerControl(stick,{start:moveStick,move:moveStick,end(){game.joy.x=game.joy.y=0;knob.style.transform='translate(0,0)'}});
 pointerControl(look,{
  start(e){game.lookPoint=[e.clientX,e.clientY]},
  move(e){const point=game.lookPoint;if(!point)return;game.app.input.look.x+=e.clientX-point[0];game.app.input.look.y+=e.clientY-point[1];game.lookPoint=[e.clientX,e.clientY]},
  end(){game.lookPoint=null},
 });

 // Native sea controls can combine held()/hit() with their keyboard adapter.
 // Keep this state separate: lifting a finger must never release a real key.
 function bindHold(element,code,{enabled=()=>true}={}){
  const control=pointerControl(element,{enabled,
   start(){
    if(!heldKeys.has(code)){heldKeys.set(code,new Set());pressedKeys.set(code,new Set([control]))}
    heldKeys.get(code).add(control);element.setAttribute('aria-pressed','true');
   },
   end(){removeKeyOwner(heldKeys,code,control);element.setAttribute('aria-pressed','false')},
  });
  control.code=code;element.setAttribute('aria-pressed','false');
  return()=>{control.dispose();removeKeyOwner(pressedKeys,code,control)};
 }
 const clicks=new Map([
  [fast,()=>{if(sync())setFast(!game.touchFast)}],
  [root.querySelector('#interact'),()=>{if(sync())game.interact()}],
  [root.querySelector('#stop-fireworks'),()=>{if(sync())game.stopFireworks()}],
 ]);
 for(const [element,handler]of clicks)element.onclick=handler;
 const listen=(target,name,handler)=>{target?.addEventListener?.(name,handler);listeners.push(()=>target?.removeEventListener?.(name,handler))};
 listen(globalThis.window,'blur',clear);
 listen(globalThis.window,'orientationchange',clear);
 listen(globalThis.window?.screen?.orientation,'change',clear);
 listen(globalThis.document,'visibilitychange',()=>{if(globalThis.document.hidden)clear()});
 for(const name of ['pointerup','pointercancel'])listen(globalThis.window,name,e=>claimed.get(e.pointerId)?.release());
 return{
  clear,sync,bindHold,
  held(code){return sync()&&heldKeys.has(code)},
  hit(code){return sync()&&pressedKeys.has(code)},
  endFrame(){pressedKeys.clear()},
  dispose(){clear();disposed=true;for(const control of [...controls])control.dispose();for(const [element,handler]of clicks)if(element.onclick===handler)element.onclick=null;for(const remove of listeners)remove()},
 };
}
