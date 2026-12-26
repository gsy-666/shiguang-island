import assert from 'node:assert/strict';
import * as E from '../src/engine/index.js';
import {TerrainData} from '../src/world/TerrainData.js';
import {TogetherSeatExperience} from '../src/manor-v1/TogetherSeatExperience.js';
import {villaFixture} from '../tools/manor-v1/scene-audit.mjs';

class Element{
 constructor(){this.hidden=false;this.nodes=new Map();this.style={};this.classes=new Set();this.classList={add:(...names)=>names.forEach(n=>this.classes.add(n)),remove:(...names)=>names.forEach(n=>this.classes.delete(n))}}
 querySelector(key){if(!this.nodes.has(key))this.nodes.set(key,new Element());return this.nodes.get(key)}
 append(){}setAttribute(){}focus(){document.activeElement=this}
}
let now=1000,saveAllowed=true;const visibility=[];
Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
globalThis.document={hidden:false,createElement:()=>new Element(),addEventListener:(type,fn)=>{if(type==='visibilitychange')visibility.push(fn)}};
const terrain=new TerrainData(),{app,villa}=await villaFixture(terrain),s=villa.togetherSetting;
assert(s,'The actual Villa should build a two-person sea setting on the native island terrain');
app.settings={timeOfDay:21.25};app.engine={domElement:new Element()};
app.player={position:s.approach.clone().add(new E.Vector3(.15,0,.1)),velocity:new E.Vector3(),yaw:.3,slot:0,query:{setPoint(){}}};
app.camera.position.copy(s.approach).add(new E.Vector3(-2,2.3,-3));app.camera.lookAt(s.approach);app.camera.setViewOffset(1200,800,30,12,1140,760);
const root=new Element(),saved=[],checks=[];
const game={app,manor:villa,root,owner:'play',story:{},night:{fireworksActive:false,transition:null},cruise:{active:false},events:[],heading:.8,yaw:.4,pitch:.2,distance:4,cameraPos:app.camera.position.clone(),resetInput(){},save(){saved.push(this.together.safeSavePosition().clone());return saveAllowed},panel(html,owner){this.owner=owner;const p=root.querySelector('#panel');p.hidden=false;p.innerHTML=html},pause(){this.pauseReturnOwner=this.owner;this.owner='pause'}};
const seat=new TogetherSeatExperience(game);game.together=seat;
const initial={player:app.player.position.clone(),yaw:app.player.yaw,heading:game.heading,camera:app.camera.position.clone(),rotation:app.camera.quaternion.clone(),view:{...app.camera.view},cameraPos:game.cameraPos.clone()};
const tick=(seconds,paused=false)=>{now+=seconds*1000;seat.update(.016,paused)};

assert(s.interaction instanceof E.Vector3);assert.equal(s.interaction.y,s.ground.floor+.85);
const item=villa.interactions.find(i=>i.id==='together');assert(item);assert.equal(item.r,1.6);
assert.equal(s.seatPosition.y,s.ground.floor);assert.equal(s.approach.y,s.ground.floor);assert.equal(s.drinkCenters.length,2);assert.equal(s.chairSolids.length,2);
assert(s.ground.floor>=terrain.heightAt(s.approach.x,s.approach.z));
checks.push('Actual Villa metadata exposes the native ground floor, a Vector3 interaction with radius 1.6, two chairs and two drinks');

app.player.position.copy(s.approach).add(new E.Vector3(1.8,0,0));assert.equal(seat.open(),false);
app.player.position.copy(s.approach).add(new E.Vector3(0,.46,0));assert.equal(seat.open(),false);app.player.position.copy(initial.player);
game.owner='memories';assert.equal(seat.open(),false);game.owner='play';
for(const name of['orientationSuspended','action']){game[name]=true;assert.equal(seat.open(),false);game[name]=false}
game.cruise.active=true;assert.equal(seat.open(),false);game.cruise.active=false;
game.night.fireworksActive=true;assert.equal(seat.open(),false);game.night.fireworksActive=false;
game.night.transition={};assert.equal(seat.open(),false);game.night.transition=null;
document.hidden=true;assert.equal(seat.open(),false);document.hidden=false;
game.cinematic={active:true};assert.equal(seat.open(),false);game.cinematic.active=false;
assert(seat.open());assert.equal(game.owner,'together');assert.equal(seat.safeSavePosition().equals(initial.player),true);assert(app.player.position.equals(s.approach));assert(app.camera.position.equals(s.cameraPosition));assert.equal(app.camera.view.enabled,false);assert.equal(seat.curtain.style.opacity,'1');
checks.push('World proximity, floor, owner, existing action, sea, fireworks, transition and hidden-page guards reject unsafe entry');

tick(.3);assert(seat.curtain.hidden);assert.equal(seat.blend,0);tick(.3);assert(seat.blend>0&&seat.blend<1);assert.equal(saved.length,0);assert(!game.story.togetherSeatSeen);
const halfway=app.player.position.clone(),blend=seat.blend;seat.action('together-pause');assert.equal(game.owner,'pause');tick(60,true);assert.equal(seat.blend,blend);assert(app.player.position.equals(halfway));seat.action('together-close');assert.equal(seat.closing,false);
game.owner='together';seat.resetClock();document.hidden=true;visibility.forEach(fn=>fn());tick(50);assert.equal(seat.blend,blend);document.hidden=false;visibility.forEach(fn=>fn());
game.orientationSuspended=true;tick(50);assert.equal(seat.blend,blend);game.orientationSuspended=false;seat.resetClock();
seat.action('together-close');assert(seat.closing);tick(.3);assert(seat.restored);assert.equal(seat.blend,0);assert(app.player.position.equals(initial.player));assert(app.camera.position.equals(initial.camera));assert(app.camera.quaternion.equals(initial.rotation));assert.deepEqual(app.camera.view,initial.view);tick(.3);assert(!seat.active);assert.equal(game.owner,'play');assert.equal(app.player.yaw,initial.yaw);assert.equal(game.heading,initial.heading);assert(game.cameraPos.equals(initial.cameraPos));assert.equal(seat.safeSavePosition(),null);assert.equal(saved.length,0);assert(!game.story.togetherSeatSeen);
checks.push('Pause, background and orientation suspension freeze the seated blend; early cancellation restores the exact original frame and records no completion');

assert(seat.open());tick(1.2);assert(seat.settled);assert.equal(seat.blend,1);assert(app.player.position.equals(s.seatPosition));assert.equal(game.story.togetherSeatSeen,true);assert.equal(saved.length,1);assert(saved[0].equals(initial.player));assert(!saved[0].equals(s.seatPosition));assert(seat.safeSavePosition().equals(initial.player));
tick(600);assert.equal(saved.length,1);assert(seat.active);assert.equal(seat.blend,1);assert.equal(root.querySelector('#panel').querySelector('#together-save').hidden,true);
seat.close({immediate:true});assert.equal(game.owner,'play');assert(app.player.position.equals(initial.player));assert.deepEqual(app.camera.view,initial.view);
assert(seat.open());tick(.35);seat.close({immediate:true});assert(game.story.togetherSeatSeen);assert.equal(saved.length,1);assert(!seat.active);
checks.push('Settling saves once using the original standing position, stays seated indefinitely, and cancelling a replay preserves the completed memory');

saveAllowed=false;game.story.togetherSeatSeen=false;assert(seat.open());tick(1.2);assert(seat.settled);assert(seat.saveFailed);assert.equal(saved.length,2);const p=root.querySelector('#panel');assert.equal(p.querySelector('#together-save').hidden,false);assert.match(p.querySelector('#together-status').textContent,/还没有存入浏览器/);
game.pause();seat.action('together-save');assert.equal(saved.length,2);game.owner='together';seat.resetClock();seat.action('together-save');assert.equal(saved.length,3);assert(seat.saveFailed);assert(saved[2].equals(initial.player));
saveAllowed=true;seat.action('together-save');assert.equal(saved.length,4);assert.equal(seat.saveFailed,false);assert.equal(p.querySelector('#together-save').hidden,true);seat.action('together-save');assert.equal(saved.length,4);
game.pause();seat.close({immediate:true});assert.equal(game.owner,'play');assert.equal(game.pauseReturnOwner,null);assert(app.player.position.equals(initial.player));assert(app.camera.position.equals(initial.camera));assert.deepEqual(app.camera.view,initial.view);
checks.push('Failed save exposes honest retry, rejects paused retry, persists only a safe standing position and can close cleanly from pause');

assert(seat.open());tick(.1);const opacity=Number(seat.curtain.style.opacity);assert(opacity>0&&opacity<1);seat.close();assert.equal(Number(seat.curtain.style.opacity),opacity);tick(.15);assert(Number(seat.curtain.style.opacity)>opacity);tick(.45);assert.equal(seat.active,false);assert.equal(seat.blend,0);assert.equal(seat.camera(),false);assert.equal(seat.action('unrelated'),false);assert.equal(seat.diagnostics().active,false);
checks.push('Cancelling during fade preserves continuous opacity and inactive actions release the gameplay camera');
assert(seat.open());
for(const aspect of[.98,1.25,16/9]){
 app.camera.aspect=aspect;app.camera.updateProjectionMatrix();seat.camera();app.camera.updateMatrixWorld(true);
 for(const chair of[s.seatPosition,s.companionPosition])for(const x of[-.48,.48])for(const z of[-.45,.45])for(const y of[0,1.45]){
  const clip=chair.clone().add(new E.Vector3(x,y,z)).project(app.camera);
  assert(Math.abs(clip.x)<.98&&Math.abs(clip.y)<.98,'Both chairs must remain inside the viewport, including a narrow desktop panel');
 }
}
seat.close({immediate:true});checks.push('Both full chair silhouettes stay framed across narrow and wide desktop aspect ratios');
delete performance.now;
console.log(JSON.stringify({status:'pass',checks:checks.length,names:checks},null,2));
