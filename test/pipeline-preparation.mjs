import './headless.mjs';
import assert from 'node:assert/strict';
import {GPU} from '../src/engine/gpu/GPU.js';
import {MeshRenderer} from '../src/engine/render/MeshRenderer.js';
import {Material} from '../src/engine/render/Material.js';
import {RenderTarget} from '../src/engine/gpu/Texture.js';
import {setFrameCamera} from '../src/engine/render/Frame.js';
import {SunShadows} from '../src/engine/render/Shadows.js';
import {readTexture} from '../src/engine/gpu/Readback.js';
import * as E from '../src/engine/index.js';

const checks=[],pending=new Map(),asyncCalls=[],syncCalls=[],logged=[];
const originalError=console.error;console.error=(...items)=>logged.push(items.join(' '));
GPU.device={
 createRenderPipelineAsync(desc){asyncCalls.push(desc.label);if(desc.label==='throw-before-promise')throw new Error('driver immediate failure');return new Promise((resolve,reject)=>pending.set(desc.label,{resolve,reject}))},
 createComputePipelineAsync(desc){asyncCalls.push(desc.label);return Promise.resolve({label:desc.label})},
 createRenderPipeline(desc){syncCalls.push(desc.label);return{label:desc.label,sync:true}},
 createComputePipeline(desc){syncCalls.push(desc.label);return{label:desc.label,sync:true}},
};
try{
 const foreground=GPU.renderPipeline({label:'foreground'}),background=GPU.renderPipeline({label:'background'});await Promise.resolve();
 const selected=GPU.pipelinesReady([foreground,foreground],{throwOnError:true});pending.get('foreground').resolve({label:'foreground'});
 const summary=await selected;assert.equal(summary.total,1);assert.equal(summary.ready,1);assert.equal(background.pipeline,null);assert.equal(GPU._pending.size,1);assert.equal(syncCalls.length,0);
 pending.get('background').resolve({label:'background'});await GPU.pipelinesReady();assert.equal(GPU._pending.size,0);
 checks.push('Selected-handle waits deduplicate cache hits and complete without waiting for unrelated background pipelines or invoking sync fallback');

 const failed=GPU.renderPipeline({label:'async-failure'});await Promise.resolve();pending.get('async-failure').reject(new Error('invalid shader'));
 const failureSummary=await GPU.pipelinesReady([failed]);assert(failed.failed);assert.match(failed.error.message,/invalid shader/);assert.equal(failureSummary.failed,1);
 await assert.rejects(GPU.pipelinesReady([failed],{throwOnError:true}),/preparation failed/);
 const thrown=GPU.renderPipeline({label:'throw-before-promise'});await assert.rejects(GPU.pipelinesReady([thrown],{throwOnError:true}),/preparation failed/);assert(thrown.failed);assert.equal(GPU._pending.size,0);
 const compute=GPU.computePipeline({label:'compute-ok'});assert.equal((await GPU.pipelinesReady([compute],{throwOnError:true})).ready,1);
 assert.equal((await GPU.pipelinesReady([foreground],{throwOnError:true})).failed,0);assert.equal(asyncCalls.filter(x=>x==='foreground').length,1);
 checks.push('Both asynchronous rejection and immediate driver throws settle with errors; cached failures remain failures while successful scoped waits ignore historical unrelated errors');

 const raced=GPU.renderPipeline({label:'sync-race'});await Promise.resolve();const sync=GPU.ready(raced);pending.get('sync-race').reject(new Error('late duplicate async failure'));await raced.ready;
 assert.equal(raced.pipeline,sync);assert.equal(raced.failed,false);assert.equal(raced.error,null);assert.equal((await GPU.pipelinesReady([raced],{throwOnError:true})).ready,1);
 const immediate=GPU.renderPipeline({label:'immediate-sync'});GPU.ready(immediate);await immediate.ready;assert(!asyncCalls.includes('immediate-sync'));assert.equal(immediate.desc,null);
 checks.push('A successful sync fallback is not poisoned by its later async rejection; immediate fallback still avoids duplicate compile');

 // The entry warm-up uses the global barrier: failure must not turn into a
 // successful loader release, including when no pipeline remains pending.
 await assert.rejects(GPU.pipelinesReady(null,{throwOnError:true}),error=>error instanceof AggregateError&&error.errors.some(e=>/async-failure: invalid shader/.test(e.message)));
 GPU.pipelineErrors.length=0;
 const warmFailure=GPU.renderPipeline({label:'warm-new-failure'}),warmOther=GPU.renderPipeline({label:'warm-other'});await Promise.resolve();
 let warmSettled=false;
 const warmWait=GPU.pipelinesReady(null,{throwOnError:true}).finally(()=>{warmSettled=true});
 const warmRejected=assert.rejects(warmWait,error=>error instanceof AggregateError&&error.errors.some(e=>/warm-new-failure: warm shader rejected/.test(e.message)));
 pending.get('warm-new-failure').reject(new Error('warm shader rejected'));await warmFailure.ready;
 assert.equal(warmSettled,false,'The global barrier must still wait for other warm-up pipelines');
 pending.get('warm-other').resolve({label:'warm-other'});await warmRejected;
 assert(warmOther.pipeline);assert(warmFailure.failed);assert.equal(GPU._pending.size,0);
 await assert.rejects(GPU.pipelinesReady(null,{throwOnError:true}),error=>error instanceof AggregateError&&error.errors.some(e=>/warm-new-failure/.test(e.message)));
 checks.push('Global warm-up barrier waits for all work and rejects both newly failed and cached failed pipelines instead of admitting an incomplete scene');
}finally{console.error=originalError}

GPU.pipelineErrors.length=0;GPU.syncCompiles.length=0;
await GPU.init({headless:true});
new SunShadows({size:32,splits:[10]});
const scene=new E.Scene(),camera=new E.PerspectiveCamera(50,2,.1,100),mr=new MeshRenderer();mr.syncPipelines=false;
camera.position.set(0,0,5);camera.lookAt(0,0,0);
const make=(name,color,x)=>{const mesh=new E.Mesh(new E.PlaneGeometry(1.3,1.3),new Material({name,lit:false,surface:`s.albedo=vec3f(${color});`}));mesh.name=name;mesh.position.x=x;mesh.castShadow=true;return mesh};
const entry=make('entry','1.0,0.0,0.0',-.9),optional=make('optional','0.0,1.0,0.0',.9),hiddenParent=new E.Group();hiddenParent.visible=false;hiddenParent.add(optional);scene.add(entry,hiddenParent);
let renderHooks=0;entry.onBeforeRender=optional.onBeforeRender=()=>{renderHooks++};
const originalVisibility=[entry.visible,optional.visible,hiddenParent.visible],originalLayers=[entry.layers.mask,optional.layers.mask];
const colorPass={kind:'color',camera,colorFormats:['rgba8unorm'],depthFormat:'depth32float',cull:false};
const depthPass={kind:'depth',camera,depthFormat:'depth32float',depthCompare:'less-equal',depthBias:2,depthBiasSlopeScale:1.5,cull:false};
const mainPass={kind:'main',camera,colorFormats:['rgba16float','rgba16float','rgba8unorm'],depthFormat:'depth32float',cull:false};
const batch=mr.beginPreparation({filter:o=>o===entry,strict:true});const encoderBefore=GPU.encoder,frameBefore=GPU.frame;
let afterCalls=0;mr.prepare(scene,{...colorPass,after(){afterCalls++},betweenLists(){afterCalls++}});mr.prepare(scene,depthPass);mr.prepare(scene,mainPass);mr.endPreparation(batch);
assert.equal(GPU.encoder,encoderBefore);assert.equal(GPU.frame,frameBefore);assert.equal(afterCalls,0);assert.equal(renderHooks,0);assert.equal(mr.preparation,null);assert.equal(mr.precompiling,undefined);assert.equal(batch.objects.size,1);assert(batch.objects.has(entry));assert.equal(batch.passes.size,3);assert.equal(batch.handles.size,3);
assert.deepEqual([entry.visible,optional.visible,hiddenParent.visible],originalVisibility);assert.deepEqual([entry.layers.mask,optional.layers.mask],originalLayers);
await GPU.pipelinesReady(batch.handles,{throwOnError:true});assert.equal(GPU.syncCompiles.length,0);
checks.push('Native GPU preparation builds only the selected object across main/color/depth without advancing GPU.frame, allocating an encoder, running callbacks or changing scene visibility/layers');

const cachedCount=mr.pipelines.size,cached=mr.beginPreparation({filter:o=>o===entry,strict:true});mr.prepare(scene,colorPass);mr.prepare(scene,depthPass);mr.endPreparation(cached);await GPU.pipelinesReady(cached.handles,{throwOnError:true});assert.equal(cached.handles.size,2);assert.equal(mr.pipelines.size,cachedCount);
const deferred=mr.beginPreparation({filter:o=>o===optional,strict:true});mr.prepare(scene,colorPass);mr.prepare(scene,depthPass);mr.prepare(scene,mainPass);mr.endPreparation(deferred);await GPU.pipelinesReady(deferred.handles,{throwOnError:true});assert.equal(deferred.objects.size,1);assert(deferred.objects.has(optional));assert.equal(deferred.handles.size,3);assert.equal(mr.pipelines.size,cachedCount+3);assert.equal(hiddenParent.visible,false);
hiddenParent.visible=true;assert.equal(mr.collect(scene,{cull:false}).opaque.length,2);
checks.push('A later batch compiles previously excluded hidden objects, cached variants are included in each batch barrier without recompilation, and normal collection still includes both objects');

const parent=mr.beginPreparation({filter:o=>o===entry});const nested=mr.beginPreparation({filter:o=>o===optional});assert.throws(()=>mr.endPreparation(parent),/reverse start order/);mr.endPreparation(nested);assert.equal(mr.preparation,parent);mr.prepare(scene,colorPass);mr.endPreparation(parent);assert.throws(()=>mr.endPreparation(parent),/end once/);assert.equal(parent.handles.size,1);
hiddenParent.visible=false;const visibleOnly=mr.beginPreparation({includeHidden:false});const external={opaque:[{object:optional,geometry:optional.geometry,material:optional.material,start:0,count:Infinity}],transparent:[]};mr.prepare(scene,{...colorPass,items:external});mr.endPreparation(visibleOnly);assert.equal(visibleOnly.handles.size,0);hiddenParent.visible=true;
const externalFiltered=mr.beginPreparation({filter:o=>o===entry});mr.prepare(scene,{...colorPass,items:external});mr.endPreparation(externalFiltered);assert.equal(externalFiltered.handles.size,0);
checks.push('Nested batches restore their previous filter, enforce LIFO closure and apply filtering/hidden-parent rules even to caller-supplied draw lists');

const strict=mr.beginPreparation({filter(){throw new Error('bad batch filter')},strict:true});mr.prepare(scene,colorPass);assert.throws(()=>mr.endPreparation(strict),/material preparation failed/);assert.equal(strict.errors.length,2);assert.equal(mr.preparation,null);assert.equal(mr.precompiling,undefined);
const oldLayout=mr._cachedLayout;mr._cachedLayout=()=>{throw new Error('bad geometry')};const malformed=mr.beginPreparation({strict:true});mr.prepare(scene,colorPass);assert.throws(()=>mr.endPreparation(malformed),/material preparation failed/);mr._cachedLayout=oldLayout;assert.equal(mr.preparation,null);assert.equal(malformed.handles.size,0);assert.equal(malformed.errors.length,2);
const permissive=mr.beginPreparation({filter(){throw new Error('optional filter')}});mr.prepare(scene,colorPass);mr.endPreparation(permissive);assert.equal(permissive.errors.length,2);assert.equal(mr.collect(scene,{cull:false}).opaque.length,2);
checks.push('Filter and geometry errors are recorded; strict errors throw only after restoring renderer state and non-strict batches do not permanently exclude objects');

const variant=mr.beginPreparation({filter:o=>o===entry,strict:true});entry.material.side='double';mr.prepare(scene,colorPass);entry.material.side='back';mr.prepare(scene,colorPass);mr.endPreparation(variant);assert.equal(variant.handles.size,2);await GPU.pipelinesReady(variant.handles,{throwOnError:true});entry.material.side='front';
checks.push('Multiple material variants in one task get distinct pipeline keys without advancing simulation or GPU frames');

const hooks=mr.beginPreparation({filter:o=>o===entry,strict:true}),beforeHooks=renderHooks;mr.prepare(scene,{...colorPass,runBeforeRender:false});assert.equal(renderHooks,beforeHooks);mr.prepare(scene,{...colorPass,runBeforeRender:true});assert.equal(renderHooks,beforeHooks+1);mr.endPreparation(hooks);await GPU.pipelinesReady(hooks.handles,{throwOnError:true});
checks.push('Compile-only preparation skips onBeforeRender by default and when explicitly false; callers can opt in for an intentional bake');

const rt=new RenderTarget(64,32,{colors:['rgba8unorm'],depth:'depth32float'});GPU.device.pushErrorScope('validation');GPU.beginFrame();setFrameCamera(camera,64,32);
const beforeRender=renderHooks;mr.render(scene,{...colorPass,colorViews:[rt.texture.view()],clearColors:[[0,0,0,1]],depthView:rt.depthTexture.view(),clearDepth:0});GPU.submit();assert.equal(renderHooks,beforeRender+2);assert.equal(mr.stats.draws,2);assert.equal(GPU.syncCompiles.length,0);assert.equal(await GPU.device.popErrorScope(),null);
const pixels=new Uint8Array((await readTexture(rt.texture)).data);let red=0,green=0;for(let i=0;i<pixels.length;i+=4){if(pixels[i]>pixels[i+1]*2&&pixels[i]>20)red++;if(pixels[i+1]>pixels[i]*2&&pixels[i+1]>20)green++}assert(red>10&&green>10,'Both entry and formerly deferred objects must actually render');
checks.push('After both async batches, a real rendered frame includes both objects with no synchronous first-use compile and no WebGPU validation errors');
console.log(JSON.stringify({status:'pass',checks:checks.length,names:checks,pipelines:mr.pipelines.size,syncCompiles:GPU.syncCompiles.length,pixels:{red,green}},null,2));
GPU.device.destroy();process.exit(0);
