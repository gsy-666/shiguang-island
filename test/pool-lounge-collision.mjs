import assert from 'node:assert/strict';
import * as E from '../src/engine/index.js';
import {Colliders} from '../src/world/Colliders.js';
import {villaFixture,walkProbe,cameraMethod} from '../tools/manor-v1/scene-audit.mjs';

const {app,villa}=await villaFixture(),checks=[];
const tags=['villa-pavilion-tea-table','villa-pool-lounger','villa-pool-lounger-back','villa-pavilion-planter','villa-pavilion-post','villa-pavilion-post-base','villa-coffee-table'];
const solids=app.colliders.boxes.filter(b=>tags.includes(b.tag));
assert.equal(solids.filter(b=>b.tag==='villa-pool-lounger').length,4);
// Isolate each real furniture proxy so a neighbouring wall cannot make a
// missing/ignored furniture collider look like a successful blocking check.
for(const b of solids)for(const axis of ['x','z'])for(const sign of [-1,1]){
 const col=new Colliders();col.boxes=[b];
 const y=b.tag==='villa-coffee-table'?3.4:b.center.x<32?3.4:3.43;
 const p=b.center.clone();p.y=y;p[axis]+=sign*(b.half[axis]+.55);
 for(let i=0;i<150;i++){p[axis]-=sign*.025;col.resolveCapsule(p,.25,1.75,.4)}
 assert(sign*(p[axis]-b.center[axis])>=b.half[axis]+.249,b.tag+' crossed on '+axis+sign);
 checks.push(b.tag+' blocks '+axis+sign);
}
// Flag is opt-in: old step geometry retains its existing behaviour, and
// being physically above a non-stepable object does not trap the capsule.
const col=new Colliders(),center=new E.Vector3(0,.1,0),half=new E.Vector3(.3,.1,.3);
col.addBox(center,half);let p=new E.Vector3(0,0,0);assert(!col.resolveCapsule(p,.25,1.75,.4));
col.boxes[0].allowStep=false;p.set(0,0,0);assert(col.resolveCapsule(p,.25,1.75,.4));
p.set(0,.21,0);assert(!col.resolveCapsule(p,.25,1.75,.4));checks.push('legacy stepping preserved; explicit furniture blocks only below its top');

// Continuous ring around the table, through the new sofa gap, past both
// pavilion loungers, back to the pool, then down/up the existing shore steps.
let start=[33.4,3.43,-85.66];
const route=[[33.4,-86.4],[34.92,-86.4],[34.92,-84.7],[33.4,-84.7],[33.4,-85.66],[33.4,-86.4],[34.75,-86.4],[34.75,-88.3],[34.75,-90.9],[33.8,-90.9],[33.8,-90.25],[33,-90.25],[33,-88],[32.6,-88],[32.6,-84],[30,-84],[30,-82.65],[30,-84],[32.6,-84],[33.4,-84.7]];
const trail=[];
for(const [x,z]of route){const r=walkProbe(app,start,[x-start[0],z-start[2]]);assert(Math.hypot(r.end[0]-x,r.end[2]-z)<.015,'Blocked route '+JSON.stringify({start,target:[x,z],end:r.end}));assert(r.maxDrop<.181,'Abnormal step');start=r.end;trail.push(start)}
checks.push('20 continuous waypoints around table and loungers, pool path and steps');
start=[27.5,3.4,-83.85];
for(const [x,z]of [[27.5,-86.5],[27.5,-90.7],[27.5,-86.5],[27.5,-83.85]]){const r=walkProbe(app,start,[x-start[0],z-start[2]]);assert(Math.hypot(r.end[0]-x,r.end[2]-z)<.015,'Existing pool guidance aisle blocked');start=r.end}
checks.push('existing guidance route beside pool remains clear in both directions');
const glass=walkProbe(app,[34.7,3.43,-83.9],[0,1.5]);assert(glass.end[2]<-83.68,'Pavilion end glass can be crossed');checks.push('end glass is a physical boundary');
const camera=cameraMethod();let samples=0;
for(const pos of trail){app.player={position:new E.Vector3(...pos)};villa.update(app.player.position);for(const pitch of [.02,.3,.62])for(const distance of [1.8,6]){
 const g={app,owner:'play',yaw:0,pitch,distance,cameraPos:null};
 for(let n=0;n<24;n++){g.yaw=n*Math.PI/12;camera.call(g,1/60);samples++;const c=app.camera.position;
  assert(c.toArray().every(Number.isFinite));
  const hits=app.colliders.boxes.filter(b=>{if(!(b.solid||b.walkable||b.cameraOnly)||b.cameraGroup&&!b.cameraGroup.visible)return false;const[x,z]=app.colliders._toLocal(b,c.x,c.z);return Math.abs(x)<b.half.x-.001&&Math.abs(z)<b.half.z-.001&&c.y>b.bottom+.001&&c.y<b.top-.001});
  assert(!hits.length,JSON.stringify({pos,pitch,distance,yaw:g.yaw,camera:c.toArray(),hits:hits.map(b=>b.tag)}));
 }
}}
console.log(JSON.stringify({status:'pass',checks,route:trail,cameraSamples:samples,furnitureApproachChecks:solids.length*4},null,2));
