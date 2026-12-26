import assert from 'node:assert/strict';
import * as E from '../src/engine/index.js';
import {FestivalFireworks,FESTIVAL_SHOTS,sampleStrand} from '../src/manor-v1/FestivalFireworks.js';
const scene=new E.Scene(),camera={position:new E.Vector3(26,6,-88)};
const bursts=[];const f=new FestivalFireworks({scene,camera},s=>bursts.push(s));
assert.equal(FESTIVAL_SHOTS.length,17);assert.deepEqual(new Set(FESTIVAL_SHOTS.map(s=>s.style)),new Set(['chrysanthemum','peony','willow']));
assert(FESTIVAL_SHOTS.every((s,i,a)=>i===0||s.at>=a[i-1].at));
assert(f.launch('blue'));assert.equal(f.launch('pink'),false);
let peakTails=0,peakSparks=0;
for(let i=0;i<2600;i++){f.update(1/60);peakTails=Math.max(peakTails,f.tails.count);peakSparks=Math.max(peakSparks,f.active);assert(f.active<=f.budget);assert(f.tails.count<=f.tailBudget);for(const p of f.pool)if(p.life>0){const q=sampleStrand(p,p.age,{});assert([q.x,q.y,q.z].every(Number.isFinite));}}
assert.equal(f.completed,1);assert.equal(bursts.length,17);assert.equal(bursts.at(-1).colorKey,'blue');assert.equal(f.age,-1);
assert(f.launch('pink'));f.update(4);f.stop();assert.equal(f.active,0);assert.equal(f.heads.count,0);assert.equal(f.tails.count,0);assert(f.reflections.every(r=>r.mat.opacity===0&&!r.mesh.visible));
f.quality='mobile';f.budget=280;f.tailBudget=700;assert(f.launch('gold'));for(let i=0;i<2600;i++){f.update(1/60);assert(f.active<=280);assert(f.tails.count<=700)}assert.equal(f.completed,2);
assert(f.launch('gold'));f.update(40);assert.equal(f.burstCount,17);assert(f.active<=280);assert(f.pool.filter(p=>p.life>0).every(p=>p.age===40-p.startedAt));f.update(3);assert.equal(f.age,-1);assert.equal(f.completed,3);
console.log(JSON.stringify({status:'pass',shots:17,duration:f.diagnostics().duration,desktopPeakSparks:peakSparks,desktopPeakTailSegments:peakTails,drawMeshLimit:6,mobileBudget:280,mobileTailBudget:700}));
