import assert from 'node:assert/strict';
import * as E from '../src/engine/index.js';
import {TerrainData} from '../src/world/TerrainData.js';
import {Colliders} from '../src/world/Colliders.js';
import {villaFixture,walkProbe} from '../tools/manor-v1/scene-audit.mjs';
import {TOGETHER_SEAT_LAYOUT,buildTogetherSeatSetting,togetherSeatGround} from '../src/manor-v1/TogetherSeatSetting.js';
import {WALK_NODES,WALK_EDGES} from '../src/manor-v1/WalkPaths.js';
import {planWalk} from '../src/manor-v1/WalkNavigation.js';

const terrain=new TerrainData(),{app,villa}=await villaFixture(terrain),checks=[];
// Works both before and after the production Villa integration lands.
const setting=buildTogetherSeatSetting(villa),existing=villa.colliders.filter(b=>!setting.solids.includes(b));
assert(setting);assert.equal(buildTogetherSeatSetting(villa),setting);
assert.equal(villa.interactions.filter(i=>i.id==='together').length,1);
assert.equal(setting.drinkCenters.length,2);assert.equal(setting.chairSolids.length,2);
assert.equal(setting.deck.walkable,true);assert.equal(setting.deck.solid,true);
assert(Math.abs(setting.ground.floor-setting.deck.top)<1e-9);
assert(setting.ground.floor-setting.ground.minimumTerrain<.34);
checks.push('Actual terrain supports a solid low deck; two chairs, two drinks and one interaction are created only once');

assert.equal(togetherSeatGround({heightAt:()=>-.01}),null);
assert.equal(togetherSeatGround({heightAt:(x,z)=>z}),null);
assert.equal(togetherSeatGround({heightAt:()=>NaN}),null);
checks.push('Water, excessive slopes and missing terrain fail closed');

const top=setting.ground.floor,d=TOGETHER_SEAT_LAYOUT.deck;
let supportSamples=0;
for(let x=d.x-d.width/2+.02;x<=d.x+d.width/2-.02;x+=.10)
 for(let z=d.z-d.depth/2+.02;z<=d.z+d.depth/2-.02;z+=.10){
  assert.equal(app.colliders.groundHeightAt(x,z,top+.01),top);
  assert(top>terrain.heightAt(x,z));supportSamples++;
 }
for(const newer of setting.solids)for(const older of existing){
 if(!older.solid&&!older.walkable)continue;
 const overlapX=Math.abs(newer.center.x-older.center.x)<newer.half.x+older.half.x;
 const overlapZ=Math.abs(newer.center.z-older.center.z)<newer.half.z+older.half.z;
 assert(!(overlapX&&overlapZ),'Existing villa geometry overlaps '+newer.tag+' / '+older.tag);
}
checks.push(supportSamples+' deck support probes; no overlap with any existing villa collision surface');

let start=[30,terrain.heightAt(30,-78),-78];
const route=[[30,-75],[30,-72],[27,-72.9],[26.55,-72.82],[27,-72.9],[30,-72],[30,-75],[30,-78]];
const trail=[];
for(const [x,z]of route){
 const result=walkProbe(app,start,[x-start[0],z-start[2]]);
 assert(Math.hypot(result.end[0]-x,result.end[2]-z)<.015,JSON.stringify({start,target:[x,z],end:result.end}));
 assert(result.maxDrop<.34);start=result.end;trail.push(start);
}
assert.equal(app.colliders.groundHeightAt(setting.approach.x,setting.approach.z,top+.01),top);
const probe=setting.approach.clone();assert.equal(app.colliders.resolveCapsule(probe,.25,1.75,.4),false);
assert.deepEqual(probe.toArray(),setting.approach.toArray());
checks.push('Eight actual capsule routes preserve the shore path and reach/leave the clear front aisle without clipping or a large drop');

// Include the through-route, not only the new destination: the old arrival
// diagonal [5,6,7] went through the second chair and table after this addition.
const nearDeck=([a,b])=>{
 const p=WALK_NODES[a],q=WALK_NODES[b],margin=.5;
 return Math.min(p[0],q[0])<=d.x+d.width/2+margin&&Math.max(p[0],q[0])>=d.x-d.width/2-margin&&
  Math.min(p[2],q[2])<=d.z+d.depth/2+margin&&Math.max(p[2],q[2])>=d.z-d.depth/2-margin;
};
const changedEdges=[[5,6],[6,60],[60,59],[59,7],[7,8]],edgeKeys=new Set(),navigationEdges=[];
for(const edge of[...WALK_EDGES.filter(nearDeck),...changedEdges]){
 const key=edge.slice().sort((a,b)=>a-b).join(':');
 if(!edgeKeys.has(key)){edgeKeys.add(key);navigationEdges.push(edge)}
}
let navigationDirections=0;
for(const [a,b]of navigationEdges)for(const [from,to]of[[a,b],[b,a]]){
 const first=WALK_NODES[from],last=WALK_NODES[to];
 const y=Math.max(terrain.heightAt(first[0],first[2]),app.colliders.groundHeightAt(first[0],first[2],first[1]+.42));
 const result=walkProbe(app,[first[0],y,first[2]],[last[0]-first[0],last[2]-first[2]]);
 assert(Math.hypot(result.end[0]-last[0],result.end[2]-last[2])<.015,'Guidance edge blocked '+JSON.stringify({from,to,end:result.end,target:last}));
 assert(result.maxDrop<.34,'Guidance edge drops unexpectedly '+from+'→'+to);navigationDirections++;
}
const arrival=planWalk(WALK_NODES[5],'arrival');
assert(arrival.path.includes(60)&&arrival.path.includes(59));
assert(!arrival.path.includes(67),'Arrival must not enter the seated destination');
checks.push(navigationDirections+' navigation edge directions (all nearby edges plus changed arrival links) are physically clear; default arrival follows the shore gate');

let furnitureChecks=0;
for(const b of setting.solids.filter(b=>b!==setting.deck))for(const axis of['x','z'])for(const sign of[-1,1]){
 const isolated=new Colliders();isolated.boxes=[b];
 const p=b.center.clone();p.y=top;p[axis]+=sign*(b.half[axis]+.55);
 for(let step=0;step<130;step++){p[axis]-=sign*.02;isolated.resolveCapsule(p,.25,1.75,.4)}
 assert(sign*(p[axis]-b.center[axis])>=b.half[axis]+.249,b.tag+' does not block '+axis+sign);furnitureChecks++;
}
checks.push(furnitureChecks+' isolated furniture approach probes prevent standing inside either chair, drinks table or lantern');

// At full blend the seated capsule is intentionally within its chair proxy;
// only the sitting owner can place it here. Its original foot datum is the
// real deck and the existing pose has a +0.775 m cushion support.
for(const chair of TOGETHER_SEAT_LAYOUT.chairs){
 assert.equal(app.colliders.groundHeightAt(chair.x,chair.z,top+.01),top);
 assert.equal(TOGETHER_SEAT_LAYOUT.cushionTop,.775);
}
assert(setting.approach.z>setting.seatPosition.z+.8);
assert(setting.companionPosition.x-setting.seatPosition.x>1.6);
for(const p of[setting.cameraPosition,setting.lookAt])assert(p.toArray().every(Number.isFinite));
assert(setting.cameraPosition.y>terrain.heightAt(setting.cameraPosition.x,setting.cameraPosition.z)+1.5);
const target=setting.seatPosition.clone().add(new E.Vector3(0,1.65,0)),direction=target.clone().sub(setting.cameraPosition),distance=direction.length();direction.normalize();
assert(app.colliders.raycast(setting.cameraPosition,direction,distance)>=distance-.01,'Seated head is hidden by a solid object');
checks.push('Cushion height matches the existing seated rig; exact capsule support and side/rear camera stay above terrain and clear of obstructions');

console.log(JSON.stringify({status:'pass',checks,floor:top,deckRange:[setting.ground.minimumTerrain,setting.ground.maximumTerrain],seat:setting.seatPosition.toArray(),approach:setting.approach.toArray(),trail},null,2));
