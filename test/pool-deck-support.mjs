import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as E from '../src/engine/index.js';
import {poolFixture,walk} from '../tools/manor-v1/pool-deck-probe.mjs';
import {WALK_NODES,WALK_EDGES} from '../src/manor-v1/WalkPaths.js';

const {app,villa}=await poolFixture(),checks=[];
const slabs=app.colliders.boxes.filter(b=>['villa-ground-floor','villa-pool-deck','villa-pool-lounge-deck'].includes(b.tag));
const under=p=>slabs.filter(b=>Math.abs(p[0]-b.center.x)<b.half.x-1e-7&&Math.abs(p[2]-b.center.z)<b.half.z-1e-7&&p[1]<b.top-.005&&p[1]>b.top-.8);
const before=JSON.parse(fs.readFileSync('evidence/pool-deck-support-v2-20261013/before-probe.json','utf8'));
assert.equal(before.cases.filter(c=>c.enteredDeck&&c.burial>.5).length,2);
for(const c of before.cases){const r=walk(app,c.start,[27.5,c.start[2]]);assert(!r.trail.some(p=>under(p).length),'Former low-side entry still passes below slab');if(c.start[2]<-84.6)assert(r.end[0]<=25.601);else assert(r.end[1]>=3.399)}
checks.push('Former low-side entries now stop at the solid slab or climb the new west steps without burial');

let approaches=0;
// Sample all four faces of every raised ground slab, including seams and
// corners. Start on actual procedural terrain; neighbouring floors may overlap.
for(const b of slabs)for(const axis of ['x','z'])for(const sign of [-1,1])for(let u=-.98;u<=.98;u+=.07){
 const other=axis==='x'?'z':'x',p=b.center.clone();p[axis]+=sign*(b.half[axis]+.6);p[other]+=u*b.half[other];
 p.y=app.terrainData.heightAt(p.x,p.z);villa.recoverGroundPenetration(p);
 const target=[p.x,p.z];target[axis==='x'?0:1]-=sign*1.2;
 const r=walk(app,p.toArray(),target);
 assert(!r.trail.some(q=>under(q).length),JSON.stringify({face:b.tag,axis,sign,start:p.toArray(),bad:r.trail.find(q=>under(q).length)}));
 approaches++;
}
checks.push('Low-side and corner approaches cannot leave feet below any visible ground slab');

let start=[27.5,3.4,-83.85],routeSamples=0;
// Clockwise ring, pavilion join, sea steps, then the same route backward.
const route=[[27.5,-90.7],[32.7,-90.7],[32.7,-84.1],[30,-84.1],[30,-81.1],[30,-84.1],[32.7,-84.1],[32.7,-84.7],[33.4,-84.7],[33.4,-86.4],[32.7,-86.4],[32.7,-90.7],[27.5,-90.7],[27.5,-83.85]];
for(const target of [...route,...route.slice(0,-1).reverse(),[27.5,-83.85]]){
 const r=walk(app,start,target);assert(Math.hypot(r.end[0]-target[0],r.end[2]-target[1])<.025,'Route blocked '+JSON.stringify({start,target,end:r.end}));
 assert(!r.trail.some(p=>under(p).length),'Route sank');routeSamples+=r.trail.length;start=r.end;
}
checks.push('Pool ring, pavilion joins and shore steps remain walkable in both directions');

let guidedEdges=0;
for(const [a,b]of WALK_EDGES.filter(([a,b])=>[a,b].some(i=>(i>=49&&i<=58)||i>=64)))for(const [from,to]of [[a,b],[b,a]]){
 const p=WALK_NODES[from].slice();p[1]=Math.max(app.terrainData.heightAt(p[0],p[2]),app.colliders.groundHeightAt(p[0],p[2],p[1]+.42));
 const t=WALK_NODES[to],r=walk(app,p,[t[0],t[2]]);
 assert(Math.hypot(r.end[0]-t[0],r.end[2]-t[2])<.04,'Guided edge blocked '+JSON.stringify({from,to,p,end:r.end}));
 assert(!r.trail.some(p=>under(p).length),'Guided route below deck');guidedEdges++;
}
checks.push('Every pool guidance edge is walked against actual geometry in both directions, including west steps and sea facade');

let recoveries=0;
for(const b of slabs)for(const delta of [.10,.41,.54,.7]){
 const p=b.center.clone();p.y=b.top-delta;
 assert(villa.recoverGroundPenetration(p));assert(p.y>=b.top-1e-7);
 assert.equal(villa.recoverGroundPenetration(p),false,'Migration repeats on supported position');recoveries++;
}
for(const pos of [[25.4,2.8,-86],[30.15,2.85,-87],[25,6.6,-96],[25,3.4,-96],[27.5,1,-85],[50,2.8,-70]]){
 const p=new E.Vector3(...pos);assert.equal(villa.recoverGroundPenetration(p),false,'Unrelated position changed '+pos);assert.deepEqual(p.toArray(),pos);
}
checks.push('Old low-foot positions recover once; sand, basin, upstairs, valid floor and far-below points stay unchanged');
assert.equal(app.colliders.groundHeightAt(30.15,-87,3.5),-Infinity,'Invisible pool surface reintroduced');
for(const start of [[27.6,3.4,-87],[32.7,3.4,-87],[30.15,3.4,-90.3],[30.15,3.4,-83.6]]){
 const r=walk(app,start,[30.15,-87]);assert(Math.hypot(r.end[0]-30.15,r.end[2]+87)>1.6);assert(r.trail.every(p=>p[1]>=3.399));
}
checks.push('Basin remains closed by coping boundaries without an invisible walking plane');
console.log(JSON.stringify({status:'pass',checks,approaches,routeSamples,guidedEdges,recoveries,terrain:'Real TerrainData with formal Village flattening and exclusions'},null,2));
