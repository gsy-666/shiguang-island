import assert from 'node:assert/strict';
import {minimumWorldY,RefractionPass} from '../src/ocean/RefractionPass.js';
import {MeshRenderer} from '../src/engine/render/MeshRenderer.js';
import {GPU} from '../src/engine/gpu/GPU.js';
import {Box3,Matrix4,Vector3,Quaternion,Euler} from '../src/engine/math/index.js';
import {BufferGeometry} from '../src/engine/geometry/BufferGeometry.js';
import {BufferAttribute} from '../src/engine/geometry/BufferAttribute.js';
import {Mesh,InstancedMesh} from '../src/engine/scene/Mesh.js';
import {Scene} from '../src/engine/scene/Scene.js';
import {PerspectiveCamera} from '../src/engine/scene/Camera.js';

// CPU-only reference checks: no native GPU, browser, shader compilation or files
// are created. Box3's original eight-corner transform remains the independent
// numerical reference, including its signed zero and non-finite behavior.
const checks=[];let boundsCases=0;
function check(name,run){run();checks.push(name);console.log('PASS '+name)}
const oldMinimum=(box,matrix)=>box.clone().applyMatrix4(matrix).min.y;
function sameMinimum(box,matrix){
 const bounds=[...box.min,...box.max],elements=matrix.elements.slice(),expected=oldMinimum(box,matrix),actual=minimumWorldY(box,matrix);
 assert.equal(actual,expected);assert.deepEqual([...box.min,...box.max],bounds);assert.deepEqual(matrix.elements,elements);
 for(const clip of[-Infinity,-1,0,.4,1,Infinity,expected])assert.equal(actual<clip,expected<clip);
 boundsCases++;
}
let seed=39241;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const centeredBox=(x,y,z,r)=>new Box3(new Vector3(x-r,y-r*.7,z-r*1.3),new Vector3(x+r,y+r*.7,z+r*1.3));
check('Affine minimum matches legacy corners exactly for rotation, mirror, scale, shear and cancellation',()=>{
 for(let i=0;i<1800;i++){
  const magnitude=10**(Math.floor(random()*18)-9),box=centeredBox((random()-.5)*magnitude,(random()-.5)*magnitude,(random()-.5)*magnitude,magnitude*.4);
  const matrix=new Matrix4().compose(new Vector3((random()-.5)*100,(random()-.5)*100,(random()-.5)*100),new Quaternion().setFromEuler(new Euler(random()*6,random()*6,random()*6)),new Vector3((random()-.5)*8,(random()-.5)*8,(random()-.5)*8));
  if(i%2===0){matrix.elements[4]+=(random()-.5)*3;matrix.elements[9]+=(random()-.5)*3;matrix.elements[2]+=(random()-.5)*3;}
  sameMinimum(box,matrix);
 }
 for(const sign of[-1,1]){
  const matrix=new Matrix4().set(1,0,0,0,sign*1e15,-sign*1e15,.125,-.4,0,0,1,0,0,0,0,1);
  sameMinimum(new Box3(new Vector3(.9999999999999998,1,-1),new Vector3(1,1.0000000000000002,1)),matrix);
 }
});
check('Empty, signed-zero, non-affine, non-finite and overflow cases preserve the original behavior',()=>{
 const ordinary=centeredBox(2,-3,4,1),identity=new Matrix4();
 for(const box of[new Box3(),new Box3(new Vector3(3,4,5),new Vector3(2,8,9)),new Box3(new Vector3(-1,-0,-1),new Vector3(1,0,1)),new Box3(new Vector3(-Infinity,1,-1),new Vector3(Infinity,2,1)),new Box3(new Vector3(NaN,1,-1),new Vector3(1,2,1))])sameMinimum(box,identity);
 for(const axis of[3,7,11,15]){const m=identity.clone();m.elements[axis]=axis===15?2:.15;sameMinimum(ordinary,m);}
 const zero=identity.clone();zero.elements[1]=-0;zero.elements[5]=-0;zero.elements[9]=-0;zero.elements[13]=-0;sameMinimum(ordinary,zero);
 for(const value of[Infinity,-Infinity,NaN]){const m=identity.clone();m.elements[5]=value;sameMinimum(ordinary,m);}
 const extreme=new Matrix4().set(1,0,0,0,1e200,-1e200,1e200,0,0,0,1,0,0,0,0,1);
 sameMinimum(centeredBox(1e200,1e200,1e200,1e199),extreme);
 const projective=identity.clone();projective.elements[3]=1;projective.elements[15]=-2;sameMinimum(ordinary,projective);
});
check('Ordinary affine checks avoid all eight-corner transformations',()=>{
 const original=Box3.prototype.applyMatrix4;let transforms=0;
 Box3.prototype.applyMatrix4=function(...args){transforms++;return original.apply(this,args)};
 try{const box=centeredBox(0,3,0,1),matrix=new Matrix4();for(let i=0;i<600;i++)assert.equal(minimumWorldY(box,matrix),2.3);assert.equal(transforms,0);oldMinimum(box,matrix);assert.equal(transforms,1)}finally{Box3.prototype.applyMatrix4=original}
});
check('Refraction filtering retains range bounds, instance updates and current world transforms',()=>{
 const pass=new RefractionPass({camera:new PerspectiveCamera(),meshRenderer:{},scene:{},sceneRenderer:{}}),geometry=new BufferGeometry();
 geometry.setAttribute('position',new BufferAttribute(new Float32Array([-1,-2,-1,1,-2,1,0,2,0]),3));geometry.setIndex([0,1,2]);geometry.setDrawRange(0,3);
 const mesh=new Mesh(geometry,{underwaterLighting:'full'});pass._clipY=.4;
 const compare=()=>assert.equal(pass._filter(mesh),oldMinimum(pass._localBox(mesh),mesh.matrixWorld)<pass._clipY);
 compare();mesh.matrixWorld.makeTranslation(0,8,0);compare();geometry.setDrawRange(2,1);compare();mesh.matrixWorld.makeScale(1,-2,1);compare();
 const instances=new InstancedMesh(geometry,{underwaterLighting:'full'},2);instances.setMatrixAt(0,new Matrix4().makeTranslation(0,5,0));instances.setMatrixAt(1,new Matrix4().makeTranslation(0,-2,0));
 const compareInstances=()=>{instances.computeBoundingBox();const expected=instances.count?oldMinimum(instances.boundingBox,instances.matrixWorld):Infinity;assert.equal(pass._instancedMinY(instances),expected);assert.equal(pass._filter(instances),expected<pass._clipY)};
 compareInstances();instances.matrixWorld.makeTranslation(0,10,0);compareInstances();instances.setMatrixAt(1,new Matrix4().makeTranslation(0,-20,0));instances.instanceMatrix.needsUpdate=true;compareInstances();instances.count=0;compareInstances();
 mesh.material.underwaterLighting='none';assert.equal(pass._filter(mesh),false);mesh.material={isWaterMaterial:true};assert.equal(pass._filter(mesh),false);
});

// Frozen pre-change draw loop. Its trace is the reference for effective GPU
// state at every emitted draw; empty draws previously changed encoder state
// without submitting geometry, so their redundant setup may now disappear.
let legacyToken=0;
function legacyDrawItems(rp,items,pass){
 let lastPipeline=null,lastGroup=null;const token=++legacyToken;
 for(const it of items){
  const {object:o,geometry:geo,material}=it;if(!geo.attributes.position&&!geo.vertexCount&&!geo.indirect)continue;
  let vl,p;
  if(this.precompiling){
   if(!this._preparationIncludes(o,pass))continue;if(this.preparation?.includeHidden===false&&material.visible===false)continue;
   if(this.preparation){this.preparation.objects.add(o);this.preparation.passes.add(pass.passKey||pass.kind)}
   try{vl=this._cachedLayout(o,geo,material);p=this._pipeline(material,vl,pass)}catch(e){this._preparationError(e,o,material,pass);continue}
   continue;
  }
  vl=this._cachedLayout(o,geo,material);p=this._pipeline(material,vl,pass);
  const pipeline=p.handle.pipeline||(this.syncPipelines?GPU.ready(p.handle):null);if(!pipeline)continue;
  if(p!==lastPipeline){rp.setPipeline(pipeline);lastPipeline=p}
  const group=p.bindings.getBindGroup(token);if(group!==lastGroup){rp.setBindGroup(1,group);lastGroup=group}
  rp.setBindGroup(2,this.drawBindGroup,[this._slot(o)*256]);
  for(let i=0;i<vl.buffers.length;i++)rp.setVertexBuffer(i,this._attributeBuffer(geo,vl.buffers[i].attr));
  const instances=o.isInstancedMesh?o.count:geo.instanceCount??1;if(instances===0)continue;
  const index=this._indexBuffer(geo);
  if(geo.indirect){const ib=geo.indirect.buffer.getGPU?geo.indirect.buffer.getGPU():geo.indirect.buffer;const offs=geo.indirect.offsets||[geo.indirect.offset||0];if(index)rp.setIndexBuffer(index.buffer,index.format);for(const off of offs){if(index)rp.drawIndexedIndirect(ib,off);else rp.drawIndirect(ib,off);this.stats.draws++}continue}
  if(index){const count=Math.min(it.count,geo.index.count-it.start);if(count<=0)continue;rp.setIndexBuffer(index.buffer,index.format);rp.drawIndexed(count,instances===Infinity?1:instances,it.start,0,0);this.stats.triangles+=count/3*instances}
  else{const total=geo.attributes.position?geo.attributes.position.count:geo.vertexCount;const count=Math.min(it.count,total-it.start);if(count<=0)continue;rp.draw(count,instances,it.start,0);this.stats.triangles+=count/3*instances}
  this.stats.draws++;
 }
}
function item(id,options={}){
 const material={id:options.materialId??id,visible:true},position={count:options.vertices??12,buffer:'vertices-'+id};
 const geometry={attributes:options.procedural?{}:{position},vertexCount:options.procedural?12:undefined,instanceCount:options.instances??1};
 if(options.indexed)geometry.index={count:options.indices??9,buffer:'indices-'+id,format:options.format||'uint16'};
 if(options.indirect)geometry.indirect={buffer:options.storage?{getGPU:()=> 'indirect-'+id}:'indirect-'+id,...(options.offsets?{offsets:options.offsets}:{offset:options.offset??0})};
 const object={id,slot:id,isInstancedMesh:!!options.instanced,count:Object.hasOwn(options,'objectCount')?options.objectCount:2};
 return{object,geometry,material,start:options.start??0,count:Object.hasOwn(options,'count')?options.count:Infinity};
}
function traceFixture(method=MeshRenderer.prototype.drawItems){
 const renderer=new MeshRenderer(),work={layout:0,pipeline:0,bindings:0,slot:0,vertex:0,index:0},commands=[],draws=[],pipelines=new Map();
 renderer.syncPipelines=false;renderer.drawBindGroup='draw-uniforms';
 renderer._cachedLayout=(o,g,m)=>{work.layout++;return{buffers:g.testBuffers||(g.attributes.position?[{attr:g.attributes.position}]:[])}};
 renderer._pipeline=(m,vl)=>{work.pipeline++;let p=pipelines.get(m.id);if(!p){p={handle:{pipeline:{id:m.id,slots:vl.buffers.length}},bindings:{getBindGroup(){work.bindings++;return'material-'+m.id}}};pipelines.set(m.id,p)}return renderer._trackPreparedPipeline(p)};
 renderer._slot=o=>{work.slot++;return o.slot??o.id};renderer._attributeBuffer=(g,a)=>{work.vertex++;return a.buffer||'vertices'};renderer._indexBuffer=g=>{work.index++;return g.index||null};
 function encoder(){const state={pipeline:null,groups:{},vertices:[],index:null};const rp={
  setPipeline(p){commands.push(['pipeline',p.id]);state.pipeline=p},setBindGroup(slot,g,offsets){commands.push(['group',slot,g,offsets]);state.groups[slot]=[g,offsets]},
  setVertexBuffer(slot,b,offset=0,size){commands.push(['vertex',slot,b,offset,size]);state.vertices[slot]=[b,offset,size]},setIndexBuffer(b,f,offset=0,size){commands.push(['index',b,f,offset,size]);state.index=[b,f,offset,size]},
 };
 for(const op of['draw','drawIndexed','drawIndirect','drawIndexedIndirect'])rp[op]=(...args)=>{commands.push([op,...args]);draws.push({op,args,pipeline:state.pipeline.id,groups:structuredClone(state.groups),vertices:state.vertices.slice(0,state.pipeline.slots),index:op.includes('Indexed')?state.index:null})};
 return rp;}
 const rp=encoder();
 return{renderer,work,commands,draws,run(items,pass={kind:'main'},target=rp){method.call(renderer,target,items,pass);return this},rp,encoder};
}
function sameDraws(items){const old=traceFixture(legacyDrawItems).run(items),current=traceFixture().run(items);assert.deepEqual(current.draws,old.draws);assert.deepEqual(current.renderer.stats,old.renderer.stats);return{old,current}}
check('Direct, indexed, procedural and indirect live draws preserve commands, bounds and instance semantics',()=>{
 const items=[item(1),item(2,{indexed:true,start:3,count:99,instances:3}),item(3,{procedural:true,start:2,count:5}),item(4,{instanced:true,objectCount:4}),item(5,{indexed:true,instances:Infinity,format:'uint32'}),item(6,{instances:Infinity}),item(7,{indirect:true,offsets:[0,20],storage:true,count:0,start:100}),item(8,{indexed:true,indirect:true,offset:16,count:0}),item(9,{count:NaN}),item(10,{instances:-1})];
 const {old,current}=sameDraws(items);assert.deepEqual(current.commands,old.commands);assert.deepEqual(current.work,old.work);assert.equal(current.renderer.stats.draws,11);
});
check('Zero instances and empty direct ranges perform no runtime pipeline, upload, slot or binding work',()=>{
 const empty=[item(1,{instances:0}),item(2,{instanced:true,objectCount:-0}),item(3,{count:0}),item(4,{indexed:true,start:9,count:4}),item(5,{start:15}),item(6,{indexed:true,count:-2}),item(7,{indirect:true,instances:0}),item(8,{count:null})];
 const {old,current}=sameDraws(empty);assert.deepEqual(current.commands,[]);assert.deepEqual(current.work,{layout:0,pipeline:0,bindings:0,slot:0,vertex:0,index:0});assert(old.commands.length>0);assert.equal(old.work.layout,empty.length);
 const mixed=[item(20,{materialId:1}),empty[0],item(21,{materialId:1}),...empty.slice(1),item(22,{indexed:true,materialId:2}),item(23,{indirect:true,offsets:[]})];sameDraws(mixed);
});
check('Indirect draws ignore empty direct ranges, and unknown pipeline readiness still skips live draws',()=>{
 const items=[item(1,{indirect:true,count:-1,start:1000}),item(2,{indexed:true,indirect:true,count:0,start:1000}),item(3,{indirect:true,offsets:[]}),item(4)];
 const old=traceFixture(legacyDrawItems),current=traceFixture();
 for(const f of[old,current]){const pipeline=f.renderer._pipeline;f.renderer._pipeline=(m,vl,...args)=>{const p=pipeline(m,vl,...args);if(m.id===4)p.handle.pipeline=null;return p};f.run(items)}
 assert.deepEqual(current.draws,old.draws);assert.deepEqual(current.commands,old.commands);assert.equal(current.renderer.stats.draws,2);
});
check('Preparation still compiles empty meshes and honors batch filters and material visibility',()=>{
 const items=[item(1,{instances:0}),item(2,{indexed:true,count:0}),item(3,{indirect:true,instances:0}),item(4,{count:0})];items[3].material.visible=false;
 const runs=[];
 for(const method of[legacyDrawItems,MeshRenderer.prototype.drawItems]){
  const f=traceFixture(method),batch=f.renderer.beginPreparation({includeHidden:false,filter:o=>o.id!==3,strict:true});method.call(f.renderer,null,items,{kind:'depth'});f.renderer.endPreparation(batch);
  runs.push({work:f.work,objects:[...batch.objects].map(o=>o.id),passes:[...batch.passes],handles:batch.handles.size,commands:f.commands});
 }
 assert.deepEqual(runs[1],runs[0]);assert.deepEqual(runs[1].objects,[1,2]);assert.equal(runs[1].handles,2);assert.equal(runs[1].work.layout,2);assert.deepEqual(runs[1].commands,[]);
});
check('Collection hooks still run before empty rejection and can activate geometry in the same pass',()=>{
 const scene=new Scene(),geometry=new BufferGeometry();geometry.setAttribute('position',new BufferAttribute(new Float32Array(9),3));geometry.instanceCount=0;
 const mesh=new Mesh(geometry,{id:1,visible:true});mesh.frustumCulled=false;scene.add(mesh);let hooks=0;
 const f=traceFixture();mesh.onBeforeRender=()=>{hooks++;geometry.instanceCount=1;geometry.setDrawRange(0,3)};
 f.run(f.renderer.collect(scene,{cull:false}).opaque);assert.equal(hooks,1);assert.equal(f.draws.length,1);
 mesh.onBeforeRender=()=>{hooks++;geometry.instanceCount=0};const before={...f.work};f.run(f.renderer.collect(scene,{cull:false}).opaque);assert.equal(hooks,2);assert.equal(f.draws.length,1);assert.deepEqual(f.work,before);
 const prepared=traceFixture();mesh.onBeforeRender=()=>{hooks++};const batch=prepared.renderer.beginPreparation({strict:true});prepared.renderer.prepare(scene,{kind:'main',cull:false});prepared.renderer.endPreparation(batch);assert.equal(hooks,2);assert.equal(batch.handles.size,1);assert.equal(prepared.commands.length,0);
});
const commandCount=(f,kind)=>f.commands.filter(command=>command[0]===kind).length;
check('Shared bindings skip only encoder calls across direct, indexed, indirect and material changes',()=>{
 const vertex={count:12,buffer:'shared-vertices'},index={count:9,buffer:'shared-indices',format:'uint16'};
 const items=[item(1,{indexed:true}),item(2),item(3,{indexed:true,indirect:true}),item(4,{indexed:true}),item(5,{indirect:true}),item(6,{indexed:true,indirect:true,offsets:[]})];
 for(const it of items){it.geometry.attributes.position=vertex;if(it.geometry.index)it.geometry.index=index;}
 const {old,current}=sameDraws(items);assert.deepEqual(current.work,old.work);assert.equal(current.work.vertex,6);assert.equal(current.work.index,6);
 assert.equal(commandCount(old,'vertex'),6);assert.equal(commandCount(current,'vertex'),1);assert.equal(commandCount(old,'index'),4);assert.equal(commandCount(current,'index'),1);
});
check('Vertex slots, layout contraction, buffer replacements and index formats retain effective state',()=>{
 const a={buffer:'a'},b={buffer:'b'},layouts=[[a,b],[b,a],[a],[a,b],[a,b]],items=layouts.map((buffers,i)=>{const it=item(i+1,{indexed:true});it.geometry.testBuffers=buffers.map(attr=>({attr}));it.geometry.index.buffer='same-index-buffer';it.geometry.index.format=i<2?'uint16':'uint32';return it});
 const {old,current}=sameDraws(items);assert.deepEqual(current.work,old.work);assert.equal(commandCount(old,'vertex'),9);assert.equal(commandCount(current,'vertex'),6);assert.equal(commandCount(old,'index'),5);assert.equal(commandCount(current,'index'),2);
 // The index helper may reuse and mutate its result object: cache scalar
 // identities, not that mutable result object. Storage buffers can rotate too.
 function changing(method){const f=traceFixture(method),shared={buffer:'i1',format:'uint16'};let at=0;f.renderer._indexBuffer=()=>{f.work.index++;at++;shared.buffer=at<3?'i1':'i2';shared.format=at===1?'uint16':'uint32';return shared};f.renderer._attributeBuffer=()=>{f.work.vertex++;return at<2?'v1':'v2'};f.run([item(1,{indexed:true}),item(2,{indexed:true}),item(3,{indexed:true}),item(4,{indexed:true})]);return f}
 const previous=changing(legacyDrawItems),next=changing(MeshRenderer.prototype.drawItems);assert.deepEqual(next.draws,previous.draws);assert.deepEqual(next.work,previous.work);assert.equal(commandCount(next,'vertex'),2);assert.equal(commandCount(next,'index'),3);
});
check('Every drawItems call rebinds after between-list overrides and on a fresh render pass',()=>{
 const it=item(1,{indexed:true});
 function lists(method){const f=traceFixture(method);f.run([it,it]);f.rp.setVertexBuffer(0,it.geometry.attributes.position.buffer,8,16);f.rp.setIndexBuffer(it.geometry.index.buffer,'uint32',4,8);f.run([it,it]);f.run([it,it],{kind:'depth'},f.encoder());return f}
 const old=lists(legacyDrawItems),current=lists(MeshRenderer.prototype.drawItems);assert.deepEqual(current.draws,old.draws);assert.deepEqual(current.work,old.work);assert.equal(current.draws.length,6);assert.equal(commandCount(current,'vertex'),4);assert.equal(commandCount(current,'index'),4);
});
check('Production buffer helpers upload changed bytes and rebind grown buffers within one list',()=>{
 const saved={device:GPU.device,queue:GPU.queue,usage:globalThis.GPUBufferUsage};
 globalThis.GPUBufferUsage={VERTEX:32,INDEX:16,COPY_DST:8};
 function dynamic(method){
  const writes=[],allocated=[];
  GPU.device={createBuffer(descriptor){const buffer={id:allocated.length+1,bytes:new Uint8Array(descriptor.size),destroyed:false,destroy(){this.destroyed=true}};allocated.push(buffer);return buffer}};
  GPU.queue={writeBuffer(buffer,offset,data,dataOffset=0,size){const view=ArrayBuffer.isView(data),bytesPerElement=view?(data.BYTES_PER_ELEMENT||1):1;const source=new Uint8Array(view?data.buffer:data,(view?data.byteOffset:0)+dataOffset*bytesPerElement,size===undefined?data.byteLength-dataOffset*bytesPerElement:size*bytesPerElement);assert.equal(buffer.destroyed,false);buffer.bytes.set(source,offset);writes.push([buffer.id,offset,[...source]])}};
  const f=traceFixture(method),g=new BufferGeometry(),position=new BufferAttribute(new Float32Array([1,2,3,4,5,6,7,8,9]),3),index=new BufferAttribute(new Uint16Array([0,1,2]),1);g.setAttribute('position',position);g.setIndex(index);
  f.renderer._attributeBuffer=(geo,attr)=>{f.work.vertex++;return MeshRenderer.prototype._attributeBuffer.call(f.renderer,geo,attr)};f.renderer._indexBuffer=geo=>{f.work.index++;return MeshRenderer.prototype._indexBuffer.call(f.renderer,geo)};
  let at=0;const slot=f.renderer._slot;f.renderer._slot=o=>{at++;if(at===2){position.array[0]=101;position.addUpdateRange(0,1);position.needsUpdate=true;index.array[0]=2;index.needsUpdate=true}if(at===3){position.array=new Float32Array(18).fill(303);position.count=6;position.needsUpdate=true;index.array=new Uint32Array([2,1,0,3,4,5]);index.count=6;index.needsUpdate=true}return slot(o)};
  const record=f.rp.drawIndexed;f.rp.drawIndexed=(...args)=>{record(...args);const draw=f.draws.at(-1),snapshot=buffer=>({id:buffer.id,bytes:[...buffer.bytes]});draw.vertices=draw.vertices.map(([buffer,...rest])=>[snapshot(buffer),...rest]);draw.index=[snapshot(draw.index[0]),...draw.index.slice(1)]};
  const it=item(1,{indexed:true,count:3});it.geometry=g;f.run([it,it,it,it]);return{f,writes,allocated:allocated.map(b=>({id:b.id,bytes:[...b.bytes],destroyed:b.destroyed}))};
 }
 try{const old=dynamic(legacyDrawItems),current=dynamic(MeshRenderer.prototype.drawItems);assert.deepEqual(current.f.draws,old.f.draws);assert.deepEqual(current.f.work,old.f.work);assert.deepEqual(current.writes,old.writes);assert.deepEqual(current.allocated,old.allocated);assert.equal(current.writes.length,6);assert.equal(current.f.work.vertex,4);assert.equal(current.f.work.index,4);assert.equal(commandCount(current.f,'vertex'),2);assert.equal(commandCount(current.f,'index'),2);assert.equal(current.allocated.filter(b=>b.destroyed).length,2)}finally{GPU.device=saved.device;GPU.queue=saved.queue;if(saved.usage===undefined)delete globalThis.GPUBufferUsage;else globalThis.GPUBufferUsage=saved.usage}
});
console.log(JSON.stringify({status:'pass',checks:checks.length,boundsCases,affineCornerTransformsAvoided:600,scope:'exact legacy math and effective draw-state comparison with CPU-only encoder fixtures; no native GPU or browser timing'},null,2));
