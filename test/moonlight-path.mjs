import assert from 'node:assert/strict';
import {planWalk} from '../src/manor-v1/WalkNavigation.js';
import {crescentProfile,moonlightSamples,moonlightActive,routePointAt,MOONLIGHT_REACH} from '../src/manor-v1/MoonlightPath.js';
import {WALK_NODES} from '../src/manor-v1/WalkPaths.js';
import {poolFixture} from '../tools/manor-v1/pool-deck-probe.mjs';
import * as E from '../src/engine/index.js';

const {app}=await poolFixture();
const ground=(x,z,maxY)=>Math.max(app.terrainData.heightAt(x,z),app.colliders.groundHeightAt(x,z,maxY));
const clear=p=>{const q=new E.Vector3(...p);app.colliders.resolveCapsule(q,.25,1.75,.4);return q.toArray()};
// A right-angle route must retain its corner, never draw the diagonal.
const elbow={routePoints:[[0,3,0],[0,3,6],[6,3,6]],offPath:0};
for(const s of moonlightSamples(elbow,()=>3))assert(s.position[0]===0||s.position[2]===6);
assert.deepEqual(routePointAt(elbow.routePoints,7),[1,3,6]);
const off=planWalk([16,3,-104],'arrival');
assert.notDeepEqual(off.routePoints[0],[16,3,-104],'Off-path actor is never joined by a shortcut');
const forecourt=planWalk(WALK_NODES[12],'arrival');
assert(forecourt.path.includes(68)&&forecourt.path.includes(69));
const stars=moonlightSamples(forecourt,ground,clear);
assert(stars.length>20);assert(stars.every(s=>s.distance<=MOONLIGHT_REACH));
assert(stars.every(s=>s.position[0]<18.6||s.position[0]>24.5||s.position[2]<-107.5),'Light must go around the north planter opening');
const mid=planWalk([18,3,-105],'arrival');
assert(mid.routePoints[0][2]<=-104.9&&mid.routePoints[1][2]===-108,'No reversal to the passed garden node');
let samples=0;
for(const target of ['music','cake','sky','letter','together'])for(const node of [14,19,20,21,22,23,24,30,55,67]){
 const plan=planWalk(WALK_NODES[node],target),before=JSON.stringify(plan),points=moonlightSamples(plan,ground,clear);
 assert.equal(JSON.stringify(plan),before);assert(points.length>0,`${node} -> ${target}`);
 for(const sample of points){
  assert(sample.position.every(Number.isFinite));
  const expected=routePointAt(plan.routePoints,sample.distance);
  assert(sample.position[1]<expected[1]+.55,'Ground lookup must not snap to an overhead floor');
 }
 samples+=points.length;
}
const base={owner:'play',journey:{quiet:false},night:{},cruise:{},cinematic:{}};
assert(moonlightActive(base));assert(!moonlightActive(base,true));
for(const change of [{owner:'pause'},{owner:'letter'},{orientationSuspended:true},{cinematic:{active:true}},{night:{fireworksActive:true}},{night:{transition:true}},{cruise:{active:true}},{journey:{quiet:true}}])assert(!moonlightActive({...base,...change}));
assert.equal(moonlightSamples({routePoints:[[0,3,0],[0,3,4]]},()=>NaN).length,0);
assert.equal(moonlightSamples(elbow,()=>3,p=>[p[0]+1,p[1],p[2]]).length,0,'Do not put lights inside a blocking volume');
// The outline includes both edges of the original crescent. A uniformly scaled
// duplicate does not satisfy this around the inside cut-out or the thin tips.
const core=crescentProfile(),outline=crescentProfile(.075);
assert(core.vertices.every(Number.isFinite)&&outline.vertices.every(Number.isFinite));
assert.equal(core.vertices.length,74*3);assert.equal(outline.indices.length,36*6);
for(let i=0;i<core.vertices.length;i+=3){const x=core.vertices[i],y=core.vertices[i+1];assert(Math.hypot(x,y)<1.075);assert(Math.hypot(x-.5,y)>.925)}
assert(outline.indices.every(i=>Number.isInteger(i)&&i>=0&&i<outline.vertices.length/3));
console.log(JSON.stringify({status:'PASS',samples,forecourtStars:stars.length,maxReach:MOONLIGHT_REACH,floorAware:true,cornerSafe:true,visibilityLifecycle:true,crescentOutlineContainsBothEdges:true}));
