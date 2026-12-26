import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as E from '../src/engine/index.js';
import {BoatModel} from '../src/world/BoatModel.js';
import {BoatController} from '../src/player/BoatController.js';
import {Player} from '../src/player/Player.js';
import {NativeSeaTrip} from '../src/manor-v1/NativeSeaTrip.js';
import {interactionActions} from '../src/manor-v1/InteractionState.js';
import {WhaleBrain} from '../src/world/marine/WhaleBrain.js';
import {whaleMooring} from '../src/manor-v1/WhaleEncounter.js';
import {villaFixture} from '../tools/manor-v1/scene-audit.mjs';

class Element{
 constructor(){this.style={};this.hidden=false;this.nodes=new Map();this.classList={add(){}}}
 querySelector(s){if(!this.nodes.has(s))this.nodes.set(s,new Element());return this.nodes.get(s)}
 setAttribute(){}append(){}before(){}focus(){}remove(){}
}
globalThis.document={hidden:false,createElement:()=>new Element()};
const gameSource=fs.readFileSync('src/manor-v1/Game.js','utf8').replace(/\r/g,'');
const interactSource=gameSource.match(/^ interact\(\)\{(.+)\}$/m);
assert(interactSource,'Review Game.interact extraction if its source shape changes');
const gameInteract=new Function(interactSource[1]);
const actionSource=gameSource.match(/^( actionButton\([\s\S]*?)(?=^ openCake\()/m);
assert(actionSource,'Review actual Game.actionButton extraction if its shape changes');
const gameActionButton=new Function(`return class {${actionSource[1]}}`)().prototype.actionButton;
const moveSource=gameSource.match(/^\s*(p\.position\.x\+=dx\*this\.speed\*dt;.*)$/m);
assert(moveSource,'Review actual shore movement extraction if its shape changes');
const shoreMove=new Function('p','a','old','dx','dz','dt',moveSource[1]);

async function fixture(height=.6,yaw=0){
 let ground=height;
 const {app,villa}=await villaFixture({heightAt:(x,z)=>typeof ground==='function'?ground(x,z):ground});
 const query={next:0,version:1,resultTime:0,cpuValid:true,latency:0,cpu:new Float32Array(4096),resultInputs:new Float32Array(4096),allocate(n,count){const s=this.next;this.next+=count;return s},setPoint(i,x,z){this.resultInputs[i*4]=x;this.resultInputs[i*4+1]=z},get(){return{height:0}}};
 const input={keys:new Set(),pressed:new Set(),down(k){return this.keys.has(k)},hit(k){return this.pressed.has(k)},consumeLook(){return{x:0,y:0}},consumeWheel(){return 0}};
 app.query=query;app.input=input;app.boat=new BoatModel();app.scene.add(app.boat.group);app.reef={floorHeightAt:()=>-8};
 app.boatCtl=new BoatController({model:app.boat,query,terrain:app.terrainData,colliders:app.colliders});
 app.player=new Player({camera:app.camera,input,query,terrain:app.terrainData,colliders:app.colliders,boat:app.boatCtl,reef:app.reef});
 app.localLights={sources:[],add(s){this.sources.push(s)},flashlight:{on:false},toggleFlashlight(on=!this.flashlight.on){this.flashlight.on=on;return on}};
 app.engine={domElement:new Element()};
 const p=app.player,b=app.boatCtl;
 const game={app,manor:villa,root:new Element(),owner:'play',night:{progress:0},model:{group:new E.Group()},walkbook:{dismiss(){}},journey:{dismiss(){}},toast(){},near:null,speed:1.75,
  save(){this.savedPosition=this.cruise?.safeSavePosition()?.toArray()||p.position.toArray()},
  resetInput(){input.keys.clear();input.pressed.clear();p.velocity.set(0,0,0)},interact:gameInteract,actionButton:gameActionButton,
  panel(html,owner){this.panelHTML=html;this.owner=owner},closePanel(){this.cruise.cancelMenu();this.owner='play'}};
 const trip=game.cruise=new NativeSeaTrip(game);
 b.position.set(0,0,0);b.quaternion.setFromAxisAngle(new E.Vector3(0,1,0),yaw);b.apply();b.velocity.set(0,0,0);b.speed=0;
 b.moored=true;b.mooring.anchor.set(0,0,0);b.mooring.heading=yaw;
 trip.aboard=true;trip.flashlightBefore=false;game.model.group.visible=false;p.boardBoat();
 const tick=(seconds,dt=1/60)=>{for(let t=0;t<seconds;t+=dt){query.version++;query.resultTime+=dt;trip.update(dt,!['play','transfer'].includes(game.owner));input.pressed.clear()}};
 const move=(dx,dz,dt=.1)=>{const old=p.position.clone();shoreMove.call(game,p,app,old,dx,dz,dt);return p.position.distanceTo(old)};
 const supported=(x,y,z)=>{ground=y;p.position.set(x,y,z);p.mode='walk';p.grounded=true;trip.aboard=false;game.model.group.visible=true};
 return{app,game,trip,p,b,input,tick,move,supported,setGround(y){ground=y}};
}
const pose=b=>({position:b.position.toArray(),quaternion:b.quaternion.toArray(),anchor:b.mooring.anchor.toArray(),heading:b.mooring.heading});
const checks=[];

for(const height of [.25,.6,2.3])for(const side of [-1,1]){
 const {app,game,trip,p,b,tick,move}=await fixture(height,side===1?Math.PI/2:0);
 const target=p.ashoreTarget(side);assert(target,`${height} m support must be a valid exit`);
 p.exitBoat(target);tick(.15);
 assert(!trip.active,'The actual native walker must hand dry ground back to third-person walking');
 assert(game.model.group.visible);assert.equal(p.mode,'walk');
 assert(trip.canReboardFromShore(),`The ${side} side at ${height} m must retain the boat interaction`);
 const prompt=interactionActions(game);assert.equal(prompt?.id,'shore-boat');
 assert.deepEqual(prompt.actions,[{key:'E',label:'回到船上',command:'interact'}]);
 assert.match(trip.hint(),/回到船上/);
 const before=pose(b);game.interact();
 assert.equal(trip.transfer?.direction,'reboard','The existing E/click Game handler must reach reboarding');
 assert.equal(game.owner,'transfer');assert.equal(trip.interact(),false,'Double activation must not enqueue another transfer');
 assert.equal(trip.beginTransfer('reboard'),false);assert.equal(interactionActions(game),null);
 tick(1.4);assert.equal(p.mode,'deck');assert(trip.aboard);assert.equal(game.owner,'play');
 assert.deepEqual(pose(b),before,'Returning to the nearby boat must preserve its exact position, rotation and mooring');
 assert.equal(game.model.group.visible,false);assert.deepEqual(game.savedPosition,trip.shorePoint.toArray());
 p.exitBoat(p.ashoreTarget(side));tick(.15);assert(!trip.active);assert(trip.canReboardFromShore());
 assert(move(0,1)>0,'Island movement remains available after a second landing');
 assert.equal(app.localLights.flashlight.on,false);
 checks.push(`${height} m landing, ${side===1?'starboard / 90-degree heading':'port'}: real handoff, visible E/click prompt, one transfer, unchanged boat and repeat landing movement`);
}

{
 const {game,trip,p,tick,move,setGround,supported}=await fixture(.6);
 trip.action('dive');tick(.15);assert(!trip.active);assert(trip.canReboardFromShore());
 const start=p.position.z+.05;setGround((x,z)=>z>=start?.22:.6);
 assert(move(0,1)>0);assert.equal(p.position.y,.22,'The actual Manor movement allows stepping down to the .22 m tide line');
 assert(trip.canReboardFromShore(),'The .25 m native handoff margin must not remove reboarding on already-reachable .22 m shore');
 assert.equal(interactionActions(game)?.id,'shore-boat');game.interact();tick(1.4);assert.equal(p.mode,'deck');assert(trip.aboard);
 supported(p.position.x,.19,p.position.z);assert(!trip.canReboardFromShore(),'Unsupported below-shore ground must not offer island-side boarding');
 checks.push('After actual .6 m dry-land handoff, walking down to the reachable .22 m tide line keeps reboarding; below .2 m is rejected');
}

{
 const {app,game,trip,p,tick}=await fixture(-8);
 app.colliders.addBox(new E.Vector3(-2.7,2.2,-2),new E.Vector3(.7,.1,1.7),0,{walkable:true,solid:true,tag:'reboard-raised-pier'});
 const target=p.ashoreTarget(-1);assert(target);p.exitBoat(target);tick(.15);
 assert(Math.abs(p.position.y-2.3)<1e-8);assert(!trip.active);assert(trip.canReboardFromShore(),'A real raised pier collider must support boarding without its floor obstructing the sightline');
 game.interact();tick(1.4);assert.equal(p.mode,'deck');assert(trip.aboard);
 checks.push('The real solid 2.3 m raised-pier collider permits grounded handoff and reboarding above deep water');
}

{
 const {trip,p,b,supported,game}=await fixture();
 const rail=b.model.exitPoints.map(ep=>b.toWorld(ep,new E.Vector3())).sort((a,z)=>z.x-a.x)[0];
 for(const distance of [3.19,3.2,3.21]){
  supported(rail.x+distance,.6,rail.z);
  assert.equal(trip.canReboardFromShore(),distance<3.2,`Horizontal reach must be strictly below 3.2 m (${distance})`);
 }
 const topRail=b.model.exitPoints.map(ep=>b.toWorld(ep,new E.Vector3())).sort((a,z)=>z.y-a.y)[0];
 for(const offset of [3.19,3.21]){
  supported(topRail.x+1,topRail.y+offset,topRail.z);
  assert.equal(trip.canReboardFromShore(),offset<3.2,`Upper floors must respect the vertical reach (${offset})`);
 }
 supported(rail.x+15,.6,rail.z);assert(!trip.canReboardFromShore());assert.notEqual(interactionActions(game)?.id,'shore-boat');
 const before=pose(b);assert.equal(trip.interact(),false);assert.equal(trip.beginTransfer('reboard'),false);assert.deepEqual(pose(b),before);
 supported(rail.x+1,.6,rail.z);p.grounded=false;assert(!trip.canReboardFromShore());p.grounded=true;p.position.x=NaN;assert(!trip.canReboardFromShore());
 checks.push('Physical side-rail reach rejects outside 3.2 m, excessive height, distant shore, missing support and non-finite coordinates');
}

{
 const {app,trip,b,supported}=await fixture();
 const rail=b.model.exitPoints.map(ep=>b.toWorld(ep,new E.Vector3())).sort((a,z)=>z.x-a.x)[0];
 supported(rail.x+2,.6,rail.z);assert(trip.canReboardFromShore());
 app.colliders.addBox(new E.Vector3(rail.x+1,.1,rail.z),new E.Vector3(.2,.1,6),0,{solid:true,walkable:true,tag:'reboard-low-floor'});
 assert(trip.canReboardFromShore(),'A low ground slab must not hide the boat interaction');
 const wall=app.colliders.addBox(new E.Vector3(rail.x+1,2,rail.z),new E.Vector3(.15,2,6),0,{solid:true,tag:'reboard-wall'});
 assert(!trip.canReboardFromShore(),'A full-height wall between shore and every nearby rail must block the interaction');
 wall.solid=false;assert(trip.canReboardFromShore(),'Decorative non-solid geometry must not block reboarding');
 checks.push('Boarding sightline clears a low floor, rejects a real wall, and ignores non-solid decoration');
}

{
 const {app,game,trip,p,tick}=await fixture();trip.action('dive');tick(.15);assert(trip.canReboardFromShore());
 const blockers=[
  ['pause',()=>game.owner='pause',()=>game.owner='play'],
  ['CG',()=>game.cinematic={active:true},()=>game.cinematic=null],
  ['hidden tab',()=>document.hidden=true,()=>document.hidden=false],
  ['orientation',()=>game.orientationSuspended=true,()=>game.orientationSuspended=false],
  ['player busy',()=>p.busy=true,()=>p.busy=false],
  ['seat/action',()=>game.action={kind:'hold'},()=>game.action=null],
  ['fireworks',()=>game.night.fireworksActive=true,()=>game.night.fireworksActive=false],
 ];
 for(const[name,block,release]of blockers){
  block();assert(!trip.canReboardFromShore(),name);assert.notEqual(interactionActions(game)?.id,'shore-boat',name);
  assert.equal(trip.interact(),false,name);assert.equal(trip.beginTransfer('reboard'),false,name);assert.equal(trip.transfer,null,name);
  release();assert(trip.canReboardFromShore(),`${name} must be retryable after release`);
 }
 app.localLights.toggleFlashlight(true);game.interact();assert.equal(trip.flashlightBefore,true,'A new voyage captures the current shore light preference');tick(1.4);
 app.localLights.toggleFlashlight(false);trip.action('dive');tick(.15);assert(!trip.active);assert.equal(app.localLights.flashlight.on,true);
 assert(trip.canReboardFromShore());game.interact();tick(.2);game.owner='pause';const paused=trip.transfer.elapsed;tick(.4);assert.equal(trip.transfer.elapsed,paused);
 game.owner='transfer';tick(1.4);assert.equal(p.mode,'deck');assert(trip.aboard);assert.equal(game.owner,'play');
 checks.push('Pause, CG, hidden, orientation, busy, seat and fireworks block shore boarding; recovery is retryable, fade pauses cleanly and shore flashlight preference survives');
}

{
 const {trip,p,b,tick,setGround}=await fixture(-8);
 trip.action('dive');tick(.2);assert.equal(p.mode,'swim');p.position.set(35,-2,35);setGround(-8);
 const before=pose(b);trip.action('board');assert.equal(trip.transfer?.direction,'reboard');tick(1.4);
 assert.equal(p.mode,'deck');assert(trip.aboard);assert.deepEqual(pose(b),before);
 checks.push('The existing sea-swimming return action remains available at distance without moving the boat');
}

{
 const {game,trip,p,b,tick,move}=await fixture(.6,Math.PI/3);
 assert.equal(trip.shoreBoatAvailable,false,'A new trip has no previous dry-shore landing');
 trip.action('dive');tick(.15);assert(!trip.active);assert.equal(trip.shoreBoatAvailable,true);
 for(let n=0;n<100;n++)assert(move(0,1)>0);
 assert(p.position.distanceTo(b.position)>10,'Exercise a real dry-shore walk beyond local boat reach');
 assert.equal(trip.canReboardFromShore(),false);assert.equal(trip.canReturnToBoat(),true);
 assert.notEqual(interactionActions(game)?.id,'shore-boat');assert.equal(trip.interact(),false);
 assert.equal(trip.beginTransfer('reboard'),false,'Ordinary direct reboarding must not silently become a long-distance teleport');
 const before=pose(b);game.interact();assert.equal(trip.transfer,null);assert.deepEqual(pose(b),before);
 trip.open();assert.equal(game.owner,'sea');assert.match(game.panelHTML,/data-action="sea-resume"/);assert.match(game.panelHTML,/回到刚才的船/);
 game.actionButton('sea-resume');assert.equal(trip.transfer?.direction,'reboard','The existing menu click handler must dispatch the explicit resume choice');
 await trip.choose('resume');assert.equal(trip.events.filter(e=>e.direction==='reboard').length,0,'Repeat choice during fade cannot commit twice');
 tick(1.4);assert.equal(p.mode,'deck');assert(trip.aboard);assert.equal(trip.shoreBoatAvailable,false);assert.deepEqual(pose(b),before);
 trip.action('dive');tick(.15);assert.equal(trip.shoreBoatAvailable,true);game.interact();tick(1.4);assert.equal(trip.shoreBoatAvailable,false,'Nearby E also consumes the prior-landing return');
 trip.returnHome();tick(1.4);assert(!trip.active);assert.equal(trip.shoreBoatAvailable,false);
 trip.open();assert.doesNotMatch(game.panelHTML,/data-action="sea-resume"/,'Explicit return to the villa must not leave a stale resume destination');
 checks.push('Walking more than 10 m onto dry shore offers an explicit menu return through the real Game button handler; direct E stays local, boat pose is preserved and repeat boarding / villa return clear the flag');
}

{
 const {game,trip,p,b,supported}=await fixture();supported(20,.6,20);
 assert.equal(trip.shoreBoatAvailable,false);assert.equal(trip.canReturnToBoat(),false);
 assert.equal(trip.beginTransfer('reboard',{shoreReturn:true}),false);
 const before=pose(b),position=p.position.toArray();trip.open();assert.doesNotMatch(game.panelHTML,/data-action="sea-resume"/);
 await trip.choose('resume');assert.equal(trip.transfer,null);assert.equal(trip.shoreBoatAvailable,false);assert.deepEqual(pose(b),before);assert.deepEqual(p.position.toArray(),position);
 checks.push('A visitor with no real landing history cannot request the remote-return option or force its transfer path');
}

{
 const {game,trip,p,b,tick,move}=await fixture();trip.action('dive');tick(.15);for(let n=0;n<100;n++)move(0,1);
 const before=pose(b),position=p.position.toArray();assert(trip.canReturnToBoat());
 const blockers=[
  ['pause',()=>game.owner='pause',()=>game.owner='play'],
  ['CG',()=>game.cinematic={active:true},()=>game.cinematic=null],
  ['hidden tab',()=>document.hidden=true,()=>document.hidden=false],
  ['orientation',()=>game.orientationSuspended=true,()=>game.orientationSuspended=false],
  ['player busy',()=>p.busy=true,()=>p.busy=false],
  ['seat/action',()=>game.action={kind:'hold'},()=>game.action=null],
  ['fireworks',()=>game.night.fireworksActive=true,()=>game.night.fireworksActive=false],
 ];
 for(const[name,block,release]of blockers){
  block();assert(!trip.canReturnToBoat(),name);assert.equal(trip.beginTransfer('reboard',{shoreReturn:true}),false,name);
  await trip.choose('resume');assert.equal(trip.transfer,null,name);assert.deepEqual(pose(b),before,name);assert.deepEqual(p.position.toArray(),position,name);assert(trip.shoreBoatAvailable,name);
  release();assert(trip.canReturnToBoat(),`${name} retains the resumable destination`);
 }
 trip.open();game.owner='pause';await trip.choose('resume');assert.equal(trip.transfer,null);assert(trip.shoreBoatAvailable);
 game.owner='sea';await trip.choose('resume');assert.equal(trip.transfer?.direction,'reboard');tick(1.4);assert(trip.aboard);assert(!trip.shoreBoatAvailable);assert.deepEqual(pose(b),before);
 checks.push('Far-shore return respects pause, CG, background, orientation, busy, action and fireworks; pause while the menu is open never departs and resume remains retryable');
}

for(const destination of ['dock','reef']){
 const {game,trip,p,tick,setGround}=await fixture(-8);
 const target=p.position.clone();target.x+=3;target.y=.6;p.position.copy(target);p.mode='walk';p.grounded=true;
 // A small real ground patch triggers landfall while the destination remains open water.
 setGround((x,z)=>Math.hypot(x-target.x,z-target.z)<2?.6:-8);
 tick(.15);assert(trip.shoreBoatAvailable);assert(!trip.active);
 trip.open();await trip.choose(destination);assert.equal(trip.transfer?.direction,destination);tick(1.4);
 assert(trip.aboard);assert.equal(p.mode,'deck');assert.equal(trip.shoreBoatAvailable,false);
 checks.push(`Choosing a new ${destination} destination consumes the prior dry-shore return instead of leaving a stale boat shortcut`);
}

{
 const {app,game,trip,p,b,tick,setGround}=await fixture(.6);
 setGround((x,z)=>Math.hypot(x,z)<15?.6:-8);
 app.whale={ready:false,brain:new WhaleBrain({terrain:app.terrainData}),update(){}};
 assert(whaleMooring(app.whale.brain,app.terrainData,app.reef),'The delayed whale request must have a valid destination so the regression cannot pass merely because mooring fails');
 let finishLoad,requests=0;
 app.whaleLoader={request(){requests++;return new Promise(resolve=>{finishLoad=()=>{app.whale.ready=true;resolve(true)}})}};
 trip.action('dive');tick(.15);assert(trip.shoreBoatAvailable);trip.open();
 const pending=trip.choose('whale');await Promise.resolve();assert.equal(requests,1);assert(trip.whaleEncounter.isPreparing);
 const before=pose(b);await trip.choose('resume');assert.equal(trip.transfer?.direction,'reboard');tick(1.4);
 assert(trip.aboard);assert.equal(p.mode,'deck');assert.deepEqual(pose(b),before);
 // A natural second landing intentionally avoids returnHome(), which already
 // stops whale preparation and would mask the stale-menu-request regression.
 trip.action('dive');tick(.15);assert(!trip.active);assert(trip.shoreBoatAvailable);trip.open();assert.equal(game.owner,'sea');
 const position=p.position.toArray(),transfers=trip.events.filter(e=>e.type==='transfer').length;
 finishLoad();await pending;await Promise.resolve();tick(.2);
 assert.equal(game.owner,'sea','Late whale success cannot close a newly reopened sea menu');
 assert.equal(trip.transfer,null,'A superseded whale request cannot depart after resume and another natural landing');
 assert.equal(trip.whaleEncounter.state,'idle');assert.equal(trip.events.filter(e=>e.type==='transfer').length,transfers);
 assert.deepEqual(pose(b),before);assert.deepEqual(p.position.toArray(),position);assert(trip.shoreBoatAvailable);
 checks.push('Delayed real whale preparation is superseded by resume: after boarding, a natural second landing and reopened menu, late load success never triggers whale transfer');
}
console.log(JSON.stringify({status:'PASS',checks},null,2));
