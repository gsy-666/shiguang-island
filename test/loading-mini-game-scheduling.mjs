import assert from 'node:assert/strict';
import fs from 'node:fs';

// Exercise the production scheduler and model with supplied RAF timestamps.
// Canvas is a command recorder: these are scheduling invariants, not GPU/FPS
// benchmarks, and no simulated drawing duration is presented as real timing.
class Surface{
 constructor(){this.listeners=new Map();this.children=new Map();this.classList={add(){},remove(){},toggle(){}};this.bounds={left:0,width:640};this.boundsReads=0;this.calls=0;this.translations=[]}
 addEventListener(name,fn){if(!this.listeners.has(name))this.listeners.set(name,new Set());this.listeners.get(name).add(fn)}
 removeEventListener(name,fn){this.listeners.get(name)?.delete(fn)}
 emit(name,overrides={}){const event={target:this,stopPropagation(){},stopImmediatePropagation(){},preventDefault(){},...overrides};for(const fn of this.listeners.get(name)||[])fn(event)}
 setAttribute(){}querySelector(s){if(!this.children.has(s))this.children.set(s,new Surface());return this.children.get(s)}
 insertBefore(child){this.child=child}focus(){document.activeElement=this}remove(){}setPointerCapture(){}
 getBoundingClientRect(){this.boundsReads++;return{...this.bounds}}
 getContext(){return new Proxy({}, {get:(_,name)=>(...args)=>{this.calls++;if(name==='translate')this.translations.push(args);if(name==='createLinearGradient'||name==='createRadialGradient')return{addColorStop(){}}}})}
}
globalThis.document=new Surface();document.createElement=()=>new Surface();document.hidden=false;
globalThis.window=new Surface();const preference=new Surface();preference.matches=false;globalThis.matchMedia=()=>preference;
const observers=[];globalThis.ResizeObserver=class{constructor(fn){this.fn=fn;observers.push(this)}observe(target){this.target=target}disconnect(){this.disconnected=true}};
let nextRaf=0;const rafs=new Map();globalThis.requestAnimationFrame=fn=>{rafs.set(++nextRaf,fn);return nextRaf};globalThis.cancelAnimationFrame=id=>rafs.delete(id);
function frame(at){const queued=[...rafs.values()];rafs.clear();for(const fn of queued)fn(at)}
const moduleURL=new URL('../src/manor-v1/LoadingMiniGame.js',import.meta.url);
const source=fs.readFileSync(moduleURL,'utf8').replace("import './loading-mini-game.css';",'').replace("'./LoadingSoundtrack.js'",JSON.stringify(new URL('./LoadingSoundtrack.js',moduleURL).href)).replace("'./LoadingMiniGameModel.js'",JSON.stringify(new URL('./LoadingMiniGameModel.js',moduleURL).href)).replace("'./LoadingMiniGameDrawing.js'", JSON.stringify(new URL("./LoadingMiniGameDrawing.js", moduleURL).href)).replace("'./LoadingMiniGameTiming.js'", JSON.stringify(new URL("./LoadingMiniGameTiming.js", moduleURL).href));
const {mountLoadingMiniGame}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const checks=[],cadence=[];
function fixture(){const root=new Surface(),game=mountLoadingMiniGame(root),section=root.querySelector('.loader-inner').child,canvas=section.querySelector('canvas');return{root,game,section,canvas}}

for(const hz of [60,90,120,144]){
 const {game,section}=fixture();section.querySelector('.loading-sky-play').emit('click');
 const paintBefore=game.diagnostics().paint.count;
 for(let i=0;i<=hz*10;i++)frame(100+i*1000/hz);
 const result=game.diagnostics(),painted=result.paint.count-paintBefore;
 assert(result.ticks>=599&&result.ticks<=600,`${hz} Hz refresh must retain its fractional remainder`);
 assert.equal(painted,result.ticks);assert.equal(result.scheduling.targetHz,60);
 assert(result.scheduling.stepIntervals.maximumMs<=1000/60+1000/hz+.001);
 assert.equal(result.scheduling.clampedSteps,0);assert.equal(result.scheduling.stepWork.count,result.ticks);
 assert(result.scheduling.rafIntervals.retained<=180);assert(result.scheduling.stepIntervals.retained<=180);assert(result.paint.retained<=180);
 cadence.push({refreshHz:hz,seconds:10,modelSteps:result.ticks,painted,maximumStepIntervalMs:result.scheduling.stepIntervals.maximumMs});
 game.dispose();assert.equal(rafs.size,0);
}
checks.push('Actual scheduler delivers 599–600 steps per 10 seconds across 60/90/120/144 Hz refreshes, without the previous 33/50 ms cadence loss or unbounded samples');

{
 const {game,section}=fixture();section.querySelector('.loading-sky-play').emit('click');frame(100);frame(100+1000/60);
 const before=game.diagnostics();frame(400);
 const blocked=game.diagnostics();assert.equal(blocked.ticks,before.ticks+1,'One long task causes one safe bounded simulation step, never a synchronous catch-up loop');
 assert.equal(blocked.scheduling.clampedSteps,1);assert(blocked.scheduling.stepIntervals.maximumMs>280);assert(blocked.scheduling.rafIntervals.maximumMs>280);
 assert.equal(blocked.scheduling.rafIntervals.over50Ms,1);assert.equal(blocked.scheduling.stepIntervals.over50Ms,1);
 document.hidden=true;document.emit('visibilitychange');assert.equal(rafs.size,0);frame(10000);
 document.hidden=false;document.emit('visibilitychange');frame(20000);
 const resumed=game.diagnostics();assert.equal(resumed.ticks,blocked.ticks);assert.equal(resumed.scheduling.rafIntervals.count,blocked.scheduling.rafIntervals.count);assert.equal(resumed.scheduling.stepIntervals.count,blocked.scheduling.stepIntervals.count);
 frame(20000+1000/60);assert.equal(game.diagnostics().ticks,blocked.ticks+1);assert.equal(game.diagnostics().scheduling.rafIntervals.over50Ms,1,'Hidden/resume duration must not be reported as a main-thread stall');
 assert.match(resumed.scheduling.measurement,/not display FPS or GPU time/);assert.match(resumed.paint.measurement,/excludes asynchronous raster and GPU/);
 game.dispose();
}
checks.push('Visible long task intervals are recorded separately from bounded model work and Canvas calls; hidden time and the first resumed frame are excluded');

{
 const {game,section,canvas}=fixture();section.querySelector('.loading-sky-play').emit('click');section.querySelector('.loading-sky-motion').emit('click');assert.equal(rafs.size,0);
 canvas.bounds={left:50,width:320};const before=game.diagnostics().paint.count;
 for(let i=0;i<100;i++)canvas.emit('pointermove',{pointerType:'mouse',clientX:100+i});
 assert.equal(game.diagnostics().paint.count,before);assert.equal(canvas.boundsReads,0);assert.equal(rafs.size,1);
 frame(100);assert.equal(game.diagnostics().paint.count,before+1);assert.equal(canvas.boundsReads,1);assert.equal(canvas.translations.at(-1)[0],(199-50)/320*640,'The latest pointer sample wins');assert.equal(rafs.size,0);
 for(let i=0;i<100;i++)canvas.emit('pointermove',{pointerType:'mouse',clientX:150+i});
 frame(100+1000/60);assert.equal(game.diagnostics().paint.count,before+2);assert.equal(canvas.boundsReads,1,'Stable bounds are reused rather than reread on every pointer event');
 canvas.bounds={left:100,width:400};window.emit('resize');canvas.emit('pointermove',{pointerType:'mouse',clientX:250});frame(100+2000/60);
 assert.equal(canvas.boundsReads,2);assert.equal(canvas.translations.at(-1)[0],240);
 const observer=observers.find(o=>o.target===canvas);observer.fn();canvas.emit('pointermove',{pointerType:'mouse',clientX:270});frame(150);assert.equal(canvas.boundsReads,3);
 window.emit('scroll');canvas.emit('pointermove',{pointerType:'mouse',clientX:280});frame(100+4000/60);assert.equal(canvas.boundsReads,4);
 const ready=game.ready();assert.equal(section.querySelector('.loading-sky-enter').hidden,false);assert.equal(rafs.size,1);game.error();assert.equal(section.querySelector('.loading-sky-enter').hidden,true);assert.equal(rafs.size,1);frame(200);assert.equal(rafs.size,0);
 game.ready();section.querySelector('.loading-sky-enter').emit('click');await ready;game.dispose();assert.equal(rafs.size,0);assert(observer.disconnected);
 assert([...window.listeners.values()].every(set=>set.size===0));
}
checks.push('Quiet-mode pointer bursts schedule one paint and one bounds read, use the latest sample, refresh cached geometry after resize/scroll/ResizeObserver, and retain immediate ready/error/dispose contracts');

console.log(JSON.stringify({status:'PASS',method:'Production scheduler/model with deterministic RAF timestamps and recorded Canvas commands; not a browser performance measurement.',checks,cadence},null,2));
