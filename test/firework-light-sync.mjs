import assert from 'node:assert/strict';
import * as E from '../src/engine/index.js';
import {NightExperience} from '../src/manor-v1/NightExperience.js';
import {FestivalFireworks} from '../src/manor-v1/FestivalFireworks.js';
import {VORTEX_CUE} from '../src/manor-v1/FireworkVortex.js';

// Use the real controller, festival and procedural geometry. Only time,
// scene lighting targets and audio output are fixtures; no browser/save state.
const originalNow=Object.getOwnPropertyDescriptor(performance,'now');
let now=1000;
Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
const close=(actual,expected,label)=>assert(Math.abs(actual-expected)<1e-8,`${label}: ${actual} != ${expected}`);
const app={scene:new E.Scene(),camera:{position:new E.Vector3(27.33,5.65,-87.94)},settings:{timeOfDay:21,exposure:1},waterMaterial:{uniforms:{birthdayNight:{value:0},birthdayFlash:{value:0}}}};
const festival=new FestivalFireworks(app);
const audio=[];
let pauses=0;
const night=Object.assign(Object.create(NightExperience.prototype),{
 app,festival,lastVisualClock:now,time:0,transition:null,baseExposure:1,flash:0,
 bounce:[],seaGlint:{opacity:0},seaGlintMeshes:[],poolFlash:{opacity:0},glassFlash:{opacity:0},
 lights:[],flashLight:{scale:0},lenses:[],poolLines:[],fireflies:[],
 birthdayStar:{visible:false,scale:{setScalar(){}}},starDiscovered:false,
 fireworkSound:{pause(){pauses++;},updateReference(time,active){audio.push({time,active,flash:night.flash,geometryTime:festival.vortex.mediaTime,visible:festival.vortex.visible});}},
});
const tick=(ms,paused=false)=>{now+=ms;night.update(.016,paused);};

try{
 festival.launch();await festival.vortex.prepare();
 const checked=[];
 for(const [at,amount] of [[.55,.7],[.85,.85],[1.30,.65],[2.25,1]]){
  // Cross the flash boundary in a 100 ms rendered frame. The supplied physics
  // dt stays 16 ms; visual timing must follow the actual wall clock.
  festival.age=VORTEX_CUE.start+at-.08;festival.vortex.update(festival.age);
  night.flash=0;night.poolFlash.opacity=0;night.glassFlash.opacity=0;
  tick(100);
  const expected=amount*Math.exp(-.02*12),sample=audio.at(-1);
  close(festival.vortex.mediaTime,at+.02,'current geometry clock');
  assert(festival.vortex.visible,'current flash geometry is visible');
  close(night.flash,expected,'light responds on the first visible frame');
  close(app.waterMaterial.uniforms.birthdayFlash.value,expected,'water responds on the same frame');
  close(night.poolFlash.opacity,.22*expected,'pool responds on the same frame');
  close(night.glassFlash.opacity,.15*expected,'glass responds on the same frame');
  close(night.flashLight.scale,expected,'local light responds on the same frame');
  assert.equal(night.poolFlash.color,'#c6ccff');
  close(sample.time,at+.02,'sound uses current geometry clock');
  close(sample.flash,expected,'sound runs after current-frame light');
  assert(sample.active&&sample.visible);
  checked.push(at);
 }
 const paused={age:festival.age,time:night.time,flash:night.flash,water:app.waterMaterial.uniforms.birthdayFlash.value,pool:night.poolFlash.opacity,audioCalls:audio.length,updates:festival.vortex.updates};
 tick(5000,true);
 assert.equal(festival.age,paused.age);assert.equal(night.time,paused.time);
 assert.equal(night.flash,paused.flash);assert.equal(app.waterMaterial.uniforms.birthdayFlash.value,paused.water);
 assert.equal(night.poolFlash.opacity,paused.pool);assert.equal(audio.length,paused.audioCalls);
 assert.equal(festival.vortex.updates,paused.updates);assert.equal(festival.vortex.previousTime,null);
 assert.equal(pauses,1);
 tick(100);
 close(festival.age,paused.age+.1,'resume excludes the five-second pause');
 close(audio.at(-1).time,festival.vortex.mediaTime,'resumed audio and geometry clock');
 assert.equal(audio.length,paused.audioCalls+1);
 console.log(JSON.stringify({passed:true,flashBoundaries:checked,frameSeconds:.1,currentFrameGeometryLightAudio:true,pauseHeld:true,resumeExcludesPause:true}));
}finally{
 festival.stop();festival.vortex.dispose();
 if(originalNow)Object.defineProperty(performance,'now',originalNow);else delete performance.now;
}
