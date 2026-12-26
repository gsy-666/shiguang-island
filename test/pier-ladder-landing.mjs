import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as E from '../src/engine/index.js';
import {Builder} from '../src/world/village/GeoBuilder.js';
import {Rand,InstancedProps} from '../src/world/Props.js';
import {mulberry32} from '../src/util/Noise.js';
import {buildPier} from '../src/world/Pier.js';
import {Colliders} from '../src/world/Colliders.js';
import {BoatModel} from '../src/world/BoatModel.js';
import {BoatController} from '../src/player/BoatController.js';
import {Player} from '../src/player/Player.js';
import {WORLD} from '../src/world/WorldLayout.js';
import {canResumeShoreWalk,nearSeaBoardingPoint} from '../src/manor-v1/SeaTripState.js';

// Real procedural pier, native boat exit and current Manor movement. Only the
// seabed is held below the pier; rendering and browser ownership are excluded.
const B=new Builder(),colliders=new Colliders(),terrain={heightAt:()=>-5};
buildPier({B,terrain,colliders,rand:new Rand(mulberry32(90210)),lights:[],inst:new InstancedProps(B)});
const query={next:0,version:1,resultTime:0,cpuValid:true,cpu:new Float32Array(4096),resultInputs:new Float32Array(4096),allocate(n,c){const s=this.next;this.next+=c;return s},setPoint(){},get(){return{height:0}}};
const model=new BoatModel(),boat=new BoatController({model,query,terrain,colliders});
const input={hit(){return false},down(){return false},consumeLook(){return{x:0,y:0}},consumeWheel(){return 0}};
const p=new Player({camera:new E.PerspectiveCamera(),input,query,terrain,colliders,boat,reef:{floorHeightAt:()=>-8}});
const source=fs.readFileSync('src/manor-v1/Game.js','utf8').replace(/\r/g,'');
const line=source.match(/^\s*(p\.position\.x\+=dx\*this\.speed\*dt;.*)$/m);
assert(line,'Review the actual Manor movement extraction when the update shape changes');
const shoreMove=new Function('p','a','old','dx','dz','dt',line[1]);
const app={colliders},game={speed:1.75,cruise:{constrain(){return false}}};
const deckEdge=WORLD.pier.x+WORLD.pier.headWidth/2;
const ladder=colliders.boxes.filter(box=>box.tag==='ladder').sort((a,b)=>a.top-b.top),top=ladder.at(-1);
const near=(a,b)=>Math.abs(a-b)<1e-8;
assert(top&&near(top.top,1.95));
assert(near(top.center.x-top.half.x,deckEdge-.02),'The top rung overlaps the deck by exactly 2 cm');
assert(near(top.center.x+top.half.x,deckEdge+.59),'The water-side boundary stays unchanged');
assert(near(top.half.z,.3)&&top.walkable&&!top.solid,'The landing does not widen or become a new wall');
for(const rung of ladder.slice(0,-1))assert(near(rung.center.x-rung.half.x,deckEdge+.05)&&near(rung.center.x+rung.half.x,deckEdge+.59)&&rung.walkable&&!rung.solid,'Lower swimming/climbing steps keep their original horizontal support');
const pierDeck=colliders.boxes.find(box=>box.tag==='pierDeck'&&near(box.half.x,WORLD.pier.headWidth/2));
assert(pierDeck&&near(pierDeck.center.x+pierDeck.half.x,deckEdge)&&near(pierDeck.top,2.3),'The visual deck footprint and its collision edge stay unchanged');
assert.equal(colliders.groundHeightAt(deckEdge+.60,top.center.z,2.1),-Infinity,'No new support extends out into the sea');
assert.equal(colliders.groundHeightAt(deckEdge+.025,top.center.z+top.half.z+.01,2.1),-Infinity,'The support only bridges the ladder opening, not the adjacent sea');
assert(near(colliders.groundHeightAt(deckEdge+.025,top.center.z,2.1),top.top),'The original 5 cm gap has continuous support');
const checks=['Top landing bridges only the former 5 cm seam with 2 cm deck overlap; lower steps, deck dimensions, ladder width and water boundary remain unchanged'];

for(const fps of [30,60,144])for(const speed of [1.75,3.4]){
 boat.position.copy(WORLD.boatDock.position);boat.quaternion.identity();boat.speed=0;boat.apply();
 p.boardBoat();p.exitBoat(null,-1);p.update(1/60);
 assert(canResumeShoreWalk(p),'The real left-side exit reaches supported shore');assert(near(p.position.y,top.top));
 const start=p.position.clone();assert(nearSeaBoardingPoint(p),'The landing retains the nearby boat action');
 game.speed=speed;let stalls=0,lowest=p.position.y;
 for(let i=0;i<Math.ceil(.6*fps);i++){
  const old=p.position.clone();shoreMove.call(game,p,app,old,-1,0,1/fps);
  if(p.position.x>=old.x-1e-8)stalls++;
  lowest=Math.min(lowest,p.position.y);
 }
 assert.equal(stalls,0,`Walking west onto the deck must not stick at ${fps} FPS / ${speed} m/s`);
 assert(p.position.x<deckEdge-.5);assert(near(p.position.y,WORLD.pier.deckHeight));assert(near(lowest,start.y),'Feet never drop through the ladder seam');
 assert(nearSeaBoardingPoint(p),'The nearby boat remains reachable after moving onto the deck');
 checks.push(`${fps} FPS / ${speed} m/s: real left-side boat exit walks continuously from ladder to main deck without rollback, drop or loss of nearby boat interaction`);
}

// Returning towards the same opening must not trap a visitor on its inner edge.
game.speed=1.75;p.position.set(deckEdge-.4,WORLD.pier.deckHeight,top.center.z);
for(let i=0;i<Math.ceil(.4*144);i++)shoreMove.call(game,p,app,p.position.clone(),1,0,1/144);
assert(p.position.x>deckEdge+.2&&near(p.position.y,top.top));assert(nearSeaBoardingPoint(p));
checks.push('Walking back from the main deck to the ladder is also continuous and preserves reboarding');
console.log(JSON.stringify({status:'PASS',checks},null,2));
