import assert from 'node:assert/strict';
import fs from 'node:fs';
import {villaFixture,walkProbe} from '../tools/manor-v1/scene-audit.mjs';

const {app}=await villaFixture();
const floor=6.6,checks=[];
let seamCrossings=0,edgePushes=0;
// Cross the room/balcony join at intervals, both ways. Use the actual
// colliders without the game's drop guard so missing floor support is exposed.
for(let z=-98.8;z<=-95.16;z+=.07)for(const direction of [-1,1]){
 const start=[direction>0?28.9:29.20,floor,z],r=walkProbe(app,start,[direction*.3,0]);
 assert(r.trail.every(p=>Math.abs(p[1]-floor)<1e-6),'Floor join loses support at '+JSON.stringify({start,end:r.end}));
 assert(Math.abs(r.end[0]-(start[0]+direction*.3))<.02,'Room/balcony join blocked at '+JSON.stringify(start));
 seamCrossings++;
}
checks.push('Room-to-balcony join has continuous support in both directions');
// The former unsupported balcony boundaries must physically stop the walker.
for(let z=-99;z<=-95.35;z+=.07){const r=walkProbe(app,[31.9,floor,z],[1.4,0]);assert(r.trail.every(p=>Math.abs(p[1]-floor)<1e-6),'East edge fall '+z);assert(r.end[0]<32.2);edgePushes++}
for(let x=29.65;x<=31.99;x+=.07)for(const north of [true,false]){const r=walkProbe(app,[x,floor,north?-95.4:-98.85],[0,north?1.2:-1.2]);assert(r.trail.every(p=>Math.abs(p[1]-floor)<1e-6),'Balcony end fall '+x);edgePushes++}
checks.push('Balcony sides stop the capsule before a drop, without relying on drop rejection');
// Confirm the visible slabs and their walkable surfaces share the same top.
const slabs=app.colliders.boxes.filter(b=>['villa-upper-floor','villa-sea-balcony','villa-upper-landing','villa-stair-bridge'].includes(b.tag));
let supportSamples=0;
for(const b of slabs)for(let x=b.center.x-b.half.x+.015;x<b.center.x+b.half.x;x+=.08)for(let z=b.center.z-b.half.z+.015;z<b.center.z+b.half.z;z+=.08){assert(Math.abs(app.colliders.groundHeightAt(x,z,floor+.01)-floor)<1e-6,'Visible slab lacks support');supportSamples++}
checks.push('Every sampled point of the four visible upper slabs has floor support');
const old=JSON.parse(fs.readFileSync('evidence/interaction-audit-v1-20261012/geometry-before.json','utf8'));
const oldFalls=old.walking.filter(r=>r.name.startsWith('balcony')).map(({name,start,end,maxDrop})=>({name,start,end,maxDrop}));
console.log(JSON.stringify({status:'pass',checks,seamCrossings,edgePushes,supportSamples,oldVersionEvidence:oldFalls,method:'Current actual Villa geometry and capsule solver, without movement drop guard. Archived old-version baseline is shown separately, not represented as a new browser run.'},null,2));
