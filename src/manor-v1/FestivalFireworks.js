import * as E from '../engine/index.js';
import {Material} from '../engine/render/Material.js';
import {LAYERS} from '../engine/render/SceneRenderer.js';
import {FireworkVortex} from './FireworkVortex.js';

const random=n=>{const x=Math.sin(n*127.1+78.233)*43758.5453;return x-Math.floor(x)};
const COLORS={gold:[1,.63,.21],pink:[1,.28,.48],blue:[.24,.65,1],jade:[.30,1,.65]};
// Choreography is shared by both quality tiers. Only strand density changes.
export const FESTIVAL_SHOTS=[
 [2.8,16,-45,16,'chrysanthemum','gold',92,6.4],
 [8.4,9,-42,18,'peony','pink',90,6.1],
 [11.8,24,-43,19,'peony','blue',90,6.5],
 [15.0,17,-40,21,'chrysanthemum','jade',108,7.2],
 [18.8,11,-40,20,'willow','gold',92,6.8],
 [21.1,23,-39,22,'willow','gold',92,7.2],
 [26.8,6,-41,15,'peony','blue',60,5.0],
 [26.8,27,-42,16,'peony','pink',60,5.0],
 [29.4,8,-38,18,'chrysanthemum','pink',90,6.4],
 [29.9,25,-39,19,'chrysanthemum','blue',90,6.4],
 [31.8,16,-36,24,'chrysanthemum','gold',132,8.4],
 [33.7,5,-38,20,'peony','pink',90,6.5],
 [33.7,28,-38,21,'peony','jade',90,6.5],
 [35.5,8,-37,23,'willow','gold',102,7.1],
 [35.8,24,-37,24,'willow','gold',102,7.4],
 [36.2,16,-35,26,'willow','gold',120,8.1],
 [38.0,16,-36,21,'peony','birthday',60,4.3],
].map(([at,x,z,y,style,color,count,speed])=>({at,x,z,y,style,color,count,speed}));

// Analytic drag gives the long bent willow a different silhouette from a sphere.
export function sampleStrand(p,t,out){
 const drag=p.style==='willow'?.73:.48;
 const decay=Math.exp(-drag*t),distance=(1-decay)/drag;
 out.x=p.x+p.vx*distance;out.z=p.z+p.vz*distance;
 out.y=p.y+p.vy*distance-(p.style==='willow'?1.15:.72)*t*t;
 return out;
}

class RibbonBatch{
 constructor(group,name,capacity,glow){
  this.capacity=capacity;this.count=0;
  this.positions=new Float32Array(capacity*18);this.colors=new Float32Array(capacity*24);
  this.geometry=new E.BufferGeometry();
  this.geometry.setAttribute('position',new E.BufferAttribute(this.positions,3));
  this.geometry.setAttribute('color',new E.BufferAttribute(this.colors,4));
  this.geometry.setDrawRange(0,0);
  this.uploads=['position','color'].map(key=>({attribute:this.geometry.attributes[key],range:{start:0,count:0}}));
  this.material=new Material({name,color:'#ffffff',lit:false,vertexColors:true,transparent:true,blending:'additive',depthWrite:false,side:'double',receiveShadows:false,surface:`s.emissive=in.color.rgb*${glow.toFixed(1)};`});
  this.mesh=new E.Mesh(this.geometry,this.material);this.mesh.name=name;this.mesh.frustumCulled=false;this.mesh.castShadow=false;this.mesh.receiveShadow=false;this.mesh.layers.set(LAYERS.TRANSPARENT);this.mesh.visible=false;group.add(this.mesh);
 }
 reset(){this.count=0}
 segment(a,b,width,color,alpha,camera){
  if(this.count>=this.capacity||alpha<=.005)return;
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,cx=camera.x-a.x,cy=camera.y-a.y,cz=camera.z-a.z;
  let sx=dy*cz-dz*cy,sy=dz*cx-dx*cz,sz=dx*cy-dy*cx;
  const len=Math.hypot(sx,sy,sz)||1;sx=sx/len*width;sy=sy/len*width;sz=sz/len*width;
  const o=this.count*18,k=this.count*24;
  const v=this.positions;
  v[o]=a.x-sx;v[o+1]=a.y-sy;v[o+2]=a.z-sz;
  v[o+3]=a.x+sx;v[o+4]=a.y+sy;v[o+5]=a.z+sz;
  v[o+6]=b.x+sx;v[o+7]=b.y+sy;v[o+8]=b.z+sz;
  v[o+9]=a.x-sx;v[o+10]=a.y-sy;v[o+11]=a.z-sz;
  v[o+12]=b.x+sx;v[o+13]=b.y+sy;v[o+14]=b.z+sz;
  v[o+15]=b.x-sx;v[o+16]=b.y-sy;v[o+17]=b.z-sz;
  for(let j=0;j<6;j++){const c=k+j*4;this.colors[c]=color[0];this.colors[c+1]=color[1];this.colors[c+2]=color[2];this.colors[c+3]=alpha;}
  this.count++;
 }
 finish(){
  this.geometry.setDrawRange(0,this.count*6);this.mesh.visible=this.count>0;
  if(!this.count)return;
  for(const {attribute,range} of this.uploads){
   range.count=this.count*6*attribute.itemSize;
   attribute.clearUpdateRanges();attribute.updateRanges.push(range);attribute.needsUpdate=true;
  }
 }
}

export class FestivalFireworks{
 constructor(app,onBurst,onLaunch){
  this.app=app;this.onBurst=onBurst;this.onLaunch=onLaunch;this.age=-1;this.burstCount=0;this.completed=0;this.birthdayColor='gold';
  this.quality=typeof matchMedia==='function'&&matchMedia('(pointer: coarse)').matches||typeof innerWidth==='number'&&innerWidth<760?'mobile':'desktop';
  this.budget=this.quality==='mobile'?280:700;this.tailBudget=this.quality==='mobile'?700:2400;
  this.pool=Array.from({length:700},()=>({life:0,age:0}));this.active=0;this.peakActive=0;this.slow=0;this.downgraded=false;
  this.group=new E.Group();this.group.name='birthday-hanabi-festival';app.scene.add(this.group);
  this.heads=new RibbonBatch(this.group,'festival-bright-tips',700,3.2);
  this.tails=new RibbonBatch(this.group,'festival-ember-trails',2400,2.8);
  this.a={x:0,y:0,z:0};this.b={x:0,y:0,z:0};this.c={x:0,y:0,z:0};
  this.shots=FESTIVAL_SHOTS.map(s=>({...s,done:false,launchDone:false,reflectionAge:99}));
  this.reflections=[];
  this.vortex=new FireworkVortex(app);
  for(const key of ['gold','pink','blue','jade']){
   const rgb=COLORS[key],color=new E.Color(...rgb);
   const mat=new Material({name:'festival-sea-'+key,color,emissive:color,lit:false,transparent:true,opacity:0,depthWrite:false,side:'double',surface:'let d=in.uv-vec2f(.5,.5);let ripple=.5+.5*sin(in.P.z*9.0+frame.time*2.4)*sin(in.P.x*3.3-frame.time);s.alpha*=exp(-12.0*d.x*d.x-4.0*d.y*d.y)*ripple;'});
   const geo=new E.PlaneGeometry(10,18);geo.rotateX(-Math.PI/2);
   const mesh=new E.Mesh(geo,mat);mesh.position.set(16,.39,-42);mesh.layers.set(LAYERS.TRANSPARENT);mesh.castShadow=false;mesh.visible=false;this.group.add(mesh);
   this.reflections.push({key,mat,mesh,strength:0});
  }
 }
 launch(color='gold'){
  if(this.age>=0)return false;
  this.vortex.prepare();this.vortex.reset();this.group.visible=true;this.heads.material.opacity=1;this.tails.material.opacity=1;
  this.birthdayColor=Object.hasOwn(COLORS,color)?color:'gold';this.age=0;this.burstCount=0;this.active=0;this.peakActive=0;
  for(const s of this.shots){s.done=false;s.launchDone=false;s.reflectionAge=99;}
  for(const p of this.pool)p.life=0;
  return true;
 }
 stop(){this.age=-1;this.active=0;this.vortex.reset();this.group.visible=true;for(const p of this.pool)p.life=0;this.heads.reset();this.tails.reset();this.heads.finish();this.tails.finish();for(const r of this.reflections){r.mat.opacity=0;r.mesh.visible=false;r.strength=0}}
 burst(s,index){
  s.done=true;this.burstCount++;
  const colorKey=s.color==='birthday'?this.birthdayColor:s.color;
  const color=COLORS[colorKey],n=Math.round(s.count*(this.quality==='mobile'?.38:1)),golden=Math.PI*(3-Math.sqrt(5));
  let spawned=0;
  for(let j=0;j<n&&this.active<this.budget;j++){
   const p=this.pool.find(p=>p.life<=0);if(!p)break;
   const vertical=1-2*(j+.5)/n,r=Math.sqrt(1-vertical*vertical),theta=j*golden+index*.47;
   const layer=s.style==='peony'&&j%3===0?.58:1,speed=s.speed*layer*(.93+.14*random(index*101+j));
   Object.assign(p,{x:s.x,y:s.y,z:s.z,vx:Math.cos(theta)*r*speed,vy:vertical*speed,vz:Math.sin(theta)*r*speed,style:s.style,age:0,life:(s.style==='willow'?4.6:3.1)+random(j+index*67)*.65,color:j%11===0?COLORS.gold:color,seed:j+index*107});
   p.startedAt=s.at;p.age=this.age-s.at;if(p.age>=p.life){p.life=0;continue;}this.active++;spawned++;
  }
  const reflection=this.reflections.find(r=>r.key===colorKey);reflection.strength=Math.exp(-Math.max(0,this.age-s.at)*.66);reflection.mesh.position.x=s.x;reflection.mesh.position.z=s.z-3;
  if(this.age-s.at<.5)this.onBurst?.({...s,color:new E.Color(...color).getHexString?.()?`#${new E.Color(...color).getHexString()}`:'#ffd087',colorKey,spawned},index);
 }
 update(dt){
  if(this.age<0)return false;
  this.age+=dt;
  // Sustained slow frames shed density once; choreography and timing are unchanged.
  this.slow=dt>.045?this.slow+dt:Math.max(0,this.slow-dt*.5);
  if(this.quality==='desktop'&&this.slow>2.5){this.quality='mobile';this.budget=280;this.tailBudget=700;this.downgraded=true;let n=0;for(const p of this.pool)if(p.life>0&&++n>this.budget)p.life=0;}
  for(const p of this.pool)if(p.life>0&&this.age-p.startedAt>=p.life)p.life=0;
  this.active=this.pool.reduce((n,p)=>n+(p.life>0),0);
  this.vortex.update(this.age);
  const ordinaryOpacity=1-this.vortex.mix,drawOrdinary=ordinaryOpacity>.001;
  for(let i=0;i<this.shots.length;i++){
   const s=this.shots[i],elapsed=this.age-(s.at-1.7);
   if(s.launchDone||elapsed<0)continue;
   s.launchDone=true;
   // Launch sound belongs to its visible ascending shell; a seek must not
   // trigger a chorus of past launches or shells covered by the vortex.
   if(elapsed<1.40&&(elapsed<.24||(dt>0&&elapsed<=dt))&&this.vortex.mix<=.5)this.onLaunch?.(s,i,elapsed);
  }
  for(let i=0;i<this.shots.length;i++)if(!this.shots[i].done&&this.age>=this.shots[i].at)this.burst(this.shots[i],i);
  this.heads.reset();this.tails.reset();const camera=this.app.camera.position;
  if(drawOrdinary)for(const s of this.shots){
   const t=this.age-(s.at-1.7);if(s.done||t<0||t>1.7)continue;
   const u=t/1.7;this.a.x=s.x;this.a.y=.6+(s.y-.6)*u;this.a.z=s.z;
   this.b.x=s.x;this.b.y=this.a.y-.7;this.b.z=s.z;
   this.heads.segment(this.a,this.b,.047,COLORS.gold,.95,camera);
   this.b.y=this.a.y-2.8;this.tails.segment(this.a,this.b,.026,COLORS.gold,.30,camera);
  }
  let live=0;
  for(const p of this.pool){
   if(p.life<=0)continue;p.age=this.age-p.startedAt;if(p.age>=p.life){p.life=0;continue;}
   live++;
   // Keep the analytical particle clock alive while the vortex covers these
   // shells, but only build their ribbons when they can actually be seen.
   if(!drawOrdinary)continue;
   sampleStrand(p,p.age,this.a);sampleStrand(p,Math.max(0,p.age-.06),this.b);
   const fade=Math.pow(Math.max(0,1-p.age/p.life),.45),twinkle=p.age>1.8?.62+.38*random(Math.floor(p.age*14)+p.seed):1;
   // A crisp white-hot tip, then long coloured embers; no sphere-shaped beads.
   const bright=p.age<.17?COLORS.gold:p.color;
   this.heads.segment(this.a,this.b,.035+.021*fade,bright,fade*twinkle,camera);
   const samples=this.quality==='mobile'?2:4,trail=p.style==='willow'?.95:.55;
   for(let k=0;k<samples&&this.tails.count<this.tailBudget;k++){
    const newer=Math.max(0,p.age-trail*k/samples),older=Math.max(0,p.age-trail*(k+1)/samples);
    if(newer===older)continue;sampleStrand(p,newer,this.b);sampleStrand(p,older,this.c);
    this.tails.segment(this.b,this.c,(.022+.020*fade)*(this.quality==='mobile'?1.15:1.35),p.color,fade*twinkle*(1-k/samples)*.58,camera);
   }
  }
  this.active=live;this.peakActive=Math.max(this.peakActive,live);this.heads.finish();this.tails.finish();
  for(const r of this.reflections){r.strength*=Math.exp(-dt*.66);r.mat.opacity=.21*r.strength;r.mesh.visible=r.strength>.015;}
  this.heads.material.opacity=ordinaryOpacity;this.tails.material.opacity=ordinaryOpacity;
  for(const r of this.reflections){r.mat.opacity*=ordinaryOpacity;r.mesh.visible&&=drawOrdinary;}
  // The same sea-ripple reflection used by the other shells catches the live
  // violet crown. Keep geometry and light in the island's existing scene.
  if(this.vortex.visible){
   const sea=this.reflections.find(r=>r.key==='blue');
   sea.mesh.position.set(16,.39,-39);sea.mat.opacity=Math.max(sea.mat.opacity,.065*this.vortex.mix*(.4+.6*Math.max(this.vortex.flash,.25)));sea.mesh.visible=true;
  }
  this.heads.mesh.visible=ordinaryOpacity>.001&&this.heads.count>0;
  this.tails.mesh.visible=ordinaryOpacity>.001&&this.tails.count>0;
  this.group.visible=ordinaryOpacity>.001||this.vortex.visible;
  if(this.age>=42.8&&live===0){this.completed++;this.stop();return true;}return false;
 }
 diagnostics(){return{age:this.age,duration:42.8,quality:this.quality,downgraded:this.downgraded,burstCount:this.burstCount,active:this.active,peakActive:this.peakActive,budget:this.budget,tailSegments:this.tails.count,tailBudget:this.tailBudget,drawMeshes:Number(this.heads.mesh.visible)+Number(this.tails.mesh.visible)+this.reflections.filter(r=>r.mesh.visible).length+this.vortex.diagnostics().drawMeshes,completed:this.completed,birthdayColor:this.birthdayColor,vortex:this.vortex.diagnostics()}}
}
