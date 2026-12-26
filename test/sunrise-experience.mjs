import assert from 'node:assert/strict';
import * as E from '../src/engine/index.js';
import {TerrainData} from '../src/world/TerrainData.js';
import {sunDirectionFromTime} from '../src/sky/Sky.js';
import {NightExperience} from '../src/manor-v1/NightExperience.js';
import {SunriseExperience,sunriseView,SUNRISE_END_HOUR,SUNRISE_REDUCED_SECONDS,SUNRISE_CODA_SECONDS,SUNRISE_CODA_REDUCED_SECONDS} from '../src/manor-v1/SunriseExperience.js';
import {villaFixture} from '../tools/manor-v1/scene-audit.mjs';

class Element{
 constructor(){this.hidden=false;this.nodes=new Map();this.style={setProperty(){},removeProperty(){}};this.classes=new Set();this.classList={add:(...names)=>names.forEach(n=>this.classes.add(n)),remove:(...names)=>names.forEach(n=>this.classes.delete(n))}}
 querySelector(key){if(!this.nodes.has(key))this.nodes.set(key,new Element());return this.nodes.get(key)}
 append(){} setAttribute(){} focus(){}
}
let now=1000,reduced=false;const visibility=[];
Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
globalThis.document={hidden:false,createElement:()=>new Element(),addEventListener:(type,callback)=>{if(type==='visibilitychange')visibility.push(callback)}};
globalThis.matchMedia=()=>({matches:reduced});
const checks=[],terrain=new TerrainData();
const{app,villa}=await villaFixture(terrain);
app.settings={timeOfDay:21.25,timeSpeed:0,exposure:1,sunAzimuth:0};
app.localLights={add:source=>source};app.waterMaterial={uniforms:{birthdayNight:{value:0},birthdayFlash:{value:0}}};app.engine={domElement:new Element()};
app.player={position:new E.Vector3(27.5,3.4,-85.8),yaw:1,velocity:new E.Vector3(),query:{setPoint(){}},slot:0};
app.camera.position.set(25.5,5.2,-87.2);app.camera.lookAt(app.player.position);app.camera.setViewOffset(1000,600,50,0,1000,600);
const night=new NightExperience(app,villa,true,21.25),root=new Element();let saves=0,saveAllowed=true;
const game={app,manor:villa,night,root,story:{},owner:'epilogue',birthdayCompleted:true,cruise:{active:false},events:[],heading:2,yaw:1,pitch:.2,distance:4,cameraPos:new E.Vector3(25.5,5.2,-87.2),resetInput(){},save(){saves++;return saveAllowed},panel(html,owner){this.owner=owner;const p=root.querySelector('#panel');p.innerHTML=html;p.hidden=false},toast(){},pause(){this.pauseReturnOwner=this.owner;this.owner='pause'}};
const sunrise=new SunriseExperience(game),initialPosition=app.player.position.clone(),initialCamera=app.camera.position.clone(),initialRotation=app.camera.quaternion.clone();
const tick=(seconds,paused=false)=>{now+=seconds*1000;sunrise.update(.016,paused);night.update(.016,paused||document.hidden)};

const view=sunriseView(app);assert(view);assert.deepEqual(view.position.toArray(),[10,3.8,320]);
assert(terrain.heightAt(view.position.x,view.position.z)<-2);
for(const hour of[5.5,5.8,6.1,6.4]){
 const d=sunDirectionFromTime(hour);
 for(let r=8;r<=1000;r+=8)assert(terrain.heightAt(view.position.x+d.x*r,view.position.z+d.z*r)<view.position.y-.002*r,'The sunrise horizon is obscured by the actual island terrain');
}
assert(sunDirectionFromTime(4.8).y<0&&sunDirectionFromTime(SUNRISE_END_HOUR).y>0);
checks.push('Actual terrain and native sun geometry give an open sea horizon from before sunrise to visible morning sun');

game.birthdayCompleted=false;assert.equal(sunrise.open(),false);game.birthdayCompleted=true;
game.cruise.active=true;assert.equal(sunrise.open(),false);game.cruise.active=false;
game.night.transition={};assert.equal(sunrise.open(),false);game.night.transition=null;
assert(sunrise.open());assert.equal(game.owner,'sunrise');assert.equal(sunrise.savedHour,21.25);assert.equal(sunrise.curtain.hidden,false);assert.equal(sunrise.curtain.style.opacity,'1');
assert.deepEqual(app.player.position.toArray(),initialPosition.toArray());assert.deepEqual(app.camera.position.toArray(),view.position.toArray());assert(!app.camera.view.enabled);
tick(.65);assert.equal(sunrise.curtain.hidden,true);assert.equal(sunrise.elapsed,0);tick(6);
assert.equal(sunrise.elapsed,6);assert.equal(saves,0);assert(!game.story.sunriseSeen);assert.deepEqual(app.player.position.toArray(),initialPosition.toArray());
checks.push('Birthday/boat/time guards hold, the entry is covered by a short fade, and only the camera moves while the player remains on safe ground');

const pausedHour=app.settings.timeOfDay,pausedElapsed=sunrise.elapsed;game.pause();tick(80,true);
assert.equal(sunrise.elapsed,pausedElapsed);assert.equal(app.settings.timeOfDay,pausedHour);
game.owner='sunrise';sunrise.resetClock();tick(1);assert.equal(sunrise.elapsed,pausedElapsed+1);
document.hidden=true;visibility.forEach(f=>f());tick(90);assert.equal(sunrise.elapsed,pausedElapsed+1);
document.hidden=false;visibility.forEach(f=>f());tick(.25);assert.equal(sunrise.elapsed,pausedElapsed+1.25);
checks.push('Pause and background time do not consume the wait; visibility reset prevents catch-up on return');

assert(sunrise.close());assert(sunrise.active);tick(.15);assert.equal(sunrise.restored,false);assert.notEqual(app.settings.timeOfDay,21.25);tick(.16);
assert.equal(sunrise.restored,true);assert.equal(app.settings.timeOfDay,21.25);assert.deepEqual(app.camera.position.toArray(),initialCamera.toArray());assert.deepEqual(app.camera.quaternion.toArray(),initialRotation.toArray());assert(app.camera.view.enabled);assert.equal(app.camera.view.offsetX,50);
tick(.35);assert(!sunrise.active);assert.equal(game.owner,'play');assert.equal(sunrise.curtain.hidden,true);assert.equal(saves,0);assert(!game.story.sunriseSeen);assert.equal(sunrise.savedHour,null);
checks.push('Early departure fades out before restoring time and the exact original player/camera frame, then returns input without marking completion');

assert(sunrise.open());tick(.2);const entryOpacity=Number(sunrise.curtain.style.opacity);assert(entryOpacity>0&&entryOpacity<1);sunrise.close();assert.equal(Number(sunrise.curtain.style.opacity),entryOpacity);
tick(.15);assert(Number(sunrise.curtain.style.opacity)>entryOpacity);assert(!sunrise.restored);tick(.15);assert.equal(Number(sunrise.curtain.style.opacity),1);assert(sunrise.restored);tick(.36);assert(!sunrise.active);assert.equal(saves,0);
checks.push('Cancelling during entry keeps the current curtain opacity and fades continuously to the covered camera restore');

assert(sunrise.open());tick(.65);tick(25);assert(sunrise.completed);assert.equal(app.settings.timeOfDay,SUNRISE_END_HOUR);assert.equal(game.story.sunriseSeen,true);assert.equal(saves,1);assert.equal(sunrise.savedHour,null);assert(night.progress<.02);assert(night.lenses.every(m=>!m.visible));
const panel=root.querySelector('#panel'),coda=panel.querySelector('#sunrise-coda'),title=panel.querySelector('#sunrise-coda-title'),signature=panel.querySelector('#sunrise-coda-signature');
assert.equal(coda.hidden,false);assert(panel.classes.has('sunrise-coda-active'));assert.equal(sunrise.codaElapsed,0);assert.equal(title.style.opacity,'0');assert.equal(signature.style.opacity,'0');
tick(1);assert.equal(title.style.opacity,'1');assert.equal(signature.style.opacity,'0');
const heldCoda=sunrise.codaElapsed;game.pause();tick(80,true);assert.equal(sunrise.codaElapsed,heldCoda);assert.equal(title.style.opacity,'1');assert.equal(signature.style.opacity,'0');
game.owner='sunrise';sunrise.resetClock();tick(1.8);assert.equal(signature.style.opacity,'1');
document.hidden=true;visibility.forEach(f=>f());tick(90);assert.equal(sunrise.codaElapsed,2.8);assert.equal(sunrise.closing,false);
document.hidden=false;visibility.forEach(f=>f());tick(3);assert(Number(title.style.opacity)>0&&Number(title.style.opacity)<1);assert.equal(title.style.opacity,signature.style.opacity);
tick(SUNRISE_CODA_SECONDS-sunrise.codaElapsed);assert(sunrise.closing);assert(!sunrise.restored);assert.equal(title.style.opacity,'0');tick(.7);
assert(!sunrise.active);assert.equal(game.owner,'play');assert.equal(app.settings.timeOfDay,SUNRISE_END_HOUR);assert.deepEqual(app.player.position.toArray(),initialPosition.toArray());assert.deepEqual(app.camera.position.toArray(),initialCamera.toArray());assert(!panel.classes.has('sunrise-coda-active'));tick(30);assert.equal(saves,1);
checks.push('Completion saves once and keeps native dawn lighting while the greeting and signature appear in order; the coda freezes during pause/background then automatically restores safe free walk');

assert(sunrise.open());assert.equal(sunrise.codaElapsed,0);assert.equal(coda.hidden,true);assert(!panel.classes.has('sunrise-coda-active'));tick(.65);tick(25);assert.equal(saves,2);tick(.4);sunrise.action('sunrise-close');assert(sunrise.closing);assert(sunrise.codaElapsed<SUNRISE_CODA_SECONDS);tick(.7);assert(!sunrise.active);assert.equal(game.owner,'play');assert.equal(saves,2);
checks.push('A replay resets the coda and the existing leave/Esc action skips its remaining time without waiting for the automatic return');

reduced=true;game.owner='memories';assert(sunrise.open());assert.equal(sunrise.duration,SUNRISE_REDUCED_SECONDS);tick(.65);tick(SUNRISE_REDUCED_SECONDS);assert(sunrise.completed);assert.equal(saves,3);assert.equal(sunrise.codaDuration,SUNRISE_CODA_REDUCED_SECONDS);assert.equal(title.style.opacity,'1');assert.equal(signature.style.opacity,'1');tick(SUNRISE_CODA_REDUCED_SECONDS);assert(sunrise.closing);tick(.7);assert(!sunrise.active);
game.owner='epilogue';assert(sunrise.open());tick(.65);tick(1);game.pause();sunrise.close({immediate:true});assert(!sunrise.active);assert.equal(game.owner,'play');assert.equal(game.pauseReturnOwner,null);assert.equal(app.settings.timeOfDay,SUNRISE_END_HOUR);assert.equal(saves,3);assert(game.story.sunriseSeen);
checks.push('Reduced-motion wait remains eight active seconds with a static three-second coda; cancelling a replay preserves the completed memory and morning');

saveAllowed=false;game.story.sunriseSeen=false;assert(sunrise.open());assert(root.querySelector('#panel').querySelector('#sunrise-retry-save').hidden);tick(.65);tick(SUNRISE_REDUCED_SECONDS);
assert(sunrise.completed);assert(sunrise.saveFailed);assert.equal(saves,4);const retry=panel.querySelector('#sunrise-retry-save'),note=panel.querySelector('#sunrise-footnote');
assert.equal(retry.hidden,false);assert.equal(retry.style.display,'');assert.match(note.textContent,/还没有存入浏览器/);assert.equal(app.settings.timeOfDay,SUNRISE_END_HOUR);
tick(90);assert(sunrise.active);assert(!sunrise.closing);assert.equal(sunrise.codaElapsed,0);assert.equal(title.style.opacity,'1');assert.equal(signature.style.opacity,'1');assert.match(note.textContent,/还没有存入浏览器/);
game.pause();sunrise.action('sunrise-retry-save');assert.equal(saves,4);game.owner='sunrise';sunrise.resetClock();sunrise.action('sunrise-retry-save');assert.equal(saves,5);assert(sunrise.saveFailed);assert.equal(retry.hidden,false);
saveAllowed=true;sunrise.action('sunrise-retry-save');assert.equal(saves,6);assert.equal(sunrise.saveFailed,false);assert.equal(retry.hidden,true);assert.equal(retry.style.display,'none');assert.match(note.textContent,/稍后回到散步/);assert.equal(sunrise.codaElapsed,0);
sunrise.action('sunrise-retry-save');tick(2);assert.equal(saves,6);assert(!sunrise.closing);tick(1);assert(sunrise.closing);tick(.7);assert(!sunrise.active);
checks.push('A failed save holds the visible coda, honest error and retry indefinitely; paused retries are rejected and only a successful retry restarts the coda before auto-return');

saveAllowed=false;assert(sunrise.open());tick(.65);tick(SUNRISE_REDUCED_SECONDS);assert(sunrise.saveFailed);sunrise.action('sunrise-close');tick(.7);assert(!sunrise.active);assert.equal(game.owner,'play');
checks.push('The player can still explicitly leave after a failed save instead of being trapped in the error state');

game.config={recipient:'XXX<&',sender:'<关山月>'};assert(sunrise.open());assert.match(panel.innerHTML,/XXX&lt;&amp;，生日快乐/);assert.match(panel.innerHTML,/——&lt;关山月&gt;/);sunrise.close({immediate:true});
checks.push('Coda personalization is escaped as plain text and retains safe fallback names');

reduced=false;saveAllowed=true;assert(sunrise.open());tick(.65);tick(60);assert(sunrise.completed);assert.equal(sunrise.codaElapsed,0);assert(!sunrise.closing);assert.equal(title.style.opacity,'0');tick(1);assert.equal(title.style.opacity,'1');sunrise.close({immediate:true});
checks.push('A slow final sunrise frame reveals a fresh coda instead of consuming or skipping its words before they can appear');

const noSea={settings:{sunAzimuth:0},terrainData:{heightAt:()=>20}};assert.equal(sunriseView(noSea),null);
assert.equal(sunrise.action('unrelated'),false);assert.equal(sunrise.camera(),false);
checks.push('Invalid sea framing fails closed and inactive actions do not take over the normal camera');
delete performance.now;
console.log(JSON.stringify({status:'pass',checks:checks.length,names:checks},null,2));
