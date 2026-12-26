import assert from 'node:assert/strict';
import fs from 'node:fs';
// Controller lifecycle unit fixture: media errors, late promises and blocked
// resume are deterministic. Real decoding and game triggers are tested in IAB.
class Element extends EventTarget{
 constructor(){super();this.hidden=false;this.inert=false;this.isConnected=true;this.textContent='';this.style={};this.classList={add(){},remove(){}};this.attrs={};this.children=[]}
 setAttribute(k,v){this.attrs[k]=v}removeAttribute(k){delete this.attrs[k]}getAttribute(k){return this.attrs[k]??null}focus(){document.activeElement=this}contains(e){return Object.values(this.nodes||{}).includes(e)}append(e){this.children.push(e)}remove(){this.isConnected=false}
 querySelector(s){return this.nodes?.[s]}querySelectorAll(s){return ['#cg-pause','#cg-skip',...(s==='button,a[href]'?['.cg-credit']:[])].map(k=>this.nodes?.[k]).filter(Boolean)}
}
class Video extends Element{constructor(){super();this.paused=true;this.volume=1;this.muted=false;this.currentTime=0;this.readyState=0;this.buffered={length:0};this.plays=0;this.sourceWrites=0}set src(v){this.attrs.src=v;this.sourceWrites++}play(){this.paused=false;this.plays++;return this.playPromise||Promise.resolve()}pause(){this.paused=true}load(){this.loads=(this.loads||0)+1}}
// Node requires an explicit capture option on removal to match browser semantics.
class BrowserEvents extends EventTarget{removeEventListener(type,listener,options){super.removeEventListener(type,listener,typeof options==='boolean'?{capture:options}:options)}}
const windowStub=new BrowserEvents(),documentStub=new BrowserEvents();documentStub.hidden=false;documentStub.createElement=()=>{const e=new Element();e.nodes={video:new Video(),'.cg-status':new Element(),'.cg-hint':new Element(),'.cg-credit':new Element(),'#cg-title':new Element(),'#cg-pause':new Element(),'#cg-skip':new Element()};return e};
globalThis.window=windowStub;globalThis.document=documentStub;let reduce=false;globalThis.matchMedia=()=>({matches:reduce});
const timers=new Map(),timerDue=new Map();let id=0,fixtureTime=1000;
globalThis.setTimeout=(fn,delay)=>{const key=++id;timers.set(key,()=>{timers.delete(key);timerDue.delete(key);fn()});timerDue.set(key,fixtureTime+delay);return key};
globalThis.clearTimeout=key=>{timers.delete(key);timerDue.delete(key)};
function advance(ms){const target=fixtureTime+ms;while(timerDue.size){const[key,due]=[...timerDue].sort((a,b)=>a[1]-b[1])[0];if(due>target)break;fixtureTime=due;timers.get(key)()}fixtureTime=target}
const source=fs.readFileSync(new URL('../src/manor-v1/CinematicGuide.js',import.meta.url),'utf8').replace("import './cinematic.css';",'').replace(/from '\.\/(CinematicTriggers|CinematicWait)\.js'/g,(_,module)=>'from '+JSON.stringify(new URL('../src/manor-v1/'+module+'.js',import.meta.url).href)).replaceAll('import.meta.env.BASE_URL',"'/'");
const{CinematicGuide}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const checks=[];function check(name,fn){fn();checks.push(name)}
Object.defineProperty(performance,'now',{configurable:true,value:()=>fixtureTime});
function fixture(){const canvas=new Element(),root=new Element(),oldInert=new Element();oldInert.inert=true;root.children=[new Element(),oldInert];let pausedCalls=0;const game={owner:'play',root,music:{volume:.23,muted:true,paused:true,setGamePaused(x){this.gamePaused=x}},app:{engine:{domElement:canvas}},resetInput(){this.resets=(this.resets||0)+1},refreshHud(){},toast(){},pause(){this.owner='pause';this.music.setGamePaused(true);pausedCalls++}};const cg=new CinematicGuide(game);game.cinematic=cg;return{game,cg,canvas,oldInert,get pausedCalls(){return pausedCalls}}}
let f=fixture();
check('no media assigned before trigger',()=>assert.equal(f.cg.video.getAttribute('src'),null));
check('trigger locks input and honors mute/volume',()=>{assert(f.cg.play('arrival'));assert.equal(f.game.owner,'cinematic');assert(f.game.music.gamePaused);assert(f.cg.video.muted);assert.equal(f.cg.video.volume,.23);assert(f.game.root.children.slice(0,-1).every(e=>e.inert))});
check('credit link participates in both directions of modal focus wrapping',()=>{const pause=f.cg.overlay.querySelector('#cg-pause'),credit=f.cg.overlay.querySelector('.cg-credit');let prevented=0;const key=shiftKey=>({code:'Tab',shiftKey,preventDefault(){prevented++},stopImmediatePropagation(){}});credit.focus();f.cg.keydown(key(false));assert.equal(document.activeElement,pause);f.cg.keydown(key(true));assert.equal(document.activeElement,credit);assert.equal(prevented,2)});
check('nested trigger refused',()=>assert.equal(f.cg.play('night'),false));
check('pause clears the loading watchdog',()=>{f.cg.pause();assert(f.cg.paused&&f.cg.video.paused);assert.equal(timers.size,0)});
check('orientation refuses resume',()=>{f.game.orientationSuspended=true;f.cg.resume();assert(f.cg.paused);f.game.orientationSuspended=false});
check('explicit resume resumes media',()=>{f.cg.resume();assert(!f.cg.paused&&!f.cg.video.paused)});
check('skip unloads media and restores previous inert state',()=>{f.cg.finish('skip');assert.equal(f.game.owner,'play');assert.equal(f.cg.video.getAttribute('src'),null);assert(f.cg.overlay.hidden);assert(f.oldInert.inert);assert(!f.game.root.children[0].inert);assert.equal(document.activeElement,f.canvas)});
check('completion is idempotent',()=>{const resets=f.game.resets;f.cg.finish('ended');assert.equal(f.game.resets,resets)});
check('consumed automatic chapter does not repeat',()=>assert.equal(f.cg.play('arrival'),false));
check('explicit replay returns to pause',()=>{assert(f.cg.play('arrival',{replay:true,returnToPause:true}));f.cg.finish('ended');assert.equal(f.game.owner,'pause');assert.equal(f.pausedCalls,1)});
f.cg.dispose();f=fixture();
check('media error exits without trapping player',()=>{assert(f.cg.play('night'));f.cg.video.error={code:4};f.cg.video.onerror();assert(!f.cg.active&&f.game.owner==='play');assert.equal(f.cg.events.at(-1).reason,'media-error')});
check('startup waits 20 foreground seconds without progress, independent of game frames',()=>{assert(f.cg.play('voyage'));const timer=[...timers.values()][0];f.cg.video.onwaiting();f.cg.video.onstalled();assert.equal([...timers.values()][0],timer);assert.equal(timers.size,1);advance(3500);assert(f.cg.active);advance(4500);assert.match(f.cg.status.textContent,/加载比平时慢/);assert.equal(f.cg.overlay.querySelector('#cg-skip').textContent,'跳过 · Esc');advance(11999);assert(f.cg.active);advance(1);assert(!f.cg.active&&f.game.owner==='play');assert.equal(f.cg.events.at(-1).reason,'load-timeout');assert.equal(timers.size,0)});
f.cg.dispose();f=fixture();
check('playing clears startup budget and the next wait uses the 12 second stall limit',()=>{f.cg.play('arrival');advance(19000);const stale=[...timers.values()][0];f.cg.video.onplaying();assert.equal(timers.size,0);assert.equal(f.cg.diagnostics().waiting.active,false);stale();assert.equal(timers.size,0);f.cg.video.currentTime=2;f.cg.video.readyState=2;f.cg.video.onwaiting();assert.equal(f.cg.diagnostics().waiting.kind,'stall');advance(11999);assert(f.cg.active);advance(1);assert(!f.cg.active);const timeout=f.cg.events.find(e=>e.type==='wait-timeout');assert.equal(timeout.kind,'stall');assert.equal(timeout.elapsedMs,12000)});
f.cg.dispose();f=fixture();
check('foreground loading progress extends startup but trickling bytes still stop at 60 seconds',()=>{f.cg.play('arrival');let end=0;f.cg.video.buffered={length:1,end:()=>end};for(let i=0;i<5;i++){advance(9500);end+=.5;advance(500);assert(f.cg.active)}advance(9999);assert(f.cg.active);advance(1);assert(!f.cg.active);const timeout=f.cg.events.find(e=>e.type==='wait-timeout');assert.equal(timeout.limit,'maximum');assert.equal(timeout.elapsedMs,60000)});
f.cg.dispose();f=fixture();
check('background pause preserves the foreground budget and canceled callbacks cannot consume resumed time',()=>{f.cg.play('arrival');advance(15000);const stale=[...timers.values()][0];document.hidden=true;document.dispatchEvent(new Event('visibilitychange'));assert(f.cg.paused);advance(120000);assert.equal(f.cg.diagnostics().waiting.elapsedMs,15000);assert.equal(timers.size,0);document.hidden=false;f.cg.resume();const resumed=f.cg.timer;stale();assert.equal(f.cg.timer,resumed);assert.equal(timers.size,1);advance(4999);assert(f.cg.active);advance(1);assert(!f.cg.active);assert.equal(f.cg.events.find(e=>e.type==='wait-timeout').elapsedMs,20000)});
f.cg.dispose();f=fixture();
check('skip remains available while paused and an old chapter timer cannot finish a new chapter',()=>{f.cg.play('arrival');advance(8000);const stale=[...timers.values()][0];f.cg.pause();f.cg.overlay.querySelector('#cg-skip').onclick();assert(!f.cg.active);f.cg.play('night');const next=f.cg.timer;stale();assert(f.cg.active&&f.cg.chapter==='night');assert.equal(f.cg.timer,next);assert.equal(timers.size,1);assert.equal(f.cg.diagnostics().waiting.elapsedMs,0);f.cg.finish('skip')});
f.cg.dispose();reduce=true;f=fixture();
check('reduced-motion keeps films enabled and returns directly without an animated handoff',()=>{assert(f.cg.enabled);assert(f.cg.play('night'));f.cg.finish('ended');assert.equal(f.game.owner,'play');assert(!f.cg.active);assert(f.cg.play('voyage'));f.cg.finish('skip')});
f.cg.dispose();reduce=false;f=fixture();let audioResumes=0;f.game.app.audio={resume(){audioResumes++;return Promise.resolve()}};let reject;f.cg.video.playPromise=new Promise((_,r)=>{reject=r});f.cg.play('arrival');f.cg.finish('skip');f.cg.video.playPromise=Promise.resolve();f.cg.play('night');reject(Error('late rejection'));await Promise.resolve();await Promise.resolve();
check('late rejection cannot finish a newer chapter',()=>assert(f.cg.active&&f.cg.chapter==='night'));
document.hidden=true;document.dispatchEvent(new Event('visibilitychange'));
check('background pauses media and blocks resume',()=>{assert(f.cg.paused&&f.cg.video.paused);f.cg.resume();assert(f.cg.paused)});
check('explicit foreground resume wakes original audio context',()=>{document.hidden=false;f.cg.resume();assert.equal(audioResumes,1);document.hidden=true});
f.cg.finish('media-error');check('background failure returns to manual game pause',()=>assert.equal(f.game.owner,'pause'));document.hidden=false;f.cg.dispose();
f=fixture();let rejectBeforePause;f.cg.video.playPromise=new Promise((_,r)=>{rejectBeforePause=r});f.cg.play('arrival');f.cg.pause();f.cg.video.playPromise=Promise.resolve();f.cg.resume();rejectBeforePause(Error('pause interrupted old play request'));await Promise.resolve();await Promise.resolve();
check('late rejection from before pause cannot finish the resumed chapter',()=>{assert(f.cg.active&&!f.cg.paused);assert.equal(f.cg.chapter,'arrival');assert.equal(timers.size,1)});f.cg.finish('skip');f.cg.dispose();
f=fixture();f.cg.play('arrival');f.cg.video.onended();
check('natural end retains input until the world is revealed',()=>{assert.equal(f.cg.phase,'out');assert.equal(f.game.owner,'cinematic');assert(f.game.music.gamePaused)});
fixtureTime+=300;f.cg.update(.016);const fadeOpacity=f.cg.overlay.style.opacity,fadeTime=f.cg.outElapsed;f.cg.pause();fixtureTime+=10000;f.cg.update(.016);
check('manual pause excludes time from the cinematic handoff',()=>{assert.equal(f.cg.overlay.style.opacity,fadeOpacity);assert.equal(f.cg.outElapsed,fadeTime)});
const plays=f.cg.video.plays;f.cg.resume();fixtureTime+=351;f.cg.update(.016);
check('handoff resumes without replaying film and releases once',()=>{assert.equal(f.cg.video.plays,plays);assert.equal(f.game.owner,'play');assert(!f.cg.active)});f.cg.dispose();
f=fixture();f.cg.play('night');f.cg.pause();f.cg.video.onended();
check('queued media end cannot cancel a voluntary pause',()=>{assert(f.cg.active&&f.cg.paused);assert.equal(f.cg.phase,'film')});f.cg.resume();assert.equal(f.cg.phase,'out');f.cg.finish('skip');f.cg.dispose();
f=fixture();f.game.music.muted=f.game.music.paused=false;f.game.app.audio={muted:true};f.cg.play('arrival');
check('master environmental mute also silences film',()=>assert(f.cg.video.muted));f.cg.finish('skip');f.cg.dispose();
f=fixture();f.cg.play('arrival');f.cg.video.onplaying();f.cg.video.readyState=4;
check('network stall with buffered playback does not arm failure',()=>{f.cg.video.onstalled();assert.equal(timers.size,0);assert(f.cg.active)});
check('playback progress prevents a stale waiting timeout',()=>{f.cg.video.onwaiting();f.cg.video.currentTime=2;advance(500);assert(f.cg.active);assert.equal(timers.size,0);assert.equal(f.cg.diagnostics().waiting.active,false)});
f.cg.finish('skip');f.cg.dispose();
f=fixture();let persisted;
f.game.save=()=>{persisted=f.cg.progress();return true};
check('auto trigger consumption is persisted on start, before a skip or media error',()=>{assert(f.cg.play('night'));assert.deepEqual(persisted.seen,['night']);f.cg.finish('skip');assert(!f.cg.play('night'))});
f.cg.dispose();
const reloaded=fixture();reloaded.cg.dispose();reloaded.game.saved={raw:{cinematics:persisted}};reloaded.cg=new CinematicGuide(reloaded.game);
check('refresh restores seen films and still allows explicit replay',()=>{assert(!reloaded.cg.play('night'));assert(reloaded.cg.play('night',{replay:true,returnToPause:true}));reloaded.cg.finish('skip')});reloaded.cg.dispose();
check('every unseen first chapter ignores a persisted old opt-out and is consumed once',()=>{
 for(const key of ['invitation','arrival','night','voyage','epilogue']){
  const first=fixture();first.cg.dispose();first.game.saved={raw:{cinematics:{auto:false,seen:[]}}};first.cg=new CinematicGuide(first.game);first.game.cinematic=first.cg;
  assert.equal(first.cg.enabled,true);assert(first.cg.play(key));first.cg.finish('skip');assert.equal(first.cg.play(key),false);assert.deepEqual(first.cg.progress(),{version:1,auto:true,seen:[key]});first.cg.dispose();
 }
});
check('quiet walking does not suppress an unseen arrival but all busy states still defer it',()=>{
 const first=fixture();first.game.ready=true;first.game.journey={quiet:true,dismiss(){}};first.game.app.player={position:{x:0,y:.14,z:-16.5}};first.game.manor={local:p=>p};first.game.night={isNight:false,resetClock(){}};first.cg.triggers.moved=true;
 for(const block of ['pause','background','orientation','fireworks','transfer','camera']){
  first.game.owner=block==='pause'?'pause':'play';document.hidden=block==='background';first.game.orientationSuspended=block==='orientation';first.game.night.fireworksActive=block==='fireworks';first.game.cruise={transfer:block==='transfer'};first.game.journeyCamera={kind:block==='camera'?'cake':null,abandon(){},resetClock(){}};
  for(let i=0;i<80;i++)first.cg.updateAutomatic(1/60);assert.equal(first.cg.active,false,block);
 }
 document.hidden=false;first.game.owner='play';first.game.orientationSuspended=false;first.game.night.fireworksActive=false;first.game.cruise.transfer=false;first.game.journeyCamera.kind=null;
 for(let i=0;i<60;i++)first.cg.updateAutomatic(1/60);assert(first.cg.active);assert.equal(first.cg.chapter,'arrival');first.cg.finish('skip');for(let i=0;i<120;i++)first.cg.updateAutomatic(1/60);assert.equal(first.cg.active,false);first.cg.dispose();
});
f=fixture();f.game.night={isNight:true,resetClock(){}};f.game.app.player={position:{x:0,y:0,z:0}};f.game.manor={local:p=>p};let skies=0;f.game.openSky=()=>{skies++;f.game.owner='sky'};
check('guided night CG resumes its requested sky panel once after skip',()=>{assert(f.cg.play('night',{after:'sky'}));f.cg.finish('skip');assert.equal(skies,0);f.cg.updateAutomatic(.016);assert.equal(skies,1);f.game.owner='play';f.cg.updateAutomatic(.016);assert.equal(skies,1)});f.cg.dispose();
f=fixture();f.game.night={isNight:true,resetClock(){}};f.game.app.player={position:{x:0,y:0,z:0}};f.game.manor={local:p=>p};skies=0;f.game.openSky=()=>{skies++;f.game.owner='sky'};
check('background media failure defers the requested panel until foreground resume',()=>{f.cg.play('night',{after:'sky'});document.hidden=true;f.cg.finish('media-error');f.cg.updateAutomatic(.016);assert.equal(skies,0);assert.equal(f.game.owner,'pause');document.hidden=false;f.game.owner='play';f.cg.updateAutomatic(.016);assert.equal(skies,1)});f.cg.dispose();delete performance.now;
// The new films share the same safe exit path, including pending continuation.
f=fixture();f.game.night={isNight:true,resetClock(){}};f.game.app.player={position:{x:0,y:0,z:0}};f.game.manor={local:p=>p};let endings=0;f.game.epilogue={open(options){assert.equal(options.skipFilm,true);endings++;f.game.owner='epilogue'}};
check('epilogue skip reveals the letter exactly once without replay recursion',()=>{assert(f.cg.play('epilogue',{after:'epilogue'}));f.cg.finish('skip');assert.equal(endings,0);f.cg.updateAutomatic(.016);assert.equal(endings,1);f.game.owner='play';f.cg.updateAutomatic(.016);assert.equal(endings,1)});f.cg.dispose();
f=fixture();f.game.night={isNight:true,resetClock(){}};f.game.app.player={position:{x:0,y:0,z:0}};f.game.manor={local:p=>p};endings=0;f.game.epilogue={open(){endings++;f.game.owner='epilogue'}};
check('epilogue media failure in background waits for explicit game resume',()=>{f.cg.play('epilogue',{after:'epilogue'});document.hidden=true;f.cg.finish('media-error');f.cg.updateAutomatic(.016);assert.equal(endings,0);assert.equal(f.game.owner,'pause');document.hidden=false;f.game.owner='play';f.cg.updateAutomatic(.016);assert.equal(endings,1)});f.cg.dispose();
f=fixture();f.game.night={isNight:true,resetClock(){}};f.game.app.player={position:{x:0,y:0,z:0}};f.game.manor={local:p=>p};endings=0;f.game.epilogue={open(options){assert.equal(options.skipFilm,true);endings++;f.game.owner='epilogue'}};
check('a foreground media error preserves voluntary pause and reveals the epilogue once after explicit resume',()=>{assert(f.cg.play('epilogue',{after:'epilogue'}));f.cg.pause('user');assert(f.cg.paused);assert.equal(document.hidden,false);f.cg.video.error={code:4};f.cg.video.onerror();assert.equal(f.game.owner,'pause');assert.equal(f.pausedCalls,1);assert.equal(f.cg.afterReturn,'epilogue');assert.equal(f.cg.active,false);f.cg.updateAutomatic(.016);f.cg.updateAutomatic(.016);assert.equal(endings,0);f.game.owner='play';f.cg.updateAutomatic(.016);assert.equal(endings,1);assert.equal(f.game.owner,'epilogue');f.game.owner='play';f.cg.updateAutomatic(.016);assert.equal(endings,1)});f.cg.dispose();
f=fixture();let arrivalVoices=0,voiceStops=0;f.game.night={resetClock(){}};f.game.app.player={position:{x:0,y:0,z:0}};f.game.manor={local:p=>p};f.game.voice={stop(){voiceStops++},play(key){assert.equal(key,'arrival');arrivalVoices++}};
check('invitation hands back to the island before starting optional original voice',()=>{assert(f.cg.play('invitation',{after:'invitation'}));assert.equal(voiceStops,1);assert.equal(arrivalVoices,0);f.cg.finish('skip');assert.equal(f.game.owner,'play');f.cg.updateAutomatic(.016);assert.equal(arrivalVoices,1);f.cg.updateAutomatic(.016);assert.equal(arrivalVoices,1);assert.equal(f.cg.play('invitation'),false)});f.cg.dispose();
f=fixture();f.game.ready=true;f.game.owner='start';f.game.welcome={dedicated:true};window.__manorLoad={sceneReady:false};
check('preparation waits for scene readiness and does not touch first-visit facts',()=>{f.cg.prepareUpcoming();assert.equal(f.cg.video.sourceWrites,0);window.__manorLoad.sceneReady=12345;f.cg.prepareUpcoming();assert.equal(f.cg.preparedKey,'invitation');assert.equal(f.cg.video.sourceWrites,1);assert.equal(f.cg.video.plays,0);assert.equal(f.game.owner,'start');assert.equal(f.cg.seen.size,0);assert(!f.cg.active)});
check('repeated preparation and same-chapter play preserve the partially buffered source',()=>{f.cg.video.buffered={length:1,end:()=>3};f.cg.prepareUpcoming();assert.equal(f.cg.video.sourceWrites,1);f.game.owner='play';assert(f.cg.play('invitation'));assert.equal(f.cg.video.sourceWrites,1);assert.equal(f.cg.video.loads,undefined);assert.equal(f.cg.events.find(e=>e.type==='start').bufferedSeconds,3);assert.equal(f.cg.events.find(e=>e.type==='start').prepared,true);assert.match(f.cg.video.poster,/invitation-poster-v1/);f.cg.prepareUpcoming();assert.equal(f.cg.video.sourceWrites,1);f.cg.finish('skip')});
check('next chapter prepares after skip without replaying the consumed invitation',()=>{f.cg.prepareUpcoming();assert.equal(f.cg.preparedKey,'arrival');assert.equal(f.cg.video.plays,1);assert.deepEqual([...f.cg.seen],['invitation'])});
check('preload errors are retried once by the playback entry',()=>{f.cg.video.error={code:2};const before=f.cg.video.sourceWrites;assert(f.cg.play('arrival'));assert.equal(f.cg.video.sourceWrites,before+1);assert.equal(f.cg.events.filter(e=>e.type==='start').at(-1).prepared,false);f.cg.finish('skip')});f.cg.dispose();
f=fixture();f.game.ready=true;f.game.owner='sea';f.game.night={isNight:true,resetClock(){}};
check('a different requested chapter replaces the pending source without playing the wrong film',()=>{f.cg.prepareUpcoming();assert.equal(f.cg.preparedKey,'voyage');const before=f.cg.video.sourceWrites;f.game.owner='play';assert(f.cg.play('arrival',{replay:true}));assert.equal(f.cg.video.sourceWrites,before+1);assert.match(f.cg.video.getAttribute('src'),/arrival-remake-v2/);assert.equal(f.cg.events.filter(e=>e.type==='start').at(-1).prepared,false);f.cg.finish('skip');assert.equal(f.cg.preparedKey,null);assert.equal(f.cg.video.getAttribute('src'),null)});f.cg.dispose();
f=fixture();f.game.ready=true;f.game.owner='start';f.game.welcome={dedicated:true};
check('background and orientation suppress new preload requests',()=>{document.hidden=true;f.cg.prepareUpcoming();document.hidden=false;f.game.orientationSuspended=true;f.cg.prepareUpcoming();assert.equal(f.cg.video.sourceWrites,0);f.game.orientationSuspended=false});
check('data saver suppresses new preload requests',()=>{Object.defineProperty(navigator,'connection',{configurable:true,value:{saveData:true}});f.cg.prepareUpcoming();assert.equal(f.cg.video.sourceWrites,0);delete navigator.connection});
check('disposing an idle prepared film unloads its network and decoding resource',()=>{f.cg.prepareUpcoming();assert.equal(f.cg.video.sourceWrites,1);assert(!f.cg.active);f.cg.dispose();assert.equal(f.cg.video.getAttribute('src'),null);assert.equal(f.cg.video.preload,'none');assert.equal(f.cg.preparedKey,null);assert(f.cg.video.loads>0)});delete window.__manorLoad;
check('presentation-only mode is restricted to invitation from start or pause',()=>{
 const x=fixture();let saved=0;x.game.save=()=>saved++;
 assert.equal(x.cg.play('invitation',{presentationOnly:true}),false);
 x.game.owner='start';assert.equal(x.cg.play('night',{presentationOnly:true}),false);
 x.game.owner='seat';assert.equal(x.cg.play('invitation',{presentationOnly:true}),false);
 assert.equal(x.cg.seen.size,0);assert.equal(saved,0);assert.equal(x.cg.video.plays,0);x.cg.dispose();
});
check('review before the first entrance preserves facts, seen chapters and unstarted music',()=>{
 const x=fixture();let saved=0,voice=0,handoff=0,returns=0;x.game.owner='start';x.game.music.started=false;x.game.music.gamePaused=false;
 x.game.saved={raw:{invitation:{id:'xxx-2026',entered:false},story:{flowerPlanted:true},position:[2,3,4],islandTime:18,keepsakes:{cardClaimed:true}}};
 const raw=structuredClone(x.game.saved.raw);x.game.save=()=>saved++;x.game.voice={stop(){voice++},play(){voice++}};x.game.walkbook={handoff(){handoff++},resetClock(){}};
 assert(x.cg.play('invitation',{presentationOnly:true,after:'invitation',onReturn(reason){assert.equal(reason,'ended');returns++}}));
 assert.equal(x.cg.after,null);assert.equal(x.game.owner,'cinematic');assert.equal(saved,0);assert.equal(x.cg.seen.size,0);
 x.cg.video.onended();assert.equal(x.cg.active,false);assert.equal(x.cg.phase,'idle');assert.equal(x.game.owner,'start');
 assert.equal(x.game.music.gamePaused,false);assert.equal(x.game.music.started,false);assert.deepEqual(x.game.saved.raw,raw);
 assert.equal(x.cg.afterReturn,null);assert.equal(voice,0);assert.equal(handoff,0);assert.equal(saved,0);assert.equal(returns,1);assert.equal(x.pausedCalls,0);
 assert(x.oldInert.inert);assert(!x.game.root.children[0].inert);x.cg.dispose();assert.equal(returns,1);
});
check('pause review restores the original pause owner and does not replace a pending continuation',()=>{
 const x=fixture();let saved=0,returns=0;x.game.owner='pause';x.game.pauseReturnOwner='seat';x.game.music.gamePaused=true;x.cg.seen.add('invitation');x.cg.afterReturn='sky';x.game.save=()=>saved++;
 assert(x.cg.play('invitation',{presentationOnly:true,returnToPause:true,after:'invitation',onReturn(){returns++}}));
 assert.equal(x.cg.afterReturn,null);x.cg.finish('skip');
 assert.equal(x.game.owner,'pause');assert.equal(x.game.pauseReturnOwner,'seat');assert.equal(x.pausedCalls,0);assert.equal(x.game.music.gamePaused,true);
 assert.equal(x.cg.afterReturn,'sky');assert.equal(saved,0);assert.equal(returns,1);assert.deepEqual([...x.cg.seen],['invitation']);x.cg.dispose();
});
check('every review exit cleans media and invokes its return callback exactly once',()=>{
 for(const reason of ['ended','skip','media-error','load-timeout','dispose']){
  const x=fixture();x.game.owner='start';let returns=0;x.game.music.gamePaused=false;
  assert(x.cg.play('invitation',{presentationOnly:true,onReturn(actual){assert.equal(actual,reason);returns++}}));
  if(reason==='media-error'){x.cg.video.error={code:4};x.cg.video.onerror()}else if(reason==='ended')x.cg.video.onended();else if(reason==='dispose')x.cg.dispose();else x.cg.finish(reason);
  assert.equal(x.game.owner,'start',reason);assert(!x.cg.active,reason);assert.equal(x.cg.video.getAttribute('src'),null,reason);assert.equal(x.cg.presentationReturn,null,reason);assert.equal(returns,1,reason);
  x.cg.finish(reason);x.cg.dispose();assert.equal(returns,1,reason);assert.equal(timers.size,0,reason);
 }
});
check('review respects background suspension and leaves music suspended on a hidden return',()=>{
 const x=fixture();x.game.owner='start';x.game.music.started=false;x.game.music.gamePaused=false;let returns=0;
 assert(x.cg.play('invitation',{presentationOnly:true,onReturn(){returns++}}));document.hidden=true;document.dispatchEvent(new Event('visibilitychange'));
 assert(x.cg.paused);const plays=x.cg.video.plays;x.cg.resume();assert.equal(x.cg.video.plays,plays);
 x.cg.finish('media-error');assert.equal(x.game.owner,'start');assert.equal(x.game.music.gamePaused,true);assert.equal(x.game.music.started,false);assert.equal(x.pausedCalls,0);assert.equal(returns,1);
 document.hidden=false;x.cg.dispose();
});
check('normal first-view persistence still happens after reviewing the invitation',()=>{
 const x=fixture();x.game.owner='start';let writes=0;x.game.save=()=>writes++;
 assert(x.cg.play('invitation',{presentationOnly:true}));x.cg.finish('skip');assert.equal(writes,0);assert(!x.cg.seen.has('invitation'));
 x.game.owner='play';assert(x.cg.play('invitation',{after:'invitation'}));assert.equal(writes,1);assert(x.cg.seen.has('invitation'));x.cg.finish('skip');assert.equal(x.cg.afterReturn,'invitation');x.cg.dispose();
});
const reviewRejected=fixture();reviewRejected.game.owner='start';let rejectReview,reviewReturns=0;reviewRejected.cg.video.playPromise=new Promise((_,reject)=>{rejectReview=reject});
reviewRejected.cg.play('invitation',{presentationOnly:true,onReturn(reason){assert.equal(reason,'play-rejected');reviewReturns++}});rejectReview(new Error('autoplay rejected'));await Promise.resolve();await Promise.resolve();
check('rejected review playback returns to its caller without saving or consuming the film',()=>{assert.equal(reviewRejected.game.owner,'start');assert(!reviewRejected.cg.active);assert.equal(reviewReturns,1);assert.equal(reviewRejected.cg.seen.size,0);reviewRejected.cg.dispose();assert.equal(reviewReturns,1)});
console.log(JSON.stringify({status:'pass',checks,method:'Unit DOM/media lifecycle fixture; not real browser decoding or a physical-device test'}));
