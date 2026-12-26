import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {Worker as NodeWorker} from 'node:worker_threads';
import {decodePNG} from '../src/world/marine/WhaleTextures.js';
import {decodeWhalePNG} from '../src/world/marine/WhaleTextureDecode.js';

const names=[],check=async(name,fn)=>{await fn();names.push(name)};
const bytes=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
const hash=b=>createHash('sha256').update(b).digest('hex');
function png(filters,width=9){
 const height=filters.length,stride=width*4,rgba=Uint8Array.from({length:height*stride},(_,i)=>(i*113+(i>>3)*23)%256),raw=Buffer.alloc((stride+1)*height);
 for(let y=0;y<height;y++){
  const f=filters[y];raw[y*(stride+1)]=f;
  for(let x=0;x<stride;x++){
   const i=y*stride+x,a=x>=4?rgba[i-4]:0,b=y?rgba[i-stride]:0,c=y&&x>=4?rgba[i-stride-4]:0,p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);
   const predictor=[0,a,b,(a+b)>>1,pa<=pb&&pa<=pc?a:pb<=pc?b:c][f]||0;
   raw[y*(stride+1)+1+x]=(rgba[i]-predictor)&255;
  }
 }
 const crc=buffer=>{let c=0xffffffff;for(const b of buffer){c^=b;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0)}return (c^0xffffffff)>>>0};
 const chunk=(type,data)=>{const b=Buffer.alloc(data.length+12);b.writeUInt32BE(data.length,0);b.write(type,4);data.copy(b,8);b.writeUInt32BE(crc(b.subarray(4,-4)),b.length-4);return b};
 const header=Buffer.alloc(13);header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;
 const compressed=deflateSync(raw),split=Math.floor(compressed.length/2);
 return {rgba,buffer:bytes(Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',compressed.subarray(0,split)),chunk('IDAT',compressed.subarray(split)),chunk('IEND',Buffer.alloc(0))]))};
}
class StubWorker{
 constructor(mode,result){this.mode=mode;this.result=result;this.events=new Map();this.terminations=0;this.sent=null}
 addEventListener(type,fn){this.events.set(type,fn)}
 removeEventListener(type,fn){if(this.events.get(type)===fn)this.events.delete(type)}
 postMessage(message,transfer){this.sent=structuredClone(message,{transfer});if(this.mode==='post-throw')throw Error('post failed');queueMicrotask(()=>{
  if(this.mode==='timeout')return;
  if(this.mode==='error')this.events.get('error')?.({message:'startup failure',preventDefault(){}});
  else if(this.mode==='messageerror')this.events.get('messageerror')?.({});
  else if(this.mode==='decode-error')this.events.get('message')?.({data:{protocol:'whale-png-v1',type:'error',message:'decode failed'}});
  else this.events.get('message')?.({data:this.result});
 })}
 terminate(){this.terminations++}
}
function realWorker(){
 const url=new URL('../src/world/marine/PNGDecodeWorker.js',import.meta.url).href;
 const node=new NodeWorker(`const {parentPort}=require('node:worker_threads');globalThis.postMessage=(data,transfer)=>parentPort.postMessage(data,transfer);import(${JSON.stringify(url)}).then(()=>parentPort.on('message',data=>globalThis.onmessage({data})));`,{eval:true});
 const handlers=new Map();
 return {terminations:0,addEventListener(type,fn){const wrap=type==='message'?data=>fn({data}):fn;handlers.set(fn,wrap);node.on(type,wrap)},removeEventListener(type,fn){const wrap=handlers.get(fn);if(wrap){node.off(type,wrap);handlers.delete(fn)}},postMessage(data,transfer){node.postMessage(data,transfer)},terminate(){this.terminations++;return node.terminate()},get listeners(){return handlers.size}};
}

await check('All five PNG filters reconstruct exact RGBA with first-row/left-edge handling and split IDAT',async()=>{
 for(let filter=0;filter<=4;filter++){
  const source=png([filter,filter,filter,filter]);const image=await decodePNG(source.buffer);assert.deepEqual(image.data,source.rgba);assert.equal(image.width,9);assert.equal(image.height,4);
 }
 const source=png([0,1,2,3,4,4,3,2,1,0]);assert.deepEqual((await decodePNG(source.buffer)).data,source.rgba);
});
await check('Cooperative decoder yields before work and after at most the requested row budget',async()=>{
 const source=png(Array(25).fill(4));let yields=0;
 const image=await decodePNG(source.buffer,{yieldTask:async()=>{yields++},rowBudget:8});assert.deepEqual(image.data,source.rgba);assert.equal(yields,4);
 await assert.rejects(decodePNG(source.buffer,{rowBudget:0}),/row budget/);
});
await check('Invalid or truncated PNG and unsupported filters reject instead of producing partial texture bytes',async()=>{
 await assert.rejects(decodePNG(new ArrayBuffer(20)),/signature/);
 const source=png([0,1]);await assert.rejects(decodePNG(source.buffer.slice(0,45)),/truncated|incomplete/);
 const invalid=png([5]);await assert.rejects(decodePNG(invalid.buffer),/unsupported filter/);
});
await check('Successful worker transfers a private input copy, validates pixels, removes listeners and terminates once',async()=>{
 const source=png([0,1,2,3,4]);const expected=await decodePNG(source.buffer),before=hash(new Uint8Array(source.buffer));
 const worker=new StubWorker('ready',{protocol:'whale-png-v1',type:'ready',...expected});
 const image=await decodeWhalePNG(source.buffer,{workerFactory:()=>worker,yieldTask:()=>{throw Error('unexpected fallback')},onDiagnostic:()=>{throw Error('observer must not break loading')}});
 assert.deepEqual(image.data,source.rgba);assert.equal(image.decodeDiagnostics.mode,'worker');assert.equal(worker.terminations,1);assert.equal(worker.events.size,0);assert.equal(hash(new Uint8Array(source.buffer)),before);assert.equal(hash(new Uint8Array(worker.sent.buffer)),before);
});
await check('Worker startup/post/decode/message/malformed/timeout failures terminate before cooperative fallback',async()=>{
 const source=png(Array(17).fill(4));
 for(const mode of ['error','messageerror','decode-error','post-throw','timeout','bad-protocol','bad-pixels','bad-dimensions']){
  const data=mode==='bad-pixels'?{protocol:'whale-png-v1',type:'ready',width:9,height:17,data:new Uint8Array(4)}:mode==='bad-dimensions'?{protocol:'whale-png-v1',type:'ready',width:1,height:1,data:new Uint8Array(4)}:{};
  const worker=new StubWorker(mode,data);let yields=0;
  const image=await decodeWhalePNG(source.buffer,{workerFactory:()=>worker,timeoutMs:10,yieldTask:async()=>{assert.equal(worker.terminations,1);yields++}});
  assert.deepEqual(image.data,source.rgba);assert.equal(image.decodeDiagnostics.mode,'cooperative-fallback');assert(image.decodeDiagnostics.fallbackReason);assert.equal(worker.terminations,1);assert.equal(worker.events.size,0);assert.equal(yields,3);
 }
});
await check('Unavailable worker falls back and an independent retry may use a fresh successful worker',async()=>{
 const source=png([0,4]);let yields=0;
 const fallback=await decodeWhalePNG(source.buffer,{workerFactory:()=>{throw Error('Worker unavailable')},yieldTask:async()=>{yields++}});
 assert.deepEqual(fallback.data,source.rgba);assert.equal(fallback.decodeDiagnostics.workerTerminated,false);assert.equal(yields,1);
 const worker=realWorker();const retry=await decodeWhalePNG(source.buffer,{workerFactory:()=>worker});assert.deepEqual(retry.data,source.rgba);assert.equal(retry.decodeDiagnostics.mode,'worker');assert.equal(worker.terminations,1);assert.equal(worker.listeners,0);
});
await check('Invalid original data still rejects after worker failure without leaking the worker',async()=>{
 const worker=new StubWorker('error');await assert.rejects(decodeWhalePNG(new ArrayBuffer(20),{workerFactory:()=>worker}),/signature/);assert.equal(worker.terminations,1);assert.equal(worker.events.size,0);
});

// Hashes captured from the unmodified DESKTOP-FLUID-1 decoder, not this decoder.
const references={
 'humpback_albedo.png':'b4407c4c9375f82cf335e83f71a5b510be9ed7970d0d72d5b36e0d7fdbd4d447',
 'humpback_height.png':'df532d6f72871a4f7bfe1f1440ec699b95ce49fa31e3acdd96d532483f667a27',
};
await check('Both shipped 4096×2048 maps match the original RGBA hashes in direct, cooperative and real-worker decoding',async()=>{
 for(const [name,reference] of Object.entries(references)){
  const source=bytes(readFileSync(new URL('../public/models/whale/'+name,import.meta.url))),encodedHash=hash(new Uint8Array(source));
  for(const mode of ['direct','cooperative','worker']){
   const worker=mode==='worker'?realWorker():null;let yields=0;
   const image=mode==='worker'?await decodeWhalePNG(source,{workerFactory:()=>worker}):await decodePNG(source,mode==='cooperative'?{yieldTask:async()=>{yields++}}:{});
   assert.equal(image.width,4096);assert.equal(image.height,2048);assert.equal(image.data.length,33554432);assert.equal(hash(image.data),reference);
   if(mode==='worker'){assert.equal(image.decodeDiagnostics.mode,'worker');assert.equal(worker.terminations,1);assert.equal(worker.listeners,0)}
   if(mode==='cooperative')assert.equal(yields,256);
   assert.equal(hash(new Uint8Array(source)),encodedHash);
  }
 }
});
console.log(JSON.stringify({status:'pass',checks:names.length,names,referenceRGBA:references,scope:'Exact decoder pixels and worker lifecycle; no browser frame-time or GPU upload claim'}));
