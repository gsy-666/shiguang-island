import assert from 'node:assert/strict';
import {BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3} from '../src/engine/index.js';
import {GPU} from '../src/engine/gpu/GPU.js';
import {Vendor} from '../src/game/Vendor.js';
import {STAND} from '../src/game/FishStand.js';
import {CHANDLERY} from '../src/game/Chandlery.js';
import {EntryPreparation} from '../src/manor-v1/EntryPreparation.js';
import {ScenePreparation} from '../src/manor-v1/ScenePreparation.js';
import {entryCharacters, approachingPendingCharacter, materialNearEntry, visibleInHierarchy} from '../src/manor-v1/EntryRegions.js';

const checks=[];
const gate=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};
const axis=new Vector3(0,1,0);
const joeLocal=new Vector3(.2,0,.12).applyAxisAngle(axis,STAND.yaw);
const martaLocal=new Vector3(0,0,-.75).applyAxisAngle(axis,CHANDLERY.yaw);
const makeVendor=(name,position)=>new Vendor({name,position,material:{name:'cpu-fixture'},character:{url:`/test/${name}.glb`},deferCharacter:true});

// Use the real constructor, including procedural figure creation. No GLB, texture,
// GPU or network is needed until the caller explicitly starts a character.
const originalFetch=globalThis.fetch;
let fetches=0,joe,marta;
try{
 globalThis.fetch=()=>{fetches++;return Promise.reject(Error('Unexpected constructor fetch'))};
 joe=makeVendor('Joe',new Vector3(STAND.x+joeLocal.x,.06,STAND.z+joeLocal.z));
 marta=makeVendor('Marta',new Vector3(CHANDLERY.x+martaLocal.x,0,CHANDLERY.z+martaLocal.z));
 await Promise.resolve();await Promise.resolve();
 assert.equal(fetches,0);
 for(const v of [joe,marta]){
  assert.equal(v.characterReady,null);assert.equal(v.characterState,'waiting');
  assert.equal(v.figure.visible,false);assert.equal(v.character,null);
 }
}finally{globalThis.fetch=originalFetch}
checks.push('real deferred Vendor construction starts no requests and hides fallback');

// Isolate the model/GPU loader while exercising the real startCharacter state
// machine. Repeated callers must share pending work, including preparation.
let starts=0,prepares=0;
const first=gate(),model={id:'complete-model'};
const prepare=async value=>{assert.equal(value,model);prepares++};
joe.loadCharacter=async(url,spec,callback)=>{
 starts++;assert.equal(url,joe.characterSpec.url);assert.equal(spec,joe.characterSpec);
 await first.promise;if(callback)await callback(model);joe.character=model;
};
const p1=joe.startCharacter(prepare),p2=joe.startCharacter(prepare);
assert.equal(p1,p2);assert.equal(starts,1);assert.equal(joe.characterState,'loading');
first.resolve();assert.equal(await p1,model);assert.equal(joe.characterState,'ready');
assert.equal(await joe.startCharacter(prepare),model);assert.equal(starts,1);assert.equal(prepares,1);
const failure=gate();let retries=0;
marta.loadCharacter=async()=>{retries++;if(retries===1)await failure.promise;marta.character={id:'retried-full-model'}};
const failed=marta.startCharacter();assert.equal(failed,marta.startCharacter());
failure.reject(Error('controlled network failure'));
await assert.rejects(failed,/controlled network failure/);
assert.equal(marta.characterState,'failed');assert.equal(marta.characterReady,null);
const retry=marta.startCharacter();assert.notEqual(retry,failed);
assert.equal(await retry,marta.character);assert.equal(marta.characterState,'ready');assert.equal(retries,2);
checks.push('start is idempotent while pending/ready; failure can be retried');

const vendors=[joe,marta],names=position=>entryCharacters(vendors,position).map(v=>v.name);
assert.deepEqual(names(new Vector3(55,0,-55)),['Joe']);
assert.deepEqual(names(new Vector3(25,3.4,-98)),[]);
assert.deepEqual(names(new Vector3(29.15,6.6,-98)),[]);
assert.deepEqual(names(new Vector3(marta.position.x,0,marta.position.z)),['Marta']);
assert.deepEqual(names(new Vector3(55,80,-55)),['Joe'],'entry radius is deliberately planar across floors');
assert.deepEqual(entryCharacters([{position:new Vector3(26,0,0)}],new Vector3()),[{position:new Vector3(26,0,0)}]);
checks.push('first entry requires Joe only; corrected villa/upper-floor restoration defers both');

// Entry waits for collision-bearing scenery even when characters are deferred.
const shore=gate(),entryCalls=[];
const entryVendors=vendors.map(v=>({name:v.name,position:v.position,character:null,async startCharacter(){entryCalls.push(this.name);this.character={}}}));
const entryApp={player:{position:new Vector3(55,0,-55)},game:{vendors:entryVendors,stand:{ready:Promise.resolve(),group:{getObjectByName:()=>({})}},chandlery:{ready:Promise.resolve(),group:{getObjectByName:()=>({})}}},debris:{scanned:{promise:shore.promise,ready:false}}};
const selection=Object.assign(Object.create(EntryPreparation.prototype),{app:entryApp,vendors:entryVendors,events:[],game:{update(dt){assert.equal(dt,0);entryCalls.push('update')}},materials:{async early(position){assert.equal(position,entryApp.player.position);entryCalls.push('early-materials')},async entry(position){assert.equal(position,entryApp.player.position);entryCalls.push('materials')}}});
const selected=selection.entry();await Promise.resolve();
assert.deepEqual(entryCalls,['Joe','early-materials'],'existing materials overlap nearby downloads, but physical scenery still gates entry');
entryApp.debris.scanned.ready=true;shore.resolve();await selected;
assert.deepEqual(entryCalls,['Joe','early-materials','update','materials']);
entryApp.game.stand.group.getObjectByName=()=>null;
await assert.rejects(selection.entry(),/Nearby shore assets did not finish/);
checks.push('entry waits for collision-bearing scenery and rejects incomplete full-detail stalls');

// Real movement guard with a minimal panel fixture: pending/loading/failed all
// block inward steps, but a player already inside the radius can always retreat.
const buttons=Object.fromEntries(['#region-continue','#region-retry','#region-status'].map(id=>[id,{}]));
let panels=0,closes=0;
const game={owner:'play',root:{querySelector:id=>buttons[id]},panel(html,owner){panels++;this.owner=owner},closePanel(){closes++;this.owner='play'}};
const guarded={name:'pending',position:new Vector3(),characterState:'waiting'};
const entry=Object.assign(Object.create(EntryPreparation.prototype),{vendors:[guarded],game,materials:{error:null},waitingFor:null,retry(){}});
for(const state of ['waiting','loading','failed']){
 guarded.characterState=state;game.owner='play';
 const old=new Vector3(12.1,4,0),next=new Vector3(11.9,4,0);
 assert.equal(entry.guardMovement(old,next),true);assert.deepEqual(next,old);
 assert.equal(game.owner,'region');assert.equal(buttons['#region-continue'].disabled,true);
 assert.equal(buttons['#region-retry'].hidden,state!=='failed');
 const before=panels,retreat=new Vector3(11,4,0);
 assert.equal(entry.guardMovement(new Vector3(10,4,0),retreat),false);
 assert.equal(retreat.x,11);assert.equal(panels,before);
 assert.equal(approachingPendingCharacter([guarded],new Vector3(10,0,0),new Vector3(10,4,0)),undefined);
}
guarded.characterState='ready';entry.refreshWait();
assert.equal(buttons['#region-continue'].disabled,false);
buttons['#region-continue'].onclick();assert.equal(closes,1);assert.equal(game.owner,'play');
assert.equal(entry.guardMovement(new Vector3(12.1,0,0),new Vector3(11.9,0,0)),false);
checks.push('real approach guard blocks inward steps and permits retreat; ready resumes');

// Real ScenePreparation selection and pass scheduling with a compile recorder.
// GPU compilation is intentionally stubbed: browser validation remains required.
const scene=new Group(),hiddenParent=new Group();hiddenParent.visible=false;scene.add(hiddenParent);
const objects=[];
function mesh(name,x,parent=scene){
 const geometry=new BoxGeometry(2,2,2);geometry.computeBoundingSphere();
 const material={name,visible:true,roughness:.62,map:{width:2048,height:2048},transparent:false};
 const o=new Mesh(geometry,material);o.name=name;o.position.x=x;parent.add(o);objects.push(o);return o;
}
const visibleFar=mesh('visible-far',0);visibleFar.position.z=-500;
const visibleBehind=mesh('visible-behind',0);visibleBehind.position.z=500;
const hiddenNear=mesh('hidden-near',20,hiddenParent);
const hiddenFar=mesh('hidden-far',500,hiddenParent);
const globalBatch=mesh('global-batch',500,hiddenParent);globalBatch.isInstancedMesh=true;
const uncullable=mesh('uncullable',500,hiddenParent);uncullable.frustumCulled=false;
const unknownBounds=mesh('unknown-bounds',500,hiddenParent);unknownBounds.geometry.boundingSphere=null;
const procedural=mesh('procedural-world',500,hiddenParent);delete procedural.geometry.attributes.position;
const guidanceParent=new Group();guidanceParent.name='moonlight-walk-guidance';guidanceParent.visible=false;scene.add(guidanceParent);
const guidance=mesh('guidance',500,guidanceParent);
const transformed=mesh('scaled-local-center',90,hiddenParent);
transformed.geometry.boundingSphere.center.x=-10;transformed.scale.set(3,2,2);
const far2=mesh('hidden-far-2',700,hiddenParent);
scene.updateMatrixWorld();
assert.equal(visibleInHierarchy(hiddenNear),false);assert.equal(visibleInHierarchy(visibleFar),true);
assert.equal(materialNearEntry(hiddenNear,new Vector3()),true);
assert.equal(materialNearEntry(hiddenFar,new Vector3()),false);
assert.equal(materialNearEntry(transformed,new Vector3()),true,'world-space local sphere center and nonuniform scale are respected');
const snapshot=()=>objects.map(o=>({name:o.name,visible:o.visible,parentVisible:o.parent.visible,layers:o.layers.mask,culled:o.frustumCulled,material:o.material,geometry:o.geometry,texture:o.material.map,roughness:o.material.roughness,drawRange:{...o.geometry.drawRange}}));
const before=snapshot(),passes=[],batches=[];
const geometryObjects=new Set();let geometryDrains=0;
let current=null;
const mr={
 geometries:new WeakMap(),get preparation(){return current},
 beginPreparation(options){assert.equal(current,null);current={...options,handles:new Set(),objects:new Set()};batches.push(current);return current},
 prepare(source,pass){assert(current);passes.push({batch:current,source,pass,hull:app.waterMaterial.hullOverride});source.updateMatrixWorld();source.traverse(o=>{if(o.isMesh&&(!current.filter||current.filter(o)))current.objects.add(o)})},
 endPreparation(batch){assert.equal(current,batch);current=null},
 // This recorder checks integration selection/scope only. Exact layout and
 // upload bytes use the real MeshRenderer in geometry-preparation.mjs.
 _cachedLayout(object,geometry){assert.equal(current,null);geometryObjects.add(object);return{buffers:Object.values(geometry.attributes).map(attr=>({attr}))}},
 _cache(geometry){let cache=this.geometries.get(geometry);if(!cache){cache={buffers:new Map(),index:null};this.geometries.set(geometry,cache)}return cache},
 _attributeBuffer(geometry,attr){assert.equal(current,null);this._cache(geometry).buffers.set(attr.isInterleavedBufferAttribute?attr.data:attr,{})},
 _indexBuffer(geometry){assert.equal(current,null);this._cache(geometry).index={}}
};
const app={scene,engine:{meshRenderer:mr,renderScale:1.5},post:{_built:true},camera:new PerspectiveCamera(60,1,.1,1000),shadows:{cascades:[{camera:{name:'shadow-camera'}}],layerMask:1},waterMaterial:{hullOverride:null},refraction:{target:{formats:['rgba16float']},_defines:{REFRACTION:1},_filter:()=>true},sceneRenderer:{hullMaskScene:new Group(),hullMaskRT:{formats:['r8unorm']}}};
const originalReady=GPU.pipelinesReady,originalQueue=GPU.queue;
try{
 GPU.pipelinesReady=async()=>({total:0,ready:0,failed:0,errors:[]});
 GPU.queue={async onSubmittedWorkDone(){assert.equal(current,null);geometryDrains++}};
 const materialPreparation=new ScenePreparation(app);
 await materialPreparation.entry(new Vector3());
 const firstBatch=batches[0];
 for(const o of [visibleFar,hiddenNear,globalBatch,procedural,guidance,transformed])assert(firstBatch.filter(o),`${o.name} must prepare for entry`);
 for(const o of [hiddenFar,far2,visibleBehind,uncullable,unknownBounds])assert(!firstBatch.filter(o),`${o.name} can wait`);
 assert.deepEqual(geometryObjects,new Set([visibleFar,hiddenNear,globalBatch,procedural,guidance,transformed]),'Only required entry geometry is staged');
 assert(materialPreparation.geometry.buffers>0);assert.equal(materialPreparation.geometry.drains,geometryDrains);assert(geometryDrains>0);
 assert.deepEqual(new Set(materialPreparation.remaining),new Set([hiddenFar,far2,visibleBehind,uncullable,unknownBounds]));
 assert.equal(passes[0].pass.camera,app.shadows.cascades[0].camera);
 assert.deepEqual(passes.filter(p=>p.pass.late).map(p=>p.hull),[0,1]);
 assert.equal(passes.find(p=>p.pass.defines)?.pass.filter,app.refraction._filter);
 assert.equal(app.waterMaterial.hullOverride,null);assert.equal(current,null);
 while(!materialPreparation.finished)await materialPreparation.step();
 assert.equal(materialPreparation.finished,true);assert.equal(materialPreparation.remaining.length,0);
 assert.deepEqual(snapshot(),before);assert.equal(app.engine.renderScale,1.5);

 // Failed background batches leave the same objects queued for a later retry.
 const recover=new ScenePreparation(app);recover.remaining=[hiddenFar];
 const realPrepare=recover.prepare.bind(recover);let attempts=0;
 recover.prepare=async objects=>{if(++attempts===1)throw Error('controlled prepare failure');return realPrepare(objects)};
 const originalError=console.error;console.error=()=>{};
 try{await recover.step()}finally{console.error=originalError}
 assert.match(recover.error.message,/controlled prepare failure/);assert.deepEqual(recover.remaining,[hiddenFar]);assert.equal(recover.pending,false);
 recover.error=null;await recover.step();assert.equal(attempts,2);assert.deepEqual(recover.remaining,[]);

 const staging=new ScenePreparation(app),vendorGroup=new Group(),characterGroup=new Group();scene.add(vendorGroup);
 const character={group:characterGroup,meshes:Array.from({length:9},()=>({}))};
 const stagedSizes=[];
 staging.prepare=async items=>{assert.equal(characterGroup.visible,false);assert.equal(characterGroup.parent,vendorGroup);stagedSizes.push(items.length)};
 await staging.character({group:vendorGroup},character);
 assert.deepEqual(stagedSizes,[4,4,1]);assert.equal(characterGroup.visible,true);assert.equal(characterGroup.parent,null);
 staging.prepare=async()=>{throw Error('controlled character material failure')};
 await assert.rejects(staging.character({group:vendorGroup},character),/controlled character material failure/);
 assert.equal(characterGroup.parent,null);assert.equal(characterGroup.visible,false);
}finally{GPU.pipelinesReady=originalReady;GPU.queue=originalQueue}
checks.push('material entry preserves visible far scenery and nearby hidden variants without quality/visibility edits');
checks.push('compile scheduling keeps shadow, two hull variants and refraction; failed background work stays queued');
checks.push('character staging stays hidden through every batch and detaches on success/failure');
checks.push('initial geometry staging selects required entry objects and drains only after pipeline scopes close');

console.log(JSON.stringify({status:'PASS',checks,method:'Real Vendor construction/start and EntryPreparation guard; real material policy/ScenePreparation with isolated loader and GPU recorder; no browser or real GPU timing claimed'}));
