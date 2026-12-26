import assert from 'node:assert/strict';
import fs from 'node:fs';
import {VoiceMoments,voiceClip} from '../src/manor-v1/VoiceMoments.js';

class BrowserEvents extends EventTarget{}
globalThis.document=new BrowserEvents();document.hidden=false;document.baseURI='https://example.com/manor.html?invite=xxx-2026';
globalThis.window=new BrowserEvents();
class Recording{
 constructor(){this.paused=true;this.currentTime=0;this.readyState=4;this.plays=0;this.loads=0;this.src=''}
 play(){this.paused=false;this.plays++;return this.promise||Promise.resolve()}
 pause(){this.paused=true}
 removeAttribute(name){if(name==='src')this.src=''}
 load(){this.loads++}
}
const clip={src:'/manor-v1/voice/letter.m4a',text:'XXX，生日快乐。\n——关山月'};
function fixture(config={voiceMoments:{letter:clip}}){
 const media=[],timers=new Map(),toasts=[];let timerId=0;
 const game={config,owner:'letter',root:{querySelectorAll:()=>[]},music:{volume:.6,muted:false,paused:false,gamePaused:false,ducked:false,setDucked(x){this.ducked=x}},app:{audio:{muted:false,volume:.8,ctx:{state:'running'}}},toast:text=>toasts.push(text)};
 const voice=new VoiceMoments(game,{createAudio(){const audio=new Recording();media.push(audio);return audio},setTimer(fn){timers.set(++timerId,fn);return timerId},clearTimer(id){timers.delete(id)}});
 return{game,voice,media,timers,toasts};
}
const checks=[];async function check(name,fn){await fn();checks.push(name)}
await check('empty slots create neither controls, media nor loading timers',()=>{
 const f=fixture({voiceMoments:{arrival:{src:'',text:''},letter:{src:'',text:''},epilogue:{src:'',text:''}}});
 for(const id of ['arrival','letter','epilogue']){assert.equal(f.voice.controls(id),'');assert.equal(f.voice.play(id),false)}
 assert.equal(f.media.length,0);assert.equal(f.timers.size,0);f.voice.dispose();
});
await check('clips require same-origin recordings and actual transcript text',()=>{
 for(const bad of [{src:'',text:'text'},{src:'/voice.m4a',text:''},{src:'javascript:alert(1)',text:'text'},{src:'https://other.example/voice.m4a',text:'text'},{src:'/voice.m4a',text:'【待作者填写】'}])assert.equal(voiceClip({voiceMoments:{letter:bad}},'letter'),null);
 assert.equal(voiceClip({voiceMoments:{letter:clip}},'unknown'),null);
 const f=fixture({voiceMoments:{letter:{...clip,text:'<script>private</script>'}}});
 assert.match(f.voice.controls('letter'),/&lt;script&gt;private&lt;\/script&gt;/);assert.equal(f.media.length,0);f.voice.dispose();
});
await check('scope, volume, master mute and user music pause block playback',()=>{
 const mutations=[g=>g.owner='play',g=>g.music.muted=true,g=>g.music.paused=true,g=>g.music.gamePaused=true,g=>g.music.volume=0,g=>g.app.audio.muted=true,g=>g.app.audio.volume=0,g=>g.app.audio.ctx.state='suspended',g=>g.orientationSuspended=true];
 for(const mutate of mutations){const f=fixture();mutate(f.game);assert.equal(f.voice.play('letter'),false);assert.equal(f.media.length,0);f.voice.dispose()}
 document.hidden=true;const f=fixture();assert.equal(f.voice.play('letter'),false);document.hidden=false;f.voice.dispose();
});
await check('recording starts on demand, tracks user volume and restores music after natural end',()=>{
 const f=fixture();assert(f.voice.play('letter'));const audio=f.media[0];assert.equal(audio.src,'https://example.com/manor-v1/voice/letter.m4a');assert.equal(audio.loop,false);assert.equal(f.game.music.ducked,false);
 audio.onplaying();assert.equal(f.game.music.ducked,true);assert.equal(audio.volume,.48);assert.equal(f.timers.size,0);
 f.game.music.volume=.4;f.game.app.audio.volume=.5;f.voice.update();assert.equal(audio.volume,.2);
 audio.onended();assert.equal(f.voice.current,null);assert.equal(f.game.music.ducked,false);assert.equal(audio.src,'');assert(audio.paused);f.voice.dispose();
});
await check('replay releases the old recording and ignores its late rejected promise',async()=>{
 const f=fixture();assert(f.voice.play('letter'));const old=f.media[0];f.voice.stop();
 let reject;const pending=new Promise((_,r)=>reject=r);f.voice.makeAudio=()=>{const a=new Recording();a.promise=pending;f.media.push(a);return a};f.voice.play('letter');const rejected=f.media.at(-1);
 f.voice.makeAudio=()=>{const a=new Recording();f.media.push(a);return a};f.voice.play('letter');const current=f.media.at(-1);current.onplaying();reject(Error('late autoplay failure'));await Promise.resolve();await Promise.resolve();
 assert.equal(f.voice.current.audio,current);assert(f.game.music.ducked);assert.equal(rejected.src,'');assert(rejected.paused);assert.equal(f.toasts.length,0);assert.equal(old.src,'');f.voice.dispose();
});
await check('manual pause retains the playhead, rejects queued playing and requires explicit resume',()=>{
 const f=fixture();f.voice.play('letter');const audio=f.media[0];audio.currentTime=4.5;audio.onplaying();f.voice.suspend();assert(audio.paused);assert.equal(f.game.music.ducked,false);
 audio.onplaying();assert(audio.paused);assert.equal(f.voice.current.status,'suspended');
 for(let i=0;i<4;i++)f.voice.update();assert.equal(audio.plays,1);assert.equal(audio.currentTime,4.5);
 assert(f.voice.resume('letter'));assert.equal(audio.plays,2);audio.onplaying();assert(f.game.music.ducked);f.voice.dispose();
});
await check('background and blur pause immediately, foreground alone never resumes',()=>{
 const f=fixture();f.voice.play('letter');const audio=f.media[0];audio.onplaying();document.hidden=true;document.dispatchEvent(new Event('visibilitychange'));assert(audio.paused);assert(!f.game.music.ducked);
 document.hidden=false;document.dispatchEvent(new Event('visibilitychange'));f.voice.update();assert.equal(audio.plays,1);
 f.voice.action('voice-toggle','letter');assert.equal(audio.plays,2);audio.onplaying();window.dispatchEvent(new Event('blur'));assert(audio.paused);f.voice.dispose();
});
await check('ownership change releases audio while game pause can preserve it',()=>{
 const f=fixture();f.voice.play('letter');const audio=f.media[0];audio.onplaying();f.game.owner='pause';f.voice.update();assert.equal(f.voice.current.status,'suspended');
 f.game.owner='letter';f.voice.update();assert.equal(audio.plays,1);f.voice.resume();audio.onplaying();f.game.owner='play';f.voice.update();assert.equal(f.voice.current,null);assert.equal(audio.src,'');assert(!f.game.music.ducked);f.voice.dispose();
});
await check('opening review preserves a paused recording through the film and original pause page',()=>{
 for(const moment of ['arrival','letter','epilogue']){
  const f=fixture({voiceMoments:{[moment]:clip}});f.game.owner=moment==='arrival'?'play':moment;
  assert(f.voice.play(moment));const entry=f.voice.current,audio=f.media[0],source=audio.src;audio.onplaying();audio.currentTime=8.25;
  f.game.owner='pause';f.game.music.gamePaused=true;f.voice.update();assert.equal(entry.status,'suspended');
  f.game.cinematic={active:true,presentationReturn:{owner:'pause'}};f.game.owner='cinematic';
  for(let i=0;i<5;i++)f.voice.update();audio.onplaying();
  assert.equal(f.voice.current,entry);assert.equal(audio.currentTime,8.25);assert.equal(audio.src,source);assert.equal(audio.loads,0);assert.equal(audio.plays,1);assert(audio.paused);assert(!f.game.music.ducked);assert.equal(f.timers.size,0);
  f.game.cinematic.active=false;f.game.cinematic.presentationReturn=null;f.game.owner='pause';f.voice.update();
  assert.equal(f.voice.current,entry);assert.equal(audio.currentTime,8.25);assert.equal(audio.plays,1);
  f.game.owner=moment==='arrival'?'play':moment;f.game.music.gamePaused=false;f.voice.update();assert.equal(audio.plays,1,'Returning alone never resumes speech');
  assert(f.voice.resume(moment));assert.equal(audio.plays,2);assert.equal(audio.currentTime,8.25);f.voice.dispose();
 }
});
await check('ordinary cinematic scene changes still release the previous recording',()=>{
 const f=fixture();assert(f.voice.play('letter'));const audio=f.media[0];audio.onplaying();audio.currentTime=4.5;
 f.game.cinematic={active:true,presentationReturn:null};f.game.owner='cinematic';f.voice.update();
 assert.equal(f.voice.current,null);assert.equal(audio.src,'');assert.equal(audio.loads,1);assert(audio.paused);assert(!f.game.music.ducked);f.voice.dispose();
});
await check('muting during speech pauses it and unmuting does not start it again',()=>{
 const f=fixture();f.voice.play('letter');const audio=f.media[0];audio.onplaying();f.game.app.audio.muted=true;f.voice.update();assert(audio.paused);assert(!f.game.music.ducked);
 f.game.app.audio.muted=false;f.voice.update();assert.equal(audio.plays,1);assert.equal(f.voice.current.status,'suspended');f.voice.dispose();
});
await check('media errors and bounded stalls restore the original music state',()=>{
 const f=fixture();f.voice.play('letter');f.media[0].onplaying();f.media[0].onerror();assert.equal(f.voice.current,null);assert(!f.game.music.ducked);assert.equal(f.toasts.length,1);
 f.voice.play('letter');const timeout=[...f.timers.values()][0];timeout();assert.equal(f.voice.current,null);assert(!f.game.music.ducked);assert.equal(f.toasts.length,2);f.voice.dispose();
});
await check('stale handlers and actions from another scene cannot start or stop the active clip',()=>{
 const f=fixture({voiceMoments:{arrival:clip,letter:clip,epilogue:clip}});f.voice.play('letter');const oldError=f.media[0].onerror;f.voice.play('letter');const current=f.media[1];oldError();assert.equal(f.voice.current.audio,current);
 f.voice.action('voice-stop','arrival');assert.equal(f.voice.current.audio,current);f.voice.action('voice-toggle','arrival');assert.equal(f.media.length,2);assert.equal(f.voice.action('close','letter'),false);f.voice.dispose();
});

const musicSource=fs.readFileSync(new URL('../src/manor-v1/Music.js',import.meta.url),'utf8').replaceAll('import.meta.env.BASE_URL',"'/'");
const {ManorMusic}=await import('data:text/javascript;base64,'+Buffer.from(musicSource).toString('base64'));
await check('ducking uses the current volume, respects pause and does not change persisted preferences',()=>{
 const config={music:{tracks:[{id:'birthday-song'}],indoorDefault:'birthday-song',outdoor:'outdoor-song'}};
 const music=new ManorMusic({},config,{volume:.6}),audio=new Recording();audio.paused=false;music.started=true;music.players.set('outdoor-song',{id:'outdoor-song',audio,level:.6,target:.6});
 music.setDucked(true);assert.equal(music.players.get('outdoor-song').target,.15);assert.equal(music.progress().volume,.6);assert.equal(Object.hasOwn(music.progress(),'ducked'),false);
 music.setVolume(.8);assert.equal(music.players.get('outdoor-song').target,.2);music.setDucked(false);assert.equal(music.players.get('outdoor-song').target,.8);
 music.setPaused(true);music.setDucked(true);assert.equal(music.players.get('outdoor-song').target,0);music.setDucked(false);assert.equal(music.players.get('outdoor-song').target,0);music.dispose();
});
console.log(JSON.stringify({status:'pass',checks:checks.length,names:checks,method:'Controlled media lifecycle and real music controller; no authored recording exists yet'},null,2));
