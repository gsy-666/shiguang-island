import assert from 'node:assert/strict';
import {CinematicWait,cinematicMediaState,CINEMATIC_WAIT_LIMITS} from '../src/manor-v1/CinematicWait.js';

const checks=[];
function check(name,fn){fn();checks.push(name)}
const media=(readyState=0,mediaTime=0,bufferedEnd=0)=>({readyState,mediaTime,bufferedEnd});

check('initial wait ends after 20 foreground seconds without progress',()=>{
 const wait=new CinematicWait();wait.start('startup',media(),1000);
 assert.equal(wait.observe(media(),4500).expired,false);
 assert.equal(wait.observe(media(),20999).expired,false);
 assert.equal(wait.observe(media(),21000).limit,'inactivity');
});
check('startup shows the slow connection hint at eight seconds',()=>{
 const wait=new CinematicWait();wait.start('startup',media(),0);
 assert.equal(wait.snapshot(7999).slow,false);assert.equal(wait.snapshot(8000).slow,true);
});
check('readiness progress renews inactivity without resetting total wait',()=>{
 const wait=new CinematicWait();wait.start('startup',media(),0);
 assert.equal(wait.observe(media(1),19000).progressed,true);
 assert.equal(wait.snapshot(38999).expired,false);
 assert.equal(wait.snapshot(39000).limit,'inactivity');assert.equal(wait.snapshot(39000).elapsedMs,39000);
});
check('buffer progress renews inactivity and ongoing trickle is capped at 60 seconds',()=>{
 const wait=new CinematicWait();wait.start('startup',media(),0);
 for(let seconds=10;seconds<=50;seconds+=10)assert.equal(wait.observe(media(1,0,seconds/10),seconds*1000).expired,false);
 const state=wait.observe(media(1,0,6),60000);assert.equal(state.progressed,true);assert.equal(state.expired,true);assert.equal(state.limit,'maximum');
});
check('readiness oscillation and subthreshold buffer noise cannot postpone timeout',()=>{
 const wait=new CinematicWait();wait.start('startup',media(2,0,1),0);
 assert.equal(wait.observe(media(1,0,1.02),10000).progressed,false);
 const state=wait.observe(media(2,0,1.04),20000);assert.equal(state.progressed,false);assert.equal(state.expired,true);
});
check('media time advancing recovers only when playback has future data',()=>{
 const wait=new CinematicWait();wait.start('startup',media(),0);
 let state=wait.observe(media(2,.2),19000);assert(state.mediaAdvanced&&state.progressed);assert.equal(state.recovered,false);
 state=wait.observe(media(3,.4),19500);assert.equal(state.recovered,true);
});
check('metadata and buffered bytes alone do not count as recovered playback',()=>{
 const wait=new CinematicWait();wait.start('startup',media(),0);
 const state=wait.observe(media(4,0,8),500);assert.equal(state.progressed,true);assert.equal(state.mediaAdvanced,false);assert.equal(state.recovered,false);
});
check('stall waits end after 12 seconds without progress',()=>{
 const wait=new CinematicWait();wait.start('stall',media(2,4,4),0);
 assert.equal(wait.snapshot(11999).expired,false);assert.equal(wait.snapshot(12000).limit,'inactivity');
});
check('a progressing stall remains capped at 30 seconds',()=>{
 const wait=new CinematicWait();wait.start('stall',media(1,4,4),0);
 assert.equal(wait.observe(media(2,4,5),10000).expired,false);
 assert.equal(wait.observe(media(2,4,6),20000).expired,false);
 const state=wait.observe(media(2,4,7),30000);assert.equal(state.limit,'maximum');assert.equal(state.expired,true);
});
check('paused time is excluded from both total and inactivity clocks',()=>{
 const wait=new CinematicWait();wait.start('startup',media(),0);wait.observe(media(1),10000);wait.pause(15000);
 const state=wait.observe(media(4,1,4),135000);assert.equal(state.paused,true);assert.equal(state.elapsedMs,15000);assert.equal(state.idleMs,5000);assert.equal(state.readyState,1);
 wait.resume(135000);assert.equal(wait.snapshot(149999).expired,false);assert.equal(wait.snapshot(150000).limit,'inactivity');assert.equal(wait.snapshot(150000).elapsedMs,30000);
});
check('repeated pause and resume calls cannot reset the wait budget',()=>{
 const wait=new CinematicWait();wait.start('stall',media(),0);wait.pause(5000);wait.pause(9000);wait.resume(65000);wait.resume(95000);
 assert.equal(wait.snapshot(71999).expired,false);assert.equal(wait.snapshot(72000).expired,true);
});
check('reset and next wait discard old progress and timing',()=>{
 const wait=new CinematicWait();wait.start('startup',media(3,6,8),0);wait.pause(5000);wait.reset();assert.deepEqual(wait.snapshot(999999),{active:false});
 wait.start('stall',media(1,2,2),1000000);const state=wait.snapshot(1000000);assert.equal(state.kind,'stall');assert.equal(state.elapsedMs,0);assert.equal(state.idleMs,0);assert.equal(state.mediaTime,2);assert.equal(state.paused,false);
});
check('media snapshot uses the farthest available buffered range',()=>{
 assert.deepEqual(cinematicMediaState({readyState:2,currentTime:3,buffered:{length:2,end:i=>[4,9][i]}}),media(2,3,9));
});
check('missing, invalid, and changing buffered ranges cannot crash the watchdog',()=>{
 assert.deepEqual(cinematicMediaState({readyState:undefined,currentTime:NaN}),media());
 assert.deepEqual(cinematicMediaState({readyState:1,currentTime:0,buffered:{length:2,end:i=>{if(i)throw Error('range removed');return 2}}}),media(1,0,2));
});
console.log(JSON.stringify({status:'pass',checks,limits:CINEMATIC_WAIT_LIMITS,method:'Deterministic foreground clock and media state unit fixtures; not real network or device playback'}));
