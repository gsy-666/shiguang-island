import assert from 'node:assert/strict';
import {GPU} from '../src/engine/gpu/GPU.js';
import {packSampledTextures} from '../src/engine/gpu/SampledTextureArray.js';

// Exercise cache lifetime and command ordering without requiring a particular
// adapter. The companion sampled-texture-array.mjs compares actual GPU pixels.
globalThis.GPUShaderStage={FRAGMENT:2};
globalThis.GPUTextureUsage={TEXTURE_BINDING:4,RENDER_ATTACHMENT:16};
const commands=[];
GPU.encoder={beginRenderPass(desc){
    commands.push(['begin',desc]);
    return Object.fromEntries(['setViewport','setScissorRect','setPipeline','setBindGroup','draw','end'].map(name=>[name,(...args)=>commands.push([name,...args])]));
}};
function device(name){
    const groups=[],layouts=[],pipelines=[];
    return {name,groups,layouts,pipelines,
        createTexture:desc=>({createView:view=>({device:name,texture:desc,view})}),
        createBindGroupLayout(desc){const layout={device:name,desc};layouts.push(layout);return layout},
        createShaderModule:desc=>desc,
        createPipelineLayout:desc=>desc,
        createRenderPipeline(desc){const pipeline={device:name,desc};pipelines.push(pipeline);return pipeline},
        createBindGroup(desc){const group={device:name,desc};groups.push(group);return group},
    };
}
let view={pixels:0};
const source={label:'live',width:3,height:2,dimension:'2d',depth:1,format:'rgba16float',mipLevelCount:1,sampleCount:1,usageList:['sample','storage'],view:()=>view};
const code='fn sample(uv:vec2f)->vec4f{return textureSampleLevel(a,smpLinearRepeat,uv,0.0)+textureSampleLevel(b,smpLinearClamp,uv,0.0);}';
const pack=(max=1,field=source)=>packSampledTextures({a:{texture:field},b:{texture:field}},code,()=>true,max);
const first=device('first');GPU.device=first;

assert.equal(pack(2),null,'Adapters with enough sampled texture slots do not enter the packing path');
assert.equal(pack(1,{...source,format:'rgba8unorm'}),null,'Unsupported fields retain the existing no-packing result');
assert.equal(first.groups.length,0);assert.equal(first.layouts.length,0);assert.equal(commands.length,0);

const packed=pack();assert(packed);
for(let frame=0;frame<100;frame++){GPU.frame++;view.pixels=frame;packed.prepare();}
assert.equal(first.groups.length,2,'100 repeated copies retain one binding per repeat/clamp layout and live view');
assert.equal(first.layouts.length,2);
assert.notEqual(first.groups[0].desc.layout,first.groups[1].desc.layout,'The same view is isolated between distinct layouts');
assert(first.groups.every(g=>g.desc.entries[0].resource===view&&g.desc.label==='packed field source live'));
assert.equal(commands.filter(c=>c[0]==='draw').length,200,'Every layer still copies on every prepare, including later frames');
for(let i=0;i<commands.length;i+=7){
    assert.deepEqual(commands.slice(i,i+7).map(c=>c[0]),['begin','setViewport','setScissorRect','setPipeline','setBindGroup','draw','end']);
    const [begin,viewport,scissor,pipeline,binding,draw]=commands.slice(i,i+7);
    assert.equal(begin[1].colorAttachments[0].loadOp,'clear');assert.equal(begin[1].colorAttachments[0].storeOp,'store');
    assert.deepEqual(viewport.slice(1),[0,0,5,4,0,1]);assert.deepEqual(scissor.slice(1),[0,0,5,4]);assert.deepEqual(draw,['draw',3]);
    assert.equal(binding[2].desc.layout,pipeline[1].desc.layout.bindGroupLayouts[0]);
}

view={pixels:100};packed.prepare();
assert.equal(first.groups.length,4,'Replacing the source view refreshes both layout bindings');
assert(first.groups.slice(2).every(g=>g.desc.entries[0].resource===view));
pack().prepare();
assert.equal(first.groups.length,4,'A different target can reuse bindings of the same live source');

const second=device('second');GPU.device=second;pack().prepare();
assert.equal(second.groups.length,2);assert.equal(second.layouts.length,2);assert.equal(second.pipelines.length,2);
assert(second.groups.every(g=>g.desc.layout.device==='second'),'A new device receives its own layouts and bindings');
GPU.device=first;pack().prepare();assert.equal(first.groups.length,4,'Returning to the original device uses its own cache');
console.log('PASS: 200 copy draws retained; bind group creation reduced from 200 to 2 in the repeated-copy fixture; live view replacement, layout/device isolation and unpacked paths verified.');
