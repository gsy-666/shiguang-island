import assert from 'node:assert/strict';
import {EntryLoading} from '../src/manor-v1/EntryLoading.js';

const checks=[];
async function check(name,run){await run();checks.push(name)}
const globals=['performance','document','PerformanceObserver','setInterval','clearInterval','setTimeout','matchMedia','location'];
const originals=new Map(globals.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
const flush=async()=>{await Promise.resolve();await Promise.resolve()};

// Only browser scheduling/DOM are simulated. The production loader owns the
// state transitions, retry affordance, resource report and exit promise.
function fixture({mini=true,reducedMotion=false}={}){
 let now=100,reloads=0,timeoutId=0;
 const intervals=new Set(),timeouts=new Map(),observers=[],events=new Map();
 class Element{
  constructor(){this.textContent='';this.hidden=false;this.disabled=false;this.style={};this.dataset={};this.children=[];this.classes=new Set();this.classList={add:(...names)=>names.forEach(name=>this.classes.add(name)),contains:name=>this.classes.has(name),toggle:(name,on)=>on?this.classes.add(name):this.classes.delete(name)}}
  append(child){this.children.push(child)}
  after(child){this.afterNode=child}
 }
 const root=new Element(),nodes=Object.fromEntries(['.loader-status','.loader-note','.loader-pct','.loader-time','.loader-bar','.loader-panel'].map(selector=>[selector,new Element()]));
 root.querySelector=selector=>nodes[selector];
 let choose,reject;const chosen=new Promise((resolve,fail)=>{choose=resolve;reject=fail});
 const calls={ready:0,error:0,dispose:0};
 if(mini)root.loadingMiniGame={ready(){calls.ready++;return chosen},error(){calls.error++},dispose(){calls.dispose++}};
 const doc={hidden:false,querySelector:selector=>selector==='#loader'?root:null,createElement:()=>new Element(),addEventListener(name,fn){if(!events.has(name))events.set(name,new Set());events.get(name).add(fn)},removeEventListener(name,fn){events.get(name)?.delete(fn)}};
 const resources=[{responseEnd:40,encodedBodySize:1_000_000}];
 class Observer{
  constructor(callback){this.callback=callback;this.disconnected=false;observers.push(this)}
  observe(options){assert.deepEqual(options,{type:'resource',buffered:true})}
  disconnect(){this.disconnected=true}
 }
 const platform={
  performance:{now:()=>now,getEntriesByType:type=>type==='resource'?resources:[]},document:doc,PerformanceObserver:Observer,
  setInterval:callback=>{intervals.add(callback);return callback},clearInterval:callback=>intervals.delete(callback),
  setTimeout:(callback,ms)=>{const id=++timeoutId;timeouts.set(id,{callback,at:now+ms,ms});return id},
  matchMedia:query=>{assert.equal(query,'(prefers-reduced-motion: reduce)');return {matches:reducedMotion}},
  location:{reload(){reloads++}},
 };
 for(const [name,value]of Object.entries(platform))Object.defineProperty(globalThis,name,{configurable:true,value});
 const ui=new EntryLoading({});
 const advance=async ms=>{now+=ms;for(const callback of [...intervals])callback();for(const [id,timer]of [...timeouts])if(timer.at<=now){timeouts.delete(id);timer.callback()}await flush()};
 return {ui,root,nodes,calls,choose,reject,intervals,timeouts,observers,events,resources,advance,now:()=>now,reloads:()=>reloads};
}

try{
 await check('scene-ready waits for a choice without fading, advancing the load clock, or displaying a retry',async()=>{
  const f=fixture();await f.advance(65000);
  assert.equal(f.ui.retry.hidden,false,'A truly stalled load still offers retry before it becomes ready.');
  const exiting=f.ui.hideLoader();let exited=false;exiting.then(()=>{exited=true});await flush();
  assert.equal(f.calls.ready,1);assert.equal(f.ui.phase,'ready');assert.equal(f.nodes['.loader-pct'].textContent,'就绪');assert.equal(f.nodes['.loader-time'].textContent,'1:05');
  assert.equal(f.root.classList.contains('entry-ready'),true);assert.equal(f.root.classList.contains('tw-hidden'),false);assert.notEqual(f.root.style.display,'none');assert.equal(f.ui.retry.hidden,true);
  assert.equal(f.intervals.size,0);assert.equal(f.observers[0].disconnected,true);assert.equal(f.events.get('visibilitychange').size,0);
  const note=f.nodes['.loader-note'].textContent,received=f.ui.resources.textContent;
  f.resources.push({responseEnd:66000,encodedBodySize:2_000_000});await f.advance(120000);f.ui.update();
  assert.equal(exited,false);assert.equal(f.calls.dispose,0);assert.equal(f.nodes['.loader-time'].textContent,'1:05');assert.equal(f.ui.retry.hidden,true);assert.equal(f.nodes['.loader-note'].textContent,note);assert.equal(f.ui.resources.textContent,received);
  f.choose();f.choose();await flush();
  assert.equal(f.calls.dispose,0,'Keep the mini-game visual and layout intact throughout the fade.');assert.equal(f.root.classList.contains('tw-hidden'),true);assert.equal(exited,false);assert.equal(f.timeouts.size,1);assert.equal([...f.timeouts.values()][0].ms,920);
  assert.deepEqual(f.ui.events.filter(event=>event.phase==='entry-chosen'),[{phase:'entry-chosen',at:f.now()}]);
  await f.advance(919);assert.equal(exited,false);assert.equal(f.calls.dispose,0);await f.advance(1);await exiting;
  assert.equal(exited,true);assert.equal(f.root.style.display,'none');assert.equal(f.calls.dispose,1);assert.equal(f.timeouts.size,0);
 });
 await check('an absent optional mini-game uses the original immediate fade instead of trapping entry',async()=>{
  const f=fixture({mini:false});const exiting=f.ui.hideLoader();await flush();
  assert.equal(f.root.classList.contains('tw-hidden'),true);assert.equal(f.timeouts.size,1);await f.advance(920);await exiting;
  assert.equal(f.root.style.display,'none');assert.equal(f.ui.events.filter(event=>event.phase==='entry-chosen').length,1);assert.equal(f.intervals.size,0);
 });
 await check('reduced motion removes the fade wait but still honors the explicit entry choice',async()=>{
  const f=fixture({reducedMotion:true});const exiting=f.ui.hideLoader();await flush();
  assert.equal(f.timeouts.size,0);assert.equal(f.root.classList.contains('tw-hidden'),false);
  f.choose();await flush();assert.equal([...f.timeouts.values()][0].ms,0);await f.advance(0);await exiting;
  assert.equal(f.root.style.display,'none');assert.equal(f.calls.dispose,1);
 });
 await check('preparation failure keeps the loader visible, cancels ready availability, and retries only once',async()=>{
  const f=fixture();f.ui.setLoading(.02);f.ui.error(Error('controlled device failure'));
  assert.deepEqual(f.calls,{ready:0,error:1,dispose:0});assert.equal(f.ui.active,false);assert.equal(f.ui.retry.hidden,false);assert.equal(f.root.classList.contains('tw-error'),true);assert.equal(f.root.classList.contains('tw-hidden'),false);assert.notEqual(f.root.style.display,'none');
  assert.equal(f.nodes['.loader-pct'].textContent,'未能进入');assert.match(f.nodes['.loader-note'].textContent,/WebGPU/);assert.equal(f.ui.diagnostics().failure,'controlled device failure');
  assert.deepEqual(f.ui.events.at(-1),{phase:'failed',at:f.now(),during:'device'});assert.equal(f.intervals.size,0);assert.equal(f.observers[0].disconnected,true);
  await f.advance(120000);f.ui.setPhase('late-callback','Should stay failed','');assert.equal(f.nodes['.loader-pct'].textContent,'未能进入');assert.equal(f.ui.retry.hidden,false);assert.equal(f.calls.ready,0);
  f.ui.retry.onclick();f.ui.retry.onclick();assert.equal(f.reloads(),1);assert.equal(f.ui.retry.disabled,true);
 });
 await check('a rejected ready gate propagates to main error handling without disposing or hiding the failure',async()=>{
  const f=fixture();const exiting=f.ui.hideLoader();const rejection=assert.rejects(exiting,/controlled gate failure/);
  f.reject(Error('controlled gate failure'));await rejection;
  assert.equal(f.calls.dispose,0);assert.equal(f.root.classList.contains('tw-hidden'),false);assert.equal(f.timeouts.size,0);
  f.ui.error(Error('controlled gate failure'));
  assert.equal(f.calls.error,1);assert.equal(f.ui.retry.hidden,false);assert.equal(f.nodes['.loader-pct'].textContent,'未能进入');assert.equal(f.ui.events.some(event=>event.phase==='entry-chosen'),false);
 });
 await check('resource bursts are coalesced without delaying progress changes or hiding a real stall',async()=>{
  const f=fixture(),before=f.ui.resources.textContent;
  f.resources.push({responseEnd:150,encodedBodySize:2_000_000});
  for(let i=0;i<100;i++)f.observers[0].callback();
  assert.equal(f.ui.resources.textContent,before,'Resource callbacks must not rewrite the layout individually');
  await f.advance(500);assert.match(f.ui.resources.textContent,/3.0 MB/);
  f.ui.setPhase('island','正在生成岛屿','正在生成地形与海岸。');
  assert.equal(f.nodes['.loader-status'].textContent,'正在生成岛屿');
  await f.advance(31000);assert.equal(f.ui.retry.hidden,false);
  f.observers[0].callback();await f.advance(500);assert.equal(f.ui.retry.hidden,true);
  f.ui.stop();
 });
}finally{
 for(const [name,descriptor]of originals){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name]}
}
console.log(JSON.stringify({status:'pass',checks:checks.length,names:checks},null,2));
