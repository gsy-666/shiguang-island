import fs from 'node:fs';
import assert from 'node:assert/strict';
import {parseGLB} from '../src/engine/loaders/GLTF.js';
import {Matrix4,Vector3,Quaternion} from '../src/engine/math/index.js';
import {TacticalActor} from '../src/manor-v1/TacticalActor.js';
const bytes=fs.readFileSync('public/birthday/traveler.glb'),gltf=parseGLB(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
const model={gltf,local:[],parent:new Int32Array(gltf.nodes.length).fill(-1),order:[]};
function visit(i){model.order.push(i);for(const c of gltf.nodes[i].children){model.parent[c]=i;visit(c)}}gltf.roots.forEach(visit);
new TacticalActor(model);
const clip=gltf.animations.find(a=>a.name==='Idle'),names=new Map(gltf.nodes.map((n,i)=>[n.name,i]));
function idle(time){
 model.local=gltf.nodes.map(n=>({t:[...n.t],r:[...n.r],s:[...n.s]}));
 for(const c of clip.channels){let i=0;while(i<c.times.length-2&&c.times[i+1]<time)i++;const j=Math.min(i+1,c.times.length-1),u=Math.max(0,Math.min(1,(time-c.times[i])/(c.times[j]-c.times[i]||1))),key={translation:'t',rotation:'r',scale:'s'}[c.path],n=key==='r'?4:3,a=Array.from(c.values.slice(i*n,(i+1)*n)),b=Array.from(c.values.slice(j*n,(j+1)*n));model.local[c.node][key]=key==='r'?new Quaternion().fromArray(a).slerp(new Quaternion().fromArray(b),u).toArray():a.map((x,k)=>x+(b[k]-x)*u)}
}
function points(){const world=[];for(const i of model.order){const l=model.local[i],mat=new Matrix4().compose(new Vector3().fromArray(l.t),new Quaternion().fromArray(l.r),new Vector3().fromArray(l.s));world[i]=model.parent[i]<0?mat:mat.premultiply(world[model.parent[i]])}return name=>new Vector3().setFromMatrixPosition(world[names.get(name)]).multiplyScalar(1.2)}
let samples=0;const records=[];
for(let frame=0;frame<20;frame++){
 const time=clip.duration*frame/20;
 idle(time);const before=JSON.stringify(model.local);model.seatBlend=0;model.poseModifier(model);assert.equal(JSON.stringify(model.local),before,'Standing pose changed');
 for(const blend of [.1,.5,1]){
  idle(time);model.seatBlend=blend;model.poseModifier(model);const p=points();assert(model.local.every(l=>[...l.t,...l.r].every(Number.isFinite)));samples++;
  if(blend===1){const hip=p('Hips'),left=p('LeftLeg'),right=p('RightLeg');assert(hip.y>.80&&hip.y<.97,'Hips do not meet cushion height');assert(left.z>hip.z+.35&&right.z>hip.z+.35,'Knees splay sideways rather than bending forward');assert(Math.abs(left.x-right.x)<.40,'Knees too far apart');for(const side of ['Left','Right']){const knee=p(side+'Leg'),foot=p(side+'Foot'),toe=p(side+'ToeBase');assert(Math.abs(knee.x-foot.x)<.02&&Math.abs(knee.z-foot.z)<.02,'Shins not vertical');assert(toe.y>-.02,'Foot below floor')}records.push({time,hip:hip.toArray(),knees:[left.toArray(),right.toArray()]})}
 }
}
console.log(JSON.stringify({status:'pass',samples,standingUnchanged:true,rig:'Actual traveler.glb, 20 idle phases and three seated blend weights',records},null,2));
