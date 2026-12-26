import assert from 'node:assert/strict';
import {FireworkSoundscape,FIREWORK_AUDIO_CUES,FIREWORK_RECORDINGS,sampleAudioCurve} from '../src/manor-v1/FireworkSoundscape.js';

// Verify the actual scheduling path, without claiming that mock AudioParams
// measure loudness or click-free output. The browser capture checks real audio.
const savedFetch=globalThis.fetch;
const durations={'burst-1':1.049,'burst-2':4.397,lift:1.48,crackle:1.60,'thunder-crack-v1':.65,'thunder-tail-v1':2.5,'vortex-wind-v1':3.2};
const panKeys=[[0,-.38],[.54,.40],[1.18,-.34],[1.92,.30],[2.6,-.18],[3.2,0]];
const gainKeys=[[0,0],[.34,.45],[.74,1],[1.08,.42],[2.3,.16],[3.2,0]];
const near=(actual,expected,label)=>assert(Math.abs(actual-expected)<1e-7,`${label}: ${actual} != ${expected}`);
const parameter=()=>({value:1,events:[],setValueAtTime(value,time){this.value=value;this.events.push({kind:'set',value,time})},linearRampToValueAtTime(value,time){this.events.push({kind:'ramp',value,time})},cancelScheduledValues(time){this.events.push({kind:'cancel',time})},cancelAndHoldAtTime(time){this.events.push({kind:'hold',time})}});
const node=()=>({connections:[],connect(n){this.connections.push(n);return n},disconnect(){this.disconnected=true}});
const fixture=()=>{
 const ctx={state:'running',currentTime:0,sources:[],master:node(),decodeAudioData:async bytes=>{const name=new TextDecoder().decode(bytes);return{name,duration:durations[name]}},createGain:()=>({...node(),gain:parameter()}),createStereoPanner:()=>({...node(),pan:parameter()}),createBufferSource(){
  const source={...node(),stops:[],start(...args){this.started=args},stop(...args){this.stops.push(args)}};this.sources.push(source);return source;
 }};
 const app={audio:{ctx,master:ctx.master,muted:false},entryGame:{music:{muted:false,volume:.55}}};
 return{ctx,app,effect:new FireworkSoundscape(app)};
};
globalThis.fetch=async url=>{
 const name=Object.entries(FIREWORK_RECORDINGS).find(([,path])=>path===url)?.[0];assert(name&&Object.hasOwn(durations,name),url);
 return{ok:true,arrayBuffer:async()=>new TextEncoder().encode(name).buffer};
};
const checks=[];
try{
 near(sampleAudioCurve(panKeys,-1),-.38,'curve clamps before start');
 near(sampleAudioCurve(panKeys,10),0,'curve clamps after end');
 near(sampleAudioCurve(panKeys,.27),.01,'linear half-segment position');
 for(const [time,value] of panKeys)near(sampleAudioCurve(panKeys,time),value,'pan authored key');
 for(let t=0;t<=3.3;t+=.013){const pan=sampleAudioCurve(panKeys,t),gain=sampleAudioCurve(gainKeys,t);assert(pan>=-1&&pan<=1);assert(gain>=0&&gain<=1)}
 checks.push('authored wind pan/envelope curves clamp and remain bounded');

 const a=fixture();assert.equal(a.effect.ready,false);assert.equal(a.effect.requiredAssets,7);await a.effect.prepare();assert(a.effect.ready);
 a.ctx.currentTime=11.3;a.effect.updateReference(1.3,true);
 assert.equal(a.effect.events.filter(e=>e.type==='lightning').at(-1).sample,'thunder-crack-v1');
 a.ctx.currentTime=11.53;a.effect.updateReference(1.53,true);
 assert.equal(a.effect.events.filter(e=>e.type==='thunder').length,0,'A flash must not immediately trigger its delayed rumble');
 assert.equal(a.effect.events.find(e=>e.type==='vortex').sample,'vortex-wind-v1','Vortex must not borrow rocket lift audio');
 a.ctx.currentTime=11.54;a.effect.updateReference(1.54,true);
 const thunder=a.effect.events.filter(e=>e.type==='thunder');assert.equal(thunder.length,1);assert.equal(thunder[0].sample,'thunder-tail-v1');
 a.ctx.currentTime=11.6;a.effect.updateReference(1.60,true);assert.equal(a.effect.events.filter(e=>e.type==='thunder').length,1);
 a.effect.dispose();checks.push('distinct lightning/wind assets and exactly one delayed thunder tail');

 const b=fixture();await b.effect.prepare();b.ctx.currentTime=20;b.effect.updateReference(1.48,true);
 const wind=b.ctx.sources.find(source=>source.buffer.name==='vortex-wind-v1');assert(wind);
 const windGain=wind.connections[0].gain,windPan=wind.connections[0].connections[0].pan;
 near(wind.started[0],20,'wind starts on audio clock');near(wind.started[1],0,'first wind source starts from beginning');
 const peak=windGain.events.find(e=>e.kind!=='cancel'&&Math.abs(e.time-(20+.74))<1e-7);assert(peak&&peak.value>0,'wind ramps up to its authored gathering peak');
 const firstPan=windPan.events.find(e=>e.kind!=='cancel');assert(firstPan);near(firstPan.value,panKeys[0][1],'first wind pan');
 b.ctx.currentTime=20.4;b.effect.updateReference(1.88,true);b.ctx.currentTime=20.8;b.effect.updateReference(2.28,true);
 b.effect.pause();assert.equal(b.effect.voices.size,0);assert(windGain.events.some(e=>e.kind==='hold'&&e.time===20.8),'A supported AudioParam must hold its interpolated level before the pause fade');
 const count=b.ctx.sources.length;b.ctx.currentTime=50.8;b.effect.updateReference(2.28,true);
 const resumed=b.ctx.sources.slice(count).find(source=>source.buffer.name==='vortex-wind-v1');assert(resumed);
 near(resumed.started[1],.8,'resume skips elapsed wind instead of restarting the gathering');near(resumed.started[2],2.4,'remaining wind duration');
 const resumedGain=resumed.connections[0].gain,resumedPan=resumed.connections[0].connections[0].pan;
 const panAtResume=resumedPan.events.find(e=>e.kind!=='cancel');assert(panAtResume);near(panAtResume.time,50.8,'resumed pan on current clock');near(panAtResume.value,sampleAudioCurve(panKeys,.8),'resumed pan retains existing rotation phase');
 for(const [elapsed,value] of gainKeys.filter(([t])=>t>.8)){
  const event=resumedGain.events.find(e=>e.kind!=='cancel'&&Math.abs(e.time-(50.8+elapsed-.8))<1e-7);assert(event,`remaining gain key ${elapsed}`);near(event.value,peak.value*value,'remaining envelope level');
 }
 for(const [elapsed,value] of panKeys.filter(([t])=>t>.8)){
  const event=resumedPan.events.find(e=>e.kind!=='cancel'&&Math.abs(e.time-(50.8+elapsed-.8))<1e-7);assert(event,`remaining pan key ${elapsed}`);near(event.value,value,'remaining rotation phase');
 }
 for(const param of [resumedGain,resumedPan]){
  assert(param.events.every(e=>e.time>=50.8&&Number.isFinite(e.value??0)),'Never schedule old automation times');
  assert(param.events.every((e,i,events)=>i===0||e.time>=events[i-1].time),'Automation is ordered');
 }
 b.app.audio.muted=true;b.effect.updateReference(2.3,true);assert.equal(b.effect.voices.size,0);const mutedCount=b.ctx.sources.length;
 assert(!b.effect.burst(0));assert.equal(b.ctx.sources.length,mutedCount,'Muted output creates no additional voices');
 b.effect.stop();assert.equal(b.effect.voices.size,0);b.effect.dispose();checks.push('pause cancels automation; resumed wind preserves remaining source/envelope/rotation; mute and stop silence voices');

 const c=fixture();await c.effect.prepare();
 for(let i=0;i<140;i++){c.ctx.currentTime=i/20;c.effect.updateReference(i/20,true)}
 assert.equal(c.effect.events.filter(e=>e.recorded).length,FIREWORK_AUDIO_CUES.length);assert.equal(FIREWORK_AUDIO_CUES.length,9);
 assert.equal(c.effect.events.filter(e=>e.type==='lightning').length,3);assert.equal(c.effect.events.filter(e=>e.type==='thunder').length,1);
 assert(c.effect.events.filter(e=>e.type==='bloom').every(e=>e.sample==='burst-2'));
 assert(c.effect.events.filter(e=>e.type==='embers').every(e=>e.sample==='crackle'));
 c.effect.stop();assert.equal(c.effect.voices.size,0);c.effect.dispose();checks.push('full cue sequence keeps three lightning attacks, one rumble and real fireworks bloom/embers');

 const d=fixture();await d.effect.prepare();d.ctx.currentTime=70;assert(d.effect.launch(0));
 const fallbackGain=d.ctx.sources.at(-1).connections[0].gain;delete fallbackGain.cancelAndHoldAtTime;
 fallbackGain.value=.173;const cancel=fallbackGain.cancelScheduledValues;
 // A cancelled ramp can expose its earlier keyframe. The fallback must retain
 // the instantaneous level read before that cancellation, not the exposed key.
 fallbackGain.cancelScheduledValues=function(time){cancel.call(this,time);this.value=.99};
 const prior=fallbackGain.events.length;d.ctx.currentTime=70.2;d.effect.pause();
 const stopped=fallbackGain.events.slice(prior);assert.equal(stopped[0].kind,'cancel');assert.equal(stopped[1].kind,'set');near(stopped[1].value,.173,'fallback captures current gain before cancelling ramp');
 assert.equal(stopped[2].kind,'ramp');near(stopped[2].value,0,'fallback fades to silence');near(stopped[2].time,70.218,'short fallback release');
 assert.equal(d.effect.voices.size,0);d.effect.dispose();checks.push('pause holds active curves; unsupported hold uses the pre-cancellation level');
 console.log(JSON.stringify({passed:true,checks,cues:9,recordings:7,subjectiveAudioAssessment:false}));
}finally{globalThis.fetch=savedFetch;}
