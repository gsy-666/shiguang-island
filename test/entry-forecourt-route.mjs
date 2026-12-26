import assert from 'node:assert/strict';
import {poolFixture,walk} from '../tools/manor-v1/pool-deck-probe.mjs';
import {WALK_NODES,WALK_EDGES} from '../src/manor-v1/WalkPaths.js';
import {planWalk} from '../src/manor-v1/WalkNavigation.js';

const {app,villa}=await poolFixture();
// Reproduce the public-browser obstruction against the actual new planter.
const stuck=walk(app,[18,app.terrainData.heightAt(18,-103.711),-103.711],[25,-103.711]);
assert(stuck.end[0]<20,'Reproduction should meet the existing west forecourt border');
assert(!WALK_EDGES.some(([a,b])=>a===12&&b===13||a===13&&b===12));
const route=planWalk(WALK_NODES[12],'arrival');
assert(route.path.includes(68)&&route.path.includes(69),'Arrival must go around the open end');
let edges=0,samples=0;
for(const [a,b]of [[11,12],[12,68],[68,69],[69,13],[13,14]])for(const[from,to]of[[a,b],[b,a]]){
 const p=WALK_NODES[from].slice();
 p[1]=Math.max(app.terrainData.heightAt(p[0],p[2]),app.colliders.groundHeightAt(p[0],p[2],p[1]+.42));
 for(let n=0;n<90;n++)villa.update({x:p[0],y:p[1],z:p[2]},1/60);
 const t=WALK_NODES[to],r=walk(app,p,[t[0],t[2]]);
 assert(Math.hypot(r.end[0]-t[0],r.end[2]-t[2])<.04,JSON.stringify({from,to,p,end:r.end}));
 assert(r.trail.every(q=>q.every(Number.isFinite)));
 edges++;samples+=r.trail.length;
}
console.log(JSON.stringify({status:'PASS',edges,samples,oldObstruction:stuck.end,method:'Actual formal terrain, Village, forecourt border, production capsule and height query; route traversed in both directions'}));
