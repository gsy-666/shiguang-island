import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Vector3} from '../src/engine/index.js';
import {BirthdayRitual} from '../src/manor-v1/BirthdayRitual.js';
import {NightExperience} from '../src/manor-v1/NightExperience.js';
import {ARRIVAL_HOUR,NIGHT_HOUR,savedIslandTime,nightAmount} from '../src/manor-v1/IslandTime.js';
import {villaFixture} from '../tools/manor-v1/scene-audit.mjs';
import {JourneyGuide} from '../src/manor-v1/JourneyGuide.js';
import {WALK_NODES,WALK_TARGETS} from '../src/manor-v1/WalkPaths.js';

const gameSource=fs.readFileSync(new URL('../src/manor-v1/Game.js',import.meta.url),'utf8').replace(/\r/g,'');
const finishMatch=gameSource.match(/ finishCeremony\(\)\{([\s\S]*?)\n \}\n fireworksTrigger/);
const saveMatch=gameSource.match(/ save\(\)\{([^\n]*)\}\r?\n resetInput/);
assert(finishMatch&&saveMatch,'Review the production method extraction after changing Game method boundaries');
const finishCeremony=new Function(finishMatch[1]);
const saveGame=new Function('OUTFIT_KEYS','localStorage',saveMatch[1]);
const walkbookURL=new URL('../src/manor-v1/IslandWalkbook.js',import.meta.url);
const walkbookSource=fs.readFileSync(walkbookURL,'utf8').replace("import './walkbook.css';",'').replace(/from '(.+?)'/g,(_,path)=>'from '+JSON.stringify(new URL(path,walkbookURL).href));
const {IslandWalkbook}=await import('data:text/javascript;base64,'+Buffer.from(walkbookSource).toString('base64'));

// Exercise the production ritual and night controller against actual villa art.
// Only the clock and panel DOM are fixtures; no player save or browser is changed.
let now=1000,reduced=false;
const originalDocument=globalThis.document,originalMatchMedia=globalThis.matchMedia;
Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
globalThis.document={hidden:false};globalThis.matchMedia=()=>({matches:reduced});
const checks=[];
async function check(name,run){await run();checks.push(name)}
function node(){return{style:{setProperty(){}},classList:{add(){}},setAttribute(){},removeAttribute(){},hasPointerCapture(){return false}}}
class PanelElement{
 constructor(){this.nodes=new Map();this.children=[];this.hidden=false;this.style={};this.attributes={};this.classList={add(){},remove(){},toggle(){}}}
 querySelector(key){if(!this.nodes.has(key))this.nodes.set(key,new PanelElement());return this.nodes.get(key)}
 append(...children){this.children.push(...children)}prepend(...children){this.children.unshift(...children)}insertBefore(child){this.children.push(child)}before(){}
 setAttribute(key,value){this.attributes[key]=String(value)}removeAttribute(key){delete this.attributes[key]}focus(){this.focused=true}
}
async function fixture({hour,completed=false,birthdayNight=false}={}){
 const {app,villa}=await villaFixture();app.settings={exposure:1};app.localLights={add:source=>source};
 app.waterMaterial={uniforms:{birthdayNight:{value:0},birthdayFlash:{value:0}}};
 const night=new NightExperience(app,villa,birthdayNight,hour),nodes=new Map(),writes=[];
 const game={app,manor:villa,night,birthdayCompleted:completed,story:{},owner:'play',events:[],elapsed:0,holdingWish:false,holdWish:0,config:{wish:'愿你开心。'},memorial:{progress:{}},
  root:{querySelector(key){if(!nodes.has(key))nodes.set(key,node());return nodes.get(key)}},
  panel(html,owner){this.owner=owner;this.html=html},
  save(){writes.push({islandTime:night.transition?.to??app.settings.timeOfDay,birthdayCompleted:this.birthdayCompleted,story:{...this.story}});return true},
  finishCeremony(){this.finishes=(this.finishes||0)+1},journeyCamera:{begin(){},leave(){}}};
 const ritual=new BirthdayRitual(game);game.ritual=ritual;
 const tick=(seconds,{paused=false}={})=>{now+=seconds*1000;night.update(.016,paused);ritual.update(.016)};
 return{app,night,game,ritual,writes,tick};
}
function wireCompletion(f,{enabled=true}={}){
 const g=f.game,commits=[],attempts=[],films=[],toasts=[];g.saveAllowed=true;g.app.player={position:new Vector3(...WALK_NODES[WALK_TARGETS.cake])};g.heading=0;
 g.saved={raw:{version:4,cinematics:{auto:enabled,seen:['invitation','arrival']},sentinel:'keep-existing-progress'}};
 g.cinematic={enabled,seen:new Set(['invitation','arrival']),progress(){return{auto:this.enabled,seen:[...this.seen]}},play(key){films.push(key)}};
 g.music={progress:()=>({volume:.5})};g.invitationSession={write(data){attempts.push(structuredClone(data));if(!g.saveAllowed)throw Error('QuotaExceeded');commits.push(structuredClone(data))}};
 g.toast=text=>toasts.push(text);g.closePanel=()=>{g.ritual.close();g.owner='play';g.closeCount=(g.closeCount||0)+1};g.journey={firstBirthday(){this.invitations=(this.invitations||0)+1}};
 g.save=()=>saveGame.call(g,[],{});g.finishCeremony=()=>finishCeremony.call(g);
 return{commits,attempts,films,toasts};
}
try{
 await check('fresh arrival is golden dusk; valid saved hours and legacy birthday-night recovery take priority',async()=>{
  assert.equal(ARRIVAL_HOUR,18);assert.equal(savedIslandTime(),18);assert.equal(savedIslandTime(undefined,true),NIGHT_HOUR);
  for(const hour of[0,6.75,16.2,18.5,23.75])assert.equal(savedIslandTime(hour,true),hour);
  const f=await fixture();assert.equal(f.app.settings.timeOfDay,18);assert.equal(f.night.progress,nightAmount(18));assert(!f.night.isNight);f.tick(60);assert.equal(f.app.settings.timeOfDay,18,'free exploration does not consume sunset');
 });
 await check('first candle visit begins one smooth twelve-second fade; wish writing and reentry do not restart it',async()=>{
  const f=await fixture();f.ritual.open();const transition=f.night.transition;
  assert.equal(transition.duration,12);assert.equal(transition.from,ARRIVAL_HOUR);assert.equal(transition.to,NIGHT_HOUR);assert.equal(f.ritual.nightTransition,transition);
  f.tick(3);const hour=f.app.settings.timeOfDay;assert(hour>ARRIVAL_HOUR&&hour<NIGHT_HOUR);assert(f.night.progress>nightAmount(ARRIVAL_HOUR));
  f.ritual.close(true);f.game.owner='wish';f.tick(1);f.ritual.open();assert.equal(f.night.transition,transition);assert.equal(transition.elapsed,4);assert.equal(transition.from,ARRIVAL_HOUR);
  f.ritual.close();f.game.owner='play';f.tick(1);f.ritual.open();assert.equal(f.night.transition,transition);assert.equal(transition.elapsed,5);assert.equal(transition.duration,12);
  f.tick(7);assert(f.night.isNight);assert.equal(f.app.settings.timeOfDay,NIGHT_HOUR);assert(f.night.lenses.every(m=>m.visible));assert.equal(f.app.waterMaterial.uniforms.birthdayNight.value,1);
 });
 await check('pause and resume exclude background elapsed time from birthday dusk',async()=>{
  const f=await fixture();f.ritual.open();f.tick(2);const hour=f.app.settings.timeOfDay,elapsed=f.night.transition.elapsed;
  f.game.owner='pause';f.tick(80,{paused:true});assert.equal(f.app.settings.timeOfDay,hour);assert.equal(f.night.transition.elapsed,elapsed);
  f.night.resetClock();f.ritual.resetClock();f.game.owner='cake';f.tick(1);assert.equal(f.night.transition.elapsed,3);
 });
 await check('lighting persists the night endpoint but never completes an unfinished birthday; refresh resumes night',async()=>{
  const f=await fixture();f.ritual.open();f.tick(1);f.ritual.light(0);
  assert.equal(f.writes.length,1);assert.equal(f.writes[0].islandTime,NIGHT_HOUR);assert.equal(f.writes[0].birthdayCompleted,false);assert.equal(f.writes[0].story.ritualCandleMask,1);assert.equal(f.writes[0].story.birthdayNight,undefined);
  const restored=await fixture({hour:f.writes[0].islandTime});restored.game.story={...f.writes[0].story};restored.ritual.open();assert(restored.night.isNight);assert.equal(restored.ritual.mask,1);assert.equal(restored.night.transition,null);assert(!restored.game.birthdayCompleted);
 });
 await check('confirming a wish shortens only the remaining birthday fade and continues from the rendered hour',async()=>{
  const f=await fixture();f.ritual.open();f.tick(2);for(const i of[0,1,2])f.ritual.light(i);
  const hour=f.app.settings.timeOfDay,transition=f.night.transition;f.ritual.celebrate();
  assert.equal(f.game.owner,'ceremony');assert.equal(f.night.transition,transition);assert.equal(transition.from,hour);assert.equal(transition.elapsed,0);assert.equal(transition.duration,4.5);assert.equal(f.app.settings.timeOfDay,hour);
  f.tick(2);assert(f.app.settings.timeOfDay>hour);assert(f.app.settings.timeOfDay<NIGHT_HOUR);f.tick(2.5);assert(f.night.isNight);assert.equal(f.game.finishes,undefined,'night is ready before the ordinary 5.5-second ceremony completes');
 });
 await check('a fade with less than 4.5 seconds left is never prolonged by confirming the wish',async()=>{
  const f=await fixture();f.ritual.open();f.tick(10);for(const i of[0,1,2])f.ritual.light(i);const transition=f.night.transition;
  f.ritual.celebrate();assert.equal(transition.elapsed,10);assert.equal(transition.duration,12);f.tick(2);assert(f.night.isNight);
 });
 await check('immediate skip can settle the owned fade without marking story or birthday completion',async()=>{
  const f=await fixture();f.ritual.open();for(const i of[0,1,2])f.ritual.light(i);f.ritual.celebrate();
  assert(f.ritual.settleNight());assert(f.night.isNight);assert.equal(f.night.transition,null);assert.equal(f.ritual.nightTransition,null);assert.equal(f.app.settings.timeOfDay,NIGHT_HOUR);assert(!f.game.birthdayCompleted);assert.equal(f.game.story.birthdayNight,undefined);assert(f.ritual.settleNight(),'settling an already stable night is safe');
 });
 await check('manual waits are never shortened, cancelled, or mistaken for a birthday-owned transition',async()=>{
  const f=await fixture();f.night.setTime(16.25);const manual=f.night.transition;f.ritual.open();assert.equal(f.night.transition,manual);assert.equal(f.ritual.nightTransition,null);assert.equal(f.ritual.prepareNight(4.5),false);assert.equal(f.ritual.settleNight(),false);assert.equal(f.night.transition,manual);
  f.night.cancelTime();f.ritual.open();const owned=f.night.transition;assert.equal(owned,f.ritual.nightTransition);f.night.cancelTime();f.night.setTime(6.5);const replacement=f.night.transition;assert.notEqual(replacement,owned);assert.equal(f.ritual.settleNight(),false);assert.equal(f.ritual.prepareNight(4.5),false);assert.equal(f.night.transition,replacement);
 });
 await check('an already starry hour stays exact and birthday replay after sunrise leaves daylight untouched',async()=>{
  const star=await fixture({hour:23.5});star.ritual.open();for(const i of[0,1,2])star.ritual.light(i);star.ritual.celebrate();assert.equal(star.app.settings.timeOfDay,23.5);assert.equal(star.night.transition,null);assert(star.ritual.settleNight());assert.equal(star.app.settings.timeOfDay,23.5);
  const replay=await fixture({hour:6.75,completed:true,birthdayNight:true});replay.ritual.open();for(const i of[0,1,2])replay.ritual.light(i);replay.ritual.celebrate();assert.equal(replay.ritual.settleNight(),false);assert.equal(replay.app.settings.timeOfDay,6.75);assert.equal(replay.night.transition,null);assert.equal(replay.writes.length,0);
 });
 await check('reduced motion enters night immediately without a competing transition or repeated time change',async()=>{
  reduced=true;const f=await fixture();f.ritual.open();assert(f.night.isNight);assert.equal(f.app.settings.timeOfDay,NIGHT_HOUR);assert.equal(f.night.transition,null);assert.equal(f.ritual.nightTransition,null);f.ritual.close(true);f.ritual.open();assert.equal(f.night.transition,null);assert.equal(f.app.settings.timeOfDay,NIGHT_HOUR);reduced=false;
 });
 await check('production completion and save commit the first stable birthday night together for normal finish and immediate skip',async()=>{
  for(const fast of[false,true])for(const enabled of[false,true]){
   const f=await fixture(),record=wireCompletion(f,{enabled});f.game.story.selectedDrinkId='peach';f.ritual.open();for(const i of[0,1,2])f.ritual.light(i);f.ritual.celebrate();record.commits.length=0;record.attempts.length=0;
   if(fast)f.game.finishCeremony();else f.tick(5.5);
   assert.equal(record.commits.length,1);assert.equal(record.attempts.length,1);const saved=record.commits[0];
   assert.equal(saved.birthdayCompleted,true);assert.equal(saved.story.birthdayNight,true);assert.equal(saved.story.ceremonyCompleted,true);assert.equal(saved.story.drinkLocked,true);assert.equal(saved.islandTime,NIGHT_HOUR);assert(f.night.isNight);assert.equal(f.night.transition,null);
   assert.equal(saved.cinematics.auto,enabled);assert.deepEqual(saved.cinematics.seen,['invitation','arrival']);assert.equal(saved.sentinel,'keep-existing-progress');assert.deepEqual(record.films,[],'completion leaves chapter playback to the terrace trigger');assert.equal(f.game.owner,'play');assert.equal(f.game.journey.invitations,1);
   assert.equal(f.game.events.filter(e=>e.type==='birthday-night-begin').length,1);assert.equal(f.game.events.filter(e=>e.type==='birthday-complete').length,1);assert.match(record.toasts.at(-1),/星夜.*烟花/);
   f.game.finishCeremony();assert.equal(record.commits.length,1,'a duplicate click outside the ceremony cannot recommit');
  }
 });
 await check('production save failure rolls back completion facts, keeps retry available and commits once after recovery',async()=>{
  const f=await fixture(),record=wireCompletion(f);f.game.story.selectedDrinkId='peach';f.ritual.open();for(const i of[0,1,2])f.ritual.light(i);f.ritual.celebrate();const before={...f.game.story},lastSaved=structuredClone(f.game.saved.raw);record.commits.length=0;f.game.saveAllowed=false;
  f.game.finishCeremony();assert.equal(record.commits.length,0);assert.equal(f.game.birthdayCompleted,false);assert.deepEqual(f.game.story,before);assert.deepEqual(f.game.saved.raw,lastSaved);assert.equal(f.game.story.birthdayNight,undefined);assert.equal(f.game.story.drinkLocked,undefined);assert.equal(f.game.owner,'ceremony');assert.equal(f.ritual.saveFailed,true);assert.equal(f.game.closeCount,undefined);assert.equal(f.game.journey.invitations,undefined);assert.equal(f.game.events.filter(e=>e.type==='birthday-night-begin'||e.type==='birthday-complete').length,0);assert.match(f.game.root.querySelector('#panel').innerHTML,/data-action="ritual-save"/);assert(f.night.isNight,'visual night can remain without falsely granting birthday completion');
  f.game.saveAllowed=true;f.game.finishCeremony();assert.equal(record.commits.length,1);assert(record.commits[0].birthdayCompleted);assert(record.commits[0].story.birthdayNight);assert.equal(record.commits[0].islandTime,NIGHT_HOUR);assert.equal(f.game.owner,'play');assert.equal(f.game.journey.invitations,1);assert.deepEqual(record.films,[]);
 });
 await check('production completion preserves exact daylight and post-sunrise hours, existing night history and CG choice on replay',async()=>{
  for(const hour of[16.25,6.75])for(const historicalNight of[false,true]){
   const f=await fixture({hour,completed:true,birthdayNight:historicalNight}),record=wireCompletion(f,{enabled:false});f.game.story.birthdayNight=historicalNight;f.game.story.sunriseSeen=hour===6.75;
   f.ritual.open();for(const i of[0,1,2])f.ritual.light(i);f.ritual.celebrate();f.game.finishCeremony();assert.equal(record.commits.length,1);assert.equal(record.commits[0].islandTime,hour);assert.equal(f.app.settings.timeOfDay,hour);assert.equal(f.night.transition,null);assert.equal(record.commits[0].story.birthdayNight,historicalNight);assert.equal(record.commits[0].story.sunriseSeen,hour===6.75);assert.equal(record.commits[0].cinematics.auto,false);assert.deepEqual(record.films,[]);assert.equal(f.game.journey.invitations,undefined);assert.equal(f.game.events.filter(e=>e.type==='birthday-night-begin').length,0);
  }
 });
 await check('actual first-birthday invitation selects the real sky walk route and reveals moonlight rather than only changing its label',async()=>{
  const f=await fixture({hour:NIGHT_HOUR,completed:true}),g=f.game;globalThis.document.createElement=()=>new PanelElement();g.root=new PanelElement();g.story.birthdayNight=true;g.manor.zone='indoor';g.app.player={position:new Vector3(...WALK_NODES[WALK_TARGETS.cake])};g.app.engine={domElement:new PanelElement()};g.saved={position:null};g.cruise={aboard:false,nearAnchor:()=>false};g.yaw=0;g.actualSpeed=0;g.closePanel=()=>{g.owner='play'};g.toast=()=>{};let reveals=0;g.moonlight={reveal(){reveals++}};
  g.journey=new JourneyGuide(g);g.walkbook=new IslandWalkbook(g);g.journey.firstBirthday();assert.equal(g.journey.stage,'sky');assert.equal(g.journey.invite.hidden,false);assert.match(g.journey.invite.querySelector('p').textContent,/星夜.*烟花/);const go=g.journey.invite.querySelector('#journey-wander');assert.equal(go.textContent,'去露台看烟花');
  g.owner='pause';go.onclick();assert.equal(g.walkbook.selected,null);assert.equal(g.journey.invitation,true,'paused input cannot consume the invitation');g.owner='play';g.orientationSuspended=true;go.onclick();assert.equal(g.walkbook.selected,null);g.orientationSuspended=false;
  go.onclick();assert.equal(g.journey.invitation,false);assert.equal(g.walkbook.selected,'sky');assert.equal(g.walkbook.currentKey(),'sky');assert.equal(g.owner,'play');assert.equal(g.journey.quiet,false);assert.equal(g.journey.folded,false);assert.equal(reveals,1);assert(g.app.engine.domElement.focused);
  g.walkbook.update();assert.equal(g.walkbook.plan.key,'sky');assert.equal(g.walkbook.plan.path.at(-1),WALK_TARGETS.sky);assert(g.walkbook.plan.remaining>0);assert.equal(g.walkbook.nav.hidden,false);assert.equal(g.story.fireworksSeen,undefined,'guidance never auto-launches fireworks');assert.equal(g.story.fireworksCompleted,undefined);
  g.journey.firstBirthday();assert.equal(g.journey.invitation,false,'completed invitation does not reappear');
 });
 console.log(JSON.stringify({status:'PASS',checks:checks.length,names:checks,method:'Actual BirthdayRitual, NightExperience, extracted production Game completion/save, JourneyGuide and IslandWalkbook with Villa geometry, controlled active clock and minimal panel DOM; browser visual acceptance remains separate'},null,2));
}finally{
 delete performance.now;
 if(originalDocument===undefined)delete globalThis.document;else globalThis.document=originalDocument;
 if(originalMatchMedia===undefined)delete globalThis.matchMedia;else globalThis.matchMedia=originalMatchMedia;
}
