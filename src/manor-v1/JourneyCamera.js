import * as E from '../engine/index.js';
export const JOURNEY_IN_SECONDS=.6,JOURNEY_OUT_SECONDS=.45;
const clamp=E.MathUtils.clamp;
function viewOf(camera){const v=camera.view;return v?.enabled?{x:v.offsetX/v.fullWidth,y:v.offsetY/v.fullHeight,w:v.width/v.fullWidth,h:v.height/v.fullHeight}:null}
function frame(camera){return{position:camera.position.clone(),quaternion:camera.quaternion.clone(),view:viewOf(camera)}}
function mixView(a,b,t){if(!a&&!b)return null;const x=a||{x:0,y:0,w:1,h:1},y=b||{x:0,y:0,w:1,h:1};return Object.fromEntries(['x','y','w','h'].map(k=>[k,x[k]+(y[k]-x[k])*t]))}
export class JourneyCamera{
 constructor(game){this.game=game;this.kind=null;this.phase='idle';this.elapsed=0;this.events=[];this.pose=new E.PerspectiveCamera();this.resetClock()}
 resetClock(){this.clock=performance.now()}
 begin(kind){
  if(this.kind===kind&&this.phase!=='out'){this.resetClock();return}
  const g=this.game,from=frame(g.app.camera);if(this.kind)this.abandon('new-interaction');else this.clearManual();
  this.saved={...frame(g.app.camera),yaw:g.yaw,pitch:g.pitch,distance:g.distance,cameraPos:g.cameraPos?.clone()||null};this.from=from;this.kind=kind;this.phase='in';this.elapsed=0;this.resetClock();this.note('begin');
 }
 leave(){
  if(!this.kind||this.phase==='out')return;const g=this.game;
  g.yaw=this.saved.yaw;g.pitch=this.saved.pitch;g.distance=this.saved.distance;
  this.from=frame(g.app.camera);this.phase='out';this.elapsed=0;this.resetClock();this.note('return');
 }
 setView(view){this.currentView=view;if(view)this.game.app.camera.setViewOffset(innerWidth,innerHeight,view.x*innerWidth,view.y*innerHeight,view.w*innerWidth,view.h*innerHeight);else this.game.app.camera.clearViewOffset()}
 resize(){if(this.kind)this.setView(this.currentView||null);else if(this.manualRotation)this.setView(this.manualView);this.resetClock()}
 advance(seconds){const now=performance.now();this.elapsed+=Math.max(0,(now-this.clock)/1000);this.clock=now;return matchMedia('(prefers-reduced-motion: reduce)').matches?1:clamp(this.elapsed/seconds,0,1)}
 apply(to,t){const g=this.game,c=g.app.camera,u=t*t*(3-2*t);c.position.copy(this.from.position).lerp(to.position,u);c.quaternion.copy(this.from.quaternion).slerp(to.quaternion,u);this.setView(t===1?to.view:mixView(this.from.view,to.view,u));g.cameraPos=c.position.clone()}
 focus(position,target,view=null){
  if(!this.kind||this.phase==='out')return;this.pose.position.copy(position);this.pose.lookAt(target);const to={position,quaternion:this.pose.quaternion,view};
  if(this.phase==='in'){const t=this.advance(JOURNEY_IN_SECONDS);this.apply(to,t);if(t===1){this.phase='hold';this.note('arrived')}}else{this.game.app.camera.position.copy(position);this.game.app.camera.quaternion.copy(to.quaternion);this.setView(view);this.game.cameraPos=position.clone();this.resetClock()}
 }
 prepareFollow(){if(this.phase==='out')this.game.cameraPos=null}
 returnFrame(){
  if(this.phase!=='out')return;const to=frame(this.game.app.camera);to.view=this.saved.view;const t=this.advance(JOURNEY_OUT_SECONDS);this.apply(to,t);if(t===1){this.note('returned');this.kind=null;this.phase='idle';this.saved=null;this.from=null}
 }
 cancelReturn(reason){
  if(this.phase!=='out')return;const g=this.game,p=g.app.player.position,c=g.app.camera,d=c.position.clone().sub(p).sub(new E.Vector3(0,1.25,0)),distance=Math.hypot(d.x,d.z);
  this.pose.position.copy(c.position);this.pose.lookAt(p.clone().add(new E.Vector3(0,1.25,0)));this.manualRotation=this.pose.quaternion.clone().invert().multiply(c.quaternion);this.manualView=viewOf(c);
  g.yaw=Math.atan2(d.x,d.z);g.distance=clamp(distance,1.8,6);g.pitch=clamp(Math.asin(clamp((d.y-.55)/g.distance,-1,1)),.02,.62);g.cameraPos=c.position.clone();this.note('cancel',reason);this.kind=null;this.phase='idle';this.saved=null;this.from=null;
 }
 followFrame(){if(this.manualRotation&&this.phase==='idle'){this.game.app.camera.quaternion.multiply(this.manualRotation);this.setView(this.manualView)}}
 clearManual(){if(this.manualRotation)this.setView(null);this.manualRotation=null;this.manualView=null}
 abandon(reason){
  this.clearManual();if(!this.kind)return;const g=this.game;if(this.phase!=='out'){g.yaw=this.saved.yaw;g.pitch=this.saved.pitch;g.distance=this.saved.distance}this.setView(this.saved.view);this.note('abandon',reason);this.kind=null;this.phase='idle';this.saved=null;this.from=null;g.cameraPos=g.app.camera.position.clone();
 }
 note(type,reason=''){this.events.push({type,kind:this.kind,elapsed:this.elapsed,reason});if(this.events.length>24)this.events.shift()}
 diagnostics(){return{kind:this.kind,phase:this.phase,elapsed:this.elapsed,events:this.events.slice(-12)}}
}
