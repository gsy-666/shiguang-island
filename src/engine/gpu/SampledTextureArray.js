import {GPU} from './GPU.js';
import {Texture} from './Texture.js';
import {UniformBlock} from './Uniforms.js';

// Single-mip float fields can share an array binding without changing their
// formats, dimensions, samples or filtering. Each layer has a one-pixel halo
// for the original clamp/repeat behavior of explicit-level linear sampling.
let nextId=0;
const resolve=value=>typeof value==='function'?value():value;
export function packSampledTextures(specs,code,visible,maxTextures){
    const active=Object.keys(specs).filter(n=>specs[n].texture&&visible(n));
    const needed=active.length-maxTextures;
    if(needed<=0)return null;
    const candidates=[];
    for(const name of active){
        const spec=specs[name],t=resolve(spec.texture);
        if(spec.view||spec.viewDimension||spec.wgslType||spec.sampleType||t.dimension!=='2d'||t.depth!==1||t.format!=='rgba16float'||t.mipLevelCount!==1||t.sampleCount!==1)continue;
        // View-sized attachments already have COPY_SRC; avoid repacking these
        // large images. This path is for the existing small simulation fields.
        if(t.usageList.includes('copySrc')&&!t.usageList.includes('storage'))continue;
        const calls=textureCalls(code,name);
        if(!calls.length||calls.some(c=>!['textureDimensions','textureLoad','textureSampleLevel'].includes(c.op)))continue;
        const sampled=calls.filter(c=>c.op==='textureSampleLevel');
        if(sampled.some(c=>c.args.length!==4||!/^smp(?:Linear|Nearest)(?:Repeat|Clamp)$/.test(c.args[1])))continue;
        const wraps=new Set(sampled.map(c=>c.args[1].endsWith('Repeat')?'repeat':'clamp'));
        if(wraps.size>1)continue;
        // Every use must be a direct supported builtin, not a texture-valued
        // function argument. Unsupported shaders retain their original layout.
        const remaining=rewriteCalls(code,calls,()=> '0');
        if(new RegExp('\\b'+name+'\\b').test(stripComments(remaining)))continue;
        candidates.push({name,spec,calls,wrap:wraps.values().next().value||'clamp',area:t.width*t.height});
    }
    candidates.sort((a,b)=>a.area-b.area);
    if(candidates.length<needed+1)return null;
    const members=candidates.slice(0,needed+1);
    const id=nextId++,name='packedFields'+id,param='packedFieldSizes'+id;
    const fields=new UniformBlock('PackedFieldSizes'+id,{sizes:['vec4f['+members.length+']',new Float32Array(members.length*4)]});
    const array=new Texture({label:name,dimension:'2d-array',depth:members.length,format:'rgba16float',usage:['sample','render']});
    let helpers='';
    const dimensions=[];
    members.forEach((m,layer)=>{
        const prefix=name+'_'+m.name,size=`${param}.sizes[${layer}].xy`;
        const uv=m.wrap==='repeat'?'fract(uv)':'clamp(uv,vec2f(0.0),vec2f(1.0))';
        helpers+=`
fn ${prefix}_dimensions()->vec2u{return vec2u(${size});}
fn ${prefix}_load(p:vec2i,level:i32)->vec4f{
 if(any(p<vec2i(0))||any(p>=vec2i(${size}))||level!=0){return vec4f(0.0);}
 return textureLoad(${name},p+vec2i(1),${layer},0);
}
fn ${prefix}_sample(s:sampler,uv:vec2f,level:f32)->vec4f{
 let at=(${uv}*${size}+vec2f(1.0))/vec2f(textureDimensions(${name}));
 return textureSampleLevel(${name},s,at,${layer},level);
}
`;
        for(const c of m.calls)if(c.op==='textureDimensions')dimensions.push({...c,replacement:`${prefix}_dimensions()`});
        delete specs[m.name];
    });
    specs[name]={texture:array};specs[param]={uniform:fields};
    let previousSize='';
    const prepare=()=>{
        const sources=members.map(m=>resolve(m.spec.texture));
        const width=Math.max(...sources.map(t=>t.width))+2,height=Math.max(...sources.map(t=>t.height))+2;
        const signature=sources.map(t=>t.width+','+t.height).join(';');
        if(signature!==previousSize){array.resize(width,height);fields.set('sizes',new Float32Array(sources.flatMap(t=>[t.width,t.height,0,0])));previousSize=signature;}
        array.getGPU();
        sources.forEach((t,layer)=>{
            copyViaRender(t,array,layer,members[layer].wrap);
        });
    };
    code=rewriteCalls(code,dimensions,c=>c.replacement);
    const replacements=[];
    for(const m of members){const prefix=name+'_'+m.name;for(const c of textureCalls(code,m.name))replacements.push({...c,replacement:c.op==='textureLoad'?`${prefix}_load(${c.args.slice(1).join(',')})`:`${prefix}_sample(${c.args.slice(1).join(',')})`});}
    return {code:rewriteCalls(code,replacements,c=>c.replacement)+'\n'+helpers,prepare,names:[name,param],members:members.map(m=>m.name)};
}

// The fields are render targets, so a tiny exact texel-load pass works with
// their existing usage flags. No shader or source texture is reduced/rebuilt.
// A view names the live texture, not a snapshot of its pixels. Reusing its
// binding still copies the latest contents on every call. Keep caches scoped
// to the device and each copy layout; resized/recreated textures get new views.
const copyDevices=new WeakMap();
function copyViaRender(source,target,layer,wrap){
    let copies=copyDevices.get(GPU.device);
    if(!copies){copies=new Map();copyDevices.set(GPU.device,copies);}
    const key=wrap;
    let copy=copies.get(key);
    if(!copy){
        const layout=GPU.device.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.FRAGMENT,texture:{sampleType:'float',viewDimension:'2d'}}]});
        const module=GPU.device.createShaderModule({label:'packed field exact copy '+wrap,code:`
@group(0) @binding(0) var src:texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{let p=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));return vec4f(p[i],0,1);}
@fragment fn fs(@builtin(position) p:vec4f)->@location(0) vec4f{
 let size=vec2i(textureDimensions(src));let q=vec2i(p.xy)-vec2i(1);
 let at=${wrap==='repeat'?'((q%size)+size)%size':'clamp(q,vec2i(0),size-vec2i(1))'};
 return textureLoad(src,at,0);
}`});
        const pipeline=GPU.device.createRenderPipeline({label:'packed field exact copy '+wrap,layout:GPU.device.createPipelineLayout({bindGroupLayouts:[layout]}),vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format:'rgba16float'}]}});
        copy={pipeline,layout,groups:new WeakMap()};copies.set(key,copy);
    }
    const view=source.view();
    let group=copy.groups.get(view);
    if(!group){group=GPU.device.createBindGroup({label:'packed field source '+source.label,layout:copy.layout,entries:[{binding:0,resource:view}]});copy.groups.set(view,group);}
    const rp=GPU.getEncoder().beginRenderPass({label:'packed field '+source.label,colorAttachments:[{view:target.view({dimension:'2d',baseArrayLayer:layer,arrayLayerCount:1}),loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]}]});
    rp.setViewport(0,0,source.width+2,source.height+2,0,1);rp.setScissorRect(0,0,source.width+2,source.height+2);rp.setPipeline(copy.pipeline);rp.setBindGroup(0,group);rp.draw(3);rp.end();
}
function textureCalls(code,name){
    const out=[],clean=stripComments(code),re=new RegExp('\\b(texture\\w+)\\s*\\(\\s*'+name+'\\s*[,)]','g');
    let m;while((m=re.exec(clean))){const open=clean.indexOf('(',m.index);let depth=1,i=open+1,start=i,args=[];
        for(;i<clean.length&&depth;i++){const c=clean[i];if('([{'.includes(c))depth++;else if(')]}'.includes(c))depth--;if((c===','&&depth===1)||depth===0){args.push(code.slice(start,i).trim());start=i+1;}}
        out.push({op:m[1],start:m.index,end:i,args});
    }return out;
}
function rewriteCalls(code,calls,replace){for(const c of [...calls].sort((a,b)=>b.start-a.start))code=code.slice(0,c.start)+replace(c)+code.slice(c.end);return code;}
function stripComments(code){let out='',block=0,line=false;for(let i=0;i<code.length;i++){const c=code[i],n=code[i+1];if(line){if(c==='\n'){line=false;out+=c}else out+=' '}else if(c==='/'&&n==='*'){block++;out+='  ';i++}else if(block&&c==='*'&&n==='/'){block--;out+='  ';i++}else if(block)out+=c==='\n'?c:' ';else if(c==='/'&&n==='/'){line=true;out+='  ';i++}else out+=c}return out;}
