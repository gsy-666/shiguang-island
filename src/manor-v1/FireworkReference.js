import * as E from '../engine/index.js';
import {GPU} from '../engine/gpu/GPU.js';
import {Texture} from '../engine/gpu/Texture.js';
import {Material} from '../engine/render/Material.js';
import {LAYERS} from '../engine/render/SceneRenderer.js';
import {ScenePreparation} from './ScenePreparation.js';

export const REFERENCE_CUE=Object.freeze({start:29.6,duration:6.85,end:36.45,width:2148,height:768,file:'manor-v1/fireworks/reference-sky-v2.mp4'});
const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};

// Uses the supplied footage itself. Decode/upload only newly presented frames;
// the sky plate is depth-tested in the world, with no per-pixel JS processing.
export class FireworkReference{
 constructor(app){this.app=app;this.state='idle';this.visible=false;this.mix=0;this.uploads=0;this.error=null;this.serial=0;this.dirty=false;this.frameTime=-1;this.disposed=false;}
 prepare(){
  if(this.disposed||this.video)return;
  const v=document.createElement('video');this.video=v;v.muted=true;v.playsInline=true;v.preload='auto';
  v.setAttribute('aria-hidden','true');v.src=(import.meta.env?.BASE_URL||'/')+REFERENCE_CUE.file;
  this.state='loading';
  this.texture=new Texture({label:'reference-firework-frame',width:REFERENCE_CUE.width,height:REFERENCE_CUE.height,format:'rgba8unorm-srgb',usage:['sample','copyDst','render']});
  this.material=new Material({name:'reference-firework-sky',lit:false,transparent:true,blending:'additive',depthWrite:false,side:'double',receiveShadows:false,velocityWeight:0,underwaterLighting:'none',textures:{referenceFrame:this.texture},surface:`
   let c=textureSample(referenceFrame,smpLinearClamp,in.uv);
   let edge=smoothstep(0.0,0.025,in.uv.x)*smoothstep(0.0,0.025,1.0-in.uv.x)*smoothstep(0.0,0.025,in.uv.y)*smoothstep(0.0,0.025,1.0-in.uv.y);
   s.albedo=vec3f(0.0);s.emissive=c.rgb;s.alpha*=edge;
  `});
  // Keep the original vortex's world size/position, extending the plate left
  // to recover the lightning that the previous narrow crop omitted.
  this.geometry=new E.PlaneGeometry(REFERENCE_CUE.width*82/1280,49.2);this.mesh=new E.Mesh(this.geometry,this.material);
  this.mesh.name='reference-firework-sky';this.mesh.position.set(16-(REFERENCE_CUE.width/2-1060)*82/1280,30,-36);this.mesh.rotation.y=Math.PI;this.mesh.visible=false;this.mesh.frustumCulled=false;this.mesh.castShadow=false;this.mesh.receiveShadow=false;this.mesh.layers.set(LAYERS.TRANSPARENT);this.app.scene.add(this.mesh);
  this.hidden=()=>{if(document.hidden)this.pause()};this.blurred=()=>this.pause();
  document.addEventListener('visibilitychange',this.hidden);window.addEventListener('blur',this.blurred);
  v.onloadeddata=()=>{this.dirty=true;this.state='ready'};
  v.onerror=()=>{this.error='video-'+(v.error?.code||'error');this.state='failed';this.pause();this.mesh.visible=false;this.visible=false;};
  const decoded=(_,metadata)=>{if(this.disposed)return;this.dirty=true;this.frameTime=metadata.mediaTime;this.frameCallback=v.requestVideoFrameCallback(decoded);};
  if(v.requestVideoFrameCallback)this.frameCallback=v.requestVideoFrameCallback(decoded);
  this.pipelineReady=false;
  Promise.resolve(new ScenePreparation(this.app).prepare([this.mesh],{phase:'firework-reference'})).then(()=>{if(!this.disposed)this.pipelineReady=true},e=>{this.error=String(e);this.state='failed'});
  v.load();
 }
 reset(){
  ++this.serial;this.pause();this.visible=false;this.mix=0;if(this.mesh)this.mesh.visible=false;
  if(this.video?.readyState>=1){try{this.video.currentTime=0}catch{}}
  this.playPending=false;
 }
 pause(){this.video?.pause();this.playPending=false;++this.serial;}
 update(age){
  this.visible=false;this.mix=0;
  const v=this.video,t=age-REFERENCE_CUE.start;
  if(!v||this.disposed)return false;
  if(t<0||t>=REFERENCE_CUE.duration||document.hidden||this.state==='failed'){
   if(!v.paused)this.pause();this.mesh.visible=false;return false;
  }
  if(!this.pipelineReady||v.readyState<2){this.mesh.visible=false;return false;}
  if(!v.seeking&&Math.abs(v.currentTime-t)>.22){v.currentTime=Math.min(t,REFERENCE_CUE.duration-.015);this.dirty=true;}
  if(v.paused&&!this.playPending){
   const serial=this.serial;this.playPending=true;
   Promise.resolve(v.play()).then(()=>{if(this.disposed){v.pause();return;}if(serial!==this.serial)return;this.playPending=false;},e=>{if(serial===this.serial){this.playPending=false;this.error='play-'+e.name;this.state='failed';}});
  }
  if(this.dirty&&!v.seeking){
   try{
    GPU.queue.copyExternalImageToTexture({source:v,flipY:true},{texture:this.texture.getGPU()},{width:REFERENCE_CUE.width,height:REFERENCE_CUE.height});
    this.dirty=false;this.uploads++;this.state='playing';
   }catch(e){this.error='frame-'+e.name;this.state='failed';this.pause();this.mesh.visible=false;return false;}
  }
  const alpha=smooth(t/.22)*smooth((REFERENCE_CUE.duration-t)/.8);
  this.material.opacity=alpha;this.mesh.visible=this.uploads>0&&alpha>.001&&!v.seeking;
  this.visible=this.mesh.visible;
  this.mix=this.visible?smooth(t/.5)*smooth((REFERENCE_CUE.duration-t)/.8):0;
  return this.visible;
 }
 diagnostics(){return{state:this.state,visible:this.visible,mix:this.mix,readyState:this.video?.readyState||0,time:this.video?.currentTime||0,paused:this.video?.paused??true,uploads:this.uploads,pipelineReady:!!this.pipelineReady,error:this.error,cue:REFERENCE_CUE};}
 dispose(){
  if(this.disposed)return;this.reset();this.disposed=true;
  if(this.video){if(this.frameCallback!=null&&this.video.cancelVideoFrameCallback)this.video.cancelVideoFrameCallback(this.frameCallback);this.video.onloadeddata=this.video.onerror=null;this.video.removeAttribute('src');this.video.load();document.removeEventListener('visibilitychange',this.hidden);window.removeEventListener('blur',this.blurred);}
  this.mesh?.removeFromParent();this.geometry?.dispose();this.material?.dispose();if(this.texture){const tex=this.texture;GPU.onSubmit(null,()=>tex.destroy());}
 }
}
