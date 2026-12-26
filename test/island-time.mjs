import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {ARRIVAL_HOUR,savedIslandTime,formatHour,nightAmount,isStarHour,sampleTime,forwardHours} from '../src/manor-v1/IslandTime.js';
import {NightExperience} from '../src/manor-v1/NightExperience.js';
import {villaFixture} from '../tools/manor-v1/scene-audit.mjs';
const checks=[];
for(const invalid of [undefined,null,NaN,Infinity,-1,24,'21.25']){assert.equal(savedIslandTime(invalid,false),ARRIVAL_HOUR);assert.equal(savedIslandTime(invalid,true),21.25)}
assert.equal(savedIslandTime(16.25,true),16.25);assert.equal(savedIslandTime(0),0);assert.equal(formatHour(21.25),'21:15');assert.equal(formatHour(24),'00:00');checks.push('old and malformed saves fall back; explicit daytime overrides historical birthday night');
for(let h=0;h<24;h+=.25){const amount=nightAmount(h);assert(amount>=0&&amount<=1);assert.equal(amount>=.999,isStarHour(h))}
assert.equal(nightAmount(16),0);assert.equal(nightAmount(21.25),1);assert.equal(forwardHours(21.25,16.25),19);
for(let e=0;e<5;e+=.01){const h=sampleTime(23,2,e);assert(h>=0&&h<24);assert(h>=23||h<=2)}
assert.equal(sampleTime(23,2,5),2);assert.equal(sampleTime(16,21.25,0,0),21.25);checks.push('continuous twilight, forward midnight crossing and reduced-motion endpoint');
let now=1000;Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
globalThis.document={hidden:false};globalThis.matchMedia=()=>({matches:false});
const {app,villa}=await villaFixture();app.settings={exposure:1};app.localLights={add(source){return source}};app.waterMaterial={uniforms:{birthdayNight:{value:0},birthdayFlash:{value:0}}};
const night=new NightExperience(app,villa,false);assert.equal(app.settings.timeOfDay,ARRIVAL_HOUR);assert.equal(night.progress,nightAmount(ARRIVAL_HOUR));assert.equal(night.isNight,false);
const tick=(seconds,paused=false)=>{now+=seconds*1000;night.update(.016,paused)};
assert(night.setTime(21.25));assert(!night.setTime(16));tick(1);const elapsed=night.transition.elapsed;tick(30,true);assert.equal(night.transition.elapsed,elapsed);night.resetClock();tick(.5);assert.equal(night.transition.elapsed,1.5);tick(3.5);assert.equal(night.isNight,true);assert.equal(app.settings.timeOfDay,21.25);assert.equal(app.waterMaterial.uniforms.birthdayNight.value,1);assert(night.lenses.every(m=>m.visible));checks.push('five active seconds reach night; pause excludes background time; water and real villa lights follow');
assert(night.launch());assert(!night.setTime(16));night.stop();assert(night.setTime(16.25));tick(5);assert.equal(night.isNight,false);assert.equal(night.progress,0);assert.equal(app.waterMaterial.uniforms.birthdayNight.value,0);assert(night.lenses.every(m=>!m.visible));assert(!night.launch());checks.push('fireworks block time changes; returning to daytime extinguishes lights and prevents daytime launch');
assert(night.setTime(21.25));tick(2);night.cancelTime();tick(0);assert.equal(app.settings.timeOfDay,16.25);assert.equal(night.progress,0);assert.equal(night.transition,null);checks.push('cancel restores original hour and lighting');
// Exercise controller transactions without a browser or user save writes.
const file=path.resolve('src/manor-v1/TimeControl.js');let code=fs.readFileSync(file,'utf8').replace("import './time-control.css';",'');
code=code.replace(/from ['"](\.[^'"]+)['"]/g,(_,p)=>'from '+JSON.stringify(pathToFileURL(path.resolve(path.dirname(file),p)).href));
const {TimeControl}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
let saves=0,sky=0;const game={owner:'time',app,night,story:{birthdayNight:false},birthdayCompleted:true,cruise:{},events:[],root:{querySelector:()=>({focus(){}})},resetInput(){},save(){saves++;return true},closePanel(){this.owner='play'},openSky(){sky++;this.owner='sky'},toast(){}};
const control=Object.assign(Object.create(TimeControl.prototype),{game,button:{},from:16.25,selected:21.25,source:'sky',pending:null,paint(){}});
control.confirm();assert(control.pending);assert.equal(saves,0);assert(!game.story.birthdayNight);game.owner='pause';tick(30,true);control.update();assert(control.pending);game.owner='time';night.resetClock();tick(5);control.update();assert.equal(saves,1);assert.equal(sky,1);assert.equal(game.story.birthdayNight,true);assert.equal(control.pending,null);checks.push('guided wait saves once at completion, retains modal through pause and continues to stargazing');
game.owner='time';control.from=21.25;control.selected=16.25;control.confirm();tick(2);control.cancelWait();assert.equal(app.settings.timeOfDay,21.25);assert.equal(saves,1);assert(game.story.birthdayNight);checks.push('cancel writes no save and cannot undo birthday history');
game.owner='time';game.birthdayCompleted=false;game.story.birthdayNight=false;control.from=16.25;night.setTime(16.25,{immediate:true});control.selected=21.25;control.confirm();tick(5);control.update();assert(!game.story.birthdayNight);checks.push('pre-birthday sightseeing cannot complete the birthday or unlock birthday-night story');
delete performance.now;
console.log(JSON.stringify({status:'pass',checks:checks.length,names:checks},null,2));
