import assert from 'node:assert/strict';
import {BoxGeometry,Group,Mesh,PerspectiveCamera,Vector3} from '../src/engine/index.js';
import {GPU} from '../src/engine/gpu/GPU.js';
import {EntryPreparation} from '../src/manor-v1/EntryPreparation.js';
import {ScenePreparation} from '../src/manor-v1/ScenePreparation.js';

const checks=[];
const gate=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject}};
const task=()=>new Promise(resolve=>setTimeout(resolve,0));
async function until(condition){for(let i=0;i<200&&!condition();i++)await task();assert(condition(),'Fixture work did not reach its expected boundary')}
function entryFixture(){
 const shore=gate(),early=gate(),calls=[],vendor={name:'Near',position:new Vector3(),character:null,async startCharacter(){calls.push('character');this.character={}}};
 const app={player:{position:new Vector3()},loadPreparation:phase=>calls.push(phase),game:{stand:{ready:Promise.resolve(),group:{getObjectByName:()=>({})}},chandlery:{ready:Promise.resolve(),group:{getObjectByName:()=>({})}}},debris:{scanned:{promise:shore.promise,ready:false}}};
 const entry=Object.assign(Object.create(EntryPreparation.prototype),{app,vendors:[vendor],events:[],game:{update(){calls.push('update')},camera(){calls.push('camera')}},materials:{async early(){calls.push('early');await early.promise},async entry(){calls.push('final')}}});
 return{entry,app,shore,early,calls};
}
{
 const f=entryFixture(),done=f.entry.entry();
 assert.deepEqual(f.calls,['character','camera','early']);
 f.early.resolve();await task();
 assert(f.calls.includes('shore-assets'));assert(!f.calls.includes('update'));assert(!f.calls.includes('final'));
 f.app.debris.scanned.ready=true;f.shore.resolve();await done;
 assert.deepEqual(f.calls.slice(-3),['update','camera','final']);
 assert.deepEqual(f.entry.events.map(e=>e.phase),['entry-selection','early-materials-complete','shore-assets-complete']);
 checks.push('Existing scene starts before physical downloads finish; only a validated shore and completed early preparation permit final scene update');
}
{
 const f=entryFixture(),done=f.entry.entry();
 f.app.debris.scanned.ready=true;f.shore.resolve();await task();
 assert(!f.calls.includes('final'),'Fast downloads cannot skip early GPU preparation');
 f.early.resolve();await done;
 assert(!f.calls.includes('shore-assets'),'A completed download is never relabelled as still downloading');
 checks.push('Fast cached downloads still wait for early GPU work and avoid stale download status');
}
for(const kind of ['shore','early','incomplete']){
 const f=entryFixture(),done=f.entry.entry();
 const rejected=assert.rejects(done,kind==='incomplete'?/Nearby shore assets did not finish/:new RegExp('controlled '+kind));
 if(kind==='shore')f.shore.reject(Error('controlled shore'));
 else if(kind==='early')f.early.reject(Error('controlled early'));
 else f.shore.resolve();
 await rejected;assert(!f.calls.includes('final'));assert(!f.calls.includes('update'));
 f.app.debris.scanned.ready=true;f.shore.resolve();f.early.resolve();await task();
}
checks.push('Network, early GPU and incomplete physical asset errors each prevent scene entry');

const scene=new Group(),objects=[];
function add(name){const geometry=new BoxGeometry(1,1,1);geometry.computeBoundingSphere();const object=new Mesh(geometry,{name,version:0});object.name=name;scene.add(object);objects.push(object);return object}
for(let i=0;i<36;i++)add('entry-'+i);
let current=null,scopeStarts=0,ticks=0;
const recorded=[],waits=[];
const uploaded=[],finalBarrier=gate();let finalStarted=false,globalFinalWaits=0,geometryAllowed=false,geometryDrains=0;
const app={scene,engine:{meshRenderer:{
 geometries:new WeakMap(),get preparation(){return current},
 beginPreparation(options){assert.equal(current,null,'Preparation scopes must not overlap');scopeStarts++;current={...options,handles:new Set(),objects:new Set()};return current},
 prepare(source,pass){assert(current);source.updateMatrixWorld();source.traverse(o=>{if(o.isMesh&&(!current.filter||current.filter(o)))current.objects.add(o)});recorded.push({batch:current,pass,hull:app.waterMaterial.hullOverride})},
 endPreparation(batch){assert.equal(current,batch);current=null},
 // Integration recorder only: exact bytes/layouts are tested with the real
 // MeshRenderer by geometry-preparation.mjs.
 _cachedLayout(object,geometry){assert(geometryAllowed,'Geometry must wait for the final global pipeline barrier');assert.equal(current,null);return{buffers:Object.values(geometry.attributes).map(attr=>({attr}))}},
 _cache(geometry){let cache=this.geometries.get(geometry);if(!cache){cache={buffers:new Map(),index:null};this.geometries.set(geometry,cache)}return cache},
 _attributeBuffer(geometry,attr){assert(geometryAllowed);assert.equal(current,null);uploaded.push({geometry,attr});this._cache(geometry).buffers.set(attr.isInterleavedBufferAttribute?attr.data:attr,{})},
 _indexBuffer(geometry){assert(geometryAllowed);assert.equal(current,null);uploaded.push({geometry,index:true});this._cache(geometry).index={}},
}},post:{_built:true},camera:new PerspectiveCamera(60,1,.1,1000),shadows:{cascades:[{camera:{name:'shadow'}}],layerMask:1},waterMaterial:{hullOverride:null},refraction:{target:{formats:['rgba16float']},_defines:{REFRACTION:1},_filter:()=>true},sceneRenderer:{hullMaskScene:new Group(),hullMaskRT:{formats:['r8unorm']}},loadPreparation(){}};
const originalReady=GPU.pipelinesReady,originalErrors=GPU.pipelineErrors,originalQueue=GPU.queue;
const timer=setInterval(()=>ticks++,0);
try{
 GPU.pipelineErrors=[];
 GPU.queue={async onSubmittedWorkDone(){assert(geometryAllowed);assert.equal(current,null);geometryDrains++}};
 GPU.pipelinesReady=async handles=>{
  assert.equal(current,null,'Renderer scope must be closed before asynchronous waiting');
  if(!handles){if(finalStarted){globalFinalWaits++;await finalBarrier.promise;geometryAllowed=true}return;}
  const wait=gate();waits.push(wait);await wait.promise;
 };
 const prep=new ScenePreparation(app),early=prep.early(new Vector3());
 await until(()=>waits.length===3);
 assert.equal(scopeStarts,3);assert(ticks>=3,'Input/animation tasks must run between scheduling batches');
 assert.equal(current,null);assert.equal(app.waterMaterial.hullOverride,null);
 const batches=[...new Set(recorded.map(p=>p.batch))];
 assert.deepEqual(batches.map(b=>b.objects.size),[16,16,4]);
 for(const b of batches){assert.equal(recorded.filter(p=>p.batch===b).length,5);assert.deepEqual(recorded.filter(p=>p.batch===b&&p.pass.late).map(p=>p.hull),[0,1])}
 for(const wait of [...waits].reverse())wait.resolve();await early;
 assert.equal(prep.earlySelection.pending,36);
 assert(objects.every(o=>prep.isPrepared(o)));
 assert.equal(uploaded.length,0,'Early overlapping compilation does not start geometry uploads');
 checks.push('Small selections retain overlapping compilation; each browser task is bounded to 16 meshes, with complete shadow/main/water/refraction variants and no asynchronous renderer scope');

 // Late assets, changed material versions and replaced geometry must be caught.
 add('late-stall');add('late-near-character');
 objects[0].geometry=new BoxGeometry(2,2,2);objects[0].geometry.computeBoundingSphere();
 objects[1].material.version++;
 objects[2].layers.mask=3;
 const far=add('late-hidden-far');far.position.x=500;far.visible=false;
 finalStarted=true;const final=prep.entry(new Vector3());await until(()=>waits.length===4);
 assert.equal(prep.selection.pending,5);assert.equal(prep.selection.reused,33);
 const finalBatch=recorded.at(-1).batch;
 assert.deepEqual(new Set(finalBatch.objects),new Set([objects[0],objects[1],objects[2],objects[36],objects[37]]));
 assert.equal(uploaded.length,0,'Final material pipelines must complete before uploading');
 waits[3].resolve();await until(()=>waits.length===5);
 assert.equal(uploaded.length,0,'Hull mask pipelines must also complete before uploading');
 waits[4].resolve();await until(()=>globalFinalWaits===1);
 assert.equal(uploaded.length,0,'The final global pipeline barrier still blocks all uploads');
 finalBarrier.resolve();await final;
 assert(uploaded.length>0);assert(geometryDrains>0);assert.equal(prep.geometry.drains,geometryDrains);
 assert(uploaded.every(upload=>upload.geometry!==far.geometry),'Deferred geometry is not uploaded by entry');
 assert.deepEqual(prep.remaining,[far]);assert.equal(current,null);assert.equal(app.waterMaterial.hullOverride,null);
 checks.push('Final traversal catches late models and changed mesh/material state, reuses completed work, and retains distant hidden objects for background preparation');
 checks.push('Geometry uploads wait for final material, hull-mask and global pipeline completion, run outside renderer scopes and exclude deferred geometry');

 // A shader failure may arrive while scheduling other chunks. It must reject
 // the whole operation, leave no live scope, and not mark its mesh prepared.
 const failed=new ScenePreparation(app);const first=objects[0];
 GPU.pipelinesReady=async handles=>{assert.equal(current,null);if(handles)throw Error('controlled shader failure')};
 await assert.rejects(failed.batches([first],'entry-overlap'),/controlled shader failure/);
 assert.equal(failed.isPrepared(first),false);assert.equal(current,null);assert.equal(app.waterMaterial.hullOverride,null);
 checks.push('Rejected asynchronous shader compilation is observed and cannot mark objects ready or leak a renderer scope');

 // A large scene must hold the ninth batch until a slot opens. Complete later
 // batches first to exercise rolling admission rather than serial groups.
 const boundedObjects=Array.from({length:16*9+3},(_,i)=>add('bounded-'+i));
 const limited=new ScenePreparation(app),limitedWaits=[],beforeBounded=recorded.length;
 let inFlight=0,peakInFlight=0;
 GPU.pipelinesReady=async handles=>{
  assert.equal(current,null);if(!handles)return;
  const wait=gate();limitedWaits.push(wait);inFlight++;peakInFlight=Math.max(peakInFlight,inFlight);
  try{await wait.promise}finally{inFlight--}
 };
 const bounded=limited.batches(boundedObjects,'entry-overlap');
 await until(()=>limitedWaits.length===8);
 for(let i=0;i<4;i++)await task();
 assert.equal(limitedWaits.length,8,'The ninth batch must wait while eight compilations are in flight');
 const ticksBeforeSlot=ticks;
 limitedWaits[7].resolve();await until(()=>limitedWaits.length===9);
 assert(ticks>ticksBeforeSlot,'A newly admitted batch must yield to animation/input tasks');
 for(let i=0;i<4;i++)await task();
 assert.equal(limitedWaits.length,9,'Completing one batch admits only one replacement');
 limitedWaits[0].resolve();await until(()=>limitedWaits.length===10);
 for(const wait of [...limitedWaits].reverse())wait.resolve();await bounded;
 assert.equal(peakInFlight,8);assert.equal(inFlight,0);
 const boundedPasses=recorded.slice(beforeBounded),boundedBatches=[...new Set(boundedPasses.map(p=>p.batch))];
 assert.deepEqual(boundedBatches.map(b=>b.objects.size),[16,16,16,16,16,16,16,16,16,3]);
 for(const batch of boundedBatches){assert.equal(boundedPasses.filter(p=>p.batch===batch).length,5);assert.deepEqual(boundedPasses.filter(p=>p.batch===batch&&p.pass.late).map(p=>p.hull),[0,1])}
 assert(boundedObjects.every(o=>limited.isPrepared(o)));
 assert.equal(current,null);assert.equal(app.waterMaterial.hullOverride,null);
 checks.push('Large selections cap compilation at eight in-flight batches, admit one replacement after an out-of-order completion and browser task, and prepare every mesh and pass');

 // If one of those eight rejects, no ninth may start. The operation still
 // drains the other issued work and leaves failed/unissued meshes unprepared.
 const failedWindow=new ScenePreparation(app),failureWaits=[],beforeFailure=scopeStarts;
 GPU.pipelinesReady=async handles=>{assert.equal(current,null);if(handles){const wait=gate();failureWaits.push(wait);await wait.promise}};
 let settled=false;
 const rejectedWindow=failedWindow.batches(boundedObjects,'entry-overlap');
 rejectedWindow.then(()=>{settled=true},()=>{settled=true});
 await until(()=>failureWaits.length===8);
 failureWaits[7].reject(Error('controlled overlapping shader failure'));
 for(let i=0;i<4;i++)await task();
 assert.equal(scopeStarts-beforeFailure,8,'A compile failure stops admission immediately');
 assert.equal(settled,false,'Already-issued compilation is drained before rejection');
 for(const wait of failureWaits.slice(0,7))wait.resolve();
 await assert.rejects(rejectedWindow,/controlled overlapping shader failure/);
 assert(boundedObjects.slice(0,16*7).every(o=>failedWindow.isPrepared(o)));
 assert(boundedObjects.slice(16*7).every(o=>!failedWindow.isPrepared(o)));
 assert.equal(current,null);assert.equal(app.waterMaterial.hullOverride,null);
 checks.push('A bounded-window failure stops further scheduling, drains the seven other issued batches and preserves strict error and mesh-readiness semantics');
}finally{clearInterval(timer);GPU.pipelinesReady=originalReady;GPU.pipelineErrors=originalErrors;GPU.queue=originalQueue}

console.log(JSON.stringify({status:'PASS',checks,method:'Actual EntryPreparation and ScenePreparation with controlled asset/GPU promises and event-loop timers; no browser latency or real GPU timing claimed'},null,2));
