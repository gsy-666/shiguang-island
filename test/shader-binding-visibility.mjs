// Actual Dawn pipeline/dispatch/render regression for 16-slot mobile adapters.
import './headless.mjs';
import assert from 'node:assert/strict';
import {GPU} from '../src/engine/gpu/GPU.js';
import {Texture,RenderTarget} from '../src/engine/gpu/Texture.js';
import {ShaderModule,reachableIdentifiers} from '../src/engine/gpu/Shader.js';
import {ComputeKernel} from '../src/engine/gpu/Compute.js';
import {FullscreenPass} from '../src/engine/render/FullscreenPass.js';
import {readTexture} from '../src/engine/gpu/Readback.js';
import '../src/engine/render/Frame.js';

await GPU.init({headless:true,requiredLimits:{maxSampledTexturesPerShaderStage:16}});
assert.equal(GPU.limits.maxSampledTexturesPerShaderStage,16);
const pixel=[64,128,192,255];
const live=new Texture({width:1,height:1,data:new Uint8Array(pixel),usage:['sample','copyDst']});
const extra={};for(let i=0;i<20;i++)extra['unused'+i]={texture:live};
const module=new ShaderModule({name:'many-helper-textures',bindings:{liveTex:{texture:live},...extra},code:`
// fn misleading() { would previously consume the real function below
/* outer { fn wrong() { /* nested } */ } */
fn leaf() -> vec4f { return textureLoad(liveTex,vec2i(0),0); }
fn sampleLive() -> vec4f { return leaf(); }
fn dormant() -> vec4f { return textureLoad(unused0,vec2i(0),0); }
`});
const used=reachableIdentifiers(module.code+'\n@compute @workgroup_size(1) fn bake(){ let value=sampleLive(); }','bake');
assert(used.has('liveTex'));assert(!used.has('unused0'));assert(!used.has('dormant'));

const out=new Texture({width:1,height:1,format:'rgba8unorm',usage:['storage','copySrc']});
GPU.device.pushErrorScope('validation');
const kernel=new ComputeKernel({label:'16-slot helper budget',modules:[module],bindings:{result:{storageTexture:out}},entryPoint:'bake',workgroupSize:[1,1,1],code:`
@compute @workgroup_size(WG_X,WG_Y,WG_Z) fn bake(){ textureStore(result,vec2i(0),sampleLive()); }
`});
await GPU.pipelinesReady();assert(kernel.handle.pipeline);
kernel.dispatch(1);GPU.submit();
assert.equal(await GPU.device.popErrorScope(),null);
assert.deepEqual([...new Uint8Array((await readTexture(out)).data)],pixel);

// The original all-visible layout really violates the same device's 16 slots.
GPU.device.pushErrorScope('validation');
GPU.device.createBindGroupLayout({entries:kernel.bindings.described.map((d,binding)=>({binding,...d.layout,visibility:GPUShaderStage.COMPUTE}))});
const baselineError=await GPU.device.popErrorScope();assert(baselineError);
assert.match(baselineError.message,/sampled textures|binding.*limit|texture.*limit/i);

GPU.device.pushErrorScope('validation');
const rt=new RenderTarget(4,4,{colors:['rgba8unorm']});
const render=new FullscreenPass({label:'16-slot fullscreen helper budget',modules:[module],colorFormats:['rgba8unorm'],code:'fn fragment(in:FSIn)->vec4f{return sampleLive();}'});
await GPU.pipelinesReady();assert(render.handle.pipeline);
render.render({colorViews:[rt.texture]});GPU.submit();
assert.equal(await GPU.device.popErrorScope(),null);
const rendered=new Uint8Array((await readTexture(rt.texture)).data);
for(let i=0;i<rendered.length;i+=4)assert.deepEqual([...rendered.slice(i,i+4)],pixel);

// Conditional resource use remains live when selected, and unused when removed.
for(const enabled of [false,true]){
 const branch=new ComputeKernel({label:'conditional helper '+enabled,modules:[module],defines:{EXTRA:enabled},bindings:{result:{storageTexture:out}},workgroupSize:[1,1,1],code:`
@compute @workgroup_size(WG_X,WG_Y,WG_Z) fn main(){
#if EXTRA
textureStore(result,vec2i(0),textureLoad(unused0,vec2i(0),0));
#else
textureStore(result,vec2i(0),sampleLive());
#endif
}`});
 GPU.device.pushErrorScope('validation');await GPU.pipelinesReady();assert(branch.handle.pipeline);
 branch.dispatch(1);GPU.submit();assert.equal(await GPU.device.popErrorScope(),null);
 assert.deepEqual([...new Uint8Array((await readTexture(out)).data)],pixel);
}
console.log('PASS: nested comments/transitive use, native 16-slot negative control, custom-entry compute pixels, fullscreen pixels and conditional resources');
GPU.device.destroy();process.exit(0);
