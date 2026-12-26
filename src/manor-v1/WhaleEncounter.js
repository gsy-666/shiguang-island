import {Vector3,Quaternion,Euler} from '../engine/index.js';
import {canSeaSimulate} from './SeaTripState.js';

const SURFACE_FRACTION=.25;
const DAYLIGHT_HOUR=15.5;
const wrapAngle=a=>Math.atan2(Math.sin(a),Math.cos(a));

// Use the retained whale's own arc-length route, rather than a second scripted animal.
// The berth is outside its whole loop, not just clear of the first surfacing point.
export function whaleMooring(brain,terrain,reef){
 if(!brain?.routeAt||!Number.isFinite(brain.length)||!terrain?.heightAt)return null;
 const startU=brain.length*SURFACE_FRACTION;
 const target=brain.routeAt(startU+14,new Vector3());
 const yaw=brain.routeYaw(startU+14),right=new Vector3(Math.cos(yaw),0,-Math.sin(yaw));
 for(const offset of [34,40,48,56])for(const side of [1,-1]){
  const point=target.clone().addScaledVector(right,offset*side);
  // Present the open bow towards the middle of the surfacing pass. Facing only
  // its first breath would put the later part behind the wheelhouse fittings.
  const passCenter=brain.routeAt(startU+70,new Vector3());
  const heading=Math.atan2(passCenter.x-point.x,passCenter.z-point.z);
  let clear=true,minDepth=Infinity,routeDistance=Infinity;
  // Cover a generously padded 6 x 12 m hull after rotating into the berth heading.
  const s=Math.sin(heading),c=Math.cos(heading);
  for(let x=-3;x<=3;x+=1)for(let z=-6;z<=6;z+=1){
   const wx=point.x+c*x+s*z,wz=point.z-s*x+c*z;
   const floor=Math.max(terrain.heightAt(wx,wz),reef?.floorHeightAt?.(wx,wz)??-Infinity);
   const depth=-floor;minDepth=Math.min(minDepth,depth);
   if(!Number.isFinite(depth)||depth<=3)clear=false;
  }
  if(!clear)continue;
  const sample=new Vector3();
  for(let u=0;u<brain.length;u+=1){brain.routeAt(u,sample);routeDistance=Math.min(routeDistance,Math.hypot(sample.x-point.x,sample.z-point.z))}
  // The whale is ~14.5 m long; reserve room for its body, the hull and a gap.
  if(routeDistance<27)continue;
  return{point,heading,startU,target,minDepth,routeDistance};
 }
 return null;
}

export function whaleDeckPoint(model){
 // This raised foredeck is part of the original hull and its walkable collider.
 // The helm's leaveHelm position is inside the cabin: a correctly aimed camera
 // there still looks through its walls, roof and hanging lifejackets.
 const deck=model?.colliders?.filter(c=>c.tag==='foredeck'&&c.walkable)
  .sort((a,b)=>Math.abs(a.center.z-2.85)-Math.abs(b.center.z-2.85))[0];
 return deck?deck.center.clone().setY(deck.center.y+deck.half.y):null;
}

function startNativeSurfacing(whale,plan,camera){
 const b=whale.brain;
 b.u=plan.startU;b.y=-5;b.vy=0;b.water=0;b.speed=1.5;
 b.pitch=0;b.roll=0;b.rollV=0;b.breachRoll=0;b.bob=0;b.yawRate=0;
 b.arch=0;b.headPitch=0;b.follow=.85;b.strokeAmp=.07;b.blow=0;b.flukeUp=0;
 b.slap=null;b.slapTimer=12;b.velocity.set(0,0,0);
 for(const fin of b.fin){fin.sweep=fin.lift=fin.twist=fin.vs=fin.vl=fin.vt=0}
 b.arc=0;b.hHead=-1;b.hCount=0;b._place(0);
 for(let i=60;i>=0;i--)b._record(-i*.4);
 b.lastWrap=true;b._startSequence();
 whale._blowAcc=0;whale._dropAcc=0;whale._slaps=b.slaps;
 whale.update(0,camera);
}

export class WhaleEncounter{
 constructor(game){
  this.game=game;this.app=game.app;this.phase='idle';this.epoch=0;
  this.plan=null;this.savedHour=null;this.savedSpeed=null;this.elapsed=0;this.sawBlow=false;this.sawFluke=false;
  this.error='';this.cancelPending=null;this.originalUpdate=null;
  this.tracking=false;this.trackingPitch=null;this.cameraBase=new Quaternion();this.cameraLook=new Quaternion();this.cameraEuler=new Euler(0,0,0,'YXZ');
 }
 get active(){return this.phase==='watching'||this.phase==='complete'}
 get loading(){return this.phase==='loading'}
 get isPreparing(){return this.loading}
 get state(){return this.phase}
 async prepare({timeoutMs=45000}={}){
  this.stop();const epoch=++this.epoch;this.phase='loading';this.error='';
  let timer;
  const cancelled=new Promise(resolve=>{this.cancelPending=()=>resolve('cancelled')});
  const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve('timeout'),timeoutMs)});
  const load=Promise.resolve().then(()=>epoch!==this.epoch?false:this.app.whale?.ready?true:this.app.whaleLoader?.request()).then(ok=>ok?'ready':'failed',()=> 'failed');
  const result=await Promise.race([load,cancelled,timeout]);clearTimeout(timer);
  if(epoch!==this.epoch)return null;
  this.cancelPending=null;
  if(result!=='ready'||!this.app.whale?.ready){
   this.phase='failed';this.error=result==='timeout'?'观鲸景物加载得有些慢，可以重试或先回岸边。':'观鲸景物暂时没有加载好，可以重试或先回岸边。';return null;
  }
  this.plan=whaleMooring(this.app.whale.brain,this.app.terrainData,this.app.reef);
  if(this.plan){this.plan.deckPoint=whaleDeckPoint(this.app.boatCtl?.model);if(!this.plan.deckPoint)this.plan=null}
  if(!this.plan){this.phase='failed';this.error='这次没有找到安全观鲸泊位，可以稍后再来。';return null}
  this.phase='ready';return this.plan;
 }
 // Call only at the opaque part of the sea transfer, after its token/owner check.
 onArrive(){
  if(this.phase!=='ready'||!this.plan||!this.app.whale?.ready)return false;
  const player=this.app.player;
  if(player.mode!=='deck'||!player.deckPos||!this.plan.deckPoint)return false;
  const previous=this.app.settings.timeOfDay,previousSpeed=this.app.settings.timeSpeed;
  if(!this.game.night?.setTime(DAYLIGHT_HOUR,{immediate:true}))return false;
  this.savedHour=previous;this.savedSpeed=previousSpeed;this.elapsed=0;this.sawBlow=false;this.sawFluke=false;
  player.deckPos.copy(this.plan.deckPoint);player.deckVel.set(0,0,0);player.deckGrounded=true;
  player._ashore=null;player._ashoreT=.25;player.deckToWorld();player.updateDeck(0);
  const whale=this.app.whale;
  startNativeSurfacing(whale,this.plan,this.app.camera);
  this.originalUpdate=whale.update;
  // App renders wildlife during menus too. Keep this encounter's moment waiting
  // for the visitor through pause, orientation, CG and the transfer fade.
  this.guardedUpdate=(dt,camera)=>this.originalUpdate.call(whale,canSeaSimulate(this.game)?dt:0,camera);
  whale.update=this.guardedUpdate;this.phase='watching';this.tracking=true;this.trackingPitch=player.pitch;
  this.app.audio?.engineStop?.();return true;
 }
 update(dt){
  if(!this.active||!canSeaSimulate(this.game))return;
  this.elapsed+=Math.max(0,Math.min(dt,.1));
  const b=this.app.whale.brain;
  if(b.blow>.05)this.sawBlow=true;
  if(b.flukeUp>.1)this.sawFluke=true;
  if(this.sawBlow&&(!b.seq||this.elapsed>150))this.phase='complete';
  if(this.tracking&&this.app.player.mode==='deck')this.aimCamera(1-Math.exp(-Math.max(0,Math.min(dt,.1))*2.8));
 }
 observeNativeInput(beforeYaw,beforeDeckPos){
  if(!this.tracking||!this.active||!canSeaSimulate(this.game))return;
  const p=this.app.player;
  if(p.mode!=='deck'||Math.abs(wrapAngle(p.deckYaw-beforeYaw))>.0001||
   this.trackingPitch!==null&&Math.abs(p.pitch-this.trackingPitch)>.0001||
   beforeDeckPos&&p.deckPos.distanceToSquared(beforeDeckPos)>1e-8)this.tracking=false;
 }
 guidance(){
  if(this.phase==='loading')return{stage:'loading',text:'正在准备观鲸旅程…可以随时回到岸边。',target:null,canFocus:false};
  if(this.phase==='failed')return{stage:'failed',text:this.error,target:null,canFocus:false};
  if(!this.active)return null;
  const b=this.app.whale.brain,target=b.position.clone();target.y=Math.max(b.water,target.y+1.2);
  const distance=Math.hypot(target.x-this.app.player.position.x,target.z-this.app.player.position.z);
  let stage='waiting',text='停一会儿，鲸鱼正在浮上海面。';
  if(b.blow>.05){stage='blow';text='看那边，它在换气。'}
  else if(b.flukeUp>.1){stage='fluke';text='看那条尾巴，正在慢慢潜回海里。'}
  else if(b.seq?.keys[b.seq.i]?.breach==='air'){stage='breach';text='看那边，鲸鱼跃出了海面。'}
  else if(this.phase==='complete'){stage='complete';text='把这一刻留在心里。可以继续出海，也可以返岸。'}
  else if(this.sawBlow){stage='watching';text='让船静静停着，再陪它看一会儿海。'}
  return{stage,text,target,distance,canFocus:['deck','boat','swim'].includes(this.app.player.mode)};
 }
 // Follow gently until a deliberate mouse movement or deck step takes control.
 focusCamera({arrival=false}={}){
  if(!this.active||!(canSeaSimulate(this.game)||arrival&&this.game.owner==='transfer'))return false;
  const info=this.guidance(),p=this.app.player;
  if(!info?.canFocus)return false;
  if(p.mode==='boat')p.leaveHelm();
  this.tracking=p.mode==='deck';this.aimCamera(1);return true;
 }
 aimCamera(amount){
  const info=this.guidance(),p=this.app.player,c=this.app.camera;
  if(!info?.target)return;
  const dx=info.target.x-c.position.x,dz=info.target.z-c.position.z,dy=info.target.y-c.position.y;
  const heading=Math.atan2(dx,dz),pitch=Math.atan2(dy,Math.hypot(dx,dz));
  if(p.mode==='deck'){
   const wanted=wrapAngle(heading-this.app.boatCtl.getYaw());
   p.deckYaw=wrapAngle(p.deckYaw+wrapAngle(wanted-p.deckYaw)*amount);p.pitch+=(pitch-p.pitch)*amount;
   p.yaw=this.app.boatCtl.getYaw()+Math.PI+p.deckYaw;this.trackingPitch=p.pitch;
   // Reuse the native boat-stabilised orientation; position, collision, inputs
   // and deck motion remain owned by Player.updateDeck.
   p.deckBase(this.cameraBase);this.cameraLook.setFromEuler(this.cameraEuler.set(p.pitch,p.deckYaw,0,'YXZ'));
   c.quaternion.copy(this.cameraBase).multiply(this.cameraLook);
  }
  else{p.yaw=heading+Math.PI;p.pitch=pitch}
 }
 stop({restoreTime=true}={}){
  ++this.epoch;this.cancelPending?.();this.cancelPending=null;
  if(this.originalUpdate){
   if(this.app.whale?.update===this.guardedUpdate)this.app.whale.update=this.originalUpdate;
   this.originalUpdate=null;this.guardedUpdate=null;
  }
  if(restoreTime)this.releaseTime();
  this.phase='idle';this.plan=null;this.tracking=false;this.trackingPitch=null;
 }
 // Leaving the camera sequence is not leaving the voyage. Keep its daylight
 // through swimming/reboarding; release it only at a deliberate time boundary.
 releaseTime({restore=true}={}){
  if(this.savedHour===null)return;
  if(restore){this.game.night?.cancelTime?.();this.game.night?.setTime(this.savedHour,{immediate:true});this.app.settings.timeSpeed=this.savedSpeed}
  this.savedHour=null;this.savedSpeed=null;
 }
 diagnostics(){return{phase:this.phase,tracking:this.tracking,elapsed:this.elapsed,sawBlow:this.sawBlow,sawFluke:this.sawFluke,savedHour:this.savedHour,berth:this.plan?.point.toArray()??null,minDepth:this.plan?.minDepth??null,routeDistance:this.plan?.routeDistance??null,error:this.error}}
}
