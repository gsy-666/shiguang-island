import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as E from '../src/engine/index.js';
import {BoatModel} from '../src/world/BoatModel.js';
import {BoatController} from '../src/player/BoatController.js';
import {Player} from '../src/player/Player.js';
import {WhaleBrain} from '../src/world/marine/WhaleBrain.js';
import {NativeSeaTrip} from '../src/manor-v1/NativeSeaTrip.js';
import {bowDivePoint,bowDiveIntent} from '../src/manor-v1/SeaTripState.js';
import {villaFixture} from '../tools/manor-v1/scene-audit.mjs';

// Only the browser rendering/input boundary is stubbed. Movement, hull,
// collisions, whale sequence and sea ownership use their production modules.
class Element{
 constructor(){this.style={};this.hidden=false;this.nodes=new Map();this.classList={add(){},remove(){},toggle(){}}}
 querySelector(s){if(!this.nodes.has(s))this.nodes.set(s,new Element());return this.nodes.get(s)}
 querySelectorAll(){return []}
 setAttribute(){}append(){}before(){}focus(){}remove(){}
}
globalThis.document={hidden:false,createElement:()=>new Element()};
globalThis.matchMedia=()=>({matches:false});
const checks=[];
let seaFloor=-8;
const {app,villa}=await villaFixture({heightAt:(x,z)=>z<-50?2.8:seaFloor});
const query={next:0,version:1,resultTime:0,cpuValid:true,latency:0,cpu:new Float32Array(4096),resultInputs:new Float32Array(4096),allocate(n,count){const s=this.next;this.next+=count;return s},setPoint(i,x,z){this.resultInputs[i*4]=x;this.resultInputs[i*4+1]=z},get(){return{height:0}}};
const input={keys:new Set(),pressed:new Set(),down(k){return this.keys.has(k)},hit(k){return this.pressed.has(k)},consumeLook(){return{x:0,y:0}},consumeWheel(){return 0}};
app.query=query;app.input=input;app.settings={timeOfDay:21.25,timeSpeed:0};
app.boat=new BoatModel();app.scene.add(app.boat.group);app.reef={floorHeightAt:()=>seaFloor};
app.boatCtl=new BoatController({model:app.boat,query,terrain:app.terrainData,colliders:app.colliders});
app.player=new Player({camera:app.camera,input,query,terrain:app.terrainData,colliders:app.colliders,boat:app.boatCtl,reef:app.reef});
app.whale={ready:true,brain:new WhaleBrain({terrain:app.terrainData}),update(dt){this.brain.update(dt)}};
app.localLights={sources:[],add(s){this.sources.push(s)},flashlight:{on:false},toggleFlashlight(on=!this.flashlight.on){this.flashlight.on=on;return on}};
app.engine={domElement:new Element()};
const p=app.player,b=app.boatCtl;
const night={progress:1,transition:null,fireworksActive:false,
 setTime(hour,{immediate=false}={}){if(immediate){app.settings.timeOfDay=hour;this.transition=null}else this.transition={from:app.settings.timeOfDay,to:hour};app.settings.timeSpeed=0;return true},
 cancelTime(){if(this.transition)app.settings.timeOfDay=this.transition.from;this.transition=null},
};
const game={app,manor:villa,root:new Element(),owner:'play',night,model:{group:new E.Group()},walkbook:{dismiss(){}},journey:{dismiss(){}},events:[],story:{},saved:{raw:{version:4}},music:{progress(){return{}}},
 toast(){},resetInput(){input.keys.clear();input.pressed.clear();p.velocity.set(0,0,0)},
 panel(html,owner){this.owner=owner},closePanel(){this.owner='play'},
 invitationSession:{write(data){game.savedRecord=structuredClone(data)}},
};
globalThis.localStorage={};
// Preserve the actual save precedence: temporary whale daylight must not leak
// into a shore-only save, even after the tracking sequence has stopped.
const gameSource=fs.readFileSync(new URL('../src/manor-v1/Game.js',import.meta.url),'utf8').replace(/\r/g,'');
const saveBody=gameSource.match(/^ save\(\)\{(.+)\}$/m);assert(saveBody,'Review production save extraction');
game.save=new Function('OUTFIT_KEYS','return function(){'+saveBody[1]+'}')([]);
const trip=game.cruise=new NativeSeaTrip(game);
const tick=(seconds,dt=1/60)=>{for(let t=0;t<seconds;t+=dt){query.version++;query.resultTime+=dt;b.update(dt);trip.update(dt,!['play','transfer'].includes(game.owner));app.whale.update(dt,app.camera);input.pressed.clear()}};
const atBow=()=>{const deck=app.boat.colliders.find(c=>c.tag==='foredeck'&&Math.abs(c.center.z-2.85)<.01);assert(deck);p.mode='deck';p.deckPos.copy(deck.center).setY(deck.center.y+deck.half.y);p.deckVel.set(0,0,0);p.deckGrounded=true;p.deckYaw=0;p.pitch=0;p.busy=false;p.deckToWorld();game.resetInput()};
const beginWhale=async()=>{assert(!trip.active);seaFloor=-8;app.settings.timeOfDay=21.25;app.settings.timeSpeed=0;game.owner='play';trip.open();await trip.choose('whale');assert.equal(trip.transfer?.direction,'whale');tick(1.4);assert.equal(p.mode,'deck');assert(trip.whaleEncounter.active);assert.equal(app.settings.timeOfDay,15.5);assert.equal(trip.whaleEncounter.savedHour,21.25);assert(bowDivePoint(p));};
const reboard=()=>{trip.action('board');assert.equal(trip.transfer?.direction,'reboard');tick(1.4);assert.equal(p.mode,'deck');assert.equal(app.settings.timeOfDay,15.5)};
const returnNight=()=>{input.pressed.add('KeyR');tick(1/60);assert.equal(trip.transfer?.direction,'shore');tick(.2);assert.equal(app.settings.timeOfDay,15.5,'Restore only at the opaque transfer, not on the key press');tick(.3);assert.equal(trip.transfer?.committed,true);assert.equal(app.settings.timeOfDay,21.25);tick(1);assert(!trip.active);assert.equal(p.mode,'walk');assert.equal(trip.whaleEncounter.savedHour,null)};

await beginWhale();
assert.equal(trip.interactionActions().actions[0].label,'从船头下水');
const facingCases=[['forward',0,['KeyW'],true],['inward',0,['KeyS'],false],['standing',0,[],false],['backwards-outward',Math.PI,['KeyS'],true],['right-outward',Math.PI/2,['KeyD'],true],['right-inward',-Math.PI/2,['KeyD'],false]];
for(const [name,yaw,keys,want]of facingCases){p.deckYaw=yaw;input.keys=new Set(keys);input.pressed=new Set(['Space']);assert.equal(bowDiveIntent(p,input),want,name)}
atBow();input.keys.add('KeyW');tick(1);assert.equal(p.mode,'deck','Walking alone cannot leave the rail');
atBow();input.pressed.add('Space');tick(.9);assert.equal(p.mode,'deck','Space without outward movement remains an ordinary jump');
atBow();input.keys.add('KeyS');input.pressed.add('Space');tick(.9);assert.equal(p.mode,'deck','Jumping inward cannot launch the swimmer');
atBow();input.keys.add('KeyW');input.pressed.add('Space');tick(1/60);
assert.equal(p.mode,'swim');assert(b.moored);assert(!b.driven);assert.equal(app.settings.timeOfDay,15.5);assert.equal(trip.whaleEncounter.savedHour,21.25);assert(!trip.whaleEncounter.active);
const local=p.position.clone().sub(b.position).applyQuaternion(b.quaternion.clone().invert());assert(local.z>b.model.lines.zBow+.5,'Bow exit must land beyond the bow, not teleport to the side');
game.save();assert.equal(game.savedRecord.islandTime,21.25);assert.deepEqual(game.savedRecord.position,trip.shorePoint.toArray());
input.keys.add('KeyC');tick(1);assert(p.position.y<-.7,'Actual native C diving must still move after bow exit');input.keys.clear();
checks.push('Real foredeck shows E; Space plus outward movement dives beyond the bow; walking, in-place and inward jumping stay aboard; all camera-relative movement directions are respected');

reboard();trip.action('helm');assert.equal(p.mode,'boat');assert.equal(app.settings.timeOfDay,15.5);
input.pressed.add('KeyE');tick(1/60);assert.equal(p.mode,'deck');assert.equal(app.settings.timeOfDay,15.5);
trip.action('dive');assert.equal(p.mode,'swim');assert.equal(app.settings.timeOfDay,15.5);
input.keys.add('KeyC');tick(1);assert(p.position.y<-.7,'C diving remains usable after a reboard/helm/second exit cycle');input.keys.clear();
trip.action('board');tick(.2);game.owner='pause';const transferTime=trip.transfer.elapsed;tick(.5);assert.equal(trip.transfer.elapsed,transferTime);assert.equal(app.settings.timeOfDay,15.5);game.owner='transfer';tick(1.4);
assert.equal(p.mode,'deck');assert.equal(app.settings.timeOfDay,15.5);returnNight();
checks.push('21:15 → whale daylight → swim → return aboard → helm → second swim stays 15:30; original night returns only under the R return fade; paused reboarding is frozen and C remains usable');

await beginWhale();atBow();input.pressed.add('KeyE');tick(1/60);assert.equal(p.mode,'swim','Keyboard E is intercepted before native helm/rail processing');assert.equal(app.settings.timeOfDay,15.5);
reboard();atBow();assert(trip.interact());tick(1/60);assert.equal(p.mode,'swim','Clickable E queues exactly one bow exit');assert.equal(trip.queuedInteract,false);tick(.1);assert.equal(p.mode,'swim','The consumed E must not board again');returnNight();
checks.push('Both physical E and clickable E enter water once; a subsequent frame cannot consume the same interaction as native boarding');

await beginWhale();
for(const blocked of ['pause','cinematic','hidden','orientation']){
 atBow();const before=p.position.toArray();
 game.owner=blocked==='pause'?'pause':'play';game.cinematic={active:blocked==='cinematic'};document.hidden=blocked==='hidden';game.orientationSuspended=blocked==='orientation';
 trip.action('bow-dive');input.pressed.add('KeyE');input.pressed.add('Space');input.keys.add('KeyW');tick(.1);
 assert.equal(p.mode,'deck',blocked);assert.deepEqual(p.position.toArray(),before,blocked);assert.equal(app.settings.timeOfDay,15.5,blocked);
 game.owner='play';game.cinematic=null;document.hidden=false;game.orientationSuspended=false;game.resetInput();
}
atBow();seaFloor=-1;assert.equal(bowDivePoint(p),null,'Shallow destination is not a bow jump');trip.action('bow-dive');assert.equal(p.mode,'deck');assert(trip.whaleEncounter.active,'Rejected jump must not end the whale sequence');seaFloor=-8;
for(const property of ['busy','deckGrounded']){p[property]=property==='busy';assert.equal(bowDivePoint(p),null,property);p[property]=property!=='busy'}
const clear=bowDivePoint(p);assert(clear);
const wall=app.colliders.addBox(clear.clone().add(new E.Vector3(0,.5,0)),new E.Vector3(.6,1,.6),0,{solid:true,tag:'bow-exit-test-wall'});
assert.equal(bowDivePoint(p),null,'An occupied capsule destination cannot launch a swimmer');app.colliders.boxes.splice(app.colliders.boxes.indexOf(wall),1);
assert(bowDivePoint(p));
checks.push('Pause, CG, hidden tab and orientation block both UI and keyboard exits; shallow water, airborne/busy state and a real collision box reject unsafe bow landings');

// The old native side-rail path must share the same time ownership too.
const rail=app.boat.exitPoints[0];p.deckPos.set(rail.x*.85,b.model.lines.deckY,rail.z);p.deckVel.set(0,0,0);p.deckGrounded=true;p.deckToWorld();p.updateDeck(0);
assert.equal(p.prompt?.text,'Jump overboard');input.pressed.add('KeyE');tick(1/60);assert.equal(p.mode,'swim');assert.equal(app.settings.timeOfDay,15.5);assert.equal(trip.whaleEncounter.savedHour,21.25);returnNight();
checks.push('Original side-rail E path also leaves the whale camera without restoring night prematurely');

// Load TimeControl unchanged except its CSS import. Its real completion and
// cancellation ordering is tested against the same voyage, not a duplicate.
const timeURL=new URL('../src/manor-v1/TimeControl.js',import.meta.url);
const timeSource=fs.readFileSync(timeURL,'utf8').replace("import './time-control.css';",'').replace("from './IslandTime.js'",`from '${new URL('../src/manor-v1/IslandTime.js',import.meta.url).href}'`);
const {TimeControl}=await import('data:text/javascript;base64,'+Buffer.from(timeSource).toString('base64'));
game.timeControl=new TimeControl(game);
await beginWhale();trip.action('dive');game.timeControl.open('menu',18.25);assert.equal(game.owner,'time');game.timeControl.confirm();assert(game.timeControl.pending);assert(night.transition);
game.timeControl.cancelWait();game.closePanel();assert.equal(app.settings.timeOfDay,15.5);assert.equal(trip.whaleEncounter.savedHour,21.25);returnNight();
await beginWhale();trip.action('dive');game.timeControl.open('menu',18.25);game.timeControl.confirm();app.settings.timeOfDay=night.transition.to;night.transition=null;game.timeControl.update();
assert.equal(game.owner,'play');assert.equal(trip.whaleEncounter.savedHour,null);assert.equal(app.settings.timeOfDay,18.25);assert.equal(game.savedRecord.islandTime,18.25,'Manual selected time owns the saved value before closePanel');
trip.returnHome();tick(1.4);assert.equal(app.settings.timeOfDay,18.25,'Returning cannot resurrect the pre-whale night after a manual selection');
checks.push('Actual time-picker cancel retains the original shore night; completed manual selection releases temporary daylight before save and survives return ashore');

await beginWhale();trip.action('dive');const landing=p.position.clone();
app.colliders.addBox(new E.Vector3(landing.x,.3,landing.z),new E.Vector3(2,.3,2),0,{solid:true,walkable:true,tag:'natural-dryland-test'});
p.mode='walk';p.position.y=.6;p.grounded=true;tick(.1);
assert(!trip.active);assert(trip.shoreBoatAvailable);assert.equal(app.settings.timeOfDay,15.5);assert.equal(trip.whaleEncounter.savedHour,null);assert.equal(game.savedRecord.islandTime,15.5);
checks.push('Natural dry-land handoff keeps the visible daylight, clears the temporary lease and saves the current shore time instead of flashing to the earlier night');

console.log(JSON.stringify({status:'PASS',checks},null,2));
