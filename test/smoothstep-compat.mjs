import './headless.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { normalizeDescendingSmoothstep as normalize } from '../src/engine/gpu/SmoothstepCompat.js';
import { GPU } from '../src/engine/gpu/GPU.js';
import { createShaderModule } from '../src/engine/gpu/Shader.js';
import { Texture } from '../src/engine/gpu/Texture.js';
import { readTexture } from '../src/engine/gpu/Readback.js';
import { ComputeKernel } from '../src/engine/gpu/Compute.js';
import { LeafAtlas } from '../src/world/vegetation/LeafTextures.js';
import '../src/engine/render/Frame.js';

const unchanged = [
 'smoothstep(0.0, 1.0, x)', 'smoothstep(a, b, x)', 'smoothstep(1., 1., x)',
 'smoothstep(vec3f(0.0), vec3f(1.0), p)', 'smoothstep(1.0h, .2h, x)',
 '// smoothstep(1., 0., x)\n/* outer /* smoothstep(1., 0., x) */ comment */',
 'my_smoothstep(1., 0., x)', 'smoothstep(1., 0., broken(',
];
for ( const code of unchanged ) assert.equal( normalize( code ), code );
assert.equal( normalize( 'smoothstep(1., 0., x)' ), '(1.0 - smoothstep(0., 1., x))' );
assert.equal( normalize( 'smoothstep(1e0f, - 1e-1f, x)' ), '(1.0 - smoothstep(- 1e-1f, 1e0f, x))' );
assert.equal( normalize( 'smoothstep(1., 0., smoothstep(0.5,0.42,max(x,y)))' ), '(1.0 - smoothstep(0., 1., (1.0 - smoothstep(0.42,0.5,max(x,y)))))' );
assert.equal( normalize( 'smoothstep(/* hi */ 1., /* lo */ 0., x) + smoothstep(2.,1.,y)' ), '(1.0 - smoothstep(/* hi */ 0., /* lo */ 1., x)) + (1.0 - smoothstep(1.,2.,y))' );
const once = normalize( 'smoothstep(1.,0.,x) + smoothstep(0.,1.,x)' );
assert.equal( normalize( once ), once );

// These eight boundary pairs account for every distinct descending-bound error
// in the real Huawei browser capture, including the atlas that stopped entry.
const pairs = [ [.5,.42], [.28,.12], [1,.98], [.5,.35], [.05,-.1], [7,1.5], [22,0], [1,.86] ];
const points = 257;
const f = n => Number.isInteger( n ) ? n + '.0' : String( n );
const choices = pairs.map( ( [high,low], i ) => `
 if(gid.y==${i}u) {
  let x = ${f(low)} + (f32(gid.x)/${points-1}.0 * 1.4 - 0.2) * (${f(high)} - ${f(low)});
  let reference = descendingReference(${f(high)},${f(low)},x);
  let normalized = smoothstep(${f(high)},${f(low)},x);
  textureStore(output,vec2i(gid.xy),vec4f(reference,normalized,abs(reference-normalized),1.0));
 }` ).join( '\n' );
await GPU.init( { headless:true, requiredLimits:{maxSampledTexturesPerShaderStage:16} } );
GPU.device.pushErrorScope( 'validation' );
const output = new Texture( { width:points,height:pairs.length,format:'rgba32float',usage:['storage','copySrc'] } );
const kernel = new ComputeKernel( {
 label:'Huawei descending smoothstep compatibility', bindings:{output:{storageTexture:output}}, workgroupSize:[1,1,1], code:`
fn descendingReference(high:f32,low:f32,x:f32)->f32 {
 let t=clamp((x-high)/(low-high),0.0,1.0);
 return t*t*(3.0-2.0*t);
}
@compute @workgroup_size(WG_X,WG_Y,WG_Z) fn main(@builtin(global_invocation_id) gid:vec3u) {
${choices}
}` } );
await GPU.pipelinesReady( [kernel.handle], {throwOnError:true} );
kernel.dispatch( [points,pairs.length] );GPU.submit();
const values = new Float32Array( (await readTexture(output)).data );
let maxCurveError = 0;
for ( let i=0;i<values.length;i+=4 ) {
 assert(Number.isFinite(values[i]) && Number.isFinite(values[i+1]));
 assert(values[i+1]>=0 && values[i+1]<=1);
 maxCurveError=Math.max(maxCurveError,Math.abs(values[i]-values[i+1]));
 assert(Math.abs(values[i]-values[i+1])<=1e-6,'Descending curve changed beyond f32 rounding');
 assert.equal(values[i+3],1);
}

// An independent raw WGSL baseline bypasses our creation helper entirely. This
// quantifies rounding in the actual 1024px, four-sample leaf bake, rather than
// comparing two variants that both passed through the compatibility layer.
const leaf=new LeafAtlas(), pass=leaf._createPass();
const descriptor=pass.handle.desc;
const originalModule=GPU.device.createShaderModule({label:'unmodified raw leaf reference',code:pass.source});
assert.deepEqual((await originalModule.getCompilationInfo()).messages.filter(x=>x.type==='error'),[]);
const originalPipeline=await GPU.device.createRenderPipelineAsync({...descriptor,label:'raw leaf original formula',vertex:{...descriptor.vertex,module:originalModule},fragment:{...descriptor.fragment,module:originalModule}});
await leaf.bakeAsync();
const currentPixels=new Uint8Array((await readTexture(leaf.texture)).data);
const referenceTexture=new Texture({width:1024,height:1024,format:'rgba8unorm',usage:['render','copySrc']});
const currentHandle=pass.handle;
pass.handle={pipeline:originalPipeline};
pass.render({colorViews:[referenceTexture],clear:[0,0,0,0]});GPU.submit();
pass.handle=currentHandle;
const referencePixels=new Uint8Array((await readTexture(referenceTexture)).data);
let changedChannels=0,maxByteDifference=0,coverageChanges=0;
for(let i=0;i<currentPixels.length;i++) {
 const difference=Math.abs(currentPixels[i]-referencePixels[i]);
 if(difference){changedChannels++;if(i%4===0)coverageChanges++;}
 maxByteDifference=Math.max(maxByteDifference,difference);
}
assert.equal(coverageChanges,0,'Leaf geometry/alpha coverage changed');
assert(maxByteDifference<=1,'Leaf appearance difference exceeds one 8-bit quantization step');
const leafPixelComparison={width:1024,height:1024,channels:currentPixels.length,changedChannels,coverageChanges,maxByteDifference,originalSHA256:createHash('sha256').update(referencePixels).digest('hex'),compatibleSHA256:createHash('sha256').update(currentPixels).digest('hex')};

// Use the actual module creation entry, including unchanged vector overloads.
const vectors = createShaderModule(`
@compute @workgroup_size(1) fn main() {
 let v2=smoothstep(vec2f(0.0),vec2f(1.0),vec2f(.3,.7));
 let v3=smoothstep(vec3f(0.0),vec3f(1.0),vec3f(.3));
 let v4=smoothstep(vec4f(0.0),vec4f(1.0),vec4f(.7));
 let scalar=smoothstep(1.0,0.0,v2.x+v3.x+v4.x);
}`, 'smoothstep vector overloads retained' );
assert.deepEqual((await vectors.getCompilationInfo()).messages.filter(x=>x.type==='error'),[]);
const vectorPipeline=GPU.computePipeline({label:'smoothstep vector compile',layout:'auto',compute:{module:vectors,entryPoint:'main'}});
await GPU.pipelinesReady([vectorPipeline],{throwOnError:true});
assert.equal(await GPU.device.popErrorScope(),null);
assert.equal(GPU.pipelineErrors.length,0);
const testedSourceHashes = {};
for(const file of ['src/engine/gpu/Shader.js','src/engine/gpu/SmoothstepCompat.js','test/smoothstep-compat.mjs'])
 testedSourceHashes[file]=createHash('sha256').update(await readFile(new URL('../'+file,import.meta.url))).digest('hex');
console.log(JSON.stringify({state:'PASS_SMOOTHSTEP_COMPAT',testedSourceHashes,checks:{literalReversal:true,nestedCalls:true,nestedComments:true,negativeExponentF32:true,ascendingDynamicAndF16Untouched:true,vector2_3_4Compile:true,idempotent:true,actualComputePipeline:true},pairs,curveSamples:pairs.length*points,maxCurveError,leafPixelComparison,validationErrors:[]},null,2));
GPU.device.destroy();process.exit(0);
