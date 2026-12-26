import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as E from '../src/engine/index.js';
import {BoatModel} from '../src/world/BoatModel.js';
import {BoatController} from '../src/player/BoatController.js';
import {Player} from '../src/player/Player.js';
import {NativeSeaTrip} from '../src/manor-v1/NativeSeaTrip.js';
import {canResumeShoreWalk} from '../src/manor-v1/SeaTripState.js';
import {villaFixture} from '../tools/manor-v1/scene-audit.mjs';

class Element{
 constructor(){this.style={};this.hidden=false;this.nodes=new Map();this.classList={add(){}}}
 querySelector(s){if(!this.nodes.has(s))this.nodes.set(s,new Element());return this.nodes.get(s)}
 setAttribute(){}append(){}before(){}focus(){}remove(){}
}
globalThis.document={hidden:false,createElement:()=>new Element()};

// Exercise the actual shore movement guard, rather than a duplicated threshold.
// Holding the render/UI boundary lets this regression run without WebGPU.
const source=fs.readFileSync('src/manor-v1/Game.js','utf8').replace(/\r/g,'');
const line=source.match(/^\s*(p\.position\.x\+=dx\*this\.speed\*dt;.*)$/m);
assert(line,'Review Game movement extraction if its update shape changes');
const shoreMove=new Function('p','a','old','dx','dz','dt',line[1]);

async function fixture(heightAt){
 const {app,villa}=await villaFixture({heightAt});
 const query={next:0,version:1,resultTime:0,cpuValid:true,latency:0,cpu:new Float32Array(4096),resultInputs:new Float32Array(4096),allocate(n,count){const s=this.next;this.next+=count;return s},setPoint(i,x,z){this.resultInputs[i*4]=x;this.resultInputs[i*4+1]=z},get(){return{height:0}}};
 const input={keys:new Set(),pressed:new Set(),down(k){return this.keys.has(k)},hit(k){return this.pressed.has(k)},consumeLook(){return{x:0,y:0}},consumeWheel(){return 0}};
 app.query=query;app.input=input;app.boat=new BoatModel();app.scene.add(app.boat.group);app.reef={floorHeightAt:()=>-8};
 app.boatCtl=new BoatController({model:app.boat,query,terrain:app.terrainData,colliders:app.colliders});
 app.player=new Player({camera:app.camera,input,query,terrain:app.terrainData,colliders:app.colliders,boat:app.boatCtl,reef:app.reef});
 app.localLights={sources:[],add(s){this.sources.push(s)},flashlight:{on:false},toggleFlashlight(on=!this.flashlight.on){this.flashlight.on=on;return on}};
 app.engine={domElement:new Element()};
 const p=app.player,b=app.boatCtl;
 const game={app,manor:villa,root:new Element(),owner:'play',night:{progress:0},model:{group:new E.Group()},walkbook:{dismiss(){}},journey:{dismiss(){}},toast(){},save(){this.savedPosition=this.cruise?.safeSavePosition()?.toArray()||p.position.toArray()},resetInput(){input.keys.clear();input.pressed.clear();p.velocity.set(0,0,0)},speed:1.75};
 const trip=game.cruise=new NativeSeaTrip(game);
 b.position.set(0,0,0);b.quaternion.identity();b.apply();b.velocity.set(0,0,0);b.speed=0;
 trip.aboard=true;trip.flashlightBefore=false;game.model.group.visible=false;p.boardBoat();
 const tick=(seconds,dt=1/60)=>{for(let t=0;t<seconds;t+=dt){query.version++;query.resultTime+=dt;trip.update(dt,!['play','transfer'].includes(game.owner));input.pressed.clear()}};
 const moveShore=(dz,dt=.1)=>{const old=p.position.clone();shoreMove.call(game,p,app,old,0,dz,dt);return p.position.distanceTo(old)};
 return{app,game,trip,p,b,input,tick,moveShore};
}

const checks=[];
for(const base of [-.5,.1]){
 let gradientStart=Infinity;
 const f=await fixture((x,z)=>Math.min(.6,base+Math.max(0,z-gradientStart)*.2));
 const {p,trip,game,input,tick,moveShore}=f;
 p.grounded=true; // The former shore controller leaves this stale while aboard.
 trip.action('dive');assert.equal(p.grounded,false,'An exit must invalidate stale shore support');
 tick(.25);assert.equal(p.mode,'walk');assert(p.grounded);assert(trip.active,'Shallow ground must keep the native wading controller');
 assert(!canResumeShoreWalk(p));
 const original=p.position.clone();
 assert.equal(moveShore(1),0,'The old unconditional handoff freezes this real shore movement branch');
 assert.deepEqual(p.position.toArray(),original.toArray());
 assert.equal(trip.ui.querySelector('[data-sea="board"]').hidden,false,'Shallow walkers retain a visible way back to the boat');
 assert.match(trip.ui.querySelector('#sea-title').textContent,/岸边/);
 game.save();assert.deepEqual(game.savedPosition,trip.shorePoint.toArray(),'Shallows never replace the supported save checkpoint');
 input.keys.add('KeyW');tick(1);assert(p.position.z-original.z>.5,'W must move on shallow land instead of locking all actions');
 game.owner='pause';const paused=p.position.toArray();tick(.3);assert.deepEqual(p.position.toArray(),paused);game.owner='play';
 gradientStart=p.position.z+.2;
 for(let n=0;n<600&&trip.active;n++)tick(1/60);
 assert(!trip.active,'Walking up a continuous beach must hand control back to the island');
 assert(p.position.y>=.25);assert(game.model.group.visible);assert.equal(game.heading,p.yaw+Math.PI);
 assert(moveShore(1)>0,'The actual island movement branch must remain usable after handoff');
 checks.push(`At ${base} m, direct boat exit retains walking, pause, return UI and safe saves; walking up the beach hands off only where island movement succeeds`);
}

{
 const f=await fixture(()=>.1),{trip,p,tick}=f;
 trip.action('dive');tick(.2);assert.equal(p.mode,'walk');
 trip.action('board');assert.equal(trip.transfer?.direction,'reboard');tick(1.4);assert.equal(p.mode,'deck');assert(trip.active);
 trip.action('dive');tick(.2);trip.returnHome();tick(1.4);assert(!trip.active);assert.deepEqual(p.position.toArray(),trip.shorePoint.toArray());
 checks.push('Shallow walkers can click back aboard or return to the villa without movement prerequisites');
}

{
 const {trip,p,input,tick}=await fixture(()=>-8);
 trip.action('dive');tick(.2);assert.equal(p.mode,'swim');assert(trip.active);
 input.keys.add('KeyC');tick(.5);assert(p.position.y<-.2);input.keys.clear();
 trip.action('board');tick(1.4);assert.equal(p.mode,'deck');assert(trip.active);
 checks.push('Deep-water diving and fade-assisted reboarding still use the native swimmer and deck');
}

function pier(app,side= -1,top=2.3){return app.colliders.addBox(new E.Vector3(side*2.7,top-.1,-2),new E.Vector3(.7,.1,1.7),0,{walkable:true,tag:'test-pier'})}
for(const top of [.2,.25,2.3]){
 const {app,trip,p,tick,moveShore}=await fixture(()=>-8);pier(app,-1,top);
 p.grounded=true;p.prompt={key:'E',text:'Take the helm'};
 const target=p.ashoreTarget(-1);assert(target,`The ${top} m pier must be a reachable side exit`);
 p.exitBoat(target);assert.equal(p.mode,'walk');assert.equal(p.position.y,top);assert.equal(p.grounded,false);assert.equal(p.prompt,null);
 assert(!canResumeShoreWalk(p),'A cached target cannot hand off before a fresh native grounding frame');
 tick(.1);assert.equal(trip.active,top<.25);
 if(top>=.25)assert(moveShore(1)>0);
 checks.push(`Stepping ashore onto a ${top} m pier refreshes support; the .25 m handoff margin is applied exactly`);
}

{
 const {app,trip,p,tick}=await fixture(()=>-8);pier(app);
 trip.action('dive');assert.equal(p.mode,'walk');assert.equal(p.position.y,2.3,'The explicit-side exit must land above the pier, never below its slab');
 tick(.1);assert(!trip.active);assert(p.grounded);
 checks.push('The direct side-exit action recognizes a raised pier and places feet on top before island handoff');
}
{
 const {app,trip,p}=await fixture(()=>-8);pier(app,1);
 trip.action('dive');assert.equal(p.mode,'swim');assert(p.position.x<0);assert(p.position.y<.1);
 checks.push('A pier only on the opposite side cannot teleport the visitor across the boat');
}
{
 const {app,p}=await fixture(()=>-8);pier(app);
 app.colliders.addBox(new E.Vector3(-2.7,3.3,-2),new E.Vector3(1.4,1,2),0,{solid:true,tag:'test-wall'});
 assert.equal(p.ashoreTarget(-1),null,'Landing targets occupied by a standing-height wall must be rejected');
 checks.push('A walkable top obstructed by a wall is rejected as a landing target');
}
console.log(JSON.stringify({status:'PASS',checks},null,2));
