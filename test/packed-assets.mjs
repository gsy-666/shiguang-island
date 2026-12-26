import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {enablePackedAssets,fetchAssetBytes,packingDiagnostics} from '../src/engine/loaders/AssetBytes.js';

globalThis.document={baseURI:'http://localhost/manor.html'};
const nativeFetch=globalThis.fetch, nativeDS=globalThis.DecompressionStream;
const raw=readFileSync(new URL('../public/birthday/traveler.glb',import.meta.url));
const gzip=gzipSync(raw), calls=[], checks=[];
function mock(fn){calls.length=0;globalThis.fetch=async(url,options)=>{calls.push({url:String(url),options});return fn(String(url),options)}}
async function check(name,fn){await fn();checks.push(name)}
enablePackedAssets(['packed.glb','missing.glb','gone.glb','broken.glb','error.glb','encoded.glb','aborted.glb','unsupported.glb']);
enablePackedAssets(['cached.glb','cached.bin'],Object.fromEntries(['cached.glb','cached.bin'].map(path=>[path,{rawBytes:raw.length,rawSha256:createHash('sha256').update(raw).digest('hex')}])));
try{
 await check('Native gzip round trip restores actual GLB bytes',async()=>{mock(()=>new Response(gzip));assert.deepEqual(Buffer.from(await fetchAssetBytes('packed.glb')),raw);assert.equal(calls.length,1);assert.equal(calls[0].url,'http://localhost/packed.glb.gz')});
 for(const status of [404,410])await check(status+' uses original once',async()=>{const name=status===404?'missing':'gone';mock(url=>url.endsWith('.gz')?new Response('',{status}):new Response(raw));assert.deepEqual(Buffer.from(await fetchAssetBytes(name+'.glb')),raw);assert.equal(calls.length,2);assert.equal(calls[1].url,name+'.glb')});
 await check('503 stays a loading failure without second download',async()=>{mock(()=>new Response('',{status:503}));await assert.rejects(fetchAssetBytes('error.glb'),/503/);assert.equal(calls.length,1)});
 await check('Corrupt sidecar stays a failure',async()=>{mock(()=>new Response('<html>missing</html>'));await assert.rejects(fetchAssetBytes('broken.glb'),/invalid gzip/);assert.equal(calls.length,1)});
 await check('HTTP browser decoding is not applied twice',async()=>{mock(()=>new Response(raw,{headers:{'Content-Encoding':'gzip'}}));assert.deepEqual(Buffer.from(await fetchAssetBytes('encoded.glb')),raw)});
 for(const path of ['cached.glb','cached.bin'])await check('Headerless decoded cache verifies original bytes: '+path,async()=>{mock(()=>new Response(raw));assert.deepEqual(Buffer.from(await fetchAssetBytes(path)),raw);assert.equal(calls.length,1)});
 await check('Same-size corrupt decoded cache is rejected without retry',async()=>{const corrupt=Buffer.from(raw);corrupt[64]^=1;mock(()=>new Response(corrupt));await assert.rejects(fetchAssetBytes('cached.glb'),/invalid gzip/);assert.equal(calls.length,1)});
 await check('Truncated decoded cache is rejected without retry',async()=>{mock(()=>new Response(raw.subarray(0,raw.length-1)));await assert.rejects(fetchAssetBytes('cached.bin'),/invalid gzip/);assert.equal(calls.length,1)});
 await check('A gzip container inside HTTP gzip still decodes once',async()=>{mock(()=>new Response(gzip,{headers:{'Content-Encoding':'gzip'}}));assert.deepEqual(Buffer.from(await fetchAssetBytes('encoded.glb')),raw)});
 await check('Abort is propagated and never retried',async()=>{const controller=new AbortController();mock((url,options)=>{controller.abort();assert.equal(options.signal,controller.signal);throw new DOMException('Aborted','AbortError')});await assert.rejects(fetchAssetBytes('aborted.glb',{signal:controller.signal}),{name:'AbortError'});assert.equal(calls.length,1)});
 await check('Abort interrupts the native decompression pipeline',async()=>{const controller=new AbortController();mock(()=>new Response(gzip));const pending=fetchAssetBytes('aborted.glb',{signal:controller.signal});setTimeout(()=>controller.abort(),0);await assert.rejects(pending,{name:'AbortError'});assert.equal(calls.length,1)});
 await check('Missing decompressor uses original resource',async()=>{globalThis.DecompressionStream=undefined;mock(()=>new Response(raw));assert.deepEqual(Buffer.from(await fetchAssetBytes('unsupported.glb')),raw);assert.equal(calls[0].url,'unsupported.glb');globalThis.DecompressionStream=nativeDS});
 await check('Other entries keep original fetch URL',async()=>{mock(()=>new Response(raw));assert.deepEqual(Buffer.from(await fetchAssetBytes('unregistered.glb')),raw);assert.equal(calls[0].url,'unregistered.glb')});
 await check('Existing asset-file hook bypasses transport',async()=>{globalThis.__assetFile=()=>raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength);mock(()=>{throw Error('Unexpected fetch')});assert.deepEqual(Buffer.from(await fetchAssetBytes('packed.glb')),raw);assert.equal(calls.length,0);delete globalThis.__assetFile});
 assert.equal(packingDiagnostics().filter(x=>x.packed).length,5);
 console.log(JSON.stringify({status:'pass',checks}));
}finally{globalThis.fetch=nativeFetch;globalThis.DecompressionStream=nativeDS;delete globalThis.__assetFile;delete globalThis.document}
