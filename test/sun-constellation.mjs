import assert from 'node:assert/strict';
import * as E from '../src/engine/index.js';
import {TerrainData} from '../src/world/TerrainData.js';
import {SunConstellation,SUN_STARS,constellationView} from '../src/manor-v1/SunConstellation.js';

class Element{
 constructor(){this.hidden=false;this.nodes=new Map();this.style={};this.classes=new Set();this.attributes={};this.classList={add:(...names)=>names.forEach(n=>this.classes.add(n)),remove:(...names)=>names.forEach(n=>this.classes.delete(n)),toggle:(name,on)=>on?this.classes.add(name):this.classes.delete(name)}}
 querySelector(key){if(!this.nodes.has(key))this.nodes.set(key,new Element());return this.nodes.get(key)}
 append(){}setAttribute(name,value){this.attributes[name]=value}focus(){document.activeElement=this}remove(){}
}
let now=1000;const visibility=[];
Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
globalThis.document={hidden:false,createElement:()=>new Element(),addEventListener:(type,fn)=>{if(type==='visibilitychange')visibility.push(fn)},removeEventListener(){}};
const root=new Element(),terrain=new TerrainData(),camera=new E.PerspectiveCamera();camera.position.set(25,6,-87);camera.lookAt(27,4,-85);camera.setViewOffset(1280,720,35,10,1200,680);
const app={terrainData:terrain,camera,settings:{timeOfDay:21.25,timeSpeed:.3},engine:{domElement:new Element()},player:{position:new E.Vector3(27.5,3.4,-85.8),velocity:new E.Vector3(),yaw:1,slot:0,query:{setPoint(){}}}};
let saves=0,saveAllowed=true;
const game={app,root,story:{},owner:'sky',night:{isNight:true,resetClock(){}},cruise:{active:false},events:[],heading:2,yaw:1,pitch:.2,distance:4,cameraPos:camera.position.clone(),resetInput(){},save(){saves++;return saveAllowed},panel(html,owner){this.owner=owner;const p=root.querySelector('#panel');p.innerHTML=html;p.hidden=false},toast(message){this.lastToast=message},pause(){this.pauseReturnOwner=this.owner;this.owner='pause'}};
const stars=new SunConstellation(game),checks=[];
const notes=[];let soundStops=0;stars.sound={play:(count,completed)=>notes.push({count,completed}),stop:()=>soundStops++};
const initial={player:app.player.position.clone(),camera:camera.position.clone(),rotation:camera.quaternion.clone(),view:{...camera.view}};
const tick=(seconds,paused=false)=>{now+=seconds*1000;stars.update(.016,paused)};

const view=constellationView(app);assert(view);assert.deepEqual(view.position.toArray(),[10,3.8,320]);assert(terrain.heightAt(10,320)<-2);
for(let d=8;d<=800;d+=8)assert(terrain.heightAt(10,320+d)<3.8+d*.42);
assert.equal(constellationView({terrainData:{heightAt:()=>20}}),null);
checks.push('The native terrain gives an unobscured sea sky; invalid framing refuses to open');

game.night.isNight=false;assert.equal(stars.open(),false);assert.match(game.lastToast,/先按 T/);assert.equal(app.settings.timeOfDay,21.25);game.night.isNight=true;
for(const property of['orientationSuspended','action']){game[property]=true;assert.equal(stars.open(),false);game[property]=false}
game.cruise.active=true;assert.equal(stars.open(),false);game.cruise.active=false;
game.night.fireworksActive=true;assert.equal(stars.open(),false);game.night.fireworksActive=false;
game.night.transition={};assert.equal(stars.open(),false);game.night.transition=null;
document.hidden=true;assert.equal(stars.open(),false);document.hidden=false;
assert(stars.open());assert.equal(game.owner,'constellation');assert.equal(app.settings.timeSpeed,0);assert.equal(app.settings.timeOfDay,21.25);assert(!camera.view.enabled);assert.deepEqual(app.player.position.toArray(),initial.player.toArray());assert.equal(stars.curtain.style.opacity,'1');
const panel=root.querySelector('#panel');assert.match(panel.innerHTML,/data-action="constellation-star"/);assert.match(panel.innerHTML,/Tab 和回车/);assert.match(panel.innerHTML,/role="group"/);assert.match(panel.innerHTML,/aria-live="polite"/);assert.match(panel.innerHTML,/没有倒计时/);assert.equal(panel.querySelector('#sun-star-0').attributes['aria-pressed'],'false');
tick(.32);assert(stars.curtain.hidden);assert(stars.select('4'));assert(stars.select('1'));assert.equal(stars.selected.size,2);assert.equal(panel.querySelector('#sun-star-4').disabled,true);assert.equal(panel.querySelector('#sun-star-4').attributes['aria-pressed'],'true');assert.equal(stars.select('4'),false);assert.equal(stars.select('banana'),false);assert.deepEqual(notes,[{count:1,completed:false},{count:2,completed:false}]);
checks.push('Night, action, sea, visibility and fireworks guards hold; six native accessible buttons accept any unlit star without wrong answers');

stars.action('constellation-pause');assert.equal(game.owner,'pause');assert(soundStops>0);assert(stars.glow.paused);const effectTime=stars.glow.time,paused=[...stars.selected];tick(100,true);stars.action('constellation-star','0');assert.deepEqual([...stars.selected],paused);assert.equal(stars.select('0'),false);assert.equal(stars.glow.time,effectTime);assert.equal(notes.length,2);
game.owner='constellation';stars.resetClock();document.hidden=true;visibility.forEach(fn=>fn());tick(100);assert.equal(stars.select('0'),false);document.hidden=false;visibility.forEach(fn=>fn());
game.orientationSuspended=true;assert.equal(stars.select('0'),false);game.orientationSuspended=false;tick(400);assert.equal(stars.selected.size,2);assert.equal(saves,0);assert(!game.story.sunConstellationSeen);
stars.action('constellation-close');assert(stars.closing);assert.equal(stars.select('0'),false);tick(.32);assert(stars.restored);assert.deepEqual(camera.position.toArray(),initial.camera.toArray());assert.deepEqual(camera.quaternion.toArray(),initial.rotation.toArray());assert.deepEqual(camera.view,initial.view);tick(.32);assert(!stars.active);assert.equal(game.owner,'play');assert.equal(app.settings.timeSpeed,.3);assert.deepEqual(app.player.position.toArray(),initial.player.toArray());assert.equal(saves,0);assert(!game.story.sunConstellationSeen);
checks.push('Pause, background and rotation block input; unlimited waiting never auto-completes; an incomplete exit restores the exact player, camera, view offset and time speed');

assert(stars.open());tick(.32);
stars.action('constellation-motion');assert(stars.glow.reducedMotion);assert.equal(panel.querySelector('#sun-constellation-motion').attributes['aria-label'],'切换为流光动效');stars.action('constellation-motion');assert(!stars.glow.reducedMotion);
for(const id of['5','4','3','2','1','0'])stars.action('constellation-star',id);
assert(stars.completed);assert.equal(stars.selected.size,6);assert.equal(game.story.sunConstellationSeen,true);assert.equal(saves,1);assert.equal(stars.saveFailed,false);assert.equal(panel.querySelector('#sun-constellation-line').textContent,'小太阳，在这里亮起来了。');assert.equal(panel.querySelector('#sun-constellation-replay').hidden,false);assert.equal(document.activeElement,root.querySelector('#sun-constellation-close'));assert.equal(panel.classes.has('sun-constellation-complete'),true);
assert.deepEqual(notes.slice(-6).map(n=>n.count),[1,2,3,4,5,6]);assert.deepEqual(notes.filter(n=>n.completed),[{count:6,completed:true}]);
tick(500);stars.action('constellation-star','1');assert.equal(saves,1);assert(stars.active);assert.equal(app.settings.timeOfDay,21.25);
stars.action('constellation-replay');assert.equal(stars.selected.size,0);assert.equal(stars.completed,false);assert(game.story.sunConstellationSeen);assert.equal(document.activeElement,root.querySelector('#sun-star-0'));assert.equal(saves,1);
assert.equal(stars.glow.linkAt.size,0);assert.equal(stars.glow.finishedAt,null);
stars.select('2');stars.close({immediate:true});assert(!stars.active);assert(game.story.sunConstellationSeen);assert.equal(saves,1);
checks.push('Six click/keyboard-button actions reveal the complete sun and save once; the view stays open without a timer and cancelling a replay preserves the memory');

saveAllowed=false;game.story.sunConstellationSeen=false;assert(stars.open());tick(.32);SUN_STARS.forEach(s=>stars.select(s.id));assert(stars.completed);assert(stars.saveFailed);assert.equal(saves,2);assert.equal(panel.querySelector('#sun-constellation-save').hidden,false);assert.match(panel.querySelector('#sun-constellation-note').textContent,/还没有存入浏览器/);
game.pause();stars.action('constellation-save');assert.equal(saves,2);game.owner='constellation';stars.resetClock();stars.action('constellation-save');assert.equal(saves,3);assert(stars.saveFailed);
saveAllowed=true;stars.action('constellation-save');assert.equal(saves,4);assert.equal(stars.saveFailed,false);assert.equal(panel.querySelector('#sun-constellation-save').hidden,true);stars.action('constellation-save');assert.equal(saves,4);
game.pause();stars.close({immediate:true});assert.equal(game.owner,'play');assert.equal(game.pauseReturnOwner,null);assert.equal(app.settings.timeSpeed,.3);assert.deepEqual(camera.view,initial.view);
checks.push('Failed persistence keeps an honest retry; paused retries do nothing, successful retry clears the warning, and forced close from pause restores gameplay');

assert(stars.open());tick(.1);const opacity=Number(stars.curtain.style.opacity);assert(opacity>0&&opacity<1);stars.close();assert.equal(Number(stars.curtain.style.opacity),opacity);tick(.16);assert(Number(stars.curtain.style.opacity)>opacity);tick(.5);assert(!stars.active);assert.equal(stars.camera(),false);assert.equal(stars.action('unrelated'),false);stars.dispose();
checks.push('Cancelling during the entry fade remains continuous; inactive camera/actions relinquish control cleanly');
delete performance.now;
console.log(JSON.stringify({status:'pass',checks:checks.length,names:checks},null,2));
