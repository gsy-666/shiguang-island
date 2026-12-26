import './cinematic.css';
import {cinematicProgress,CinematicTriggers} from './CinematicTriggers.js';
import {CinematicWait,cinematicMediaState} from './CinematicWait.js';

const CHAPTERS=Object.freeze({
 invitation:{file:'invitation-remake-v2.mp4',title:'序 · 致XXX',hint:'海风已经准备好 · Esc 可随时进入小岛'},
 arrival:{file:'arrival-remake-v2.mp4',title:'01 · 海风把今天留下',hint:'WASD 行走 · 拖动视角 · 靠近时按 E'},
 night:{file:'night-remake-v2.mp4',title:'02 · 把夜晚点亮',hint:'沿别墅步道，去泳池海景露台看星空'},
 voyage:{file:'voyage-remake-v2.mp4',title:'03 · 岸上的灯会等你',hint:'已在甲板上 · 掌舵后 WASD 驾驶 · C 下潜 / 空格上浮 · R 返岸'},
 epilogue:{file:'epilogue-remake-v2.mp4',title:'尾声 · 留一束光',hint:'短片之后，继续读关山月留给你的话'},
});
export const CINEMATIC_OUT_SECONDS=.65;

// Prepare only the upcoming film after the island is ready. Retain the same
// media element/source at trigger time so even a partial buffer can be reused.
export class CinematicGuide{
 constructor(game){
  const progress=cinematicProgress(game.saved?.raw?.cinematics,matchMedia('(prefers-reduced-motion: reduce)').matches,game.birthdayCompleted);
  this.game=game;this.mediaAvailable=game.config?.cinematics?.enabled!==false;this.enabled=this.mediaAvailable&&progress.auto;this.seen=new Set(progress.seen);this.triggers=new CinematicTriggers();this.active=false;this.serial=0;this.events=[];this.afterReturn=null;this.wait=new CinematicWait();this.timer=null;this.watchdogVersion=0;this.playVersion=0;
  const overlay=document.createElement('section');overlay.id='island-cinematic';overlay.hidden=true;overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-labelledby','cg-title');
  overlay.innerHTML='<video playsinline preload="none" aria-label="手绘风格章节短片"></video><div class="cg-top"><span id="cg-title"></span><div><button id="cg-pause" type="button">暂停 · P</button><button id="cg-skip" type="button">跳过 · Esc</button></div></div><div class="cg-status" role="status" aria-live="polite"></div><div class="cg-bottom"><p class="cg-hint"></p><a class="cg-credit" href="'+import.meta.env.BASE_URL+'manor-v1/cinematics/music-credits-v2.html" target="_blank" rel="noopener">配乐 Moonlight · Scott Buckley</a></div>';
  game.root.append(overlay);this.overlay=overlay;this.video=overlay.querySelector('video');this.status=overlay.querySelector('.cg-status');
  overlay.querySelector('#cg-skip').onclick=()=>this.finish('skip');overlay.querySelector('#cg-pause').onclick=()=>this.paused?this.resume():this.pause();
  this.keydown=e=>{if(!this.active||game.orientationSuspended||document.hidden)return;if(e.code==='Tab'){e.stopImmediatePropagation();const buttons=[...overlay.querySelectorAll('button,a[href]')],first=buttons[0],last=buttons.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}return}if(['Escape','KeyP','Space'].includes(e.code)){e.preventDefault();e.stopImmediatePropagation();if(e.repeat)return;if(e.code==='Escape')this.finish('skip');else this.paused?this.resume():this.pause()}else if(!overlay.contains(e.target)){e.preventDefault();e.stopImmediatePropagation()}};
  this.hide=()=>{if(document.hidden)this.pause('background')};this.blur=()=>this.pause('blur');window.addEventListener('keydown',this.keydown,true);document.addEventListener('visibilitychange',this.hide);window.addEventListener('blur',this.blur);
 }
 log(type,extra={}){this.events.push({type,chapter:this.chapter,at:performance.now(),...extra});if(this.events.length>30)this.events.shift()}
 progress(){return{version:1,auto:this.enabled,seen:[...this.seen]}}
 prepareUpcoming(){
  const g=this.game;
  if(!this.mediaAvailable||this.active||g.ready!==true||document.hidden||g.orientationSuspended||globalThis.navigator?.connection?.saveData||window.__manorLoad&&!window.__manorLoad.sceneReady)return;
  const needs=key=>!this.seen.has(key);
  const voyageSoon=g.owner==='sea'||g.cruise?.aboard||g.cruise?.transfer;
  const key=g.owner==='start'&&g.welcome?.dedicated&&needs('invitation')?'invitation':
   voyageSoon&&g.night?.isNight&&needs('voyage')?'voyage':
   !g.birthdayCompleted&&needs('arrival')?'arrival':
   needs('night')&&(g.birthdayCompleted||this.seen.has('arrival'))?'night':
   g.story?.fireworksSeen&&needs('epilogue')?'epilogue':null;
  if(!key||this.preparedKey===key)return;
  this.preparedKey=key;this.video.preload='auto';
  this.video.src=import.meta.env.BASE_URL+'manor-v1/cinematics/'+CHAPTERS[key].file;
  this.log('prepare',{chapter:key});
 }
 updateAutomatic(dt){
  this.prepareUpcoming();
  const g=this.game,ready=g.ready!==false&&g.owner==='play'&&!this.active&&!g.orientationSuspended&&!document.hidden&&!g.night?.transition&&!g.night?.fireworksActive&&!g.action&&!g.cruise?.transfer&&!g.journeyCamera?.kind;
  if(ready&&this.afterReturn){const next=this.afterReturn;this.afterReturn=null;if(next==='sky'&&g.night?.isNight)g.openSky();else if(next==='epilogue')g.epilogue?.open({skipFilm:true});else if(next==='invitation')g.voice?.play('arrival');this.triggers.reset();return}
  if(!this.mediaAvailable)return;
  const key=this.triggers.update(dt,{ready,position:g.app.player.position,local:g.manor.local(g.app.player.position),night:!!g.night?.isNight,birthdayCompleted:g.birthdayCompleted,aboard:!!g.cruise?.aboard,docked:g.cruise?.state==='docked',returned:!!g.cruise?.returned,seen:this.seen});
  if(key){this.log('automatic-location',{chapter:key});this.play(key)}
 }
 play(key,{replay=false,returnToPause=false,after=null,presentationOnly=false,onReturn=null}={}){
  if(!this.mediaAvailable)return false;
  const chapter=CHAPTERS[key],g=this.game;
  const presentation=presentationOnly===true;
  if(!chapter||this.active||(presentation?(key!=='invitation'||!['start','pause'].includes(g.owner)):g.owner!=='play')||g.orientationSuspended||document.hidden||(!presentation&&!replay&&this.seen.has(key)))return false;
  // Reviewing the letter is a presentation, not a new journey entrance. Keep
  // the caller's paused/start state without consuming a chapter or saving it.
  this.presentationReturn=presentation?{owner:g.owner,musicGamePaused:!!g.music.gamePaused,afterReturn:this.afterReturn,onReturn:typeof onReturn==='function'?onReturn:null}:null;
  if(!presentation)this.seen.add(key);
  this.active=true;this.paused=false;this.phase='film';this.pendingEnd=false;this.outElapsed=0;this.clock=performance.now();this.returnToPause=!presentation&&returnToPause;this.chapter=key;this.after=!presentation&&['sky','epilogue','invitation'].includes(after)?after:null;this.afterReturn=null;if(!presentation)this.triggers.reset();this.clearWatchdog();this.hasPlayed=false;const serial=++this.serial;
  // Record skips and failures too: a bad connection must not retrigger every
  // time the visitor crosses the zone. Explicit replay remains available.
  if(!presentation)g.save?.();
  if(!presentation)g.voice?.stop();g.owner='cinematic';g.resetInput();g.actualSpeed=0;if(!presentation){g.journeyCamera?.abandon('cinematic');g.journey?.dismiss()}g.root.classList.add('manor-cinematic');g.music.setGamePaused(true);
  this.inertBefore=[...g.root.children].filter(e=>e!==this.overlay).map(e=>[e,e.inert]);for(const[e]of this.inertBefore)e.inert=true;
  this.overlay.querySelector('#cg-title').textContent=chapter.title;this.overlay.querySelector('.cg-hint').textContent=presentationOnly?'重看开篇 · Esc 返回原来的页面':chapter.hint;this.overlay.hidden=false;this.overlay.style.opacity='1';this.status.textContent='短片正在准备，随时可以跳过';this.overlay.querySelector('#cg-pause').textContent='暂停 · P';this.overlay.querySelector('#cg-skip').textContent=presentationOnly?'返回 · Esc':'跳过 · Esc';this.overlay.querySelector('#cg-skip').focus({preventScroll:true});
  const valid=()=>this.active&&serial===this.serial,v=this.video;v.volume=g.music.volume;v.muted=g.music.muted||g.music.paused||!!g.app.audio?.muted;
  v.onended=()=>{if(valid()){if(this.paused)this.pendingEnd=true;else this.finish('ended')}};v.onerror=()=>{if(valid())this.finish('media-error',v.error?.code||0)};
  v.onplaying=()=>{if(!valid()||this.phase!=='film')return;if(this.paused||g.orientationSuspended||document.hidden){v.pause();return}this.hasPlayed=true;this.clearWatchdog();this.status.textContent='';this.log('playing')};
  v.onwaiting=()=>{if(valid()&&!this.paused){this.log('waiting',{mediaTime:v.currentTime,readyState:v.readyState});this.watchdog()}};
  // Network inactivity can occur while buffered frames keep playing.
  v.onstalled=()=>{if(valid()&&!this.paused){this.log('network-stalled',{mediaTime:v.currentTime,readyState:v.readyState});if(v.readyState<3)this.watchdog()}};
  const prepared=this.preparedKey===key&&!v.error;
  v.poster=import.meta.env.BASE_URL+'manor-v1/cinematics/posters/'+key+'-poster-v1.jpg';
  v.preload='auto';if(!prepared)v.src=import.meta.env.BASE_URL+'manor-v1/cinematics/'+chapter.file;
  this.preparedKey=key;this.log('start',{prepared,bufferedSeconds:cinematicMediaState(v).bufferedEnd});this.watchdog();this.startVideo(serial);return true;
 }
 startVideo(serial=this.serial){
  const version=++this.playVersion,failed=()=>{if(this.active&&serial===this.serial&&version===this.playVersion&&!this.paused&&this.phase==='film')this.finish('play-rejected')};
  try{this.video.play()?.catch(failed)}catch{failed()}
 }
 clearWatchdog(preserve=false){clearTimeout(this.timer);this.timer=null;++this.watchdogVersion;if(!preserve)this.wait.reset()}
 waitStatus(){
  const state=this.wait.snapshot(performance.now());if(!state.active)return;
  this.status.textContent=state.kind==='startup'?(state.slow?'加载比平时慢一些，可以继续等，或点右上角跳过':'短片正在准备，随时可以跳过'):(state.slow?'画面仍在缓冲，可以继续等，或点右上角跳过':'画面正在缓冲，随时可以跳过');
 }
 watchdog(){
  if(!this.active||this.paused||this.phase!=='film')return;
  if(!this.wait.active){this.wait.start(this.hasPlayed?'stall':'startup',cinematicMediaState(this.video),performance.now());this.log('wait-start',{kind:this.wait.kind})}
  this.waitStatus();if(this.timer!==null)return;
  const serial=this.serial,version=++this.watchdogVersion;
  this.timer=setTimeout(()=>{
   // A canceled callback may already be queued. It cannot clear a newer timer,
   // consume a resumed wait budget, or finish the next chapter.
   if(serial!==this.serial||version!==this.watchdogVersion||!this.active||this.paused||this.phase!=='film')return;
   this.timer=null;const state=this.wait.observe(cinematicMediaState(this.video),performance.now());
   if(state.mediaAdvanced)this.hasPlayed=true;
   if(state.recovered){this.clearWatchdog();this.status.textContent='';return}
   if(state.expired){this.log('wait-timeout',{kind:state.kind,limit:state.limit,elapsedMs:state.elapsedMs,idleMs:state.idleMs,readyState:this.video.readyState});this.finish('load-timeout');return}
   this.watchdog();
  },500);
 }
 pause(reason='user'){
  if(!this.active||this.paused)return;this.paused=true;++this.playVersion;this.clock=performance.now();this.video.pause();this.wait.pause(this.clock);this.clearWatchdog(true);this.game.resetInput();this.game.night?.resetClock();this.status.textContent=reason==='user'?'短片已暂停':'已安全暂停，点击继续播放';this.overlay.querySelector('#cg-pause').textContent='继续 · P';this.log('pause',{reason});
 }
 resume(){
  if(!this.active||!this.paused||this.game.orientationSuspended||document.hidden)return;
  this.paused=false;this.clock=performance.now();this.wait.resume(this.clock);this.game.resetInput();this.game.night?.resetClock();this.game.app.audio?.resume()?.catch?.(()=>{});this.status.textContent='';this.overlay.querySelector('#cg-pause').textContent='暂停 · P';this.log('resume');if(this.phase==='out')return;if(this.pendingEnd||this.video.ended){this.pendingEnd=false;this.finish('ended');return}this.watchdog();this.startVideo();
 }
 setSuspended(blocked){if(blocked)this.pause('orientation')}
 update(dt){if(!this.active)return;const now=performance.now(),elapsed=Math.max(0,(now-this.clock)/1000);this.clock=now;this.game.resetInput();this.game.actualSpeed=0;this.video.volume=this.game.music.volume;this.video.muted=this.game.music.muted||this.game.music.paused||!!this.game.app.audio?.muted;if(this.chapter==='night'&&!this.paused)this.game.night?.update(dt,false);else this.game.night?.resetClock();this.game.ritual?.resetClock();this.game.journeyCamera?.resetClock();this.game.lastFrame=now;if(this.phase==='out'&&!this.paused){this.outElapsed=Math.min(CINEMATIC_OUT_SECONDS,this.outElapsed+elapsed);const t=this.outElapsed/CINEMATIC_OUT_SECONDS;this.overlay.style.opacity=String(1-t*t*(3-2*t));if(t===1)this.finish('ended',undefined,true)}}
 finish(reason,code,immediate=false){
  if(this.active&&reason==='ended'&&!immediate&&!this.returnToPause&&!this.presentationReturn&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&!document.hidden&&!this.game.orientationSuspended){if(this.phase==='out')return;this.phase='out';this.outElapsed=0;this.clock=performance.now();this.clearWatchdog();this.video.pause();this.status.textContent='沿着海风，回到小岛';this.overlay.querySelector('#cg-skip').textContent='进入小岛 · Esc';this.log('handoff-start');return}
  if(!this.active)return;this.log('finish',{reason,...(code===undefined?{}:{code})});this.active=false;++this.serial;this.clearWatchdog();this.video.onended=this.video.onerror=this.video.onplaying=this.video.onwaiting=this.video.onstalled=null;this.video.pause();this.video.removeAttribute('src');this.video.removeAttribute('poster');this.video.preload='none';this.preparedKey=null;this.video.load();this.overlay.hidden=true;
  for(const[e,inert]of this.inertBefore||[])if(e.isConnected)e.inert=inert;this.inertBefore=[];
  const g=this.game,presentation=this.presentationReturn;this.presentationReturn=null;this.phase='idle';this.pendingEnd=false;this.overlay.style.opacity='1';g.root.classList.remove('manor-cinematic');g.owner=presentation?presentation.owner:'play';g.resetInput();g.night?.resetClock();g.ritual?.resetClock();g.journeyCamera?.resetClock();g.lastFrame=performance.now();g.walkbook?.resetClock();g.music.setGamePaused(!!g.orientationSuspended||document.hidden||!!presentation?.musicGamePaused);
  if(presentation){
   // Never route a review through pause(), which would overwrite the original
   // pauseReturnOwner. Restore any previously deferred continuation untouched;
   // the review itself does not schedule a voice, chapter handoff or panel.
   this.afterReturn=presentation.afterReturn;this.after=null;g.refreshHud();
   if(!['ended','skip','dispose'].includes(reason))g.toast('开篇短片暂时没有播放，可以再试一次。');
   presentation.onReturn?.(reason);return;
  }
  this.afterReturn=reason!=='dispose'&&!this.returnToPause?this.after:null;this.after=null;this.triggers.reset();
  if(document.hidden||this.returnToPause||this.paused&&!['skip','dispose'].includes(reason))g.pause();else if(!g.orientationSuspended)g.app.engine.domElement.focus({preventScroll:true});
  g.refreshHud();if(['ended','skip'].includes(reason)&&!this.returnToPause)g.walkbook?.handoff(this.chapter);if(!['ended','skip','dispose'].includes(reason))g.toast('短片暂时没有播放，继续在小岛散步。');
 }
 diagnostics(){return{enabled:this.enabled,active:this.active,chapter:this.chapter||null,prepared:this.preparedKey||null,bufferedSeconds:cinematicMediaState(this.video).bufferedEnd,phase:this.phase||'idle',outElapsed:this.outElapsed||0,paused:this.active&&this.paused,time:this.active?this.video.currentTime:0,muted:this.video.muted,volume:this.video.volume,seen:[...this.seen],waiting:this.wait.snapshot(performance.now()),events:this.events.slice(-15)}}
 dispose(){this.finish('dispose');this.video.pause();this.video.removeAttribute('src');this.video.removeAttribute('poster');this.video.preload='none';this.preparedKey=null;this.video.load();window.removeEventListener('keydown',this.keydown,true);document.removeEventListener('visibilitychange',this.hide);window.removeEventListener('blur',this.blur);this.overlay.remove()}
}
