import assert from 'node:assert/strict';
import * as E from '../src/engine/index.js';
import {Input} from '../src/core/Input.js';
import {BoatModel} from '../src/world/BoatModel.js';
import {BoatController} from '../src/player/BoatController.js';
import {Player} from '../src/player/Player.js';
import {NativeSeaTrip} from '../src/manor-v1/NativeSeaTrip.js';
import {attachTouchControls} from '../src/manor-v1/TouchControls.js';
import {MobileSeaControls} from '../src/manor-v1/MobileSeaControls.js';
import {villaFixture} from '../tools/manor-v1/scene-audit.mjs';

// Same native boat/query fixture as native-sea-trip, with the real Input and
// touch bridge. DOM below only dispatches deterministic pointer/key events.
class Element{
 constructor(){this.style={};this.dataset={};this.hidden=false;this.nodes=new Map();this.listeners=new Map();this.captured=new Set();this.classList={add(){},toggle(){}}}
 querySelector(s){if(!this.nodes.has(s))this.nodes.set(s,new Element());return this.nodes.get(s)}
 addEventListener(name,fn){if(!this.listeners.has(name))this.listeners.set(name,new Set());this.listeners.get(name).add(fn)}
 removeEventListener(name,fn){this.listeners.get(name)?.delete(fn)}
 emit(name,data={}){const e={button:0,pointerType:'touch',target:this,preventDefault(){},...data};this['on'+name]?.(e);for(const fn of this.listeners.get(name)||[])fn(e)}
 setPointerCapture(id){this.captured.add(id)}hasPointerCapture(id){return this.captured.has(id)}
 releasePointerCapture(id){this.captured.delete(id);this.emit('lostpointercapture',{pointerId:id})}
 getBoundingClientRect(){return{x:0,y:0,width:100,height:100}}
 setAttribute(){}append(){}before(){}focus(){}remove(){}
}
globalThis.window=new Element();window.screen={orientation:new Element()};
globalThis.document=new Element();document.hidden=false;document.createElement=()=>new Element();
const {app,villa}=await villaFixture({heightAt:(x,z)=>z<-50?2.8:-8});
const query={next:0,version:1,resultTime:0,cpuValid:true,latency:0,cpu:new Float32Array(4096),resultInputs:new Float32Array(4096),allocate(n,count){const s=this.next;this.next+=count;return s},setPoint(i,x,z){this.resultInputs[i*4]=x;this.resultInputs[i*4+1]=z},get(){return{height:0}}};
app.engine={domElement:new Element()};app.input=new Input(app.engine.domElement);app.query=query;
app.boat=new BoatModel();app.scene.add(app.boat.group);app.reef={floorHeightAt:()=>-8};
app.boatCtl=new BoatController({model:app.boat,query,terrain:app.terrainData,colliders:app.colliders});
app.player=new Player({camera:app.camera,input:app.input,query,terrain:app.terrainData,colliders:app.colliders,boat:app.boatCtl,reef:app.reef});
app.localLights={sources:[],add(s){this.sources.push(s)},flashlight:{on:false},toggleFlashlight(on=!this.flashlight.on){this.flashlight.on=on;return on}};
const input=app.input,p=app.player,b=app.boatCtl,checks=[];
const game={app,manor:villa,root:new Element(),owner:'play',joy:{x:0,y:0},touchFast:false,night:{progress:0},cinematic:{active:false},mobileInterface:{open:false},model:{group:new E.Group()},walkbook:{dismiss(){}},journey:{dismiss(){}},toast(){},save(){},panel(html,owner){this.owner=owner},closePanel(){this.owner='play'},resetInput(){input.keys.clear();input.pressed.clear();input.look.x=input.look.y=0;this.touchControls?.clear();p.velocity.set(0,0,0)},interact(){this.cruise.interact()},stopFireworks(){}};
const trip=game.cruise=new NativeSeaTrip(game),touch=game.touchControls=attachTouchControls(game);
const originals={down:input.down,hit:input.hit,endFrame:input.endFrame};
const mobile=game.mobileSea=new MobileSeaControls(game),[rise,dive]=mobile.buttons,stick=game.root.querySelector('#stick');
const press=(element,id,x=50,y=50)=>element.emit('pointerdown',{pointerId:id,clientX:x,clientY:y});
const move=(element,id,x,y)=>element.emit('pointermove',{pointerId:id,clientX:x,clientY:y});
const lift=(element,id)=>element.emit('pointerup',{pointerId:id});
const key=(name,code)=>window.emit(name,{code,target:app.engine.domElement});
const tick=(seconds,dt=1/60)=>{for(let t=0;t<seconds;t+=dt){query.version++;query.resultTime+=dt;b.update(dt);touch.sync();mobile.sync();trip.update(dt,!['play','transfer'].includes(game.owner));input.endFrame()}};

press(stick,1,86,14);assert.equal(game.joy.y,1);assert.equal(input.down('KeyW'),false);assert.equal(input.down('KeyD'),false);
assert.equal(Number(input.down('KeyW'))+game.joy.y,1,'Shore motion is one analog contribution, not a bridged key plus the joystick');lift(stick,1);
key('keydown','KeyW');assert(input.down('KeyW'));assert(input.hit('KeyW'));input.endFrame();assert(!input.hit('KeyW'));assert(input.down('KeyW'));key('keyup','KeyW');
checks.push('Shore joystick remains analog exactly once; original physical key down/hit/endFrame semantics survive bridge attachment');

trip.open();await trip.choose('dock');tick(1.4);assert.equal(p.mode,'deck');assert(trip.aboard);
for(const [x,y,on,off]of [[50,14,'KeyW','KeyS'],[50,86,'KeyS','KeyW'],[14,50,'KeyA','KeyD'],[86,50,'KeyD','KeyA']]){
 press(stick,2,x,y);assert(input.down(on));assert(!input.down(off));lift(stick,2);assert(!input.down(on));
}
press(stick,2,54,46);assert(!input.down('KeyW'));assert(!input.down('KeyD'));lift(stick,2);
press(stick,2,86,14);assert(input.down('KeyW')&&input.down('KeyD'));lift(stick,2);
game.root.querySelector('#fast').emit('click');assert(input.down('ShiftLeft'));game.root.querySelector('#fast').emit('click');assert(!input.down('ShiftLeft'));
checks.push('At sea the four joystick directions, diagonal, center dead zone and release map to the real input object; touch acceleration maps only to Shift');

trip.action('helm');assert.equal(p.mode,'boat');const origin=b.position.clone();
press(stick,3,50,14);tick(4);assert(b.throttleTarget>.6);assert(b.velocity.length()>.4);assert(b.position.distanceTo(origin)>1,'Actual native hull must accelerate, not only a key flag');
move(stick,3,14,14);tick(1);assert(b.steer>.4,'Left thumb steers the original rudder');move(stick,3,86,14);tick(2);assert(b.steer<-.4,'Right thumb steers in the other direction');
move(stick,3,50,86);tick(.5);assert.equal(b.throttleTarget,-.6);lift(stick,3);tick(.1);assert.equal(b.throttleTarget,0,'Release requests neutral; physical hull inertia remains native');
checks.push('Real Player.updateBoat drives BoatController thrust, forward/reverse and both rudder directions; lifting the thumb returns throttle input to neutral');

press(stick,4,50,14);key('keydown','KeyW');lift(stick,4);assert(input.down('KeyW'),'Touch release cannot release a physical W');assert(input.keys.has('KeyW'));key('keyup','KeyW');assert(!input.down('KeyW'));
press(stick,4,50,14);key('keydown','KeyW');key('keyup','KeyW');assert(input.down('KeyW'),'Physical release cannot release a held thumb');assert(!input.keys.has('KeyW'));lift(stick,4);
input.endFrame();assert.equal(input.keys.size,0);assert.equal(input.pressed.size,0);
checks.push('Physical and touch W coexist independently in both release orders; the bridge never inserts synthetic keys into keyboard sets');

trip.action('dive');assert.equal(p.mode,'swim');mobile.sync();assert(!rise.hidden&&!dive.hidden);
press(dive,5);assert(input.down('KeyC'));assert(input.hit('KeyC'));assert(!input.keys.has('KeyC'));input.endFrame();assert(input.down('KeyC'));assert(!input.hit('KeyC'));
tick(1.5);assert(p.position.y<-1,'Actual Player.updateSwim must respond to held C');lift(dive,5);assert(!input.down('KeyC'));tick(1);assert(Math.abs(p.velocity.y)<.1);
const underwater=p.position.y,swimFrom=p.position.clone();p.pitch=0;p.yaw=0;press(stick,6,50,14);tick(1);assert(p.position.z<swimFrom.z-.5);lift(stick,6);tick(1);assert(Math.hypot(p.velocity.x,p.velocity.z)<.1);
press(rise,7);tick(1.3);assert(p.position.y>underwater+.5,'Actual Space rises from neutral buoyancy');lift(rise,7);
press(dive,8);lift(dive,8);assert(input.hit('KeyC'),'Quick tap survives until the one shared frame boundary');assert(!input.down('KeyC'));input.endFrame();assert(!input.hit('KeyC'));
checks.push('Held C dives, joystick swims and release decelerates in the real swimmer; held Space rises; one wrapped input.endFrame clears touch press edges without cancelling held buttons');

for(const kind of ['pause','CG','hidden','orientation','mobile-menu']){
 game.resetInput();press(stick,9,50,14);press(dive,10);
 if(kind==='pause')game.owner='pause';if(kind==='CG')game.cinematic.active=true;if(kind==='hidden')document.hidden=true;if(kind==='orientation')game.orientationSuspended=true;if(kind==='mobile-menu')game.mobileInterface.open=true;
 touch.sync();assert(!input.down('KeyW'),kind);assert(!input.down('KeyC'),kind);assert(!input.hit('KeyC'),kind);assert(!stick.hasPointerCapture(9));assert(!dive.hasPointerCapture(10));
 if(kind!=='mobile-menu'){const position=p.position.toArray(),boat=b.position.toArray();tick(.25);assert.deepEqual(p.position.toArray(),position,kind);assert.deepEqual(b.position.toArray(),boat,kind)}
 press(stick,11,50,14);press(dive,12);assert(!input.down('KeyW'));assert(!input.down('KeyC'));
 game.owner='play';game.cinematic.active=false;document.hidden=false;game.orientationSuspended=false;game.mobileInterface.open=false;game.resetInput();
}
press(dive,13);trip.action('board');assert.equal(trip.transfer?.direction,'reboard');assert(!input.down('KeyC'));assert(!input.down('KeyW'));assert(!input.hit('KeyC'));tick(1.4);assert.equal(p.mode,'deck');mobile.sync();assert(rise.hidden&&dive.hidden);assert(!input.down('KeyC'));
checks.push('Pause, CG, background, portrait and mobile menu suppress new/held sea touches; native motion freezes under existing pause gates; reboard transfer clears holds and hides swim buttons on deck');

trip.returnHome();tick(1.4);assert(!trip.aboard);press(stick,14,50,14);assert.equal(game.joy.y,1);assert(!input.down('KeyW'),'Returning to shore must disable digital bridging again');lift(stick,14);
mobile.restoreInput();assert.equal(input.down,originals.down);assert.equal(input.hit,originals.hit);assert.equal(input.endFrame,originals.endFrame);key('keydown','KeyA');assert(input.down('KeyA'));input.endFrame();assert(!input.hit('KeyA'));key('keyup','KeyA');touch.dispose();
checks.push('Return ashore restores the single analog movement path; bridge disposal restores all original Input methods and the desktop keyboard remains usable');

console.log(JSON.stringify({status:'PASS',checks},null,2));
