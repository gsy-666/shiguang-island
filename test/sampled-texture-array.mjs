import './headless.mjs';
import assert from 'node:assert/strict';
import {GPU} from '../src/engine/gpu/GPU.js';
import {Texture,RenderTarget} from '../src/engine/gpu/Texture.js';
import {composeShader,createShaderModule} from '../src/engine/gpu/Shader.js';
import {readTexture} from '../src/engine/gpu/Readback.js';
import '../src/engine/render/Frame.js';
await GPU.init({headless:true,requiredLimits:{maxSampledTexturesPerShaderStage:32}});
assert(GPU.limits.maxSampledTexturesPerShaderStage>=24);
const createBindGroup=GPU.device.createBindGroup.bind(GPU.device);let copyGroups=0;
GPU.device.createBindGroup=desc=>{if(desc.label?.startsWith('packed field source '))copyGroups++;return createBindGroup(desc)};
const nativeLimits=GPU.limits;
const textures=Array.from({length:24},(_,i)=>{const width=3+i%3,height=2+i%4,data=new Uint16Array(width*height*4);for(let p=0;p<width*height;p++)data.set([0x3000+(p%8)*0x100,0x3400+(i%8)*0x100,0x3800,0x3c00],p*4);return new Texture({label:'field'+i,width,height,format:'rgba16float',data,usage:['sample','copyDst']})});
const bindings=Object.fromEntries(textures.map((t,i)=>['field'+i,{texture:()=>textures[i]}]));
const main=`struct Out{@builtin(position) p:vec4f,@location(0) uv:vec2f};
@vertex fn vs(@builtin(vertex_index) i:u32)->Out{let p=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));var o:Out;o.p=vec4f(p[i],0,1);o.uv=p[i]*0.5+0.5;return o;}
@fragment fn fs(in:Out)->@location(0) vec4f {var value=vec4f(0.0);${textures.map((t,i)=>`value+=textureSampleLevel(field${i},${i%2?'smpLinearRepeat':'smpLinearClamp'},in.uv*4.0-vec2f(1.5),0.0)/24.0;value+=textureLoad(field${i},vec2i(in.p.xy)%vec2i(textureDimensions(field${i})),0)/48.0;`).join('\n')}return value;}`;
function build(packed){GPU.limits=packed?{...nativeLimits,maxSampledTexturesPerShaderStage:16}:nativeLimits;const c=composeShader({bindings,code:main,packFields:packed,label:'array comparison '+packed});const module=createShaderModule(c.code,'array comparison '+packed),pipeline=GPU.device.createRenderPipeline({layout:GPU.device.createPipelineLayout({bindGroupLayouts:[c.group0.layout,c.bindings.layout]}),vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format:'rgba16float'}]}});return {c,pipeline}}
GPU.device.pushErrorScope('validation');const original=build(false),packed=build(true);
assert(packed.c.bindings.prepareResources);
assert.equal(packed.c.bindings.described.filter(d=>d.layout.texture&&d.layout.visibility&GPUShaderStage.FRAGMENT).length,16);
async function render(p){const rt=new RenderTarget(31,29,{colors:['rgba16float']});p.c.bindings.prepareResources?.();const rp=GPU.getEncoder().beginRenderPass({colorAttachments:[{view:rt.texture.view(),loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]}]});rp.setPipeline(p.pipeline);rp.setBindGroup(0,p.c.group0.getBindGroup());rp.setBindGroup(1,p.c.bindings.getBindGroup());rp.draw(3);rp.end();GPU.submit();return new Uint16Array((await readTexture(rt.texture)).data)}
const before=await render(original),after=await render(packed);assert.deepEqual(after,before,'clamp/repeat boundaries and loads retain all rendered half-float pixels');
assert.equal(copyGroups,9,'Nine packed source layers create nine copy bindings');
for(let i=0;i<9;i++)assert.deepEqual(await render(packed),before,'Repeated copies retain exact output');
assert.equal(copyGroups,9,'Ninety copy draws reuse the nine live source bindings');
textures[0].upload(new Uint16Array(textures[0].width*textures[0].height*4).fill(0x3400));
const changed=await render(original);
assert.notDeepEqual(changed,before,'The source update changes the rendered pixels');
assert.deepEqual(await render(packed),changed,'Reusing a view copies its latest pixels, never a previous frame');
assert.equal(copyGroups,9,'Changing pixels within a live view does not recreate its binding');
// Updating a field and changing its dimensions must be observed on the next
// pass, while previously queued work keeps its original resources.
textures[0]=new Texture({label:'replacement',width:8,height:3,format:'rgba16float',data:new Uint16Array(8*3*4).fill(0x3800),usage:['sample','copyDst']});
assert.deepEqual(await render(packed),await render(original),'replacement/resizing preserves exact pixels');
assert.equal(copyGroups,10,'Replacing a packed source creates only its new view binding');
assert.equal(await GPU.device.popErrorScope(),null);
console.log('PASS: 24 live fields to 16 bindings; exact half-float pixels, repeat/clamp edges, direct loads, non-square dimensions, source replacement and resize');
GPU.device.destroy();process.exit(0);
