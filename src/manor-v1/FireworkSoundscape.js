// Real field recordings, decoded only when a fireworks show is requested.
// Cues follow the show clock; no synthesized bass, tonal sweep or magic hum.
export const FIREWORK_AUDIO_CUES=Object.freeze([
 {at:.55,kind:'lightning',pan:-.26,level:.74},
 {at:.85,kind:'lightning',pan:.25,level:.58},
 {at:1.30,kind:'lightning',pan:-.08,level:.82},
 {at:1.48,kind:'vortex',pan:0,level:1},
 {at:1.54,kind:'thunder',pan:-.04,level:1},
 {at:2.25,kind:'bloom',pan:0,level:1},
 {at:2.72,kind:'embers',pan:-.20,level:.80},
 {at:3.55,kind:'embers',pan:.22,level:.66},
 {at:4.65,kind:'embers',pan:-.10,level:.50},
].map(Object.freeze));
export const FIREWORK_RECORDINGS=Object.freeze(Object.fromEntries(
 ['burst-1','burst-2','lift','crackle','thunder-crack-v1','thunder-tail-v1','vortex-wind-v1'].map(name=>[name,`/manor-v1/fireworks/audio/${name}.mp3`])
));
const SOUND=Object.freeze({
 burst:{sample:'burst-1',gain:.65},
 launch:{sample:'lift',gain:.18},
 lightning:{sample:'thunder-crack-v1',gain:.55,duration:.54},
 thunder:{sample:'thunder-tail-v1',gain:.26,duration:2.15},
 vortex:{sample:'vortex-wind-v1',gain:.30,duration:3.2,
  envelope:[[0,0],[.34,.45],[.74,1],[1.08,.42],[2.3,.16],[3.2,0]],
  pan:[[0,-.38],[.54,.40],[1.18,-.34],[1.92,.30],[2.6,-.18],[3.2,0]]},
 bloom:{sample:'burst-2',gain:.85},
 embers:{sample:'crackle',gain:.16},
});

// Curves live on the effect's elapsed clock, including after a paused tail is
// resumed. AudioParam automation keeps the air moving through dropped frames.
export function sampleAudioCurve(keys,time){
 if(time<=keys[0][0])return keys[0][1];
 for(let i=1;i<keys.length;i++)if(time<=keys[i][0]){
  const [a,x]=keys[i-1],[b,y]=keys[i];return x+(y-x)*(time-a)/(b-a);
 }
 return keys.at(-1)[1];
}
function scheduleCurve(param,keys,offset,now,scale=1,fadeIn=0){
 param.setValueAtTime(fadeIn?0:sampleAudioCurve(keys,offset)*scale,now);
 if(fadeIn)param.linearRampToValueAtTime(sampleAudioCurve(keys,offset+fadeIn)*scale,now+fadeIn);
 for(const [at,value] of keys)if(at>offset+fadeIn)param.linearRampToValueAtTime(value*scale,now+at-offset);
}

export class FireworkSoundscape{
 constructor(app){
  this.app=app;this.buffers=new Map();this.voices=new Set();this.seen=new Set();this.events=[];
  this.lastMedia=null;this.referenceVisible=false;this.resumeReference=false;this.lastBurst=-10;this.lastLaunch=-10;this.disposed=false;
  this.loadGeneration=0;this.assetErrors=[];this.retryAt=0;this.preparing=null;
  this.hidden=()=>{if(globalThis.document?.hidden)this.pause()};this.blurred=()=>this.pause();
  globalThis.document?.addEventListener?.('visibilitychange',this.hidden);
  globalThis.window?.addEventListener?.('blur',this.blurred);
 }
 get enabled(){
  const a=this.app.audio,m=this.app.entryGame?.music;
  return !this.disposed&&!!a?.ctx&&a.ctx.state==='running'&&!!a.master&&!a.muted&&!m?.muted&&m?.volume!==0&&!globalThis.document?.hidden;
 }
 get requiredAssets(){return Object.keys(FIREWORK_RECORDINGS).length}
 get ready(){return this.buffers.size===this.requiredAssets}
 prepare({retry=false}={}){
  const ctx=this.app.audio?.ctx;if(this.disposed||!ctx)return Promise.resolve();
  if(this.bufferContext!==ctx){
   this.loadGeneration++;this.loadAbort?.abort();this._stopVoices();this.buffers.clear();this.bufferContext=ctx;this.preparing=null;this.retryAt=0;
  }
  if(this.preparing)return this.preparing;
  if(this.ready||(!retry&&Date.now()<this.retryAt))return Promise.resolve();
  const generation=this.loadGeneration,controller=new AbortController(),reload=retry||this.assetErrors.length>0;this.loadAbort=controller;this.assetErrors=[];
  const pending=this._loadBuffers(ctx,generation,controller,reload).finally(()=>{
   if(this.disposed||generation!==this.loadGeneration)return;
   this.preparing=null;this.loadAbort=null;
   if(!this.ready)this.retryAt=Date.now()+1500;
  });
  this.preparing=pending;return pending;
 }
 async _loadBuffers(ctx,generation,controller,reload=false){
  const current=()=>!this.disposed&&generation===this.loadGeneration&&ctx===this.bufferContext;
  const tasks=Object.entries(FIREWORK_RECORDINGS).filter(([name])=>!this.buffers.has(name)).map(async([name,url])=>{
   let timer;
   // The bound includes decoding as well as the HTTP transfer. A delayed decode
   // cannot install an old buffer after a context switch, retry or disposal.
   const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('audio-load-timeout')),12000)});
   try{
    const load=(async()=>{
     // Retry only missing clips and bypass any cached HTTP error response.
     const response=await fetch(url,{signal:controller.signal,cache:reload?'reload':'force-cache',credentials:'omit'});
     if(!response.ok)throw new Error(`HTTP ${response.status}`);
     const data=await response.arrayBuffer();
     if(!current())return null;
     return ctx.decodeAudioData(data);
    })();
    const buffer=await Promise.race([load,timeout]);
    if(current()&&buffer)this.buffers.set(name,buffer);
   }catch(error){
    if(current()){this.assetErrors.push({asset:name,message:String(error.message||error)});this._event('error',{asset:name,message:String(error.message||error)});}
   }finally{clearTimeout(timer);}
  });
  await Promise.all(tasks);
  if(current()&&this.assetErrors.length)controller.abort();
 }
 _event(kind,extra={}){this.events.push({type:kind,kind,at:this.app.audio?.ctx?.currentTime||0,...extra});if(this.events.length>60)this.events.shift()}
 _sound(kind,variant=0){
  const spec=SOUND[kind];if(!spec)return null;
  const sample=kind==='burst'&&variant%4!==3?'burst-2':spec.sample,buffer=this.buffers.get(sample);
  return buffer?{sample,buffer,gain:spec.gain,envelope:spec.envelope,pan:spec.pan,duration:Math.min(buffer.duration,spec.duration??buffer.duration)}:null;
 }
 _play(kind,{pan=0,level=1,offset=0,scope='burst',cue=null,variant=0}={}){
  if(!this.enabled||this.voices.size>=14)return false;
  this.prepare();const sound=this._sound(kind,variant);if(!sound||offset>=sound.duration-.025)return false;
  const ctx=this.app.audio.ctx,source=ctx.createBufferSource(),gain=ctx.createGain(),panner=ctx.createStereoPanner();
  source.buffer=sound.buffer;
  // The recordings have intact sharp attacks. Their lower gain leaves headroom
  // for overlapping shells and the song, without flattening the real transient.
  const musicVolume=this.app.entryGame?.music?.volume??.55;
  const target=sound.gain*level*Math.min(1.2,musicVolume/.55),now=ctx.currentTime,remaining=sound.duration-Math.max(0,offset);
  if(sound.pan)scheduleCurve(panner.pan,sound.pan,offset,now);else panner.pan.setValueAtTime(pan,now);
  if(sound.envelope)scheduleCurve(gain.gain,sound.envelope,offset,now,target,offset>0?.025:0);
  else{
   gain.gain.setValueAtTime(offset>0?0:target,now);if(offset>0)gain.gain.linearRampToValueAtTime(target,now+.025);
   gain.gain.setValueAtTime(target,now+Math.max(.025,remaining-.045));gain.gain.linearRampToValueAtTime(0,now+remaining);
  }
  source.connect(gain).connect(panner).connect(this.app.audio.master);
  const voice={source,gain,panner,scope,cue};this.voices.add(voice);
  const clean=()=>{source.disconnect();gain.disconnect();panner.disconnect();this.voices.delete(voice)};
  source.onended=clean;
  try{source.start(now,Math.max(0,offset),remaining);source.stop(now+remaining+.02)}catch(error){clean();this._event('error',{message:error.name});return false}
  this._event(kind,{scope,cue,offset,sample:sound.sample,recorded:true});return true;
 }
 launch(index=0,offset=0){
  const now=this.app.audio?.ctx?.currentTime??0;if(now-this.lastLaunch<.12)return false;this.lastLaunch=now;
  return this._play('launch',{pan:Math.sin(index*2.4)*.20,level:.85,offset});
 }
 burst(index=0){
  const now=this.app.audio?.ctx?.currentTime??0;
  // Avoid a barrage of late attacks after a skipped render frame.
  if(now-this.lastBurst<.09)return false;this.lastBurst=now;
  return this._play('burst',{pan:Math.sin(index*2.4)*.20,level:index>=10?1.12:.90,variant:index});
 }
 updateReference(mediaTime,visible){
  if(!this.enabled){this._stopVoices();this.resumeReference=false;}
  if(!visible||!Number.isFinite(mediaTime)){
   if(this.referenceVisible){this._stopVoices('reference');this.resumeReference=true;}
   this.referenceVisible=false;return;
  }
  const jumped=this.lastMedia!=null&&(mediaTime<this.lastMedia-.12||mediaTime-this.lastMedia>.45);
  if(jumped)this._stopVoices('reference');
  for(let i=0;i<FIREWORK_AUDIO_CUES.length;i++){
   const cue=FIREWORK_AUDIO_CUES[i],offset=mediaTime-cue.at;
   if(offset<0)continue;
   if(!this.seen.has(i)){
    this.seen.add(i);
    if(!jumped&&offset<.24)this._play(cue.kind,{...cue,offset:0,scope:'reference',cue:i});
   }else if(this.resumeReference&&!jumped&&offset<(this._sound(cue.kind)?.duration??0)-.05){
    // A resumed tail starts at its elapsed offset, never at the explosion again.
    this._play(cue.kind,{...cue,offset,scope:'reference',cue:i});
   }
  }
  this.resumeReference=false;this.referenceVisible=true;this.lastMedia=mediaTime;
 }
 _stopVoices(scope){
  const now=this.app.audio?.ctx?.currentTime??0;
  for(const voice of [...this.voices])if(!scope||voice.scope===scope){
   this.voices.delete(voice);try{
    const gain=voice.gain.gain;
    if(gain.cancelAndHoldAtTime)gain.cancelAndHoldAtTime(now);
    else{const level=gain.value;gain.cancelScheduledValues(now);gain.setValueAtTime(level,now);}
    gain.linearRampToValueAtTime(0,now+.018);voice.source.stop(now+.020);
   }catch{}
  }
 }
 pause(){if(this.referenceVisible)this.resumeReference=true;this._stopVoices()}
 reset(){this._stopVoices();this.seen.clear();this.lastMedia=null;this.referenceVisible=false;this.resumeReference=false;this.lastBurst=-10;this.lastLaunch=-10;this.events=[];this.prepare()}
 stop(){this._stopVoices();this.resumeReference=false;this.referenceVisible=false;this.lastMedia=null}
 diagnostics(){return{kind:'recorded-layered',ready:this.ready,requiredAssets:this.requiredAssets,activeVoices:this.voices.size,preparing:!!this.preparing,preparedBuffers:this.buffers.size,loadedAssets:[...this.buffers.keys()],assetErrors:this.assetErrors,referenceVisible:this.referenceVisible,seenCues:[...this.seen],lastMedia:this.lastMedia,enabled:this.enabled,events:this.events.slice(-24)}}
 dispose(){if(this.disposed)return;this.stop();this.disposed=true;this.loadGeneration++;this.loadAbort?.abort();this.buffers.clear();this.preparing=null;globalThis.document?.removeEventListener?.('visibilitychange',this.hidden);globalThis.window?.removeEventListener?.('blur',this.blurred)}
}
