import * as E from '../engine/index.js';
import {Material} from '../engine/render/Material.js';
import {LAYERS} from '../engine/render/SceneRenderer.js';
import {ScenePreparation} from './ScenePreparation.js';

export const VORTEX_CUE=Object.freeze({start:29.6,duration:6.85,end:36.45,x:16,y:23,z:-36});
const TAU=Math.PI*2;
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
const hash=n=>{const x=Math.sin(n*127.1+78.233)*43758.5453;return x-Math.floor(x)};
const SILVER=[.84,.90,1],VIOLET=[.52,.21,1],BLUE=[.24,.36,1],LAVENDER=[.65,.48,1];

// Leave the build-up and full bloom intact. Afterwards each small part burns
// out at its own pace, instead of fading an unbroken spinning emblem.
export function sampleVortexDissolve(t,u,seed){
 if(t<=4.65)return 1;
 const progress=(t-4.65)/1.75,threshold=.25+.60*(.5+.5*Math.sin(u*31+seed));
 return 1-smooth((progress-threshold)/.35);
}

// The points have real depth, so the curl changes perspective as the player
// looks around. No plane, sprite, texture, video or screen-space projection.
export function sampleVortexArm(t,u,arm,thread,out){
 const born=Math.max(0,t-1.45),opening=smooth(born/.85),bloom=smooth((t-2.25)/1.4);
 return sampleArm(born,.65+7.2*opening+1.2*bloom,1-Math.exp(-born*7),u,arm,thread,out);
}
function armFrame(t,out){
 const born=Math.max(0,t-1.45);
 out.born=born;out.radius=.65+7.2*smooth(born/.85)+1.2*smooth((t-2.25)/1.4);out.spread=1-Math.exp(-born*7);
}
function sampleArm(born,radiusScale,spreadScale,u,arm,thread,out){
 const radius=radiusScale*(.10+.90*u);
 const lane=(thread-3.5)/3.5;
 const angle=arm*TAU/3+u*TAU*.86-born*1.55+lane*(.035+.065*u)+Math.sin(u*19+arm*1.7-born*1.1)*.022;
 const twist=thread*.91+u*15.5-born*2.4;
 const spread=(.20+.88*u)*spreadScale;
 const r=radius+lane*spread+Math.cos(twist)*spread*.34;
 out.x=VORTEX_CUE.x+Math.cos(angle)*r;
 out.y=VORTEX_CUE.y+Math.sin(angle)*r+Math.sin(twist)*spread*.45;
 out.z=VORTEX_CUE.z+Math.sin(angle)*1.45+Math.sin(u*TAU+arm*1.8)*1.1+Math.sin(twist)*.55;
 return out;
}

// An outward crown with drag and falling silver tails. Lower strands spread
// mainly sideways rather than dropping the entire show below the sea horizon.
export function sampleVortexEmber(p,t,out){
 t=Math.max(0,t);const travel=(1-Math.exp(-.68*t))/.68;
 const r=p.radius+p.speed*travel;
 out.x=VORTEX_CUE.x+p.cos*r+p.sin*p.tangent*travel;
 out.y=VORTEX_CUE.y+p.sin*(p.radius+(p.sin>0?p.speed:p.speed*.28)*travel)*.80-.42*t*t;
 out.z=VORTEX_CUE.z+p.depth+p.vz*travel;
 return out;
}

class RibbonBatch{
 constructor(group,name,capacity,radiance,velocityWeight){
  this.capacity=capacity;this.count=0;
  this.positions=new Float32Array(capacity*18);this.previous=new Float32Array(capacity*18);this.colors=new Float32Array(capacity*24);
  this.geometry=new E.BufferGeometry();
  this.geometry.setAttribute('position',new E.BufferAttribute(this.positions,3));
  this.geometry.setAttribute('previousPosition',new E.BufferAttribute(this.previous,3));
  this.geometry.setAttribute('color',new E.BufferAttribute(this.colors,4));this.geometry.setDrawRange(0,0);
  // Keep the range records too: the renderer clears only their containing list.
  this.uploads=[['position',18],['previousPosition',18],['color',24]].map(([name,stride])=>({attribute:this.geometry.attributes[name],stride,range:{start:0,count:0}}));
  this.material=new Material({name,lit:false,vertexColors:true,transparent:true,blending:'additive',depthWrite:false,side:'double',receiveShadows:false,velocityWeight,underwaterLighting:'none',
   uniforms:{radiance:['f32',radiance]},attributes:{previousPosition:'vec3f'},
   vertex:'v.prevWorldOffset=(v.prevModel*vec4f(v.previousPosition-v.position,0.0)).xyz;',
   surface:'s.albedo=vec3f(0.0);s.emissive=in.color.rgb*mat.radiance;'});
  this.mesh=new E.Mesh(this.geometry,this.material);this.mesh.name=name;this.mesh.frustumCulled=false;this.mesh.castShadow=false;this.mesh.receiveShadow=false;this.mesh.layers.set(LAYERS.TRANSPARENT);this.mesh.visible=false;group.add(this.mesh);
 }
 reset(){this.count=0}
 write(array,offset,a,b,width,camera){
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,cx=camera.x-a.x,cy=camera.y-a.y,cz=camera.z-a.z;
  let sx=dy*cz-dz*cy,sy=dz*cx-dx*cz,sz=dx*cy-dy*cx;
  const len=Math.hypot(sx,sy,sz)||1;sx=sx/len*width;sy=sy/len*width;sz=sz/len*width;
  array[offset]=a.x-sx;array[offset+1]=a.y-sy;array[offset+2]=a.z-sz;
  array[offset+3]=a.x+sx;array[offset+4]=a.y+sy;array[offset+5]=a.z+sz;
  array[offset+6]=b.x+sx;array[offset+7]=b.y+sy;array[offset+8]=b.z+sz;
  array[offset+9]=a.x-sx;array[offset+10]=a.y-sy;array[offset+11]=a.z-sz;
  array[offset+12]=b.x+sx;array[offset+13]=b.y+sy;array[offset+14]=b.z+sz;
  array[offset+15]=b.x-sx;array[offset+16]=b.y-sy;array[offset+17]=b.z-sz;
 }
 segment(a,b,pa,pb,width,color,alpha,camera){
  if(this.count>=this.capacity||alpha<=.003)return;
  this.write(this.positions,this.count*18,a,b,width,camera);
  this.write(this.previous,this.count*18,pa,pb,width,camera);
  const o=this.count*24;for(let i=0;i<6;i++){const k=o+i*4;this.colors[k]=color[0];this.colors[k+1]=color[1];this.colors[k+2]=color[2];this.colors[k+3]=alpha;}
  this.count++;
 }
 finish(){
  this.geometry.setDrawRange(0,this.count*6);this.mesh.visible=this.count>0;
  if(!this.count)return;
  for(const upload of this.uploads){
   const {attribute,range,stride}=upload;range.count=this.count*stride;
   attribute.clearUpdateRanges();attribute.updateRanges.push(range);attribute.needsUpdate=true;
  }
 }
 dispose(){this.mesh.removeFromParent();this.geometry.dispose();this.material.dispose()}
}

export class FireworkVortex{
 constructor(app){
  this.app=app;this.prepared=false;this.pipelineReady=false;this.disposed=false;this.state='idle';this.error=null;
  this.visible=false;this.mix=0;this.mediaTime=0;this.flash=0;this.previousTime=null;this.peakSegments=0;this.updates=0;
  this.quality=typeof matchMedia==='function'&&matchMedia('(pointer: coarse)').matches?'mobile':'desktop';
 }
 prepare(){
  if(this.disposed)return Promise.resolve();if(this.prepared)return this.preparing||Promise.resolve();
  this.group=new E.Group();this.group.name='birthday-live-vortex';this.group.visible=false;this.app.scene.add(this.group);
  this.core=new RibbonBatch(this.group,'vortex-white-and-violet-strands',4500,.96,1);
  this.glow=new RibbonBatch(this.group,'vortex-soft-violet-glow',1600,.62,.15);
  this.a={x:0,y:0,z:0};this.b={x:0,y:0,z:0};this.pa={x:0,y:0,z:0};this.pb={x:0,y:0,z:0};
  this.armNow={born:0,radius:0,spread:0};this.armBefore={born:0,radius:0,spread:0};
  this.makeBolts();this.embers=[];
  for(let i=0;i<300;i++){
   const angle=i/300*TAU+(hash(i+18)-.5)*.028;
   const s=Math.sin(angle);
   this.embers.push({cos:Math.cos(angle),sin:s,radius:7.5+hash(i+38)*1.25,speed:5.6+hash(i+93)*2.2,tangent:(hash(i+63)-.5)*1.8,depth:(hash(i+176)-.5)*4.0,vz:(hash(i+312)-.5)*1.5,delay:hash(i+462)*.16,life:s<-.35?3.20+hash(i+587)*.65:3.65+hash(i+587)*.95,trail:1.5+hash(i+612)*.7,seed:hash(i+98)*TAU});
  }
  this.sparks=Array.from({length:240},(_,i)=>({arm:i%3,thread:Math.floor(i/3)%8,phase:hash(i+818),speed:.16+hash(i+931)*.12,seed:hash(i+1046)*TAU}));
  this.prepared=true;this.state='preparing';
  // Node tests only exercise geometry/math; the live game compiles both real
  // render pipelines during the lead-in, well before the first flash.
  if(this.app.engine?.meshRenderer){
   this.preparing=new ScenePreparation(this.app).prepare([this.core.mesh,this.glow.mesh],{phase:'firework-vortex'}).then(()=>{if(!this.disposed){this.pipelineReady=true;this.state='ready'}},e=>{this.error=String(e);this.state='failed'});
  }else{this.pipelineReady=true;this.state='ready';this.preparing=Promise.resolve();}
  return this.preparing;
 }
 makeBolts(){
  this.bolts=[];
  const starts=[[-21,10,-2],[18,11,3],[-18,1,2]],ends=[[-2,1,0],[1,1,-1],[0,0,0]],times=[.55,.85,1.30];
  for(let n=0;n<3;n++){
   const start=starts[n],end=ends[n],points=[],segments=[];
   for(let i=0;i<=50;i++){
    const u=i/50,j=Math.sin(Math.PI*u),seed=n*100+i;
    points.push({x:VORTEX_CUE.x+start[0]*(1-u)+end[0]*u+Math.sin(u*18+n)*j*.55+(hash(seed+1)-.5)*j*.65,y:VORTEX_CUE.y+start[1]*(1-u)+end[1]*u+Math.sin(u*23+n)*j*.85+(hash(seed+7)-.5)*j*.7,z:VORTEX_CUE.z+start[2]*(1-u)+end[2]*u+Math.sin(u*17+n)*j*.8+(hash(seed+19)-.5)*j*.65});
    if(i)segments.push({a:points[i-1],b:points[i],branch:false});
   }
   for(const at of [12,25,38]){
    let a=points[at];for(let i=0;i<7;i++){
     const seed=n*100+at*10+i,b={x:a.x+(hash(seed+43)-.56)*1.4,y:a.y+.52+(hash(seed+77)-.5)*1.3,z:a.z+(hash(seed+98)-.5)*1.1};
     segments.push({a,b,branch:true});a=b;
    }
   }
   this.bolts.push({at:times[n],segments});
  }
 }
 reset(){this.visible=false;this.mix=0;this.flash=0;this.mediaTime=0;this.previousTime=null;if(this.group)this.group.visible=false;if(this.core){this.core.reset();this.glow.reset();this.core.finish();this.glow.finish();}if(this.prepared&&this.state!=='failed')this.state='ready';}
 pause(){this.previousTime=null;}
 update(age){
  this.mediaTime=age-VORTEX_CUE.start;this.visible=false;this.mix=0;this.flash=0;
  const t=this.mediaTime;
  if(!this.prepared||!this.pipelineReady||this.disposed||t<0||t>=VORTEX_CUE.duration){if(this.group)this.group.visible=false;this.previousTime=null;return false;}
  const prev=this.previousTime==null||t<this.previousTime||t-this.previousTime>.15?t:this.previousTime;
  this.previousTime=t;this.core.reset();this.glow.reset();const cam=this.app.camera.position;
  // Each flash is a different forked bolt, with a short restrike, not a loop.
  for(const bolt of this.bolts){
   const d=t-bolt.at;if(d<0||d>.23)continue;
   const brightness=Math.exp(-d*17)+.40*Math.exp(-Math.pow((d-.083)/.023,2));this.flash=Math.max(this.flash,brightness*.85);
   for(const s of bolt.segments){
    const k=s.branch?.47:1;
    this.core.segment(s.a,s.b,s.a,s.b,.090*k,SILVER,brightness*.86*k,cam);
    this.glow.segment(s.a,s.b,s.a,s.b,.35*k,BLUE,brightness*.19*k,cam);
   }
  }
  const fade=smooth((t-1.46)/.34)*smooth((VORTEX_CUE.duration-t)/1.0);
  if(fade>.003){
   const mobile=this.quality==='mobile',steps=mobile?48:76,threads=mobile?4:8;
   armFrame(t,this.armNow);armFrame(prev,this.armBefore);const now=this.armNow,before=this.armBefore;
   for(let arm=0;arm<3;arm++)for(let thread=0;thread<threads;thread++){
    const lane=mobile?thread*2:thread,edge=.09+hash(thread+arm*9)*.10;
    sampleArm(now.born,now.radius,now.spread,0,arm,lane,this.a);
    sampleArm(before.born,before.radius,before.spread,0,arm,lane,this.pa);
    for(let i=0;i<steps;i++){
    const u=i/steps,v=(i+1)/steps;
    sampleArm(now.born,now.radius,now.spread,v,arm,lane,this.b);
    sampleArm(before.born,before.radius,before.spread,v,arm,lane,this.pb);
    const pulse=.30+.70*Math.pow(.5+.5*Math.sin(u*41-t*7+thread*1.7+Math.sin(u*17+arm)),.65);
    const ends=smooth(u/.055)*smooth((1-u)/edge);
    const alpha=fade*(.34+.42*u)*pulse*ends*sampleVortexDissolve(t,u,lane*1.73+arm*2.31),color=thread===2||thread===5?SILVER:thread%2?VIOLET:LAVENDER;
    this.core.segment(this.a,this.b,this.pa,this.pb,thread===2||thread===5?.057:.044,color,alpha*.83,cam);
    if(thread%2===0)this.glow.segment(this.a,this.b,this.pa,this.pb,.40+.20*u,VIOLET,alpha*.19,cam);
    // The next segment begins at exactly the endpoint already sampled here.
    const a=this.a,pa=this.pa;this.a=this.b;this.pa=this.pb;this.b=a;this.pb=pa;
    }
   }
   // Moving hot particles break the continuous arms into a living stream.
   // End fades hide a particle's wrap back to the source of the next strand.
   for(let i=0;i<this.sparks.length;i+=mobile?2:1){
    const p=this.sparks[i],u=(p.phase+Math.max(0,t-1.45)*p.speed)%1,pu=(p.phase+Math.max(0,prev-1.45)*p.speed)%1;
    const end=smooth(u/.08)*smooth((1-u)/.15),alpha=fade*end*(.35+.65*Math.pow(.5+.5*Math.sin(t*13+p.seed),2))*sampleVortexDissolve(t-.22,u,p.thread*1.73+p.arm*2.31);
    const old=pu>u?now:before,oldU=pu>u?u:pu;
    sampleArm(now.born,now.radius,now.spread,u,p.arm,p.thread,this.a);sampleArm(now.born,now.radius,now.spread,Math.max(0,u-.012),p.arm,p.thread,this.b);
    sampleArm(old.born,old.radius,old.spread,oldU,p.arm,p.thread,this.pa);sampleArm(old.born,old.radius,old.spread,Math.max(0,oldU-.012),p.arm,p.thread,this.pb);
    this.core.segment(this.a,this.b,this.pa,this.pb,.075,SILVER,alpha*.85,cam);
    if(i%3===0)this.glow.segment(this.a,this.b,this.pa,this.pb,.22,BLUE,alpha*.14,cam);
   }
  }
  const bt=t-2.25;
  if(bt>=0){
   this.flash=Math.max(this.flash,Math.exp(-bt*10));
   const stride=this.quality==='mobile'?2:1,parts=this.quality==='mobile'?4:5;
   for(let i=0;i<this.embers.length;i+=stride){
    const p=this.embers[i],life=bt-p.delay;if(life<0||life>=p.life)continue;
    const remaining=smooth((p.life-life)/1.15),birth=smooth(life/.085),twinkle=.72+.28*Math.sin(life*15+p.seed),alpha=remaining*birth*twinkle;
    const oldLife=Math.max(0,prev-2.25-p.delay);
    for(let k=0;k<parts;k++){
     const a=Math.max(0,life-p.trail*k/parts),b=Math.max(0,life-p.trail*(k+1)/parts);if(a===b)continue;
     sampleVortexEmber(p,a,this.a);sampleVortexEmber(p,b,this.b);
     sampleVortexEmber(p,Math.max(0,oldLife-p.trail*k/parts),this.pa);sampleVortexEmber(p,Math.max(0,oldLife-p.trail*(k+1)/parts),this.pb);
     this.core.segment(this.a,this.b,this.pa,this.pb,.040*(1-k/parts*.45),SILVER,alpha*(1-k/parts)*.64,cam);
     if(k===0)this.glow.segment(this.a,this.b,this.pa,this.pb,.20,VIOLET,alpha*.095,cam);
    }
    sampleVortexEmber(p,life,this.a);sampleVortexEmber(p,Math.max(0,life-.035),this.b);
    sampleVortexEmber(p,oldLife,this.pa);sampleVortexEmber(p,Math.max(0,oldLife-.035),this.pb);
    this.core.segment(this.a,this.b,this.pa,this.pb,.057,SILVER,alpha*.86,cam);
   }
  }
  this.core.finish();this.glow.finish();this.visible=this.core.count+this.glow.count>0;this.group.visible=this.visible;
  // Reserve the authored interval even between the three lightning strikes,
  // allowing a quiet dark beat instead of revealing unrelated old particles.
  this.mix=smooth(t/.20)*smooth((VORTEX_CUE.duration-t)/.65);
  this.peakSegments=Math.max(this.peakSegments,this.core.count+this.glow.count);this.state='playing';this.updates++;
  return this.visible;
 }
 diagnostics(){return{state:this.state,kind:'world-space-procedural',visible:this.visible,mix:this.mix,mediaTime:this.mediaTime,prepared:this.prepared,pipelineReady:this.pipelineReady,error:this.error,quality:this.quality,segments:(this.core?.count||0)+(this.glow?.count||0),coreSegments:this.core?.count||0,glowSegments:this.glow?.count||0,peakSegments:this.peakSegments,drawMeshes:this.visible?2:0,updates:this.updates,flash:this.flash,cue:VORTEX_CUE,textureCount:0};}
 dispose(){if(this.disposed)return;this.reset();this.disposed=true;this.core?.dispose();this.glow?.dispose();this.group?.removeFromParent();}
}
