import assert from 'node:assert/strict';
import {PerformanceReport,resourceTotals,loaderIntervals} from '../src/manor-v1/PerformanceReport.js';

const checks=[];
async function check(name,fn){await fn();checks.push(name)}
const globals=['performance','document','PerformanceObserver','setInterval','clearInterval'];
const original=new Map(globals.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));

// Minimal platform fixture; run the production panel, observer, buttons and
// frame lifecycle rather than a duplicate of the calculations under test.
function fixture({diagnostics=true,observer=true,resources=[]}={}){
 let now=100,created=0,writes=0;const timers=new Set(),observers=[];
 class Events{
  constructor(){this.events=new Map()}
  addEventListener(name,fn){if(!this.events.has(name))this.events.set(name,new Set());this.events.get(name).add(fn)}
  removeEventListener(name,fn){this.events.get(name)?.delete(fn)}
  dispatch(name){for(const fn of this.events.get(name)||[])fn({stopPropagation(){}})}
 }
 class Element extends Events{
  constructor(tag){super();created++;this.tagName=tag;this.children=[];this.style={};this.hidden=false;this.open=false;this._text='';this.attributes={}}
  set textContent(value){writes++;this._text=value}
  get textContent(){return this._text}
  append(child){this.children.push(child);child.parent=this}
  setAttribute(name,value){this.attributes[name]=value}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(node=>node!==this)}
 }
 const doc=new Events();doc.hidden=false;doc.body=new Element('body');doc.createElement=tag=>new Element(tag);
 const perf=new Events();perf.resources=[...resources];perf.now=()=>now;perf.getEntriesByType=type=>type==='navigation'?[{startTime:0,transferSize:600,encodedBodySize:300}]:type==='resource'?[...perf.resources]:[];
 class Observer{
  constructor(callback){this.callback=callback;this.records=[];this.disconnected=false;observers.push(this)}
  observe(options){assert.deepEqual(options,{type:'resource',buffered:true});this.records.push(...perf.resources)}
  takeRecords(){return this.records.splice(0)}
  disconnect(){this.disconnected=true;this.records=[]}
 }
 Object.defineProperty(globalThis,'performance',{value:perf,configurable:true});
 Object.defineProperty(globalThis,'document',{value:doc,configurable:true});
 Object.defineProperty(globalThis,'PerformanceObserver',{value:observer?Observer:undefined,configurable:true});
 Object.defineProperty(globalThis,'setInterval',{value:fn=>{timers.add(fn);return fn},configurable:true});
 Object.defineProperty(globalThis,'clearInterval',{value:fn=>timers.delete(fn),configurable:true});
 const app={qs:new URLSearchParams(diagnostics?'diagnostics':''),engine:{meshRenderer:{precompiling:false}}};
 const game={ready:false,owner:'start',orientationSuspended:false,cinematic:{active:false},save(){throw Error('Diagnostics must not save')}};
 const loading={active:true,started:10,phase:'entry',events:[{phase:'entry',at:10}]};
 const report=new PerformanceReport(app,game,loading);
 const tick=(at,active=true)=>{now=at;report.sample(at,active)};
 const ready=(at=1000)=>{now=at;loading.active=false;game.ready=true;report.markReady()};
 const resource=entry=>{perf.resources.push(entry);for(const instance of observers)if(!instance.disconnected)instance.records.push(entry)};
 return {app,game,loading,report,doc,perf,timers,observers,tick,ready,resource,setNow:at=>{now=at},counts:()=>({created,writes}),deliver(){for(const instance of observers){const entries=instance.takeRecords();if(entries.length)instance.callback({getEntries:()=>entries})}},dispose(){report.dispose()}};
}

try{
 await check('resource bytes distinguish confirmed cache from opaque, empty and unavailable timing',()=>{
  const result=resourceTotals([
   {transferSize:1500,encodedBodySize:1200},{transferSize:300,encodedBodySize:5000},
   {transferSize:0,encodedBodySize:4200},{transferSize:0,encodedBodySize:0},
   {transferSize:0,encodedBodySize:0},{},{encodedBodySize:500},{transferSize:-1,encodedBodySize:-10},
  ]);
  assert.deepEqual(result,{count:8,transferSize:1800,encodedBodySize:10900,network:2,cache:1,unknown:5,unavailableTransfer:3,unavailableBody:2});
 });
 await check('ordinary entry creates no DOM, timers, observers, measurements or save writes',()=>{
  const f=fixture({diagnostics:false});assert.equal(f.report.enabled,false);assert.equal(f.doc.body.children.length,0);assert.equal(f.timers.size,0);assert.equal(f.observers.length,0);
  f.report.markSceneReady();f.ready();f.tick(2000);f.report.start();f.report.stop();assert.equal(f.report.snapshot(),null);f.dispose();
 });
 await check('loader phase spans ignore completion markers and include the actual release fade',()=>{
  const result=loaderIntervals({started:10,phase:'ready',events:[
   {phase:'entry',at:10},{phase:'device',at:20},{phase:'character-parse',at:30},
   {phase:'character-decode',at:40},{phase:'character-decode-end',at:60},
   {phase:'scene-pipelines',at:70},{phase:'ready',at:90},{phase:'later',at:200},
  ]},100);
  assert.deepEqual(result.phases.map(phase=>[phase.phase,phase.durationMs]),[['entry',10],['device',10],['character-parse',10],['character-decode',30],['scene-pipelines',20],['ready',10]]);
  assert.deepEqual(result.markers,[{phase:'character-decode-end',atMs:60}]);assert.equal(result.phases.reduce((sum,phase)=>sum+phase.durationMs,0),90);
 });
 await check('bounded loader history does not attribute omitted stages to the last retained phase',()=>{
  const result=loaderIntervals({events:Array.from({length:130},(_,index)=>({phase:'stage-'+index,at:index*10}))},1500);
  assert.equal(result.phases.length,120);assert.equal(result.omitted,10);assert.equal(result.phases.at(-1).durationMs,10);assert.equal(result.phases.at(-1).endMs,1200);
 });
 await check('loader release and first foreground play remain separate from invitation and CG time',()=>{
  const f=fixture();f.tick(900);assert.equal(f.report.snapshot().milestones.firstPlayableMs,null);
  f.ready(1000);f.tick(1100);assert.equal(f.report.snapshot().milestones.firstPlayableMs,null);
  f.game.owner='play';f.game.cinematic.active=true;f.tick(1200);f.game.cinematic.active=false;
  f.tick(1500);f.tick(1516);f.tick(1532);f.tick(1584);
  const report=f.report.snapshot();assert.deepEqual(report.milestones,{navigationStartMs:0,sceneReadyMs:null,loaderReleasedMs:1000,firstPlayableMs:1500});
  assert.equal(report.frames.samples,3);assert.equal(report.frames.sampledDurationMs,84);assert.equal(report.frames.p50Ms,16);assert.equal(report.frames.p95Ms,52);assert.equal(report.frames.p99Ms,52);assert.equal(report.frames.over50ms,1);assert.equal(report.frames.baselineFramesExcluded,1);
  f.setNow(9000);f.report.markReady();assert.equal(f.report.snapshot().milestones.loaderReleasedMs,1000);f.dispose();
 });
 await check('scene completion excludes loading-game choice time and retains an immutable resource checkpoint',()=>{
  const f=fixture({resources:[{transferSize:1300,encodedBodySize:1000}]});
  f.setNow(65000);f.report.markSceneReady();f.loading.active=false;f.loading.phase='ready';f.loading.events.push({phase:'ready',at:65000});
  const sceneCheckpoint={...f.report.snapshot().resources.checkpoints.sceneReady};
  assert.equal(sceneCheckpoint.count,1);assert.equal(sceneCheckpoint.transferSize,1300);
  f.resource({transferSize:0,encodedBodySize:800});f.tick(185000);
  let report=f.report.snapshot();assert.deepEqual(report.milestones,{navigationStartMs:0,sceneReadyMs:65000,loaderReleasedMs:null,firstPlayableMs:null});assert.equal(report.frames.samples,0);assert.equal(report.frames.eligibleNow,false);
  f.report.markSceneReady();assert.equal(f.report.snapshot().milestones.sceneReadyMs,65000);assert.deepEqual(f.report.snapshot().resources.checkpoints.sceneReady,sceneCheckpoint,'A duplicate notification cannot consume later resources into scene readiness.');
  f.ready(185920);assert.equal(f.report.snapshot().resources.checkpoints.loaderReleased.count,2);f.game.owner='play';f.game.cinematic.active=true;f.tick(190000);
  f.resource({transferSize:5300,encodedBodySize:5000});f.game.cinematic.active=false;f.tick(200000);f.tick(200016);report=f.report.snapshot();
  assert.deepEqual(report.milestones,{navigationStartMs:0,sceneReadyMs:65000,loaderReleasedMs:185920,firstPlayableMs:200000});assert.equal(report.resources.checkpoints.firstPlayable.count,3);assert.deepEqual(report.resources.checkpoints.sceneReady,sceneCheckpoint);assert.equal(report.frames.samples,1);assert.equal(report.frames.over50ms,0);
  f.setNow(210000);f.report.markReady();f.report.markSceneReady();f.report.start();report=f.report.snapshot();assert.equal(report.milestones.sceneReadyMs,65000);assert.equal(report.milestones.loaderReleasedMs,185920);assert.equal(report.resources.checkpoints.loaderReleased.count,2);
  f.report.exportButton.onclick();const visible=JSON.parse(f.report.json.textContent);assert.equal(visible.milestones.sceneReadyMs,65000);assert.match(f.report.readout.textContent,/小岛就绪 65\.00 s/);assert.match(visible.definitions.milestones,/loading-game user wait/);f.dispose();
 });
 await check('pause, CG, orientation, loading, precompile and explicit inactive intervals never become hitch samples',()=>{
  const f=fixture();f.ready();f.game.owner='play';f.tick(1100);f.tick(1116);
  const guards=[
   [()=>f.game.owner='pause',()=>f.game.owner='play'],
   [()=>f.game.cinematic.active=true,()=>f.game.cinematic.active=false],
   [()=>f.game.orientationSuspended=true,()=>f.game.orientationSuspended=false],
   [()=>f.game.ready=false,()=>f.game.ready=true],
   [()=>f.loading.active=true,()=>f.loading.active=false],
   [()=>f.app.engine.meshRenderer.precompiling=true,()=>f.app.engine.meshRenderer.precompiling=false],
  ];
  let at=2000;
  for(const [enter,leave]of guards){enter();f.tick(at);leave();f.tick(at+5000);f.tick(at+5016);at+=10000}
  f.tick(at,false);f.tick(at+5000);f.tick(at+5016);
  const frames=f.report.snapshot().frames;assert.equal(frames.samples,8);assert.equal(frames.sampledDurationMs,128);assert.equal(frames.over50ms,0);assert.equal(frames.p99Ms,16);assert.equal(frames.baselineFramesExcluded,8);f.dispose();
 });
 await check('visibility events exclude a background gap even when the frame loop never ran while hidden',()=>{
  const f=fixture();f.ready();f.game.owner='play';f.tick(1100);f.tick(1116);
  f.doc.hidden=true;f.doc.dispatch('visibilitychange');f.doc.hidden=false;f.doc.dispatch('visibilitychange');
  f.tick(300000);f.tick(300016);assert.equal(f.report.snapshot().frames.samples,2);assert.equal(f.report.snapshot().frames.over50ms,0);
  f.doc.hidden=true;f.tick(400000);f.doc.hidden=false;f.tick(500000);f.tick(500016);
  assert.equal(f.report.snapshot().frames.samples,3);assert.equal(f.report.snapshot().frames.sampledDurationMs,48);f.dispose();
 });
 await check('visible controls stop and reset segments without changing the original load milestones',()=>{
  const f=fixture();f.ready();f.game.owner='play';f.tick(1100);f.tick(1116);f.setNow(1200);f.report.stopButton.onclick();f.tick(6000);
  assert.equal(f.report.snapshot().frames.samples,1);assert.equal(f.report.snapshot().frames.stoppedAtMs,1200);
  f.setNow(7000);f.report.startButton.onclick();f.tick(7100);f.tick(7120);
  assert.equal(f.report.snapshot().frames.samples,1);assert.equal(f.report.snapshot().frames.sampledDurationMs,20);assert.equal(f.report.snapshot().milestones.firstPlayableMs,1100);
  assert.equal(f.report.json.hidden,true);f.report.exportButton.onclick();assert.equal(f.report.json.hidden,false);
  const visible=JSON.parse(f.report.json.textContent);assert.equal(visible.schema,'manor-performance-v1');assert.equal(visible.frames.p50Ms,20);assert.equal(visible.milestones.loaderReleasedMs,1000);assert.equal(f.doc.body.children[0].id,'manor-performance-report');f.dispose();
 });
 await check('resource observer flushes milestone snapshots once and never exports resource URLs or game content',()=>{
  const f=fixture({resources:[{name:'https://secret.invalid/?token=private',transferSize:1300,encodedBodySize:1000},{transferSize:0,encodedBodySize:500}]});
  f.game.story={birthdayWishText:'PRIVATE WISH'};assert.equal(f.report.snapshot().resources.count,2);assert.equal(f.report.snapshot().resources.count,2);f.ready();
  f.resource({transferSize:0,encodedBodySize:0});f.resource({transferSize:300,encodedBodySize:2000});f.deliver();f.game.owner='play';f.tick(1200);
  const report=f.report.snapshot();assert.equal(report.resources.count,4);assert.equal(report.resources.checkpoints.loaderReleased.count,2);assert.equal(report.resources.checkpoints.firstPlayable.count,4);assert.equal(report.resources.mode,'buffered-observer');
  f.perf.resources=[];f.perf.dispatch('resourcetimingbufferfull');assert.equal(f.report.snapshot().resources.count,4);assert.equal(f.report.snapshot().resources.bufferFullEvents,1);
  f.report.exportButton.onclick();assert.doesNotMatch(f.report.json.textContent,/secret\.invalid|private|PRIVATE WISH/);assert.deepEqual(report.navigation,{transferSize:600,encodedBodySize:300});f.dispose();
 });
 await check('older browsers report the available resource buffer without double counting repeated snapshots',()=>{
  const f=fixture({observer:false,resources:[{transferSize:0,encodedBodySize:100}]});
  assert.equal(f.report.snapshot().resources.mode,'buffer-snapshot');assert.equal(f.report.snapshot().resources.count,1);assert.equal(f.report.snapshot().resources.count,1);
  f.resource({transferSize:0,encodedBodySize:0});assert.equal(f.report.snapshot().resources.count,2);assert.equal(f.report.snapshot().resources.unknown,1);f.dispose();
 });
 await check('bounded frame window preserves whole-segment hitch totals while percentiles use the recent window',()=>{
  const f=fixture();f.ready();f.game.owner='play';let at=1100;f.tick(at);const before=f.counts().writes;
  f.tick(at+=80);for(let i=0;i<18000;i++)f.tick(at+=10);
  assert.equal(f.counts().writes,before,'per-frame sampling must not rewrite DOM');
  const result=f.report.snapshot().frames;assert.equal(result.samples,18001);assert.equal(result.retainedSamples,18000);assert.equal(result.discardedSamples,1);assert.equal(result.sampledDurationMs,180080);assert.equal(result.retainedDurationMs,180000);assert.equal(result.over50ms,1);assert.equal(result.retainedOver50ms,0);assert.equal(result.p99Ms,10);
  f.report.details.open=true;for(const timer of f.timers)timer();assert.match(f.report.readout.textContent,/18,?001|18001/);f.dispose();
 });
 await check('invalid timestamps rebase the next frame instead of manufacturing an interval',()=>{
  const f=fixture();f.ready();f.game.owner='play';f.tick(1100);f.tick(1116);f.tick(1110);f.tick(2000);f.tick(2016);f.tick(NaN);f.tick(3000);f.tick(3016);
  const result=f.report.snapshot().frames;assert.equal(result.samples,3);assert.equal(result.over50ms,0);assert.equal(result.invalidTimestampsExcluded,2);f.dispose();
 });
 await check('diagnostics disposal releases its UI, observers, timer and visibility listener',()=>{
  const f=fixture();assert.equal(f.timers.size,1);assert.equal(f.doc.events.get('visibilitychange').size,1);f.dispose();
  assert.equal(f.timers.size,0);assert.equal(f.doc.body.children.length,0);assert.equal(f.doc.events.get('visibilitychange').size,0);assert.equal(f.perf.events.get('resourcetimingbufferfull').size,0);assert.equal(f.observers[0].disconnected,true);f.tick(8000);assert.equal(f.report.snapshot(),null);
 });
}finally{
 for(const [name,descriptor]of original){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name]}
}
console.log(JSON.stringify({status:'pass',checks:checks.length,names:checks},null,2));
