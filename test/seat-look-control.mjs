import assert from 'node:assert/strict';
import * as E from '../src/engine/index.js';
import {SeatedLook} from '../src/manor-v1/SeatedLook.js';
import {TogetherSeatExperience} from '../src/manor-v1/TogetherSeatExperience.js';
import {villaFixture} from '../tools/manor-v1/scene-audit.mjs';

class Element {
 constructor(){this.hidden=false;this.listeners=new Map();this.captured=new Set();this.classes=new Set();this.attrs={};this.children=[];this.nodes=new Map();this.style={setProperty(){},removeProperty(){}};this.classList={add:(...v)=>v.forEach(x=>this.classes.add(x)),remove:(...v)=>v.forEach(x=>this.classes.delete(x)),toggle:(n,v)=>{if(v)this.classes.add(n);else this.classes.delete(n)}}}
 addEventListener(type,fn){if(!this.listeners.has(type))this.listeners.set(type,[]);this.listeners.get(type).push(fn)}
 emit(type,extra={}){const event={type,target:this,pointerId:1,button:0,clientX:0,clientY:0,deltaY:0,prevented:false,stopped:false,preventDefault(){this.prevented=true},stopPropagation(){this.stopped=true},...extra};for(const fn of this.listeners.get(type)||[])fn(event);return event}
 setAttribute(k,v){this.attrs[k]=v}
 append(e){this.children.push(e)}
 querySelector(key){if(!this.nodes.has(key))this.nodes.set(key,new Element());return this.nodes.get(key)}
 focus(){this.focused=true}
 setPointerCapture(id){this.captured.add(id)}
 hasPointerCapture(id){return this.captured.has(id)}
 releasePointerCapture(id){this.captured.delete(id);this.emit('lostpointercapture',{pointerId:id})}
}
const windowStub=new Element(),documentStub=new Element();documentStub.hidden=false;documentStub.createElement=()=>new Element();
globalThis.window=windowStub;globalThis.document=documentStub;
const {app,villa}=await villaFixture();
app.player={position:new E.Vector3(30.95,6.6,-96.6),velocity:new E.Vector3(),yaw:.7};
app.camera.position.set(29.7,8.1,-98.2);
const game={app,manor:villa,root:new Element(),owner:'play',pauseReturnOwner:null,action:null,orientationSuspended:false,cinematic:{active:false},heading:.4,yaw:.7,pitch:.12,distance:4.1,cameraPos:app.camera.position.clone(),together:{active:false,settled:false,closing:false,setting:villa.togetherSetting}};
const look=new SeatedLook(game),surface=look.surface,checks=[];
const snap=()=>({player:app.player.position.toArray(),heading:game.heading,yaw:game.yaw,pitch:game.pitch,distance:game.distance,playerYaw:app.player.yaw});
function seated(kind='seat'){
 game.owner=kind;game.pauseReturnOwner=null;game.action=kind==='seat'?{kind:'hold'}:null;
 game.together.active=kind==='together';game.together.settled=kind==='together';game.together.closing=false;
 app.player.position.copy(kind==='together'?villa.togetherSetting.seatPosition:new E.Vector3(30.95,6.6,-96.6));
 villa.update(app.player.position);look.sync();look.camera(1/60);
}
function assertUnavailable(message){const before=look.diagnostics(),camera=app.camera.position.clone();look.sync();assert.equal(look.mode,null,message);assert(surface.hidden);assert.equal(look.pointer,null);look.turn(200,200);look.zoom(200);assert.equal(look.camera(),false);assert.equal(look.yaw,before.yaw);assert.equal(look.pitch,before.pitch);assert.equal(look.distance,before.distance);assert(app.camera.position.equals(camera))}

look.sync();assert(surface.hidden);assert.equal(look.mode,null);
for(const owner of['play','start','letter','sky','cake','ceremony','sunrise','constellation','transfer']){game.owner=owner;assertUnavailable(owner+' is not a seated interaction')}
game.owner='seat';for(const kind of['approach','sit','rise']){game.action={kind};assertUnavailable('seat '+kind)}
game.owner='together';game.together.active=true;game.together.settled=false;assertUnavailable('together entry');game.together.settled=true;game.together.closing=true;assertUnavailable('together closing');
checks.push('Only settled terrace/together seats expose looking; approach, sitting, rising, sunrise and unrelated owners stay disabled');

seated();const initial=snap();
assert.equal(look.mode,'seat');assert.equal(surface.hidden,false);assert(game.root.classes.has('manor-seated-looking'));
const down=surface.emit('pointerdown',{clientX:200,clientY:100});assert(down.prevented);assert(surface.focused);assert.equal(look.pointer,1);assert(surface.hasPointerCapture(1));
const initialYaw=look.yaw,initialPitch=look.pitch;
surface.emit('pointermove',{clientX:270,clientY:130});look.camera(.016);const movedCamera=app.camera.position.clone();
assert.notEqual(look.yaw,initialYaw);assert.notEqual(look.pitch,initialPitch);assert.equal(look.pointer,1);
surface.emit('pointermove',{clientX:310,clientY:140});look.camera(.016);assert(!app.camera.position.equals(movedCamera));assert.deepEqual(snap(),initial);
surface.emit('pointerdown',{pointerId:2,clientX:5,clientY:5});assert.equal(look.pointer,1);
const yawOne=look.yaw;surface.emit('pointermove',{pointerId:2,clientX:90,clientY:90});assert.equal(look.yaw,yawOne);
surface.emit('pointerup');assert.equal(look.pointer,null);assert(!surface.hasPointerCapture(1));
surface.emit('pointermove',{clientX:700,clientY:700});assert.equal(look.yaw,yawOne);
checks.push('Actual pointer listeners support continuous dragging across camera frames, capture one pointer, release cleanly and never move or rotate the seated actor');

for(const pointerType of['touch','pen','mouse']){
 const id=pointerType==='touch'?11:pointerType==='pen'?12:13;
 surface.emit('pointerdown',{pointerId:id,pointerType,button:pointerType==='mouse'?2:0,clientX:20,clientY:20});assert.equal(look.pointer,id);
 const y=look.yaw;surface.emit('pointermove',{pointerId:id,pointerType,clientX:55,clientY:22});assert.notEqual(look.yaw,y);
 surface.emit('pointercancel',{pointerId:id});assert.equal(look.pointer,null);assert(!surface.hasPointerCapture(id));
}
surface.emit('pointerdown',{button:1});assert.equal(look.pointer,null);
surface.emit('pointerdown');windowStub.emit('blur');assert.equal(look.pointer,null);
surface.emit('pointerdown');documentStub.hidden=true;documentStub.emit('visibilitychange');assert.equal(look.pointer,null);assertUnavailable('hidden document');documentStub.hidden=false;
checks.push('Touch, pen and right-mouse drags work; middle button, second pointers, cancellation, blur and hidden-page capture are handled');

look.sync();look.camera();look.turn(300,20);const paused={yaw:look.yaw,pitch:look.pitch,distance:look.distance,kind:look.kind};
surface.emit('pointerdown');game.pauseReturnOwner='seat';game.owner='pause';assertUnavailable('pause');assert.equal(look.kind,'seat');
game.owner='seat';look.sync();look.camera();assert.equal(look.yaw,paused.yaw);assert.equal(look.pitch,paused.pitch);assert.equal(look.distance,paused.distance);
game.orientationSuspended=true;assertUnavailable('orientation');game.orientationSuspended=false;
game.cinematic.active=true;assertUnavailable('CG');game.cinematic.active=false;
game.action.kind='rise';assertUnavailable('rising');game.owner='play';look.sync();assert.equal(look.kind,null);assert.equal(look.position,null);
seated();assert.equal(look.yaw,look.home.yaw);assert.equal(look.pitch,look.home.pitch);
checks.push('Pause and resume retain framing while releasing input; orientation/CG/rise suppress camera movement; a completed exit starts the next visit fresh');

let e=surface.emit('wheel',{deltaY:100});assert(e.prevented);const positiveZoom=look.distance;surface.emit('wheel',{deltaY:-100});assert(look.distance<positiveZoom);
look.zoom(-1000);assert.equal(look.distance,1.6);look.zoom(1000);assert.equal(look.distance,6);
look.turn(10000,-10000);assert.equal(look.pitch,-.15);look.turn(0,10000);assert.equal(look.pitch,.35);assert(Math.abs(look.yaw)>Math.PI*2);
e=surface.emit('keydown',{code:'ArrowLeft'});assert(e.prevented&&e.stopped);const arrowYaw=look.yaw;surface.emit('keydown',{code:'ArrowRight'});assert.notEqual(look.yaw,arrowYaw);
surface.emit('keydown',{code:'Home'});assert.equal(look.yaw,look.home.yaw);assert.equal(look.pitch,look.home.pitch);assert.equal(look.distance,look.home.distance);
e=surface.emit('keydown',{code:'KeyE'});assert(!e.prevented&&!e.stopped);
checks.push('Wheel and directional keys control the view; zoom/pitch respect limits, yaw can make a full orbit, Home recenters and E remains available to the game');

// A rapid opposite turn in empty space must follow the orbit rather than
// interpolate through its centre. Walls may shorten a view; empty space may not.
const realColliders=app.colliders;app.colliders={boxes:[],cylinders:[]};
try{
 game.owner='play';look.sync();game.owner='seat';game.action={kind:'hold'};
 app.camera.position.copy(app.player.position).add(new E.Vector3(0,1.6,-2.7));look.sync();look.camera(0);
 surface.emit('pointerdown',{pointerId:31,clientX:0,clientY:0});surface.emit('pointermove',{pointerId:31,clientX:Math.PI/.003,clientY:0});
 for(const dt of[Math.log(2)/10,1/60,.1,1/60,.1]){look.camera(dt);assert(app.camera.position.distanceTo(look.target)>=1.6-1e-6,'Rapid reverse drag must not collapse the unobstructed orbit into the seated person')}
 surface.emit('pointerup',{pointerId:31});
}finally{app.colliders=realColliders;game.owner='play';look.sync()}
checks.push('A real 180-degree pointer drag in unobstructed space follows an orbit and never collapses the camera through the seated viewpoint');

// Pair both production classes: a resetInput call inside the real sitting
// update would cancel this captured drag on its very next frame.
let clock=1000;Object.defineProperty(performance,'now',{configurable:true,value:()=>clock});
game.owner='play';game.action=null;look.sync();game.story={};game.events=[];game.night={fireworksActive:false,transition:null};
game.resetInput=()=>look.releasePointer();game.save=()=>true;game.panel=(html,owner)=>{game.owner=owner;game.resetInput();const p=game.root.querySelector('#panel');p.innerHTML=html;p.hidden=false};
app.engine={domElement:new Element()};game.seatedLook=look;game.together=new TogetherSeatExperience(game);
app.player.position.copy(villa.togetherSetting.approach);assert(game.together.open());clock+=1200;game.together.update(.016);assert(game.together.settled);look.sync();game.together.camera(.016);
surface.emit('pointerdown',{pointerId:42,clientX:100,clientY:100});const realSeatPosition=app.player.position.clone(),coupledYaw=look.yaw;
for(let frame=1;frame<=10;frame++){surface.emit('pointermove',{pointerId:42,clientX:100+frame*8,clientY:100+frame});clock+=16;game.together.update(.016);game.together.camera(.016);assert.equal(look.pointer,42,'Actual TogetherSeat update must not clear the held pointer');assert(app.player.position.equals(realSeatPosition))}
assert.notEqual(look.yaw,coupledYaw);surface.emit('pointerup',{pointerId:42});game.together.close({immediate:true});look.sync();assert.equal(look.mode,null);assert.equal(look.pointer,null);delete performance.now;
checks.push('Production TogetherSeatExperience and SeatedLook together retain a ten-frame captured drag after the actual seated transition, while position stays fixed and closing restores free play');

function visible(group){for(let g=group;g;g=g.parent)if(!g.visible)return false;return true}
function insideBox(p,b,pad=.10){const dx=p.x-b.center.x,dz=p.z-b.center.z;return Math.abs(dx*b.cos-dz*b.sin)<b.half.x+pad-1e-5&&Math.abs(p.y-b.center.y)<b.half.y+pad-1e-5&&Math.abs(dx*b.sin+dz*b.cos)<b.half.z+pad-1e-5}
let samples=0,minDistance=Infinity,closestView=null;const byKind={};
for(const kind of['seat','together']){
 game.owner='play';look.sync();seated(kind);const fixed=snap(),target=look.target.clone();
 if(kind==='together')assert(target.equals(villa.togetherSetting.seatPosition.clone().add(villa.togetherSetting.companionPosition).multiplyScalar(.5).add(new E.Vector3(0,1.75,0))));
 const boxes=app.colliders.boxes.filter(b=>(b.solid||b.walkable||b.cameraOnly)&&(!b.cameraGroup||visible(b.cameraGroup)));
 for(let i=0;i<24;i++)for(const pitch of[-.15,.10,.35])for(const distance of[1.6,2.7,6]){
  look.yaw=i*Math.PI/12;look.pitch=pitch;look.distance=distance;
  for(let frame=0;frame<4;frame++){
   look.camera(frame===0?.1:1/60);samples++;
   const camera=app.camera.position;assert(camera.toArray().concat(app.camera.quaternion.toArray()).every(Number.isFinite));
   assert.equal(app.camera.view?.enabled??false,false);assert(game.cameraPos.equals(camera));
   assert(camera.y>=app.terrainData.heightAt(camera.x,camera.z)+.1);const clearance=camera.distanceTo(target),view={kind,yaw:look.yaw,pitch,distance,camera:camera.toArray(),target:target.toArray()};if(clearance<minDistance){minDistance=clearance;closestView=view}if(!byKind[kind]||clearance<byKind[kind].minDistance)byKind[kind]={minDistance:clearance,closestView:view};
   for(const b of boxes)assert(!insideBox(camera,b),kind+' camera volume clips '+b.tag);
   for(let step=1;step<=16;step++){const point=target.clone().lerp(camera,step/16);for(const b of boxes)assert(!insideBox(point,b),kind+' sightline crosses '+b.tag)}
   assert.deepEqual(snap(),fixed);
  }
 }
}
checks.push('Actual Villa geometry: complete seated orbits across pitch/zoom limits keep camera and sampled sightline clear of physical/camera-only surfaces; player pose and gameplay framing state remain untouched');
game.owner='play';look.sync();assertUnavailable('final exit');
console.log(JSON.stringify({status:'PASS',checks:checks.length,names:checks,cameraSamples:samples,minDistance,closestView,byKind,method:'Actual SeatedLook module event handlers with minimal DOM plus current Villa/Colliders geometry. Browser pointer hit testing and Game integration are separate acceptance checks.'},null,2));
