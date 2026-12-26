import * as E from '../engine/index.js';
import {NIGHT_HOUR} from './IslandTime.js';
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// Existing cake meshes; no new GLB, microphone, private text export or automatic fireworks.
export class BirthdayRitual {
 constructor(game){this.game=game;this.active=false;this.mask=0;this.elapsed=0;this.phase='idle';this.nightTransition=null;this.flames=game.manor.cake.children.filter(c=>c.name.startsWith('flame-'));this.base=this.flames.map(f=>({scale:f.scale.clone(),rotation:f.rotation.z}));}
 open(){
  const g=this.game;this.active=true;this.phase='lighting';this.elapsed=0;this.saveFailed=false;this.savedView=g.app.camera.view?{...g.app.camera.view}:null;
  this.mask=g.birthdayCompleted?0:(Number.isInteger(g.story.ritualCandleMask)?g.story.ritualCandleMask&7:0);this.prepareNight();this.draw();g.journeyCamera?.begin('cake');
 }
 prepareNight(duration=12){
  const g=this.game,night=g.night;if(g.birthdayCompleted||!night||night.isNight)return false;
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches===true;
  if(night.transition){
   // Only this birthday's fade can be shortened. Manual waits retain ownership.
   if(night.transition!==this.nightTransition)return false;
   if(reduced)return this.settleNight();
   const t=this.nightTransition;
   if(t.duration-t.elapsed>duration){t.from=g.app.settings.timeOfDay;t.elapsed=0;t.duration=duration;night.resetClock()}
   return true;
  }
  if(!night.setTime(NIGHT_HOUR,{duration,immediate:reduced}))return false;
  this.nightTransition=night.transition;return true;
 }
 settleNight(){
  const g=this.game,night=g.night;if(g.birthdayCompleted||!night)return false;
  if(night.isNight){this.nightTransition=null;return true}
  if(!night.transition||night.transition!==this.nightTransition)return false;
  night.cancelTime();const settled=night.setTime(NIGHT_HOUR,{immediate:true});this.nightTransition=null;return settled;
 }
 draw(){
  const g=this.game,lit=this.mask===7;g.panel(`<small>生日餐桌 · 01 / 点亮这一刻</small><h2>${lit?'停一会儿，许个愿':'亲手点亮三支蜡烛'}</h2><p>${lit?'不用说出来。按住下方按钮，让烛光慢慢熄灭。':'每亮起一支，把这一小会儿留给今天。'}</p><div class="ritual-candles">${['左边','中间','右边'].map((name,i)=>`<button data-action="ritual-light" data-id="${i}" aria-pressed="${!!(this.mask&(1<<i))}" ${this.mask&(1<<i)?'disabled':''}><i class="tiny-candle ${this.mask&(1<<i)?'lit':''}" aria-hidden="true"></i><span>${name}${this.mask&(1<<i)?'已点亮':'点亮'}</span></button>`).join('')}</div><button id="hold-wish" class="ritual-hold" ${lit?'':'disabled'}><span>按住 2 秒，吹灭蜡烛</span><i aria-hidden="true"></i></button><div class="ritual-actions"><button data-action="celebrate" ${lit?'':'disabled'}>轻点确认许愿</button><button data-action="wish-edit">留一句愿望（可不写）</button>${g.birthdayCompleted?`<button data-action="memory-card">${g.memorial.progress.cardClaimed?'回看收藏卡':'拆开生日礼物'}</button>`:''}<button data-action="close">先离开</button></div><p class="ritual-note" role="status">愿望只留在本地，不需要麦克风。</p>`,'cake');
  g.root.querySelector('#panel').classList.add('ritual-panel');
  const button=g.root.querySelector('#hold-wish');
  button.onpointerdown=e=>{if(this.pointerId!=null||button.disabled||g.orientationSuspended)return;e.preventDefault();this.pointerId=e.pointerId;button.setPointerCapture(e.pointerId);g.holdingWish=true;g.holdWish=0;this.holdClock=performance.now();button.setAttribute('aria-label','正在许愿，松开可取消')};
  button.onpointerup=button.onpointercancel=button.onlostpointercapture=e=>{if(e.pointerId===this.pointerId)this.releaseHold()};
  button.onblur=()=>this.releaseHold();
  button.onkeydown=e=>{if(['Space','Enter'].includes(e.code)&&!e.repeat&&!button.disabled){e.preventDefault();g.holdingWish=true;g.holdWish=0;this.holdClock=performance.now()}};
  button.onkeyup=e=>{if(['Space','Enter'].includes(e.code)){e.preventDefault();this.releaseHold()}};
 }
 light(index){
  const g=this.game;if(g.owner!=='cake'||!this.active||!Number.isInteger(index)||index<0||index>2||this.mask&(1<<index))return;
  const old=this.mask;this.mask|=1<<index;
  if(!g.birthdayCompleted){g.story.ritualCandleMask=this.mask;if(!g.save()){this.mask=old;g.story.ritualCandleMask=old;return}}
  g.feedback?.play('light');g.events.push({type:'candle-lit',index,t:performance.now()});this.draw();
 }
 releaseHold(){
  const g=this.game,button=g.root.querySelector('#hold-wish'),id=this.pointerId;this.pointerId=null;g.holdingWish=false;g.holdWish=0;
  if(button){button.style.setProperty('--wish-progress','0%');button.removeAttribute('aria-label');try{if(id!=null&&button.hasPointerCapture(id))button.releasePointerCapture(id)}catch{}}
 }
 celebrate(){
  const g=this.game;if(g.owner!=='cake'||this.mask!==7||!this.active)return;
  this.releaseHold();this.prepareNight?.(4.5);this.phase='celebrating';this.elapsed=0;this.saveFailed=false;
  g.panel(`<small>生日餐桌 · 02 / 留住这一刻</small><h2>愿望已被好好收下</h2><p>${escape(g.config.wish)}</p><p class="ritual-note">烛光慢慢熄了。等这一刻安静落下，再去看海。</p><button data-action="skip-birthday">收好这一刻，继续散步</button>`,'ceremony');g.root.querySelector('#panel').classList.add('ritual-panel');g.ceremonyAt=performance.now();this.clock=g.ceremonyAt;g.feedback?.play('settle');g.events.push({type:'ceremony-start',t:g.ceremonyAt});
 }
 update(dt){
  const g=this.game,now=performance.now();
  if(this.active&&g.owner==='cake'&&g.holdingWish){g.holdWish+=Math.max(0,(now-this.holdClock)/1000);this.holdClock=now;g.root.querySelector('#hold-wish')?.style.setProperty('--wish-progress',`${Math.min(100,g.holdWish/2*100)}%`);if(g.holdWish>=2)this.celebrate()}
  if(this.active&&this.phase==='celebrating'&&g.owner==='ceremony'){this.elapsed+=Math.max(0,(now-this.clock)/1000);if(this.elapsed>=5.5&&!this.saveFailed)g.finishCeremony()}
  this.clock=Math.max(this.clock??now,now);
  const mask=this.active?this.mask:Number.isInteger(g.story.ritualCandleMask)?g.story.ritualCandleMask&7:7;
  const fade=this.active&&this.phase==='celebrating'?Math.max(0,1-this.elapsed/.8):this.active&&g.holdingWish?1-Math.min(.86,g.holdWish/2*.86):1;
  this.flames.forEach((f,i)=>{f.visible=!!(mask&(1<<i))&&fade>.01&&(!g.birthdayCompleted||this.active);const base=this.base[i];f.scale.copy(base.scale);if(this.active){f.scale.y*=fade*(1+Math.sin(g.elapsed*15+i*2)*.045);f.scale.x*=Math.max(.3,fade);f.rotation.z=base.rotation+(g.holdingWish?Math.sin(g.elapsed*24)*.12:Math.sin(g.elapsed*9+i)*.025)}else f.rotation.z=base.rotation});
 }
 camera(dt){const g=this.game,target=g.manor.cake.position.clone().add(new E.Vector3(0,.25,0)),wanted=target.clone().add(new E.Vector3(.85,.47,-1.35)),width=g.root.querySelector('#panel').getBoundingClientRect().width;g.journeyCamera.focus(wanted,target,{x:width/2/innerWidth,y:0,w:1,h:1})}
 close(preserveCamera=false){this.releaseHold();if(!preserveCamera)this.game.journeyCamera?.leave();this.active=false;this.phase='idle';this.flames.forEach((f,i)=>{f.scale.copy(this.base[i].scale);f.rotation.z=this.base[i].rotation})}
 diagnostics(){return{active:this.active,phase:this.phase,candles:this.mask,holding:!!this.game.holdingWish,holdSeconds:this.game.holdWish||0,elapsed:this.elapsed,saveFailed:!!this.saveFailed}}
 resetClock(){this.clock=performance.now()}
}
