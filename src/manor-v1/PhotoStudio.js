import * as E from '../engine/index.js';
import {constrainCamera} from '../birthday/CameraCollision.js';
export class PhotoStudio {
 constructor(memorial){this.memorial=memorial;this.game=memorial.game;this.active=false;this.scene='current';this.frame='original';this.aspect='wide';this.offset=0;this.tilt=.18;this.drag=null;}
 open(){
  const g=this.game;if(this.active)return;g.journeyCamera?.abandon('photo-compose');this.active=true;this.offset=0;this.scene='current';this.tilt=.18;
  this.saved={starView:g.starView,fireworkView:g.fireworkView,position:g.app.camera.position.clone(),yaw:g.yaw,pitch:g.pitch,distance:g.distance};g.starView=false;g.fireworkView=false;
  this.baseTarget=g.app.player.position.clone().add(new E.Vector3(0,1.25,0));const delta=this.saved.position.clone().sub(this.baseTarget);this.angle=Math.atan2(delta.x,delta.z);this.distance=Math.max(1.8,Math.hypot(delta.x,delta.z));this.baseHeight=delta.y;
  this.overlay=document.createElement('div');this.overlay.className='photo-composition';this.overlay.innerHTML='<div class="photo-frame" aria-hidden="true"><i></i><i></i><i></i><i></i><span>拖动画面微调视角</span></div><div class="photo-drag" aria-label="拖动调整照片视角"></div>';document.body.append(this.overlay);
  const drag=this.overlay.querySelector('.photo-drag');drag.onpointerdown=e=>{if(this.drag||g.owner!=='photo-compose'||g.orientationSuspended)return;e.preventDefault();this.drag={id:e.pointerId,x:e.clientX,y:e.clientY};drag.setPointerCapture(e.pointerId)};
  drag.onpointermove=e=>{if(!this.drag||e.pointerId!==this.drag.id)return;this.offset+=(e.clientX-this.drag.x)*.006;this.tilt=Math.max(-.3,Math.min(.7,this.tilt-(e.clientY-this.drag.y)*.004));this.drag.x=e.clientX;this.drag.y=e.clientY};drag.onpointerup=drag.onpointercancel=drag.onlostpointercapture=e=>{if(e.pointerId===this.drag?.id)this.releasePointer()};
  this.memorial.view='compose';this.render();
 }
 render(){
  const g=this.game;g.panel(`<small>纪念照 · 把眼前这一刻留下</small><div class="photo-toolbar"><div class="photo-choices" aria-label="取景机位">${[['current','眼前风景'],['portrait','海与我'],['stars','海与星']].map(([id,name])=>`<button data-action="photo-scene" data-id="${id}" aria-pressed="${this.scene===id}">${name}</button>`).join('')}</div><button data-action="photo-aspect">${this.aspect==='wide'?'宽幅 16:9':'明信片 4:3'}</button><button data-action="photo-frame">${{original:'原画',paper:'纸边',night:'夜蓝'}[this.frame]}边框</button><button class="photo-shutter" data-action="photo-shoot">拍下这一刻</button><button data-action="photo-cancel">取消取景</button></div>`,'photo-compose');g.root.querySelector('#panel').classList.add('photo-compose-panel');g.root.classList.add('is-composing');this.resize();
 }
 choose(scene){if(!['current','portrait','stars'].includes(scene))return;this.scene=scene;this.offset=0;this.tilt=.18;this.render()}
 resize(){if(!this.active)return;const r=this.game.app.engine.domElement.getBoundingClientRect(),ratio=this.aspect==='wide'?16/9:4/3;const width=Math.min(r.width,r.height*ratio),height=width/ratio;this.crop={x:(r.width-width)/r.width/2,y:(r.height-height)/r.height/2,width:width/r.width,height:height/r.height};const f=this.overlay.querySelector('.photo-frame');Object.assign(f.style,{left:`${r.left+(r.width-width)/2}px`,top:`${r.top+(r.height-height)/2}px`,width:`${width}px`,height:`${height}px`});f.dataset.frame=this.frame;this.overlay.hidden=!!this.game.orientationSuspended||this.game.owner==='pause';}
 camera(){
  if(!this.active)return;this.resize();const g=this.game,p=g.app.player.position;
  if(this.scene==='stars'){const target=p.clone().add(new E.Vector3(-3+this.offset*5,3.6+this.tilt*4,12));g.app.camera.position.copy(p).add(new E.Vector3(0,1.55,0));g.app.camera.lookAt(target);return}
  const target=p.clone().add(new E.Vector3(0,this.scene==='portrait'?1.05:1.25,0)),angle=(this.scene==='portrait'?Math.PI+.18:this.angle)+this.offset,distance=this.scene==='portrait'?3.6:this.distance;
  g.app.camera.position.copy(target).add(new E.Vector3(Math.sin(angle)*distance,this.scene==='portrait'?.6+this.tilt:this.baseHeight+(this.tilt-.18)*3,Math.cos(angle)*distance));constrainCamera(g.app,target,g.app.camera.position,g.app.camera.position);g.app.camera.lookAt(target);
 }
 options(){this.resize();return{crop:this.crop,frame:this.frame}}
 releasePointer(){const drag=this.overlay?.querySelector('.photo-drag'),id=this.drag?.id;this.drag=null;try{if(id!=null&&drag.hasPointerCapture(id))drag.releasePointerCapture(id)}catch{}}
 close(){if(!this.active)return;this.releasePointer();this.overlay?.remove();this.overlay=null;this.active=false;const g=this.game;g.root.classList.remove('is-composing');g.root.querySelector('#panel').classList.remove('photo-compose-panel');if(this.saved){g.starView=this.saved.starView;g.fireworkView=this.saved.fireworkView;g.yaw=this.saved.yaw;g.pitch=this.saved.pitch;g.distance=this.saved.distance;g.app.camera.position.copy(this.saved.position);g.cameraPos=this.saved.position.clone();this.saved=null}}
 diagnostics(){return{active:this.active,scene:this.scene,frame:this.frame,aspect:this.aspect,dragging:!!this.drag}}
}
