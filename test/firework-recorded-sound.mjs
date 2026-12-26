import assert from 'node:assert/strict';
import {FireworkSoundscape,FIREWORK_AUDIO_CUES,FIREWORK_RECORDINGS} from '../src/manor-v1/FireworkSoundscape.js';
const originalFetch=globalThis.fetch,originalNow=Date.now;
let clock=1000,requests=[],failAsset=null,decoder=null;
Date.now=()=>clock;
const durations={'burst-1':1.049,'burst-2':4.397,lift:1.48,crackle:1.60,'thunder-crack-v1':.54,'thunder-tail-v1':2.15,'vortex-wind-v1':3.2};
const assetCount=Object.keys(FIREWORK_RECORDINGS).length;
globalThis.fetch=async(url,options)=>{
 const name=Object.entries(FIREWORK_RECORDINGS).find(([,path])=>path===url)?.[0];assert(name);requests.push({name,options});
 return{ok:name!==failAsset,status:name===failAsset?503:200,arrayBuffer:async()=>new TextEncoder().encode(name).buffer};
};
const parameter=()=>({value:1,events:[],setValueAtTime(value,time){this.value=value;this.events.push({kind:'set',value,time})},linearRampToValueAtTime(value,time){this.events.push({kind:'ramp',value,time})},cancelScheduledValues(time){this.events.push({kind:'cancel',time})}});
const node=()=>({connect(n){return n},disconnect(){}});
function context(){
 const ctx={state:'running',currentTime:0,sources:[],master:node(),decodeAudioData:async data=>{
  const name=new TextDecoder().decode(data);if(decoder)return decoder(name,ctx);return{duration:durations[name],name,ctx};
 },createGain:()=>({...node(),gain:parameter()}),createStereoPanner:()=>({...node(),pan:parameter()}),createBufferSource(){
  const source={...node(),start(...args){this.started=args},stop(...args){this.stopped=args}};this.sources.push(source);return source;
 }};return ctx;
}
const fixture=()=>{const ctx=context(),app={audio:{ctx,master:ctx.master,muted:false},entryGame:{music:{volume:.55,muted:false}}};return{ctx,app,effect:new FireworkSoundscape(app)}};
const checks=[];
try{
 const a=fixture();assert.equal(requests.length,0,'Construction does not compete with startup');
 const first=a.effect.prepare(),same=a.effect.prepare();assert.equal(first,same,'One shared load promise');await first;
 assert.equal(requests.length,assetCount);assert.equal(a.effect.buffers.size,assetCount);await a.effect.prepare();assert.equal(requests.length,assetCount);
 assert(requests.every(r=>r.options.cache==='force-cache'));checks.push('lazy bounded asset set and shared cached preparation');
 assert(a.effect.launch(0));assert(a.effect.burst(0));assert.equal(a.ctx.sources.at(-1).buffer.name,'burst-2');
 a.ctx.currentTime=.2;assert(a.effect.burst(3));assert.equal(a.ctx.sources.at(-1).buffer.name,'burst-1');
 assert(!a.effect.burst(4));a.effect.reset();
 for(let i=0;i<140;i++){a.ctx.currentTime=i/20;a.effect.updateReference(i/20,true)}
 assert.equal(a.effect.events.filter(e=>e.recorded).length,FIREWORK_AUDIO_CUES.length);
 assert.equal(a.effect.events.filter(e=>e.type==='lightning').length,3);
 assert(a.effect.events.filter(e=>e.recorded).every(e=>Object.hasOwn(durations,e.sample)));
 assert(a.ctx.sources.every(source=>source.started&&source.stopped));checks.push('recorded launch, shell variation and all current-time reference cues');
 a.effect.reset();a.ctx.currentTime=10;a.effect.updateReference(2.25,true);a.effect.pause();assert.equal(a.effect.voices.size,0);
 a.ctx.currentTime=10.1;a.effect.updateReference(2.35,true);
 assert(a.effect.events.some(e=>e.type==='bloom'&&e.offset>.09),'Resume skips the original attack');
 a.effect.pause();a.effect.updateReference(6,true);assert.equal(a.effect.voices.size,0,'Large seek never catches up missed explosions');
 a.app.audio.muted=true;a.ctx.currentTime=11;assert(!a.effect.burst(1));a.effect.updateReference(6.1,true);assert.equal(a.effect.voices.size,0);
 a.app.audio.muted=false;a.app.entryGame.music.muted=true;assert(!a.effect.launch(2));a.app.entryGame.music.muted=false;a.app.entryGame.music.volume=0;assert(!a.effect.launch(2));
 a.effect.stop();assert.equal(a.effect.voices.size,0);a.effect.dispose();checks.push('pause/resume offsets, skipped-frame suppression, both mute controls and stop');
 const b=fixture();requests=[];failAsset='lift';await b.effect.prepare();assert.equal(b.effect.buffers.size,assetCount-1);assert.equal(b.effect.assetErrors.length,1);
 await b.effect.prepare();assert.equal(requests.length,assetCount,'Failure retry is throttled');clock+=1600;failAsset=null;await b.effect.prepare();assert.equal(requests.length,assetCount+1);assert.equal(b.effect.buffers.size,assetCount);assert.deepEqual(b.effect.assetErrors,[]);b.effect.dispose();checks.push('partial failures retain working recordings and retry only missing asset');
 const c=fixture(),deferred=[];decoder=(name,ctx)=>new Promise(resolve=>deferred.push({name,ctx,resolve}));
 const pending=c.effect.prepare();while(deferred.length<assetCount)await new Promise(resolve=>setTimeout(resolve,0));c.effect.dispose();for(const d of deferred)d.resolve({duration:durations[d.name],ctx:d.ctx});await pending;assert.equal(c.effect.buffers.size,0);assert.equal(c.effect.preparing,null);checks.push('dispose cannot be repopulated by late decoding');
 const d=fixture(),oldDecodes=[];decoder=(name,ctx)=>new Promise(resolve=>oldDecodes.push({name,ctx,resolve}));const old=d.effect.prepare();while(oldDecodes.length<assetCount)await new Promise(resolve=>setTimeout(resolve,0));
 decoder=null;const newContext=context();d.app.audio.ctx=newContext;d.app.audio.master=newContext.master;await d.effect.prepare();for(const item of oldDecodes)item.resolve({duration:durations[item.name],ctx:item.ctx});await old;
 assert.equal(d.effect.buffers.size,assetCount);assert([...d.effect.buffers.values()].every(buffer=>buffer.ctx===newContext));d.effect.dispose();checks.push('context replacement rejects stale decode results');
 console.log(JSON.stringify({passed:true,checks,recordings:assetCount,cues:FIREWORK_AUDIO_CUES.length,syntheticGeneration:false}));
}finally{globalThis.fetch=originalFetch;Date.now=originalNow;}
