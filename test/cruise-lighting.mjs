import assert from 'node:assert/strict';
import {Group,Vector3} from '../src/engine/index.js';
import {CruiseLighting} from '../src/manor-v1/CruiseLighting.js';
let time=0;Object.defineProperty(performance,'now',{configurable:true,value:()=>time});globalThis.document={hidden:false};
const app={localLights:{sources:[],add(s){this.sources.push(s)}}},game={app,owner:'play',night:{progress:0}},cruise={game,app,boat:new Group(),shorePoint:new Vector3(30,1.55,-60.35),aboard:false};
const l=new CruiseLighting(cruise),checks=[];
function tick(n=30){for(let i=0;i<n;i++){time+=100;l.update()}}
l.update();tick();assert.equal(app.cruiseNightLift,0);assert(l.sources.every(s=>!s.enabled));assert(l.lenses.every(m=>m.visible));assert.equal(l.diffuser.emissive.r,0);checks.push('daytime keeps intact dark lamp glass without glow or moon lift');
game.night.progress=1;tick();assert(l.sources.every(s=>s.enabled&&s.scale===1));assert.equal(app.cruiseNightLift,0);checks.push('shore lamps activate without global shore brightening');
cruise.aboard=true;tick(1);assert(app.cruiseNightLift>0&&app.cruiseNightLift<.3);tick();assert(app.cruiseNightLift>.99);checks.push('boarding eases into moonlight');
cruise.boat.position.set(23,.1,4);cruise.boat.rotation.y=Math.PI/3;cruise.boat.updateMatrixWorld(true);l.update();for(const s of l.boatLights)assert(s.position.distanceTo(s.local.clone().applyMatrix4(cruise.boat.matrixWorld))<1e-10);checks.push('moving and rotated boat carry lamp positions');
for(const kind of ['pause','hidden','orientation','cinematic']){cruise.aboard=false;const before=l.blend;if(kind==='hidden')document.hidden=true;else if(kind==='orientation')game.orientationSuspended=true;else game.owner=kind;tick(100);assert.equal(l.blend,before);document.hidden=false;game.orientationSuspended=false;game.owner='play';l.update();assert.equal(l.blend,before)}checks.push('pause background orientation and CG freeze transition without catch-up');
tick();assert(app.cruiseNightLift<.01);checks.push('disembarking restores base moonlight');
const unrelated={};app.localLights.sources.push(unrelated);l.dispose();assert.deepEqual(app.localLights.sources,[unrelated]);assert.equal(app.cruiseNightLift,0);assert.equal(cruise.boat.children.length,0);checks.push('dispose releases only owned lights and meshes');
console.log(JSON.stringify({status:'pass',checks:checks.length,names:checks},null,2));
