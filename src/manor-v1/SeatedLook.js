import * as E from '../engine/index.js';
import {constrainCamera} from '../birthday/CameraCollision.js';

const clamp=E.MathUtils.clamp;

// Seated looking owns only the camera. Walking, chair poses and saved positions
// remain with the original interaction; pointer capture cannot survive a pause.
export class SeatedLook{
 constructor(game){
  this.game=game;this.kind=null;this.pointer=null;this.position=null;
  const surface=document.createElement('div');this.surface=surface;
  surface.id='seated-look-surface';surface.hidden=true;surface.tabIndex=0;
  surface.setAttribute('role','group');surface.setAttribute('aria-label','拖动查看坐下时的风景；方向键转动，Home 回正');
  game.root.append(surface);
  surface.addEventListener('pointerdown',e=>{
   if(!this.mode||this.pointer!==null||e.button!==0&&e.button!==2)return;
   e.preventDefault();surface.focus({preventScroll:true});this.pointer=e.pointerId;this.point=[e.clientX,e.clientY];surface.setPointerCapture(e.pointerId);surface.classList.add('is-dragging');
  });
  surface.addEventListener('pointermove',e=>{
   if(e.pointerId!==this.pointer)return;
   if(!this.mode){this.releasePointer();return}
   this.turn(e.clientX-this.point[0],e.clientY-this.point[1]);this.point=[e.clientX,e.clientY];
  });
  for(const name of['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(name,e=>{if(e.pointerId===this.pointer)this.releasePointer()});
  surface.addEventListener('contextmenu',e=>e.preventDefault());
  surface.addEventListener('wheel',e=>{if(!this.mode)return;e.preventDefault();this.zoom(Math.sign(e.deltaY)*.3)},{passive:false});
  surface.addEventListener('keydown',e=>{
   if(!this.mode||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(e.code))return;
   e.preventDefault();e.stopPropagation();
   if(e.code==='Home')this.recenter();else this.turn(e.code==='ArrowLeft'?-24:e.code==='ArrowRight'?24:0,e.code==='ArrowUp'?-20:e.code==='ArrowDown'?20:0);
  });
  window.addEventListener('blur',()=>this.releasePointer());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)this.releasePointer()});
 }
 get mode(){
  const g=this.game;
  if(g.orientationSuspended||document.hidden||g.cinematic?.active)return null;
  if(g.owner==='seat'&&g.action?.kind==='hold')return 'seat';
  if(g.owner==='together'&&g.together?.active&&g.together.settled&&!g.together.closing)return 'together';
  return null;
 }
 sync(){
  const mode=this.mode,g=this.game;this.surface.hidden=!mode;
  g.root.classList.toggle('manor-seated-looking',!!mode);
  if(!mode)this.releasePointer();
  // Pause preserves framing. A completed interaction discards its orbit.
  const owner=g.owner==='pause'?g.pauseReturnOwner:g.owner;
  if(!['seat','together'].includes(owner)){this.kind=null;this.position=null}
 }
 releasePointer(){
  const id=this.pointer;this.pointer=null;this.point=null;this.surface.classList.remove('is-dragging');
  try{if(id!==null&&this.surface.hasPointerCapture(id))this.surface.releasePointerCapture(id)}catch{}
 }
 begin(kind){
  const g=this.game;this.kind=kind;
  if(kind==='seat'){
   this.target=g.app.player.position.clone().add(new E.Vector3(0,1.6,0));
   this.home={yaw:Math.PI,pitch:.04,distance:2.7};
  }else{
   const s=g.together.setting;
   this.target=s.seatPosition.clone().add(s.companionPosition).multiplyScalar(.5).add(new E.Vector3(0,1.75,0));
   const offset=s.cameraPosition.clone().sub(this.target),horizontal=Math.hypot(offset.x,offset.z);
   this.home={yaw:Math.atan2(offset.x,offset.z),pitch:clamp(Math.atan2(offset.y,horizontal),-.15,.35),distance:clamp(offset.length(),1.6,6)};
  }
  this.recenter();this.position=g.app.camera.position.clone();
  const initial=this.position.clone().sub(this.target),flat=Math.hypot(initial.x,initial.z);
  this.view={yaw:Math.atan2(initial.x,initial.z),pitch:clamp(Math.atan2(initial.y,flat),-.15,.35),distance:clamp(initial.length(),1.6,6)};
 }
 turn(x,y){if(!this.mode)return;if(this.kind!==this.mode)this.begin(this.mode);this.yaw-=x*.003;this.pitch=clamp(this.pitch+y*.002,-.15,.35)}
 zoom(delta){if(!this.mode)return;if(this.kind!==this.mode)this.begin(this.mode);this.distance=clamp(this.distance+delta,1.6,6)}
 recenter(){if(this.home)Object.assign(this,this.home)}
 camera(dt=1/60){
  const kind=this.mode;if(!kind)return false;if(this.kind!==kind)this.begin(kind);
  const g=this.game,a=g.app,v=this.view,blend=1-Math.exp(-10*Math.max(0,Math.min(dt,.1)));
  // Smooth the orbit, not its chord: a quick half-turn must not pass through
  // the seated character or the point the camera is looking at.
  v.yaw+=Math.atan2(Math.sin(this.yaw-v.yaw),Math.cos(this.yaw-v.yaw))*blend;
  v.pitch+=(this.pitch-v.pitch)*blend;v.distance+=(this.distance-v.distance)*blend;
  const horizontal=Math.cos(v.pitch)*v.distance;
  const wanted=this.target.clone().add(new E.Vector3(Math.sin(v.yaw)*horizontal,Math.sin(v.pitch)*v.distance,Math.cos(v.yaw)*horizontal));
  constrainCamera(a,this.target,wanted,this.position);
  a.camera.clearViewOffset();a.camera.position.copy(this.position);a.camera.lookAt(this.target);g.cameraPos=this.position.clone();
  return true;
 }
 diagnostics(){return{mode:this.mode,kind:this.kind,dragging:this.pointer!==null,yaw:this.yaw,pitch:this.pitch,distance:this.distance,target:this.target?.toArray()||null,camera:this.position?.toArray()||null}}
}
