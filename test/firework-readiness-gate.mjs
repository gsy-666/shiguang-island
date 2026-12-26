import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FireworkSoundscape,FIREWORK_RECORDINGS} from '../src/manor-v1/FireworkSoundscape.js';

// Exercise the actual game handler without importing the rendering/UI graph.
// The fixture models asynchronous preparation, cancellation and button state.
const source=readFileSync(new URL('../src/manor-v1/Game.js',import.meta.url),'utf8');
const start=source.indexOf(' async launchFireworks(){');
const end=source.indexOf(' stopFireworks(){',start);
assert(start>=0&&end>start,'The production fireworks handler must be present');
const {launchFireworks}=new Function(`return ({${source.slice(start,end)}});`)();
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return{promise,resolve}};
function fixture(plan=[]){
 const button={disabled:false,isConnected:true},calls=[],toasts=[];
 const state={eligible:true,launches:0,saves:0,closed:0};
 const sound={ready:false,async prepare(options){
  calls.push(options);
  assert.equal(options?.retry,true,'A deliberate show request may retry a failed preload immediately');
  const result=plan.shift();
  assert.notEqual(result,undefined,'Preparation must not make unbounded automatic attempts');
  this.ready=typeof result==='function'?await result():result;
 }};
 const game={owner:'sky',preparingFireworks:false,story:{birthdayStarColor:'gold'},events:[],
  root:{querySelector(selector){assert.equal(selector,'[data-action="sky-fireworks"]');return button}},
  fireworksTrigger:()=>({eligible:state.eligible}),toast:text=>toasts.push(text),
  night:{fireworkSound:sound,launch(color){assert.equal(color,'gold');state.launches++;return true}},
  journeyCamera:{abandon(kind){assert.equal(kind,'fireworks')}},save(){state.saves++},
  closePanel(){state.closed++;this.owner='play'},
 };
 return{game,button,calls,toasts,state,sound,plan,run:()=>launchFireworks.call(game)};
}
const checks=[];

{
 const pending=deferred(),f=fixture([async()=>{await pending.promise;return true}]);
 const first=f.run();assert.equal(f.calls.length,1);assert(f.button.disabled);assert(f.game.preparingFireworks);
 await f.run();assert.equal(f.calls.length,1,'A double click shares the pending request');assert.equal(f.state.launches,0);
 pending.resolve();await first;
 assert.equal(f.state.launches,1);assert.equal(f.state.saves,1);assert.equal(f.game.events.filter(e=>e.type==='fireworks-start').length,1);
 assert.equal(f.button.disabled,false);assert.equal(f.game.preparingFireworks,false);
 checks.push('duplicate pending requests cannot double launch; successful preparation unlocks the button');
}

for(const cancel of ['owner','button','viewpoint']){
 const pending=deferred(),f=fixture([async()=>{await pending.promise;return false}]);
 const request=f.run();
 if(cancel==='owner')f.game.owner='pause';
 else if(cancel==='button')f.button.isConnected=false;
 else f.state.eligible=false;
 pending.resolve();await request;
 assert.equal(f.calls.length,1,`${cancel} cancellation prevents an unnecessary second preparation`);
 assert.equal(f.state.launches,0);assert.equal(f.state.saves,0);assert.equal(f.game.events.length,0);
 assert.equal(f.button.disabled,false);assert.equal(f.game.preparingFireworks,false);
}
checks.push('closing/pausing, detached controls and leaving the viewpoint cancel pending launches and retries');

{
 const f=fixture([false,true]);await f.run();
 assert.equal(f.calls.length,2);assert.equal(f.state.launches,1);assert(f.sound.ready);
 assert.equal(f.button.disabled,false);assert.equal(f.game.preparingFireworks,false);
 checks.push('a partial preload retries once before starting with the complete sound set');
}

{
 const f=fixture([false,false]);await f.run();
 assert.equal(f.calls.length,2,'One request has at most two preparation attempts');
 assert.equal(f.state.launches,0);assert.equal(f.state.saves,0);assert.equal(f.game.events.length,0);
 assert.equal(f.button.disabled,false);assert.equal(f.game.preparingFireworks,false);
 assert.equal(f.toasts.length,2,'Failed readiness gives feedback instead of starting a silent show');
 f.plan.push(true);await f.run();
 assert.equal(f.calls.length,3,'A later deliberate request is allowed to retry');assert.equal(f.state.launches,1);
 assert.equal(f.game.events.filter(e=>e.type==='fireworks-start').length,1);
 checks.push('two failures leave the show stopped and the control usable; a later retry can succeed');
}

{
 const secondEntered=deferred(),pending=deferred();
 const f=fixture([false,async()=>{secondEntered.resolve();await pending.promise;return true}]);
 const request=f.run();await secondEntered.promise;f.game.owner='play';pending.resolve();await request;
 assert(f.sound.ready);assert.equal(f.state.launches,0);assert.equal(f.calls.length,2);
 assert.equal(f.button.disabled,false);assert.equal(f.game.preparingFireworks,false);
 checks.push('cancellation during the retry retains the ready cache without an unexpected launch');
}

{
 const f=fixture([]);f.state.eligible=false;await f.run();
 assert.equal(f.calls.length,0);assert.equal(f.state.launches,0);assert.equal(f.button.disabled,false);
 checks.push('an ineligible viewpoint never loads or launches fireworks');
}

{
 const previousFetch=globalThis.fetch,counts=new Map(),fetches=[],missing=new Set(['thunder-crack-v1','vortex-wind-v1']);
 const ctx={state:'running',currentTime:0,decodeAudioData:async()=>({duration:4})};
 const sound=new FireworkSoundscape({audio:{ctx,master:{},muted:false},entryGame:{music:{volume:.55,muted:false}}});
 try{
  globalThis.fetch=async(url,options)=>{
   const name=Object.entries(FIREWORK_RECORDINGS).find(([,path])=>path===url)?.[0];assert(name);
   const count=(counts.get(name)||0)+1;counts.set(name,count);
   fetches.push({name,cache:options?.cache});
   // An error response may itself be in the HTTP cache. Repeating force-cache
   // must not magically recover simply because this fixture was called twice.
   return{ok:!missing.has(name)||(count>1&&options?.cache==='reload'),status:503,arrayBuffer:async()=>new ArrayBuffer(4)};
  };
  await sound.prepare();assert.equal(sound.buffers.size,5);assert.equal(sound.ready,false);
  const requests=[...counts.values()].reduce((a,b)=>a+b,0);assert.equal(requests,7);
  assert(fetches.every(request=>request.cache==='force-cache'),'The initial passive preload can reuse the HTTP cache');
  // Pin the cooldown to avoid wall-clock timing assumptions on slow CI workers.
  sound.retryAt=Date.now()+60000;await sound.prepare();
  assert.equal([...counts.values()].reduce((a,b)=>a+b,0),requests,'Passive preparation respects the failed-load cooldown');
  const f=fixture([]);f.game.night.fireworkSound=sound;await f.run();
  assert(sound.ready);assert.equal(f.state.launches,1);assert.equal(sound.assetErrors.length,0);
  for(const [name,count] of counts)assert.equal(count,missing.has(name)?2:1,'Only missing assets should be fetched again');
  assert.deepEqual(new Set(fetches.slice(requests).map(request=>request.name)),missing,'The retry excludes all successfully decoded clips');
  assert(fetches.slice(requests).every(request=>request.cache==='reload'),'A retry bypasses cached HTTP errors for each missing clip');
  await sound.prepare({retry:true});assert.equal(fetches.length,9,'A complete decoded cache must not reload successful recordings');
  checks.push('the real loader bypasses failed-preload cooldown for a deliberate request and refetches only missing assets');
  checks.push('missing clips bypass cached HTTP errors; initial HTTP cache and successful decoded clips remain reusable');
 }finally{sound.dispose();globalThis.fetch=previousFetch}
}
console.log(JSON.stringify({passed:true,checks,maximumAttemptsPerRequest:2,subjectiveAudioAssessment:false}));
