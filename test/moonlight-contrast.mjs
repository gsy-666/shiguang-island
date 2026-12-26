import './headless.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {GPU} from '../src/engine/gpu/GPU.js';
import {MeshRenderer} from '../src/engine/render/MeshRenderer.js';
import {Material} from '../src/engine/render/Material.js';
import {RenderTarget} from '../src/engine/gpu/Texture.js';
import {setFrameCamera} from '../src/engine/render/Frame.js';
import {SunShadows} from '../src/engine/render/Shadows.js';
import {readTexture} from '../src/engine/gpu/Readback.js';
import * as E from '../src/engine/index.js';
import {writePNG} from './headless.mjs';

// Import the production module unchanged apart from the browser-only CSS import.
const moduleUrl=new URL('../src/manor-v1/MoonlightGuide.js',import.meta.url);
const source=fs.readFileSync(moduleUrl,'utf8').replace("import './moonlight.css';",'').replace(/from '(.+?)'/g,(_,path)=>'from '+JSON.stringify(new URL(path,moduleUrl).href));
const {MoonlightGuide}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const element=()=>({hidden:false,attributes:{},setAttribute(name,value){this.attributes[name]=value},remove(){},append(){},prepend(){}});
globalThis.document={hidden:false,createElement:element};globalThis.matchMedia=()=>({matches:true});
const scene=new E.Scene(),camera=new E.PerspectiveCamera(50,2,.1,100);camera.position.set(0,0,5);camera.lookAt(0,0,0);
const game={owner:'play',night:{progress:0},journey:{},cruise:{},cinematic:{},walkbook:{currentKey:()=> 'arrival',ribbonPending:true},app:{scene,camera,player:{position:new E.Vector3(55,3,-55),groundAt:()=>3},colliders:{resolveCapsule(){}},engine:{domElement:{focus(){}}}},root:{querySelector:element,append(){}}};
const guide=new MoonlightGuide(game);guide.update();
assert.equal(guide.material.uniforms.daylight.value,1);assert.equal(guide.outlineMaterial.opacity,.94);
const dayColor=guide.moonMaterial.color.clone();game.night.progress=1;guide.update();
assert.equal(guide.material.uniforms.daylight.value,0);assert(guide.outlineMaterial.opacity<.5);
assert(guide.moonMaterial.color.r>dayColor.r&&guide.moonMaterial.color.b<dayColor.b);
game.night.progress=0;guide.update();
guide.rebuild({routePoints:[[0,3,0],[0,3,1.2]],offPath:0});
guide.moon.position.set(-.75,0,0);guide.moon.quaternion.identity();guide.moon.scale.setScalar(.9);
guide.trail.rotation.x=Math.PI/2;guide.trail.scale.setScalar(1.8);guide.trail.position.set(1.05,1.35,-5.4);guide.ring.visible=false;guide.group.visible=true;
assert.equal(guide.moonOutline.parent,guide.moon);assert.equal(guide.ringOutline.parent,guide.ring);
for(const material of [guide.material,guide.moonMaterial,guide.outlineMaterial]){assert.equal(material.depthTest,true);assert.equal(material.depthWrite,false)}
await GPU.init({headless:true});new SunShadows({size:32,splits:[10]});
const mr=new MeshRenderer();mr.syncPipelines=false;
const pass={kind:'color',camera,colorFormats:['rgba8unorm'],depthFormat:'depth32float',cull:false};
const batch=mr.beginPreparation({strict:true});mr.prepare(scene,pass);mr.endPreparation(batch);await GPU.pipelinesReady(batch.handles,{throwOnError:true});
const width=640,height=320,rt=new RenderTarget(width,height,{colors:['rgba8unorm'],depth:'depth32float'});
async function render(){GPU.device.pushErrorScope('validation');GPU.beginFrame();setFrameCamera(camera,width,height);mr.render(scene,{...pass,colorViews:[rt.texture.view()],clearColors:[[.73,.65,.48,1]],depthView:rt.depthTexture.view(),clearDepth:0});GPU.submit();assert.equal(await GPU.device.popErrorScope(),null);return new Uint8Array((await readTexture(rt.texture)).data)}
const pixels=await render();let navy=0,blue=0;
for(let i=0;i<pixels.length;i+=4){const[r,g,b]=pixels.subarray(i,i+3);if(r<50&&g<60&&b<75)navy++;if(b>r*1.35&&b>g*1.12&&b>120)blue++}
assert(navy>50&&blue>50,'Actual GPU output must contain both contrasting navy edges and blue cores against the sand backdrop');
if(process.argv[2])writePNG(process.argv[2],width,height,pixels);
const wall=new E.Mesh(new E.PlaneGeometry(8,4),new Material({name:'guide-depth-occluder',lit:false,color:new E.Color(.2,.25,.3)}));wall.position.z=.5;scene.add(wall);
const wallBatch=mr.beginPreparation({filter:o=>o===wall,strict:true});mr.prepare(scene,pass);mr.endPreparation(wallBatch);await GPU.pipelinesReady(wallBatch.handles,{throwOnError:true});
const covered=await render();guide.group.visible=false;const wallOnly=await render();assert.deepEqual(covered,wallOnly,'Moon and route outlines must remain hidden behind an opaque wall');
assert.equal(GPU.syncCompiles.length,0);assert.equal(GPU.pipelineErrors.length,0);guide.dispose();
console.log(JSON.stringify({status:'PASS',nativeGPU:true,navyPixels:navy,bluePixels:blue,nightSoftening:true,opaqueWallOcclusion:true,syncCompiles:0,method:'Production guide geometry/materials rendered against a flat sand-color fixture, plus day/night updates and real depth occlusion. Does not replace an in-world visual review.'},null,2));
GPU.device.destroy();process.exit(0);
