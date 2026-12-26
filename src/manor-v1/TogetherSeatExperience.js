import * as E from '../engine/index.js';

const FADE=.3,SIT=.9;
const smooth=t=>t*t*(3-2*t);
const icon='<svg viewBox="0 0 48 40" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><path d="M3 25V12h16v13M1 23v9h20v-9M4 32v5m14-5v5M29 25V12h16v13M27 23v9h20v-9M30 32v5m14-5v5M7 7q5-5 10 0m14 0q5-5 10 0"/></svg>';

/** A local seated pose. Saves always use the standing position, never a chair. */
export class TogetherSeatExperience{
 constructor(game){this.game=game;this.active=false;this.blend=0;this.resetClock();this.curtain=document.createElement('div');this.curtain.id='together-curtain';this.curtain.hidden=true;this.curtain.setAttribute('aria-hidden','true');game.root.append(this.curtain);document.addEventListener?.('visibilitychange',()=>this.resetClock())}
 resetClock(){this.clock=performance.now()}
 safeSavePosition(){return this.active?this.saved.position:null}
 open(){
  const g=this.game,a=g.app,s=g.manor.togetherSetting;
  if(this.active||!s||g.owner!=='play'||g.orientationSuspended||document.hidden||g.cruise?.active||g.action||g.night.fireworksActive||g.night.transition||g.cinematic?.active)return false;
  if(Math.hypot(a.player.position.x-s.interaction.x,a.player.position.z-s.interaction.z)>1.7||Math.abs(a.player.position.y-s.ground.floor)>.45)return false;
  const c=a.camera,v=c.view;
  this.saved={position:a.player.position.clone(),playerYaw:a.player.yaw,heading:g.heading,yaw:g.yaw,pitch:g.pitch,distance:g.distance,cameraPos:g.cameraPos?.clone()||null,cameraPosition:c.position.clone(),cameraQuaternion:c.quaternion.clone(),cameraView:v?.enabled?{...v}:null};
  g.welcome?.dismiss();g.walkbook?.dismiss();g.journey?.dismiss();g.journeyCamera?.abandon('together');
  this.setting=s;this.active=true;this.closing=false;this.restored=false;this.elapsed=0;this.blend=0;this.settled=false;this.saveFailed=false;
  a.player.position.copy(s.approach);a.player.velocity?.set(0,0,0);g.heading=s.heading;g.actualSpeed=0;g.starView=false;g.fireworkView=false;
  this.curtain.hidden=false;this.curtain.style.opacity='1';
  g.panel(`<div class="together-heading">${icon}<small>给XXX / 海边留的两个位置</small><h2>一起坐一会儿</h2></div><p class="together-line">海边留了两个位置，想坐多久都可以。</p><p class="together-note">两杯饮料，一阵海风。今天可以什么都不赶。</p><small class="seated-look-hint">坐稳后拖动画面看四周 · 滚轮拉近 / 拉远</small><div class="together-actions"><button data-action="together-close">起身，继续散步 <kbd>Esc</kbd></button><button data-action="together-pause">停一会儿 <kbd>P</kbd></button><button data-action="together-save" id="together-save" hidden>重试保存</button></div><small id="together-status" role="status" aria-live="polite">慢慢坐下，让海风陪你。</small>`,'together');
  g.root.querySelector('#panel').classList.add('together-panel');g.root.classList.add('manor-together');this.camera();this.resetClock();g.events?.push({type:'together-open',t:performance.now()});return true;
 }
 update(dt,paused=false){
  if(!this.active)return;const now=performance.now(),seconds=Math.max(0,(now-this.clock)/1000);this.clock=now;
  const g=this.game;if(paused||g.owner!=='together'||g.orientationSuspended||document.hidden)return;
  g.actualSpeed=0;
  if(this.closing){this.exitElapsed+=seconds;if(this.exitElapsed<FADE){this.curtain.style.opacity=String(this.exitOpacity+(1-this.exitOpacity)*smooth(this.exitElapsed/FADE));return}if(!this.restored)this.restore();const t=Math.min(1,(this.exitElapsed-FADE)/FADE);this.curtain.style.opacity=String(1-smooth(t));if(t===1)this.finishClose();return}
  this.elapsed+=seconds;this.curtain.style.opacity=String(1-smooth(Math.min(1,this.elapsed/FADE)));if(this.elapsed>=FADE)this.curtain.hidden=true;
  this.blend=smooth(E.MathUtils.clamp((this.elapsed-FADE)/SIT,0,1));
  g.app.player.position.copy(this.setting.approach).lerp(this.setting.seatPosition,this.blend);g.heading=this.setting.heading;
  if(this.blend===1&&!this.settled){this.settled=true;g.story.togetherSeatSeen=true;this.saveFailed=g.save()!==true;this.paint();g.events?.push({type:'together-seated',saved:!this.saveFailed,t:now})}
 }
 paint(){const p=this.game.root.querySelector('#panel');p.querySelector('#together-save').hidden=!this.saveFailed;p.querySelector('#together-status').textContent=this.saveFailed?'这次停留还没有存入浏览器，可以重试保存。':'海风一直在。以后也可以沿着手记里的「两个人的海」回来。'}
 camera(dt=1/60){if(!this.active)return false;if(this.restored||this.game.owner!=='together'||this.game.orientationSuspended||document.hidden)return true;const g=this.game;if(this.settled&&g.seatedLook?.camera(dt))return true;const c=g.app.camera,s=this.setting;c.clearViewOffset();c.position.copy(s.cameraPosition);this.lookTarget??=new E.Vector3();this.lookTarget.copy(s.lookAt);if(c.aspect<1.35){const center=s.seatPosition.clone().add(s.companionPosition).multiplyScalar(.5);this.lookTarget.x=c.position.x+(center.x-c.position.x)*(this.lookTarget.z-c.position.z)/(center.z-c.position.z)}c.lookAt(this.lookTarget);g.cameraPos=c.position.clone();return true}
 close({immediate=false}={}){if(!this.active||this.closing)return false;this.closing=true;this.exitElapsed=0;this.exitOpacity=this.curtain.hidden?0:E.MathUtils.clamp(Number(this.curtain.style.opacity)||0,0,1);this.curtain.hidden=false;this.curtain.style.opacity=String(this.exitOpacity);this.resetClock();if(immediate){this.restore();this.finishClose()}return true}
 restore(){const g=this.game,a=g.app,s=this.saved;this.restored=true;this.blend=0;a.player.position.copy(s.position);a.player.yaw=s.playerYaw;a.player.velocity?.set(0,0,0);a.player.query?.setPoint(a.player.slot,s.position.x,s.position.z);g.heading=s.heading;g.yaw=s.yaw;g.pitch=s.pitch;g.distance=s.distance;g.cameraPos=s.cameraPos?.clone()||null;a.camera.position.copy(s.cameraPosition);a.camera.quaternion.copy(s.cameraQuaternion);if(s.cameraView){const v=s.cameraView;a.camera.setViewOffset(v.fullWidth,v.fullHeight,v.offsetX,v.offsetY,v.width,v.height)}else a.camera.clearViewOffset();g.root.querySelector('#panel').hidden=true}
 finishClose(){const g=this.game;this.active=false;this.closing=false;this.blend=0;this.curtain.hidden=true;const p=g.root.querySelector('#panel');p.hidden=true;p.classList.remove('together-panel');g.root.classList.remove('manor-together');if(g.owner==='pause'&&g.pauseReturnOwner==='together'){g.root.querySelector('#paused').hidden=true;g.pauseReturnOwner=null;g.music?.setGamePaused(!!g.orientationSuspended||document.hidden)}g.owner='play';g.resetInput();g.walkbook?.resetClock();g.journeyCamera?.resetClock();this.resetClock();g.app.engine.domElement.focus({preventScroll:true});g.events?.push({type:'together-close',t:performance.now()});this.saved=null}
 action(action){if(!action.startsWith('together-'))return false;if(!this.active||this.closing||this.game.owner!=='together'||this.game.orientationSuspended||document.hidden)return true;if(action==='together-close')this.close();else if(action==='together-pause')this.game.pause();else if(action==='together-save'&&this.settled&&this.saveFailed){this.saveFailed=this.game.save()!==true;this.paint()}return true}
 diagnostics(){return{active:this.active,blend:this.blend,settled:!!this.settled,closing:!!this.closing,saveFailed:!!this.saveFailed,seen:!!this.game.story.togetherSeatSeen}}
}
