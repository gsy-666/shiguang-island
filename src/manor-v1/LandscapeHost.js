// Keep the game's native viewport landscape when a mobile browser refuses
// orientation locking. A transformed same-origin iframe also transforms native
// pointer coordinates, so cards, capture and movement retain their own rules.
export function mountLandscapeHost(){
 if(window.top!==window||!(matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0))return false;
 const frame=document.createElement('iframe');frame.id='landscape-content';frame.title='拾光岛横屏游戏';frame.allow='fullscreen; autoplay';frame.style.cssText='position:fixed;border:0;top:0;transform-origin:0 0;background:#000';
 const url=new URL(location.href);url.searchParams.set('landscape-content','1');frame.src=url.href;
 document.body.replaceChildren(frame);
 let rotated=false,size=null,timers=[],requesting=false,fullscreen='not-requested',lock='not-requested',lockError=null,fullscreenError=null;
 const error=e=>({name:e?.name||'Error',message:String(e?.message||e).slice(0,500)});
 const bounded=(promise,ms)=>{let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new DOMException('浏览器方向请求未完成','TimeoutError')),ms)})]).finally(()=>clearTimeout(timer))};
 const notify=()=>{try{frame.contentWindow.dispatchEvent(new Event('landscapehostchange'))}catch{}};
 const layout=()=>{
  if(document.hidden)return;
  const visual=window.visualViewport,scale=visual?.scale||1;
  const w=Math.max(1,Math.floor(Math.min(innerWidth,scale===1?(visual?.width||innerWidth):innerWidth))),h=Math.max(1,Math.floor(Math.min(innerHeight,scale===1?(visual?.height||innerHeight):innerHeight)));
  rotated=h>w;size={physicalWidth:w,physicalHeight:h,width:Math.max(w,h),height:Math.min(w,h)};
  frame.style.width=size.width+'px';frame.style.height=size.height+'px';frame.style.left=(rotated?w:0)+'px';frame.style.transform=rotated?'rotate(90deg)':'none';notify();
 };
 const settle=()=>{timers.forEach(clearTimeout);layout();timers=[120,450,1000].map(ms=>setTimeout(layout,ms))};
 const diagnostics=()=>({forcedLandscape:true,rotated,size,fullscreen,fullscreenElement:!!document.fullscreenElement,fullscreenError,lock,lockError,screenOrientation:{type:screen.orientation?.type,angle:screen.orientation?.angle}});
 const request=async()=>{
  if(requesting)return diagnostics();requesting=true;lockError=fullscreenError=null;
  try{
   // Some mobile embedders expose lock() but always reject it. Probe before
   // entering their fullscreen compositor; the landscape iframe stays usable.
   if(!document.fullscreenElement){
    if(!screen.orientation?.lock){lock='unsupported';fullscreen='avoided';return diagnostics()}
    try{await bounded(screen.orientation.lock('landscape'),2000);lock='locked'}catch(e){lockError=error(e);if(e.name==='NotSupportedError'||e.name==='TimeoutError'){lock='unsupported';fullscreen='avoided';return diagnostics()}}
   }
   if(!document.fullscreenElement){if(!document.documentElement.requestFullscreen)throw new DOMException('浏览器未提供全屏接口','NotSupportedError');fullscreen='requesting';await bounded(document.documentElement.requestFullscreen(),5000)}fullscreen='entered';
   if(screen.orientation?.lock){lock='requesting';try{await bounded(screen.orientation.lock('landscape'),2000);lock='locked';lockError=null}catch(e){lock='rejected';lockError=error(e);if(e.name==='NotSupportedError'){await document.exitFullscreen();fullscreen='avoided'}}}else lock='unsupported';
  }catch(e){fullscreen='rejected';fullscreenError=error(e)}finally{requesting=false;settle()}
  return diagnostics();
 };
 const exit=async()=>{try{if(lock==='locked')screen.orientation?.unlock?.();if(document.fullscreenElement)await document.exitFullscreen()}catch(e){fullscreenError=error(e)}lock='released';settle()};
 window.__manorLandscapeHost={request,exit,diagnostics};
 for(const key of ['__manor','__manorLoad'])Object.defineProperty(window,key,{configurable:true,get:()=>frame.contentWindow?.[key]});
 for(const type of ['resize','orientationchange','pageshow'])window.addEventListener(type,settle);
 for(const type of ['fullscreenchange','visibilitychange'])document.addEventListener(type,settle);
 window.visualViewport?.addEventListener('resize',settle);screen.orientation?.addEventListener?.('change',settle);frame.addEventListener('load',settle);settle();
 return true;
}
