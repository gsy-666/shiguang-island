import * as E from '../engine/index.js';
import {sunDirectionFromTime} from '../sky/Sky.js';
import {sampleTime} from './IslandTime.js';

export const SUNRISE_SECONDS=25;
export const SUNRISE_REDUCED_SECONDS=8;
export const SUNRISE_CODA_SECONDS=7;
export const SUNRISE_CODA_REDUCED_SECONDS=3;
export const SUNRISE_START_HOUR=4.8;
export const SUNRISE_END_HOUR=6.4;
const UP=new E.Vector3(0,1,0);
const ENTER_SECONDS=.65,EXIT_OUT_SECONDS=.3,EXIT_IN_SECONDS=.35;
const smooth=t=>t*t*(3-2*t);
const clamp01=t=>Math.max(0,Math.min(1,t));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon='<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" aria-hidden="true"><path d="M12 28a12 12 0 0 1 24 0M24 5v5M7 12l4 4M41 12l-4 4M3 27h5m32 0h5M5 33h38M12 39h24"/><circle class="sunrise-orbit" cx="24" cy="24" r="22"/></svg>';

/** A sea-only camera shot. The player capsule never moves off its safe ground. */
export function sunriseView(app){
 const direction=sunDirectionFromTime(6.05).applyAxisAngle(UP,E.MathUtils.degToRad(app.settings.sunAzimuth||0));
 // East-facing rays from the beach hit the eastern headland. These offshore
 // positions are beyond it; check the actual height field before using a shot.
 const positions=[[10,320],[10,390],[-80,400],[80,450]];
 const safe=positions.find(([x,z])=>{
  if(app.terrainData.heightAt(x,z)>-2)return false;
  for(const hour of[5.5,5.8,6.1,6.4]){
   const d=sunDirectionFromTime(hour).applyAxisAngle(UP,E.MathUtils.degToRad(app.settings.sunAzimuth||0));
   for(let r=8;r<=1000;r+=8)if(app.terrainData.heightAt(x+d.x*r,z+d.z*r)>3.8-.002*r)return false;
  }
  return true;
 });
 if(!safe)return null;
 const position=new E.Vector3(safe[0],3.8,safe[1]);
 direction.y=.035;direction.normalize();
 return{position,target:position.clone().addScaledVector(direction,600)};
}

export class SunriseExperience{
 constructor(game){
  this.game=game;this.active=false;this.completed=false;this.elapsed=0;this.copyIndex=-1;this.resetClock();
  this.curtain=document.createElement('div');this.curtain.id='sunrise-curtain';this.curtain.hidden=true;this.curtain.setAttribute('aria-hidden','true');game.root.append(this.curtain);
  document.addEventListener?.('visibilitychange',()=>this.resetClock());
 }
 resetClock(){this.clock=performance.now()}
 get savedHour(){return this.active&&!this.completed?this.saved.hour:null}
 open(){
  const g=this.game,a=g.app;
  if(this.active||!g.birthdayCompleted||!['play','memories','epilogue'].includes(g.owner)||g.orientationSuspended||document.hidden||g.cruise?.active||g.action||g.night.fireworksActive||g.night.transition||g.cinematic?.active)return false;
  const view=sunriseView(a);
  if(!view){g.toast('海面暂时还没有合适的视野。先散步一会儿，再回来看看。');return false}
  g.welcome?.dismiss();g.walkbook?.dismiss();g.journey?.dismiss();g.memorial?.close();g.journeyCamera?.abandon('sunrise');
  const camera=a.camera,v=camera.view;
  this.saved={hour:a.settings.timeOfDay,timeSpeed:a.settings.timeSpeed,position:a.player.position.clone(),playerYaw:a.player.yaw,heading:g.heading,yaw:g.yaw,pitch:g.pitch,distance:g.distance,cameraPos:g.cameraPos?.clone()||null,cameraPosition:camera.position.clone(),cameraQuaternion:camera.quaternion.clone(),cameraView:v?.enabled?{...v}:null};
  this.view=view;this.active=true;this.completed=false;this.saveFailed=false;this.closing=false;this.restored=false;this.entryElapsed=0;this.elapsed=0;this.copyIndex=-1;this.reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;this.duration=this.reduced?SUNRISE_REDUCED_SECONDS:SUNRISE_SECONDS;this.codaElapsed=0;this.codaDuration=this.reduced?SUNRISE_CODA_REDUCED_SECONDS:SUNRISE_CODA_SECONDS;
  this.curtain.hidden=false;this.curtain.style.opacity='1';
  g.actualSpeed=0;g.starView=false;g.fireworkView=false;
  g.night.setTime(SUNRISE_START_HOUR,{immediate:true});
  const recipient=String(g.config?.recipient||'XXX').trim(),sender=String(g.config?.sender||'关山月').trim();
  g.panel(`<div class="sunrise-heading">${icon}<small>给${esc(recipient)} / 生日之后</small><h2>陪你等一场日出</h2></div><div class="sunrise-copy" role="status" aria-live="polite"><p id="sunrise-line"></p><p id="sunrise-note"></p></div><div class="sunrise-coda" id="sunrise-coda" role="status" aria-live="polite" hidden><p id="sunrise-coda-title">${esc(recipient)}，生日快乐</p><p id="sunrise-coda-signature">——${esc(sender)}</p></div><div class="sunrise-actions"><button data-action="sunrise-close" id="sunrise-close">先回小岛 <kbd>Esc</kbd></button><button data-action="sunrise-pause" aria-label="暂停等待日出">停一会儿 <kbd>P</kbd></button><button data-action="sunrise-retry-save" id="sunrise-retry-save" hidden style="display:none">重试保存这次日出</button></div><small class="sunrise-footnote" id="sunrise-footnote" role="status" aria-live="polite">${this.duration===SUNRISE_REDUCED_SECONDS?'约 8 秒':'约半分钟'} · 可以随时离开，改天再看。</small>`,'sunrise');
  const panel=g.root.querySelector('#panel');panel.classList.add('sunrise-panel');panel.classList.remove('sunrise-coda-active');panel.querySelector('#sunrise-coda').hidden=true;g.root.classList.add('manor-sunrise');
  this.paint();this.camera();this.resetClock();g.events?.push({type:'sunrise-open',t:performance.now()});return true;
 }
 update(dt,paused=false){
  if(!this.active)return;
  const now=performance.now();let seconds=Math.max(0,(now-this.clock)/1000);this.clock=now;
  const g=this.game;
  if(paused||g.owner!=='sunrise'||g.orientationSuspended||document.hidden)return;
  g.resetInput();g.actualSpeed=0;
  if(this.closing){
   this.exitElapsed+=seconds;
   if(this.exitElapsed<EXIT_OUT_SECONDS){this.curtain.style.opacity=String(this.exitOpacity+(1-this.exitOpacity)*smooth(this.exitElapsed/EXIT_OUT_SECONDS));return}
   if(!this.restored)this.restore();
   const t=Math.min(1,(this.exitElapsed-EXIT_OUT_SECONDS)/EXIT_IN_SECONDS);this.curtain.style.opacity=String(1-smooth(t));
   if(t===1)this.finishClose();return;
  }
  if(this.entryElapsed<ENTER_SECONDS){
   const used=Math.min(seconds,ENTER_SECONDS-this.entryElapsed);this.entryElapsed+=used;seconds-=used;
   this.curtain.style.opacity=String(1-smooth(this.entryElapsed/ENTER_SECONDS));
   if(this.entryElapsed>=ENTER_SECONDS)this.curtain.hidden=true;
  }
  if(this.completed){this.updateCoda(seconds);return}
  this.elapsed=Math.min(this.duration,this.elapsed+seconds);
  g.app.settings.timeOfDay=sampleTime(SUNRISE_START_HOUR,SUNRISE_END_HOUR,this.elapsed,this.duration);
  if(this.elapsed>=this.duration){
   this.completed=true;g.app.settings.timeOfDay=SUNRISE_END_HOUR;g.story.sunriseSeen=true;this.saveFailed=g.save()!==true;g.events?.push({type:'sunrise-complete',saved:!this.saveFailed,t:now});
   const panel=g.root.querySelector('#panel');panel.classList.add('sunrise-coda-active');panel.querySelector('#sunrise-coda').hidden=false;
   g.events?.push({type:'sunrise-coda',t:now});
  }
  this.paint();
  // Start the closing words on the frame that actually reveals them. A slow
  // sunrise frame must not consume the coda before it has appeared.
  if(this.completed)this.updateCoda(0);
 }
 updateCoda(seconds){
  // The same foreground clock drives the words and the return. CSS animations
  // would continue while the pause panel owns input or the window is hidden.
  if(!this.saveFailed)this.codaElapsed=Math.min(this.codaDuration,this.codaElapsed+seconds);
  const p=this.game.root.querySelector('#panel');
  const fadeOut=this.reduced||this.saveFailed?1:1-smooth(clamp01((this.codaElapsed-5.5)/1.5));
  const title=this.reduced||this.saveFailed?1:smooth(clamp01(this.codaElapsed/.9))*fadeOut;
  const signature=this.reduced||this.saveFailed?1:smooth(clamp01((this.codaElapsed-1.8)/.9))*fadeOut;
  p.querySelector('#sunrise-coda-title').style.opacity=String(title);
  p.querySelector('#sunrise-coda-signature').style.opacity=String(signature);
  if(!this.saveFailed&&this.codaElapsed>=this.codaDuration)this.close();
 }
 paint(){
  const progress=this.elapsed/this.duration,index=this.completed?3:progress<.30?0:progress<.65?1:2;
  const p=this.game.root.querySelector('#panel');
  p.style.setProperty('--sunrise-progress',String(progress));
  const retry=p.querySelector('#sunrise-retry-save');retry.hidden=!this.saveFailed;retry.style.display=this.saveFailed?'':'none';
  if(this.completed)p.querySelector('#sunrise-footnote').textContent=this.saveFailed?'这次日出还没有存入浏览器，暂时只留在当前页面。可以重试保存。':'晨光会留在岛上。稍后回到散步，也可以随时按 Esc。';
  if(index===this.copyIndex)return;this.copyIndex=index;
  const copy=[
   ['在这里看一会儿海。','等天慢慢亮起来。'],
   ['看，海面亮了。','太阳就要出来了。'],
   ['新的一天开始了。','希望你今天也能遇见一点好事。'],
   ['XXX，早安。','希望你今天也能遇见一点好事。'],
  ][index];
  p.querySelector('#sunrise-line').textContent=copy[0];p.querySelector('#sunrise-note').textContent=copy[1];
  if(this.completed)p.querySelector('#sunrise-close').innerHTML='带着晨光继续散步 <kbd>Esc</kbd>';
 }
 camera(){
  if(!this.active)return false;
  if(this.restored)return true;
  if(this.game.owner!=='sunrise'||this.game.orientationSuspended||document.hidden)return true;
  const g=this.game,c=g.app.camera;c.clearViewOffset();c.position.copy(this.view.position);c.lookAt(this.view.target);g.cameraPos=c.position.clone();return true;
 }
 close({immediate=false}={}){
  if(!this.active||this.closing)return false;
  this.closing=true;this.exitElapsed=0;this.exitOpacity=this.curtain.hidden?0:E.MathUtils.clamp(Number(this.curtain.style.opacity)||0,0,1);this.curtain.hidden=false;this.curtain.style.opacity=String(this.exitOpacity);this.resetClock();
  if(immediate){this.restore();this.finishClose()}return true;
 }
 restore(){
  const g=this.game,a=g.app,s=this.saved;
  this.restored=true;
  if(!this.completed){g.night.setTime(s.hour,{immediate:true});a.settings.timeSpeed=s.timeSpeed}
  else{a.settings.timeOfDay=SUNRISE_END_HOUR;a.settings.timeSpeed=0;g.night.resetClock()}
  // Restore the exact safe gameplay frame, including any prior camera offset.
  a.player.position.copy(s.position);a.player.yaw=s.playerYaw;a.player.velocity?.set(0,0,0);a.player.query?.setPoint(a.player.slot,s.position.x,s.position.z);
  g.heading=s.heading;g.yaw=s.yaw;g.pitch=s.pitch;g.distance=s.distance;g.cameraPos=s.cameraPos?.clone()||null;
  a.camera.position.copy(s.cameraPosition);a.camera.quaternion.copy(s.cameraQuaternion);
  if(s.cameraView){const v=s.cameraView;a.camera.setViewOffset(v.fullWidth,v.fullHeight,v.offsetX,v.offsetY,v.width,v.height)}else a.camera.clearViewOffset();
  g.root.querySelector('#panel').hidden=true;
 }
 finishClose(){
  const g=this.game,a=g.app;this.active=false;this.closing=false;
  const p=g.root.querySelector('#panel');p.hidden=true;p.classList.remove('sunrise-panel','sunrise-coda-active');p.style.removeProperty('--sunrise-progress');g.root.classList.remove('manor-sunrise');this.curtain.hidden=true;
  if(g.owner==='pause'&&g.pauseReturnOwner==='sunrise'){g.root.querySelector('#paused').hidden=true;g.pauseReturnOwner=null;g.music?.setGamePaused(!!g.orientationSuspended||document.hidden)}
  g.owner='play';g.resetInput();g.walkbook?.resetClock();g.journeyCamera?.resetClock();this.resetClock();a.engine.domElement.focus({preventScroll:true});
  g.events?.push({type:'sunrise-close',completed:this.completed,t:performance.now()});this.saved=null;return true;
 }
 action(action){
  if(action==='sunrise-open'){this.open();return true}
  if(!action.startsWith('sunrise-'))return false;
  if(!this.active||this.closing||this.game.owner!=='sunrise')return true;
  if(action==='sunrise-close')this.close();else if(action==='sunrise-pause')this.game.pause();else if(action==='sunrise-retry-save'&&this.completed&&this.saveFailed){this.saveFailed=this.game.save()!==true;this.paint();if(!this.saveFailed){this.codaElapsed=0;this.updateCoda(0);this.resetClock();this.game.root.querySelector('#sunrise-close').focus({preventScroll:true})}}return true;
 }
 diagnostics(){return{active:this.active,completed:this.completed,saveFailed:!!this.saveFailed,closing:!!this.closing,elapsed:this.elapsed,duration:this.duration,codaElapsed:this.codaElapsed,codaDuration:this.codaDuration,seen:!!this.game.story.sunriseSeen,camera:this.view?.position.toArray()||null}}
}
