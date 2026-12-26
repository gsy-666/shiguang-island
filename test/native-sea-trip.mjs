import assert from 'node:assert/strict';
import * as E from '../src/engine/index.js';
import {BoatModel} from '../src/world/BoatModel.js';
import {BoatController} from '../src/player/BoatController.js';
import {Player} from '../src/player/Player.js';
import {WhaleBrain} from '../src/world/marine/WhaleBrain.js';
import {NativeSeaTrip} from '../src/manor-v1/NativeSeaTrip.js';
import {reefMooring} from '../src/manor-v1/SeaTripState.js';
import {epilogueCopy,BirthdayEpilogue} from '../src/manor-v1/BirthdayEpilogue.js';
import {createInvitationSession} from '../src/manor-v1/InvitationSession.js';
import {villaFixture} from '../tools/manor-v1/scene-audit.mjs';
import fs from 'node:fs';

class Element{constructor(){this.style={};this.hidden=false;this.nodes=new Map();this.classList={add(){}}}querySelector(s){if(!this.nodes.has(s))this.nodes.set(s,new Element());return this.nodes.get(s)}setAttribute(){}append(){}before(){}focus(){}remove(){}}
globalThis.document={hidden:false,createElement:()=>new Element()};
const {app,villa}=await villaFixture({heightAt:(x,z)=>z<-50?2.8:-8});
const query={next:0,version:1,resultTime:0,cpuValid:true,latency:0,cpu:new Float32Array(4096),resultInputs:new Float32Array(4096),allocate(n,count){const s=this.next;this.next+=count;return s},setPoint(i,x,z){this.resultInputs[i*4]=x;this.resultInputs[i*4+1]=z},get(){return{height:0}}};
const input={keys:new Set(),pressed:new Set(),down(k){return this.keys.has(k)},hit(k){return this.pressed.has(k)},consumeLook(){return{x:0,y:0}},consumeWheel(){return 0}};
app.query=query;app.input=input;app.boat=new BoatModel();app.scene.add(app.boat.group);app.reef={floorHeightAt:()=>-8};app.boatCtl=new BoatController({model:app.boat,query,terrain:app.terrainData,colliders:app.colliders});app.player=new Player({camera:app.camera,input,query,terrain:app.terrainData,colliders:app.colliders,boat:app.boatCtl,reef:app.reef});
app.localLights={sources:[],add(s){this.sources.push(s)},flashlight:{on:false},toggleFlashlight(on=!this.flashlight.on){this.on=this.flashlight.on=on;return on}};app.engine={domElement:new Element()};
const game={app,manor:villa,root:new Element(),owner:'play',night:{progress:0},model:{group:new E.Group()},walkbook:{dismiss(){}},journey:{dismiss(){}},toast(){},save(){this.savedPosition=this.cruise?.safeSavePosition()?.toArray()||app.player.position.toArray()},resetInput(){input.keys.clear();input.pressed.clear();app.player.velocity.set(0,0,0)},panel(html,owner){this.owner=owner},closePanel(){this.owner='play'}};
const trip=game.cruise=new NativeSeaTrip(game),b=app.boatCtl,p=app.player,checks=[];
const tick=(seconds,dt=1/60)=>{for(let t=0;t<seconds;t+=dt){query.version++;query.resultTime+=dt;b.update(dt);trip.update(dt,!['play','transfer'].includes(game.owner));app.whale?.update(dt,app.camera);input.pressed.clear()}};
trip.open();assert.equal(game.owner,'sea');trip.choose('dock');tick(1.5);assert.equal(p.mode,'deck');assert.equal(trip.aboard,true);assert.equal(game.model.group.visible,false);assert.equal(b.moored,true);assert.equal(trip.interactionActions().actions[0].label,'坐到船舵前');assert.deepEqual(game.savedPosition,trip.shorePoint.toArray());checks.push('Boarding uses the native deck and a shore-only save checkpoint');
trip.action('helm');assert.equal(p.mode,'boat');assert.equal(p.camMode,'first');input.keys.add('KeyW');tick(6);assert(b.position.z>37);assert(b.velocity.length()>.5);checks.push('Real native rigid-body accelerates from W, with first-person helm camera');
game.owner='pause';game.resetInput();const frozen=b.position.toArray(),camera=app.camera.position.toArray();tick(3);assert.deepEqual(b.position.toArray(),frozen);assert.deepEqual(app.camera.position.toArray(),camera);game.owner='cinematic';tick(2);assert.deepEqual(b.position.toArray(),frozen);game.owner='play';checks.push('Pause and CG freeze hull and camera even while the boat has momentum');
input.pressed.add('KeyE');tick(1/60);assert.equal(p.mode,'deck');assert(!b.driven);trip.action('helm');trip.interact();tick(1/60);assert.equal(p.mode,'deck');checks.push('Keyboard E and clickable E both leave the helm exactly once');
trip.action('dive');assert.equal(p.mode,'swim');assert(b.moored);input.keys.add('KeyC');tick(2);assert(p.position.y<-1);const depth=p.position.y;input.keys.clear();input.keys.add('Space');tick(2);assert(p.position.y>depth);input.keys.clear();checks.push('Native swimmer dives with C and rises with Space');
trip.action('light');assert(app.localLights.on);trip.action('board');tick(1.5);assert.equal(p.mode,'deck');trip.returnHome();tick(.3);game.owner='pause';const transferTime=trip.transfer.elapsed;tick(1);assert.equal(trip.transfer.elapsed,transferTime);game.owner='transfer';tick(1.5);assert.equal(p.mode,'walk');assert(!trip.active);assert.deepEqual(p.position.toArray(),trip.shorePoint.toArray());assert(game.model.group.visible);assert.equal(app.localLights.on,false);checks.push('Return fade can pause/resume and restores supported shore position and actor');
trip.open();trip.choose('reef');tick(1.5);assert(b.position.x<-70);assert(b.position.z>70);assert.equal(p.mode,'deck');checks.push('Reef mooring entry reuses the same native boat');
assert.equal(reefMooring({floorHeightAt:()=>-.5},{heightAt:()=>-8},new E.Vector3()),null);checks.push('Unsafe reef moorings are rejected across the full hull footprint');
game.birthdayCompleted=true;game.config=JSON.parse(fs.readFileSync('src/manor-v1/author-content.json','utf8'));game.story={fireworksCompleted:true};game.welcome={dismiss(){}};game.memorial={postcard:{open(){game.postcardOpened=true}}};trip.returnHome();tick(1.5);
const ep=new BirthdayEpilogue(game);assert(ep.open());ep.action('epilogue-next');assert(!game.story.birthdayEpilogueRead);ep.action('epilogue-next');assert(game.story.birthdayEpilogueRead);ep.action('epilogue-postcard');assert(game.postcardOpened);assert(!epilogueCopy(game.config,game.story).some(x=>x.text.includes('待作者填写')));checks.push('Epilogue completion is saved only on final page, then opens postcard; placeholder letter excluded');

// Run the real adapter and the actual Game save/close methods, without importing
// its browser-only CSS. The controlled loader holds the network boundary only.
const gameSource=fs.readFileSync('src/manor-v1/Game.js','utf8').replace(/\r/g,'');
const gameMethod=name=>{const found=gameSource.match(new RegExp('^ '+name+'\\((.*?)\\)\\{(.+)\\}$','m'));assert(found,`Review source extraction for Game.${name}`);return new Function('OUTFIT_KEYS','return function('+found[1]+'){'+found[2]+'}')([])};
// Exercise the actual dedicated invitation namespace with in-memory storage;
// the production save method must still write only the safe shore checkpoint.
game.invitationSession=createInvitationSession('?invite=xxx-2026');
const testKey=game.invitationSession.saveKey,storage=new Map();
globalThis.localStorage={getItem(key){return storage.get(key)??null},setItem(key,value){storage.set(key,value)}};
game.saved={raw:{version:4,islandTime:21.25}};game.music={progress(){return{}}};game.walkbook.resetClock=()=>{};game.memorial.close=()=>{};
game.save=gameMethod('save');game.closePanel=gameMethod('closePanel');
let letterCloseCalls=0;
game.letterRitual={close(after){letterCloseCalls++;after();return true}};game.owner='panel';game.closePanel();
assert.equal(letterCloseCalls,1,'The real destructured skipLetterRitual parameter must prevent recursive closing');assert.equal(game.owner,'play');delete game.letterRitual;
checks.push('Actual Game.closePanel retains its default/destructured parameter and the letter-close callback skips a second ritual exactly once');
app.settings={timeOfDay:21.25,timeSpeed:0};
game.night.setTime=hour=>{app.settings.timeOfDay=hour;app.settings.timeSpeed=0;return true};game.night.cancelTime=()=>{};
app.whale={ready:false,brain:new WhaleBrain({terrain:app.terrainData}),update(dt){this.brain.update(dt)}};
const originalWhaleUpdate=app.whale.update;
function controlledLoad(){
 let finish;app.whale.ready=false;
 app.whaleLoader={request(){return new Promise(resolve=>{finish=()=>{app.whale.ready=true;resolve(true)}})}};
 return()=>{assert(finish,'The adapter must actually request the loader');finish()};
}
const beginWaiting=async()=>{game.owner='play';trip.open();const release=controlledLoad(),pending=trip.choose('whale');await Promise.resolve();assert(trip.whaleEncounter.isPreparing);return{pending,release}};
const transferCount=()=>trip.events.filter(e=>e.type==='transfer').length;

{
 const before=transferCount(),position=p.position.toArray(),{pending,release}=await beginWaiting();
 game.closePanel();await pending;assert.equal(trip.whaleEncounter.state,'idle');assert.equal(game.owner,'play');assert.equal(trip.transfer,null);
 release();await Promise.resolve();await Promise.resolve();tick(.2);
 assert.equal(transferCount(),before);assert.deepEqual(p.position.toArray(),position);assert.equal(trip.transfer,null);
 checks.push('Closing the sea panel cancels a real pending whale preparation; its late load completion cannot depart or move the player');
}
for(const destination of ['reef','dock']){
 const {pending,release}=await beginWaiting();await trip.choose(destination);assert.equal(trip.transfer.direction,destination);
 release();await pending;tick(1.5);assert.equal(trip.events.at(-1).direction,destination);assert.equal(trip.whaleEncounter.state,'idle');assert.equal(app.settings.timeOfDay,21.25);
 trip.returnHome();tick(1.5);
}
checks.push('Choosing reef or dock while whale loading wins; late whale success never replaces the selected destination');

for(const suspension of ['pause','hidden','orientation']){
 const before=transferCount(),{pending,release}=await beginWaiting();
 if(suspension==='pause')game.owner='pause';
 if(suspension==='hidden')document.hidden=true;
 if(suspension==='orientation')game.orientationSuspended=true;
 release();await pending;
 assert.equal(trip.transfer,null);assert.equal(trip.whaleEncounter.state,'idle');assert.equal(transferCount(),before);
 assert.equal(game.root.querySelector('[data-action="sea-whale"]').disabled,false);
 assert.match(game.root.querySelector('#sea-load-status').textContent,/再次选择/);
 assert.equal(game.owner,suspension==='pause'?'pause':'sea');
 document.hidden=false;game.orientationSuspended=false;game.owner='sea';game.closePanel();
}
checks.push('Preparation completed during pause, hidden tab or portrait remains at shore and leaves the sea choice retryable instead of silently closing or departing');

{
 const {pending,release}=await beginWaiting();release();await pending;assert.equal(trip.transfer.direction,'whale');tick(1.5);
 assert(trip.whaleEncounter.active);assert.equal(p.mode,'deck');assert.equal(app.settings.timeOfDay,15.5);assert.equal(trip.whaleEncounter.savedHour,21.25);
 const support=app.boat.colliders.find(c=>c.tag==='foredeck'&&Math.abs(c.center.z-p.deckPos.z)<=c.half.z&&Math.abs(c.center.x-p.deckPos.x)<=c.half.x);
 assert(support,'Arrival must stand on an original foredeck collider');assert.equal(p.deckPos.y,support.center.y+support.half.y);assert(p.deckPos.z>2.4,'The visitor must be outside the wheelhouse');
 const viewingFeet=p.deckPos.toArray();trip.action('whale');assert.deepEqual(p.deckPos.toArray(),viewingFeet,'Looking towards the whale must never move the visitor');
 tick(.5);assert.deepEqual(p.deckPos.toArray(),viewingFeet,'Native deck collision and grounding must retain the supported viewpoint');
 const saved=JSON.parse(storage.get(testKey));assert.equal(saved.islandTime,21.25);assert.deepEqual(saved.position,trip.shorePoint.toArray());assert.deepEqual([...storage.keys()],[testKey]);
 // The native deck camera is aimed towards the visible surface target on entry.
 const target=trip.whaleEncounter.guidance().target,direction=target.clone().sub(app.camera.position).normalize(),forward=new E.Vector3(0,0,-1).applyQuaternion(app.camera.quaternion);
 assert(direction.dot(forward)>.97);
 const time=app.whale.brain.time;game.owner='pause';tick(.5);assert.equal(app.whale.brain.time,time);game.owner='play';
 trip.returnHome();tick(1.5);assert(!trip.whaleEncounter.active);assert.equal(app.settings.timeOfDay,21.25);assert.equal(app.whale.update,originalWhaleUpdate);assert.equal(JSON.parse(storage.get(testKey)).islandTime,21.25);
 checks.push('Successful adapter arrival stands on the supported open foredeck, focus only turns the native camera, saves the original night and pauses the whale; return restores night and ordinary wildlife updates');
}
console.log(JSON.stringify({status:'PASS',checks},null,2));
