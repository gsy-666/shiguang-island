import * as E from '../engine/index.js';
import {ConstellationGlow,constellationDrawing,constellationStarIcon} from './ConstellationGlow.js';
import {ConstellationSound} from './ConstellationSound.js';

export const SUN_STARS=Object.freeze(Array.from({length:6},(_,i)=>{const a=-Math.PI/2+i*Math.PI/3;return Object.freeze({id:String(i),x:50+25*Math.cos(a),y:50+25*Math.sin(a)})}));
const FADE_SECONDS=.32;
const smooth=t=>t*t*(3-2*t);
const starIcon=constellationStarIcon;

/** The sea camera moves; the recipient's player capsule stays on its safe floor. */
export function constellationView(app){
 const position=[[10,320],[10,390],[-80,400],[80,450]].find(([x,z])=>{
  if(app.terrainData.heightAt(x,z)>-2)return false;
  for(let d=8;d<=800;d+=8)if(app.terrainData.heightAt(x,z+d)>3.8+d*.42)return false;
  return true;
 });
 if(!position)return null;
 return{position:new E.Vector3(position[0],3.8,position[1]),target:new E.Vector3(position[0],3.8+240,position[1]+600)};
}

const drawing=()=>constellationDrawing(SUN_STARS);

export class SunConstellation{
 constructor(game){
  this.game=game;this.active=false;this.completed=false;this.selected=new Set();this.sound=new ConstellationSound(game);this.resetClock();
  this.curtain=document.createElement('div');this.curtain.id='constellation-curtain';this.curtain.hidden=true;this.curtain.setAttribute('aria-hidden','true');game.root.append(this.curtain);
  this.visibility=()=>this.resetClock();document.addEventListener?.('visibilitychange',this.visibility);
 }
 resetClock(){this.clock=performance.now();if(this.active&&(document.hidden||this.game.orientationSuspended||this.game.owner==='pause'))this.suspend()}
 suspend(){this.sound.stop();this.glow?.setPaused(true)}
 open(){
  const g=this.game,a=g.app;
  if(this.active||!['play','sky','memories','epilogue'].includes(g.owner)||g.orientationSuspended||document.hidden||g.cruise?.active||g.action||g.night.fireworksActive||g.night.transition||g.cinematic?.active||g.sunrise?.active)return false;
  if(!g.night.isNight){g.toast('小太阳星座在夜里等你。先按 T 选「星夜」，再来点亮它。');return false}
  const view=constellationView(a);if(!view){g.toast('这里暂时看不到完整的星空。先回岛上散步，再来看看。');return false}
  const camera=a.camera,v=camera.view;
  this.saved={position:a.player.position.clone(),playerYaw:a.player.yaw,heading:g.heading,yaw:g.yaw,pitch:g.pitch,distance:g.distance,cameraPos:g.cameraPos?.clone()||null,cameraPosition:camera.position.clone(),cameraQuaternion:camera.quaternion.clone(),cameraView:v?.enabled?{...v}:null,timeSpeed:a.settings.timeSpeed};
  g.welcome?.dismiss();g.walkbook?.dismiss();g.journey?.dismiss();g.memorial?.close();g.journeyCamera?.abandon('constellation');
  this.view=view;this.active=true;this.completed=false;this.selected.clear();this.saveFailed=false;this.closing=false;this.restored=false;this.entryElapsed=0;this.exitElapsed=0;
  this.curtain.hidden=false;this.curtain.style.opacity='1';a.settings.timeSpeed=0;g.actualSpeed=0;g.starView=false;g.fireworkView=false;
  g.panel(`<div class="sun-constellation-heading"><small>给XXX / 一片属于你的星光</small><h2>把星光连成小太阳</h2><p>点击微亮的星，也可以用 Tab 和回车。</p></div><div class="sun-constellation-stage" role="group" aria-label="点亮六颗星，连成小太阳">${drawing()}${SUN_STARS.map((p,i)=>`<button class="sun-star" data-action="constellation-star" data-id="${p.id}" id="sun-star-${i}" style="--star-x:${p.x}%;--star-y:${p.y}%" aria-label="第 ${i+1} 颗星，尚未点亮" aria-pressed="false">${starIcon}</button>`).join('')}</div><div class="sun-constellation-ending"><div role="status" aria-live="polite" aria-atomic="true"><p id="sun-constellation-line">这里的星光，在等你。</p><p id="sun-constellation-status"></p></div><div class="sun-constellation-actions"><button data-action="constellation-close" id="sun-constellation-close">回到小岛 <kbd>Esc</kbd></button><button data-action="constellation-pause">停一会儿 <kbd>P</kbd></button><button data-action="constellation-replay" id="sun-constellation-replay" hidden>再连一次</button><button data-action="constellation-save" id="sun-constellation-save" hidden>重试保存星座</button></div><small id="sun-constellation-note">没有倒计时，慢慢来就好。</small></div>`,'constellation');
  g.root.querySelector('#panel').classList.add('sun-constellation-panel');g.root.classList.add('manor-constellation');
  const motion=document.createElement('button');motion.id='sun-constellation-motion';motion.setAttribute('data-action','constellation-motion');g.root.querySelector('.sun-constellation-actions').append(motion);
  this.glow=new ConstellationGlow(g.root.querySelector('#panel'),SUN_STARS);if(this.motionPreference!==undefined)this.glow.reducedMotion=this.motionPreference;this.paint();this.camera();this.resetClock();g.events?.push({type:'sun-constellation-open',t:performance.now()});return true;
 }
 canInteract(){const g=this.game;return this.active&&!this.closing&&g.owner==='constellation'&&!g.orientationSuspended&&!document.hidden&&!g.cinematic?.active}
 select(id){
  if(!this.canInteract()||this.completed||!SUN_STARS.some(p=>p.id===String(id))||this.selected.has(String(id)))return false;
  this.selected.add(String(id));
  if(this.selected.size===SUN_STARS.length){this.completed=true;this.game.story.sunConstellationSeen=true;this.saveFailed=this.game.save()!==true;this.game.events?.push({type:'sun-constellation-complete',saved:!this.saveFailed,t:performance.now()})}
  this.paint();this.glow.connect(id,this.selected);this.sound.play(this.selected.size,this.completed);const next=SUN_STARS.find(p=>!this.selected.has(p.id));this.game.root.querySelector(next?`#sun-star-${next.id}`:this.saveFailed?'#sun-constellation-save':'#sun-constellation-close')?.focus({preventScroll:true});return true;
 }
 paint(){
  const p=this.game.root.querySelector('#panel'),next=SUN_STARS.find(s=>!this.selected.has(s.id));
  p.classList.toggle('sun-constellation-complete',this.completed);
  p.classList.toggle('sun-constellation-reduced',this.glow.reducedMotion);
  const motion=p.querySelector('#sun-constellation-motion');motion.textContent=this.glow.reducedMotion?'动效 · 轻柔':'动效 · 流光';motion.setAttribute('aria-label',this.glow.reducedMotion?'切换为流光动效':'切换为轻柔动效');motion.setAttribute('aria-pressed',String(!this.glow.reducedMotion));
  for(const [i,s]of SUN_STARS.entries()){
   const selected=this.selected.has(s.id),b=p.querySelector(`#sun-star-${s.id}`);b.disabled=selected;b.classList.toggle('is-lit',selected);b.classList.toggle('is-next',next?.id===s.id);b.setAttribute('aria-pressed',String(selected));b.setAttribute('aria-label',`第 ${i+1} 颗星，${selected?'已经点亮':'尚未点亮'}`);
   p.querySelector(`#sun-link-${i}`).classList.toggle('is-connected',selected&&this.selected.has(SUN_STARS[(i+1)%SUN_STARS.length].id));
  }
  p.querySelector('#sun-constellation-line').textContent=this.completed?'小太阳，在这里亮起来了。':this.selected.size?'再拾起一点星光。':'这里的星光，在等你。';
  p.querySelector('#sun-constellation-status').textContent=this.completed?'XXX，愿你今晚睡个好觉。':`点亮 ${this.selected.size} / ${SUN_STARS.length} 颗星 · 想从哪一颗开始，都可以。`;
  const replay=p.querySelector('#sun-constellation-replay'),retry=p.querySelector('#sun-constellation-save');replay.hidden=!this.completed;retry.hidden=!this.saveFailed;
  p.querySelector('#sun-constellation-note').textContent=this.saveFailed?'这片星光还没有存入浏览器，可以重试保存。':this.completed?'这片星光留在「珍藏」。星夜里，随时可以回来。':'没有倒计时，慢慢来就好。';
 }
 update(dt,paused=false){
  if(!this.active)return;
  const now=performance.now(),seconds=Math.max(0,(now-this.clock)/1000);this.clock=now;
  const g=this.game;if(paused||g.owner!=='constellation'||g.orientationSuspended||document.hidden){this.suspend();return}
  g.resetInput();g.actualSpeed=0;
  if(this.closing){
   this.exitElapsed+=seconds;
   if(this.exitElapsed<FADE_SECONDS){this.curtain.style.opacity=String(this.exitOpacity+(1-this.exitOpacity)*smooth(this.exitElapsed/FADE_SECONDS));return}
   if(!this.restored)this.restore();
   const t=Math.min(1,(this.exitElapsed-FADE_SECONDS)/FADE_SECONDS);this.curtain.style.opacity=String(1-smooth(t));if(t===1)this.finishClose();return;
  }
  this.glow.setPaused(false);this.glow.update(seconds);if(g.app.audio?.muted||g.music?.muted||g.music?.paused||g.music?.gamePaused||!g.music?.volume)this.sound.stop();
  this.entryElapsed=Math.min(FADE_SECONDS,this.entryElapsed+seconds);this.curtain.style.opacity=String(1-smooth(this.entryElapsed/FADE_SECONDS));if(this.entryElapsed===FADE_SECONDS)this.curtain.hidden=true;
 }
 camera(){
  if(!this.active)return false;if(this.restored)return true;
  if(this.game.owner!=='constellation'||this.game.orientationSuspended||document.hidden)return true;
  const g=this.game,c=g.app.camera;c.clearViewOffset();c.position.copy(this.view.position);c.lookAt(this.view.target);g.cameraPos=c.position.clone();return true;
 }
 close({immediate=false}={}){
  if(!this.active||this.closing)return false;this.suspend();this.closing=true;this.exitElapsed=0;this.exitOpacity=this.curtain.hidden?0:E.MathUtils.clamp(Number(this.curtain.style.opacity)||0,0,1);this.curtain.hidden=false;this.curtain.style.opacity=String(this.exitOpacity);this.resetClock();if(immediate){this.restore();this.finishClose()}return true;
 }
 restore(){
  const g=this.game,a=g.app,s=this.saved;this.restored=true;a.settings.timeSpeed=s.timeSpeed;g.night.resetClock();
  a.player.position.copy(s.position);a.player.yaw=s.playerYaw;a.player.velocity?.set(0,0,0);a.player.query?.setPoint(a.player.slot,s.position.x,s.position.z);
  g.heading=s.heading;g.yaw=s.yaw;g.pitch=s.pitch;g.distance=s.distance;g.cameraPos=s.cameraPos?.clone()||null;a.camera.position.copy(s.cameraPosition);a.camera.quaternion.copy(s.cameraQuaternion);
  if(s.cameraView){const v=s.cameraView;a.camera.setViewOffset(v.fullWidth,v.fullHeight,v.offsetX,v.offsetY,v.width,v.height)}else a.camera.clearViewOffset();g.root.querySelector('#panel').hidden=true;
 }
 finishClose(){
  const g=this.game;this.sound.stop();this.glow?.dispose();this.glow=null;this.active=false;this.closing=false;this.curtain.hidden=true;const p=g.root.querySelector('#panel');p.hidden=true;p.classList.remove('sun-constellation-panel','sun-constellation-complete','sun-constellation-paused','sun-constellation-reduced');g.root.classList.remove('manor-constellation');
  if(g.owner==='pause'&&g.pauseReturnOwner==='constellation'){g.root.querySelector('#paused').hidden=true;g.pauseReturnOwner=null;g.music?.setGamePaused(!!g.orientationSuspended||document.hidden)}
  g.owner='play';g.resetInput();g.walkbook?.resetClock();g.journeyCamera?.resetClock();this.resetClock();g.app.engine.domElement.focus({preventScroll:true});g.events?.push({type:'sun-constellation-close',completed:this.completed,t:performance.now()});this.saved=null;
 }
 action(action,id){
  if(action==='constellation-open'){this.open();return true}if(!action.startsWith('constellation-'))return false;if(!this.canInteract())return true;
  if(action==='constellation-star')this.select(id);
  else if(action==='constellation-motion'){this.motionPreference=!this.glow.reducedMotion;this.glow.reducedMotion=this.motionPreference;this.glow.render();this.paint()}
  else if(action==='constellation-close')this.close();
  else if(action==='constellation-pause'){this.suspend();this.game.pause()}
  else if(action==='constellation-replay'&&this.completed){this.sound.stop();this.glow.reset();this.completed=false;this.selected.clear();this.paint();this.game.root.querySelector('#sun-star-0').focus({preventScroll:true})}
  else if(action==='constellation-save'&&this.saveFailed){this.saveFailed=this.game.save()!==true;this.paint();if(!this.saveFailed)this.game.root.querySelector('#sun-constellation-close').focus({preventScroll:true})}return true;
 }
 diagnostics(){return{active:this.active,completed:this.completed,selected:[...this.selected],saveFailed:!!this.saveFailed,closing:!!this.closing,seen:!!this.game.story.sunConstellationSeen,camera:this.view?.position.toArray()||null}}
 dispose(){if(this.active)this.close({immediate:true});this.sound.stop();document.removeEventListener?.('visibilitychange',this.visibility);this.curtain.remove?.()}
}
