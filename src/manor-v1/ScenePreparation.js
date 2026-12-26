import {GPU} from '../engine/gpu/GPU.js';
import {LAYERS,SCENE_FORMATS,DEPTH_FORMAT} from '../engine/render/SceneRenderer.js';
import {G} from '../core/Globals.js';
import {Frustum,Matrix4,Sphere} from '../engine/math/index.js';
import {materialNearEntry,visibleInHierarchy} from './EntryRegions.js';
import {prepareGeometry} from '../engine/render/GeometryPreparation.js';

const yieldTask=()=>new Promise(resolve=>setTimeout(resolve,0));
const ENTRY_BATCH_SIZE=16;
const ENTRY_BATCH_CONCURRENCY=8;
// Compile the same pass variants as live rendering, without clearing render
// targets, advancing the game, presenting a blank frame or changing quality.
export class ScenePreparation {
 constructor(app){this.app=app;this.prepared=new WeakMap();this.events=[];this.remaining=[];this.pending=false;this.error=null;this.finished=false;this.baseReady=null}
 base(){return this.baseReady??=this.prepareBase()}
 async prepareBase(){
  const a=this.app;
  if(!a.post._built){a.post._build();a.post._outW=0}
  a.loadPreparation?.('pipelines');await GPU.pipelinesReady();this.check();
 }
 check(){if(GPU.pipelineErrors.length)throw Error('GPU pipeline failed: '+GPU.pipelineErrors[0].label+': '+GPU.pipelineErrors[0].message)}
 state(o){return{geometry:o.geometry,layers:o.layers?.mask,shadow:o.castShadow,materials:(Array.isArray(o.material)?o.material:[o.material]).map(m=>({material:m,version:m?.version}))}}
 isPrepared(o){
  const before=this.prepared.get(o);if(!before||before.geometry!==o.geometry||before.layers!==o.layers?.mask||before.shadow!==o.castShadow)return false;
  const materials=Array.isArray(o.material)?o.material:[o.material];
  return materials.length===before.materials.length&&materials.every((m,i)=>m===before.materials[i].material&&m?.version===before.materials[i].version);
 }
 async prepare(objects,{initial=false,phase=initial?'entry':'background'}={}){
  if(!objects.length)return;
  const a=this.app,mr=a.engine.meshRenderer,allowed=new Set(objects),batch=mr.beginPreparation({filter:o=>allowed.has(o),includeHidden:true,strict:true});
  const common={camera:a.camera,depthFormat:DEPTH_FORMAT,cull:false};
  const started=performance.now(),states=objects.map(o=>[o,this.state(o)]);
  try{
   // Shadows use a standard-Z camera. Some meshes change their index range for it.
   mr.prepare(a.scene,{...common,kind:'depth',camera:a.shadows.cascades[0].camera,depthCompare:'less-equal',layerMask:a.shadows.layerMask,depthBias:2,depthBiasSlopeScale:1.5});
   mr.prepare(a.scene,{...common,kind:'main',colorFormats:SCENE_FORMATS,layerMask:1<<LAYERS.OPAQUE});
   for(const hull of [0,1]){
    a.waterMaterial.hullOverride=hull;
    mr.prepare(a.scene,{...common,kind:'main',late:true,colorFormats:SCENE_FORMATS,layerMask:(1<<LAYERS.WATER)|(1<<LAYERS.TRANSPARENT)});
   }
   a.refraction._clipY=G.seaLevel.value+.4;
   mr.prepare(a.scene,{...common,kind:'color',colorFormats:a.refraction.target.formats,layerMask:1<<LAYERS.OPAQUE,filter:a.refraction._filter,defines:a.refraction._defines});
  }finally{a.waterMaterial.hullOverride=null;mr.endPreparation(batch)}
  const scheduledMs=performance.now()-started;
  await GPU.pipelinesReady(batch.handles,{throwOnError:true});
  for(const [o,state] of states)this.prepared.set(o,state);
  this.events.push({phase,objects:objects.length,ms:performance.now()-started,scheduledMs,handles:batch.handles.size});
 }
 async batches(objects,phase){
  // Keep enough parallel driver work for a fast entry, but do not flood the GPU
  // process with the entire island while the loading game is being played.
  // Only compilation overlaps: renderer scopes remain synchronous and each
  // admitted batch starts after a browser task. Observe failures immediately,
  // stop admitting work and drain issued batches before propagating the error.
  const pending=new Set();let failure=null;
  for(let i=0;i<objects.length&&!failure;i+=ENTRY_BATCH_SIZE){
   if(pending.size>=ENTRY_BATCH_CONCURRENCY)await Promise.race(pending);
   await yieldTask();if(failure)break;
   const work=this.prepare(objects.slice(i,i+ENTRY_BATCH_SIZE),{initial:true,phase})
    .catch(error=>{failure??=error}).finally(()=>pending.delete(work));
   pending.add(work);
  }
  await Promise.all(pending);if(failure)throw failure;
 }
 select(position){
  const a=this.app;a.scene.updateMatrixWorld();
  const all=[];a.scene.traverse(o=>{if(o.isMesh&&o.material&&o.geometry)all.push(o)});
  a.camera.updateMatrixWorld();
  const frustum=new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(a.camera.projectionMatrix,a.camera.matrixWorldInverse.copy(a.camera.matrixWorld).invert()),true),sphere=new Sphere();
  const near=o=>materialNearEntry(o,position);
  const inView=o=>!o.geometry.boundingSphere||frustum.intersectsSphere(sphere.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld));
  const guidance=o=>{for(let p=o;p;p=p.parent)if(p.name==='moonlight-walk-guidance')return true;return false};
  // Keep all directions around the visitor and the visible distant coastline.
  // Hidden later-chapter effects outside this area are prepared in small batches.
  const needed=all.filter(o=>guidance(o)||near(o)||(visibleInHierarchy(o)&&inView(o)));
  const pending=needed.filter(o=>!this.isPrepared(o));
  this.selection={all:all.length,entry:needed.length,deferred:all.length-needed.length,entryMaterials:new Set(needed.flatMap(o=>Array.isArray(o.material)?o.material:[o.material])).size,reused:needed.length-pending.length,pending:pending.length};
  return{all,needed,pending};
 }
 async early(position){
  await this.base();const {pending}=this.select(position);this.earlySelection={...this.selection};
  this.app.loadPreparation?.('materials');await this.batches(pending,'entry-overlap');
 }
 async entry(position){
  await this.base();const a=this.app,{all,needed,pending}=this.select(position);
  a.loadPreparation?.('materials');await this.batches(pending,'entry');
  const mr=a.engine.meshRenderer,batch=mr.beginPreparation({includeHidden:true,strict:true});
  try{mr.prepare(a.sceneRenderer.hullMaskScene,{kind:'color',camera:a.camera,colorFormats:a.sceneRenderer.hullMaskRT.formats,depthFormat:DEPTH_FORMAT,cull:false})}finally{mr.endPreparation(batch)}
  await GPU.pipelinesReady(batch.handles,{throwOnError:true});
  this.remaining=all.filter(o=>!this.isPrepared(o));
  // Any one-off texture bake queued by onBeforeRender finishes behind the loader.
  await GPU.pipelinesReady();this.check();
  this.geometry=await prepareGeometry(mr,[...needed,...batch.objects]);
 }
 async step(){
  if(this.pending||this.error||this.finished)return;
  if(!this.remaining.length){this.finished=true;return}
  this.pending=true;
  try{await yieldTask();await this.prepare(this.remaining.slice(0,4));this.remaining.splice(0,4)}
  catch(e){this.error=e;console.error('Scene preparation:',e)}
  finally{this.pending=false}
 }
 async character(vendor,model){
  // Stage under the correct world transform, invisible until ALL pipelines are ready.
  model.group.visible=false;vendor.group.add(model.group);
  try{for(let i=0;i<model.meshes.length;i+=4){await yieldTask();await this.prepare(model.meshes.slice(i,i+4))}model.group.visible=true}
  catch(e){this.error=e;throw e}
  finally{vendor.group.remove(model.group)}
 }
 diagnostics(){return{selection:this.selection,earlySelection:this.earlySelection,geometry:this.geometry,remaining:this.remaining.length,finished:this.finished,error:this.error?.message||null,events:this.events}}
}
