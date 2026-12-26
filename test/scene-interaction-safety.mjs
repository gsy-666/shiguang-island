import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as E from '../src/engine/index.js';
import {constrainCamera} from '../src/birthday/CameraCollision.js';
import {villaFixture,walkProbe,cameraMethod} from '../tools/manor-v1/scene-audit.mjs';

const {app,villa}=await villaFixture(),checks=[];
for(const[name,start,delta]of [
 ['balcony east',[31.7,6.6,-97],[1.5,0]],['balcony north',[31.2,6.6,-95.3],[0,1.2]],
 ['stair east',[21.82,4.84,-96],[1.5,0]],['stair west',[21.82,4.84,-96],[-1.5,0]],
 ['bed',[27.35,6.6,-96.2],[0,-1.6]],['music table',[30.15,6.6,-97.2],[0,-1]]
]){
 const r=walkProbe(app,start,delta);assert(r.maxDrop<.18,name+' drops the walker');
 assert(Math.hypot(r.end[0]-start[0],r.end[2]-start[2])<Math.hypot(...delta)-.2,name+' can be crossed');checks.push(name+' physically blocks crossing');
}
// Traverse every step in both directions, including the turn across the top bridge.
let pos=new E.Vector3(21.82,3.4,-98.5),worst=0;
for(const target of [[21.82,-92.7],[23.2,-93.2],[21.82,-92.7],[21.82,-98.5]]){
 const start=pos.clone(),r=walkProbe(app,start.toArray(),[target[0]-start.x,target[1]-start.z]);pos.fromArray(r.end);
 assert(Math.hypot(pos.x-target[0],pos.z-target[1])<.15,'New rails block stair/bridge access');worst=Math.max(worst,r.maxDrop);
}
assert(worst<=.161);checks.push('stairs up, top bridge and stairs down remain passable');
// A closed door is physical. It slides away before a visitor enters the doorway.
const door=app.colliders.boxes.find(b=>b.tag==='villa-sliding-door');assert(door);
for(let n=0;n<90;n++)villa.update(new E.Vector3(25,3.2,-102.5),1/60);
assert(villa.entryOpen>.99);assert(villa.entryDoors.every(d=>Math.abs(d.collider.center.x-25)>2.2));
const entry=walkProbe(app,[25,3.2,-102.5],[0,2.7]);assert(entry.end[2]>-100);checks.push('automatic entrance clears the actual doorway and walking capsule');
for(let n=0;n<120;n++)villa.update(new E.Vector3(25,2.8,-115),1/60);
assert(villa.entryOpen<.001);checks.push('entrance closes after the visitor moves away');
villa.update(new E.Vector3(29.15,6.6,-97.6));
assert.equal(villa.nearest(new E.Vector3(29.15,6.6,-97.6)).id,'music');
assert.equal(villa.nearest(new E.Vector3(29.3,6.6,-96.7)).id,'seat');
checks.push('music and seat can be selected independently from their actual approach');

function intersects(p,b,pad=.02){
 if(b.cameraGroup&&!b.cameraGroup.visible)return false;
 if(!(b.solid||b.walkable||b.cameraOnly))return false;
 const[x,z]=app.colliders._toLocal(b,p.x,p.z);
 return Math.abs(x)<b.half.x+pad&&Math.abs(z)<b.half.z+pad&&p.y>b.bottom-pad&&p.y<b.top+pad;
}
const camera=cameraMethod();let samples=0,minDistance=Infinity;
for(const start of [[25,3.4,-98.2],[29,3.4,-97],[23.5,6.6,-96],[29.15,6.6,-98],[21.82,4.84,-96],[32.1025,6.6,-96.944]]){
 app.player={position:new E.Vector3(...start)};villa.update(app.player.position);
 for(const pitch of [.02,.3,.62])for(const distance of [1.8,4.1,6]){
  const g={app,owner:'play',yaw:0,pitch,distance,cameraPos:null};
  for(let n=0;n<96;n++){
   g.yaw=n*Math.PI/24;camera.call(g,1/60);samples++;
   assert(app.camera.position.toArray().every(Number.isFinite));
   const hits=app.colliders.boxes.filter(b=>intersects(app.camera.position,b));
   assert.equal(hits.length,0,JSON.stringify({start,pitch,distance,yaw:g.yaw,camera:app.camera.position.toArray(),hits:hits.map(b=>b.tag)}));
   minDistance=Math.min(minDistance,g.cameraDistance);
  }
 }
}
checks.push(`${samples} moving camera samples avoid walls, slabs, ceilings and rails`);
app.player={position:new E.Vector3(32.1025,6.6,-96.944)};villa.update(app.player.position);
const edge={app,owner:'play',yaw:-Math.PI/2,pitch:.2,distance:6,cameraPos:null};
for(let i=0;i<60;i++)camera.call(edge,1/60);
assert(edge.cameraDistance>1.3,'Bench squeezes the camera into the player at balcony edge');
checks.push('low furniture lifts the camera boom before it becomes a torso close-up');
const previewBody=fs.readFileSync('src/manor-v1/Game.js','utf8').replace(/\r/g,'').match(/ cameraPreview\(dt\)\{([\s\S]*?)\n \}\n diagnostics/)[1];
const preview=new Function('E','constrainCamera','return function(dt){'+previewBody+'}')(E,constrainCamera);
app.player={position:new E.Vector3(24.4,6.6,-97.85)};villa.update(app.player.position);
const mirror={app,cameraPos:null};
for(let i=0;i<8;i++){mirror.heading=i*Math.PI/4;for(let f=0;f<40;f++)preview.call(mirror,1/60);assert(mirror.cameraPos.distanceTo(app.player.position)>2.6);assert(!app.colliders.boxes.some(b=>intersects(app.camera.position,b)))}
checks.push('mirror rotations keep a clear full-body camera instead of orbiting into the wardrobe');
// A thin obstacle between two sample points must still stop the lens.
const thin={boxes:[{center:new E.Vector3(0,2,2.123),half:new E.Vector3(5,5,.002),cos:1,sin:0,solid:true}],cylinders:[]};
const target=new E.Vector3(0,2,0),wanted=new E.Vector3(0,2,6),safe=constrainCamera({colliders:thin,terrainData:{heightAt:()=>-10}},target,wanted);
assert(safe.z<1.96);checks.push('swept volume catches thin glazing at maximum zoom');
console.log(JSON.stringify({status:'pass',checks,samples,minDistance,worstStairDrop:worst},null,2));
