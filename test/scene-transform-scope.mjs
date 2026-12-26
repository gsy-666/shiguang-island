import assert from 'node:assert/strict';
import {MeshRenderer} from '../src/engine/render/MeshRenderer.js';
import {Scene} from '../src/engine/scene/Scene.js';
import {Object3D} from '../src/engine/scene/Object3D.js';
import {Mesh} from '../src/engine/scene/Mesh.js';
import {PerspectiveCamera} from '../src/engine/scene/Camera.js';
import {BufferGeometry} from '../src/engine/geometry/BufferGeometry.js';
import {Sphere,Vector3} from '../src/engine/math/index.js';

function fixture(){
 const scene=new Scene(),parent=new Object3D(),camera=new PerspectiveCamera(60,1,.1,100);
 scene.add(parent);parent.position.set(1,0,-8);
 const make=(id,transparent=false)=>{const geo=new BufferGeometry();geo.boundingSphere=new Sphere(new Vector3(),.5);geo.setDrawRange(0,6);return new Mesh(geo,{id,visible:true,transparent})};
 const mesh=make(1),glass=make(2,true);glass.position.set(1,0,-1);parent.add(mesh,glass);mesh.castShadow=true;
 const original=scene.updateMatrixWorld;let updates=0,hooks=0;
 scene.updateMatrixWorld=function(...args){updates++;return original.apply(this,args)};
 mesh.onBeforeRender=()=>{hooks++};
 return {scene,parent,camera,mesh,glass,make,updates:()=>updates,hooks:()=>hooks};
}
const names=[],check=(name,fn)=>{fn();names.push(name)};
const items=lists=>({opaque:lists.opaque.map(i=>[i.object.id,i.start,i.count,i.z]),transparent:lists.transparent.map(i=>[i.object.id,i.start,i.count,i.z])});
const worldX=o=>o.matrixWorld.elements[12];

check('Each pass keeps its draw list, shadow filtering, sorting and hooks while sharing one hierarchy update',()=>{
 const f=fixture(),mr=new MeshRenderer(),passes=[{camera:f.camera},{camera:f.camera,kind:'depth'},{camera:f.camera,layerMask:1}];
 const expected=passes.map(p=>items(mr.collect(f.scene,p))),before=f.updates(),hooks=f.hooks();
 const result=mr.withSceneTransforms(f.scene,()=>passes.map(p=>items(mr.collect(f.scene,p))));
 assert.deepEqual(result,expected);assert.equal(f.updates()-before,1);assert.equal(f.hooks()-hooks,3);
 assert.equal(worldX(f.mesh),1);assert.equal(result[1].transparent.length,0);
});

check('Camera moves recalculate culling within the shared world pose',()=>{
 const f=fixture(),mr=new MeshRenderer();
 mr.withSceneTransforms(f.scene,()=>{
  assert.equal(mr.collect(f.scene,{camera:f.camera}).opaque.length,1);
  f.camera.position.x=100;assert.equal(mr.collect(f.scene,{camera:f.camera}).opaque.length,0);
  f.camera.position.x=0;assert.equal(mr.collect(f.scene,{camera:f.camera}).opaque.length,1);
 });assert.equal(f.updates(),1);
});

check('Next scope updates moving parents and newly added children without relying on GPU frame advancement',()=>{
 const f=fixture(),mr=new MeshRenderer();
 mr.withSceneTransforms(f.scene,()=>mr.collect(f.scene,{camera:f.camera}));
 f.parent.position.x=2;f.mesh.position.x=-1;const added=f.make(3);added.position.x=-2;f.parent.add(added);f.parent.remove(f.glass);
 mr.withSceneTransforms(f.scene,()=>{const list=mr.collect(f.scene,{camera:f.camera});assert.equal(list.opaque.length,2);assert.equal(list.transparent.length,0);assert.equal(worldX(f.mesh),1);assert.equal(worldX(added),0)});
 assert.equal(f.updates(),2);
});

check('Unscoped collection always refreshes changed transforms',()=>{
 const f=fixture(),mr=new MeshRenderer();mr.collect(f.scene,{camera:f.camera});f.parent.position.x=100;
 assert.equal(mr.collect(f.scene,{camera:f.camera}).opaque.length,0);assert.equal(worldX(f.mesh),100);assert.equal(f.updates(),2);
});

check('Different scenes and nested scopes update independently and restore their enclosing scope',()=>{
 const f=fixture(),other=fixture(),mr=new MeshRenderer();
 mr.withSceneTransforms(f.scene,()=>{
  mr.collect(other.scene,{camera:other.camera});other.parent.position.x=3;
  mr.withSceneTransforms(other.scene,()=>{mr.collect(other.scene,{camera:other.camera});mr.collect(other.scene,{camera:other.camera});assert.equal(worldX(other.mesh),3)});
  mr.collect(f.scene,{camera:f.camera});
 });assert.equal(f.updates(),1);assert.equal(other.updates(),2);assert.equal(mr._transformScene,undefined);
});

check('Exceptions unwind nested scopes and subsequent direct collection sees the current pose',()=>{
 const f=fixture(),other=fixture(),mr=new MeshRenderer();
 assert.throws(()=>mr.withSceneTransforms(f.scene,()=>{
  assert.throws(()=>mr.withSceneTransforms(other.scene,()=>{throw Error('nested failure')}),/nested failure/);
  mr.collect(f.scene,{camera:f.camera});assert.equal(f.updates(),1);throw Error('outer failure');
 }),/outer failure/);
 f.parent.position.x=4;mr.collect(f.scene,{camera:f.camera});assert.equal(worldX(f.mesh),4);assert.equal(f.updates(),2);assert.equal(mr._transformScene,undefined);
});

check('Explicit preparation and legacy precompile bypass the scope and refresh staged model transforms',()=>{
 const f=fixture(),mr=new MeshRenderer();
 mr.withSceneTransforms(f.scene,()=>{
  const batch=mr.beginPreparation({includeHidden:true});f.parent.position.x=12;mr.collect(f.scene,{camera:f.camera});assert.equal(worldX(f.mesh),12);
  f.parent.position.x=14;mr.collect(f.scene,{camera:f.camera});assert.equal(worldX(f.mesh),14);mr.endPreparation(batch);
  mr.precompiling=true;f.parent.position.x=16;mr.collect(f.scene,{camera:f.camera});assert.equal(worldX(f.mesh),16);mr.precompiling=false;
 });assert.equal(f.updates(),4);
});

check('Per-pass hooks and visibility/layer/filter changes are not cached with the transforms',()=>{
 const f=fixture(),mr=new MeshRenderer();f.mesh.onBeforeRender=(_r,_s,camera)=>f.mesh.geometry.setDrawRange(camera.isShadowCamera?2:0,camera.isShadowCamera?3:6);
 mr.withSceneTransforms(f.scene,()=>{
  f.camera.isShadowCamera=true;assert.equal(mr.collect(f.scene,{camera:f.camera}).opaque[0].count,3);
  f.camera.isShadowCamera=false;assert.equal(mr.collect(f.scene,{camera:f.camera}).opaque[0].count,6);
  f.mesh.visible=false;assert.equal(mr.collect(f.scene,{camera:f.camera}).opaque.length,0);f.mesh.visible=true;
  f.mesh.layers.set(2);assert.equal(mr.collect(f.scene,{camera:f.camera,layerMask:1}).opaque.length,0);
  assert.equal(mr.collect(f.scene,{camera:f.camera,filter:o=>o===f.mesh}).transparent.length,0);
 });assert.equal(f.updates(),1);
});

console.log(JSON.stringify({status:'pass',checks:names.length,names,scope:'Real scene transforms and draw collection; no GPU timing or raster comparison'}));
