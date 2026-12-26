import assert from 'node:assert/strict';
import {BirthdayRitual} from '../src/manor-v1/BirthdayRitual.js';
// Active wall-clock boundaries at slow render rates, not a visual or device test.
let now=1000,finishes=0;
Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
try{
 const game={owner:'ceremony',story:{},holdingWish:false,birthdayCompleted:false,finishCeremony(){finishes++;this.owner='play'}};
 const ritual={game,active:true,phase:'celebrating',clock:1000,elapsed:0,mask:7,flames:[],base:[],saveFailed:false};
 now=1600;BirthdayRitual.prototype.update.call(ritual,.1);assert.equal(ritual.elapsed,.6,'a 600ms active frame is not shortened to the physics dt cap');
 game.owner='pause';now=2600;BirthdayRitual.prototype.update.call(ritual,.1);assert.equal(ritual.elapsed,.6);
 now=8000;BirthdayRitual.prototype.resetClock.call(ritual);game.owner='ceremony';now=8200;BirthdayRitual.prototype.update.call(ritual,.1);assert.equal(ritual.elapsed,.8,'resume excludes the actual paused interval');
 // Orientation suspension returns before Game.update, so resetClock is called by the gate.
 now=12000;BirthdayRitual.prototype.resetClock.call(ritual);now=12200;BirthdayRitual.prototype.update.call(ritual,.1);assert.equal(ritual.elapsed,1);
 now=16600;BirthdayRitual.prototype.update.call(ritual,.1);assert.equal(finishes,0);now=16700;BirthdayRitual.prototype.update.call(ritual,.1);assert.equal(finishes,1);
 const holdGame={owner:'cake',story:{},holdingWish:true,holdWish:0,root:{querySelector:()=>({style:{setProperty(){}}})}},hold={game:holdGame,active:true,phase:'lighting',mask:7,flames:[],base:[],holdClock:17000,celebrate(){this.game.holdingWish=false;this.celebrated=true}};
 now=18000;BirthdayRitual.prototype.update.call(hold,.1);assert.equal(holdGame.holdWish,1);assert(!hold.celebrated);now=19050;BirthdayRitual.prototype.update.call(hold,.1);assert(hold.celebrated,'a 2s hold remains 2s at fewer than 10 rendered frames/sec');
 now=21000;let realStartFinishes=0;
 const node={style:{setProperty(){}},classList:{add(){}}},startGame={owner:'cake',holdingWish:true,holdWish:0,story:{},events:[],config:{wish:'Existing generic wish'},root:{querySelector:()=>node},panel(html,owner){this.owner=owner;now+=2},finishCeremony(){realStartFinishes++;this.owner='play'}},startRitual={game:startGame,active:true,mask:7,phase:'lighting',flames:[],base:[],holdClock:18000,releaseHold(){this.game.holdingWish=false;this.game.holdWish=0},celebrate:BirthdayRitual.prototype.celebrate};
 BirthdayRitual.prototype.update.call(startRitual,.1);assert.equal(startRitual.clock,startGame.ceremonyAt,'panel work is excluded from ceremony start and a cached frame must not rewind the clock');
 now=26501;BirthdayRitual.prototype.update.call(startRitual,.1);assert.equal(realStartFinishes,0);now=26502;BirthdayRitual.prototype.update.call(startRitual,.1);assert.equal(realStartFinishes,1);
 console.log(JSON.stringify({status:'pass',slowFramesUseActualTime:true,pauseExcluded:true,orientationGapExcluded:true,ceremonyBoundary:true,panelWorkExcludedFromStart:true,twoSecondHold:true,method:'Unit clock fixture, not a physical-device or visual check'}));
}finally{delete performance.now}
