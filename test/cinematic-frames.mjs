import assert from 'node:assert/strict';
import {CinematicFrames} from '../src/core/CinematicFrames.js';

function fixture(){
 const count={game:0,audio:0,input:0,render:0,submit:0,ui:0,heldSamples:0};
 const app={engine:{onResize:[]},entryGame:{ready:true,owner:'play',cinematic:{active:false,phase:'idle'},update(){count.game++}},
  gpu:{encoder:null,submit(){count.submit++;this.encoder=null}},post:{_hasPrev:true,motionBlur:{_hasPrev:true},taau:{_needsRestart:false}},
  settings:{renderScale:1,clouds:true,shadows:2048,audioVolume:.8},_fps:{lastAt:4,acc:1,n:2,worst:3},input:{endFrame(){count.input++}},updateAudio(){count.audio++},ui:{update(){count.ui++}},performanceReport:{sample(at,rendered){assert.equal(rendered,false);count.heldSamples++}}};
 const f=new CinematicFrames(app),tick=()=>{if(!f.update(.016)){count.render++;app.entryGame.update(.016);app.input.endFrame();f.didRender()}};
 return{app,f,tick,count};
}
let tests=0;const check=(name,fn)=>{fn();tests++;console.log('PASS '+name)};
check('desktop play, invitation and pause continue drawing at full quality',()=>{const x=fixture();for(const owner of['play','start','pause','seat','sunrise']){x.app.entryGame.owner=owner;x.tick()}assert.equal(x.count.render,5);assert.equal(x.app.settings.renderScale,1)});
check('opaque CG retains image while controller, audio and input run once per tick',()=>{const x=fixture();x.tick();Object.assign(x.app.entryGame.cinematic,{active:true,phase:'film'});for(let i=0;i<60;i++)x.tick();assert.equal(x.count.render,1);assert.equal(x.count.game,61);assert.equal(x.count.input,61);assert.equal(x.count.audio,60);assert.equal(x.f.heldFrames,60)});
check('startup and resize require a real frame even when a film covers the scene',()=>{const x=fixture();Object.assign(x.app.entryGame.cinematic,{active:true,phase:'film'});x.tick();x.tick();assert.equal(x.count.render,1);x.app.engine.onResize[0]();x.tick();x.tick();assert.equal(x.count.render,2);x.app.entryGame.ready=false;x.tick();assert.equal(x.count.render,3)});
check('fade draws immediately and resets temporal history without double updating',()=>{const x=fixture();x.tick();Object.assign(x.app.entryGame.cinematic,{active:true,phase:'film'});x.tick();x.app.entryGame.cinematic.phase='out';x.tick();assert.equal(x.count.render,2);assert.equal(x.count.game,3);assert.equal(x.app.post._hasPrev,false);assert.equal(x.app.post.motionBlur._hasPrev,false);assert.equal(x.app.post.taau._needsRestart,true);assert.equal(x.app._fps.lastAt,null)});
check('skip or failure returns to normal rendering on the next frame',()=>{const x=fixture();x.tick();Object.assign(x.app.entryGame.cinematic,{active:true,phase:'film'});x.tick();x.app.entryGame.cinematic.active=false;x.tick();assert.equal(x.count.render,2);assert.equal(x.count.game,3);assert(!x.f.held)});
check('pending GPU uploads are submitted once; empty held frames submit nothing',()=>{const x=fixture();x.tick();Object.assign(x.app.entryGame.cinematic,{active:true,phase:'film'});x.app.gpu.encoder={};x.tick();x.tick();assert.equal(x.count.submit,1);assert.equal(x.app.gpu.encoder,null)});
check('CG finishing during its update is not updated twice and next tick resumes',()=>{const x=fixture();x.tick();Object.assign(x.app.entryGame.cinematic,{active:true,phase:'film'});x.app.entryGame.update=()=>{x.count.game++;x.app.entryGame.cinematic.active=false};x.tick();assert.equal(x.count.game,2);assert.equal(x.count.render,1);x.tick();assert.equal(x.count.game,3);assert.equal(x.count.render,2)});
check('mobile welcome and pause retain one full-quality scene while UI, audio and input continue once per tick',()=>{
 for(const owner of ['start','pause']){
  const x=fixture(),quality=structuredClone(x.app.settings);x.app.villaMobilePerformance=true;x.app.entryGame.owner=owner;
  x.tick();for(let i=0;i<60;i++)x.tick();
  assert.equal(x.count.render,1);assert.equal(x.count.game,61);assert.equal(x.count.input,61);assert.equal(x.count.audio,60);assert.equal(x.count.ui,60);assert.equal(x.count.heldSamples,60);
  assert.equal(x.f.heldReason,owner);assert.equal(x.f.heldMobileFrames,60);assert.equal(x.f.heldFilmFrames,0);assert.deepEqual(x.app.settings,quality);
 }
});
check('mobile gameplay, seated views, letters and every non-film CG phase still render',()=>{
 const x=fixture();x.app.villaMobilePerformance=true;
 for(const owner of ['play','seat','letter','together','time','sunrise']){x.app.entryGame.owner=owner;x.tick()}
 assert.equal(x.count.render,6);assert.equal(x.f.heldMobileFrames,0);
 x.app.entryGame.owner='pause';Object.assign(x.app.entryGame.cinematic,{active:true,phase:'in'});
 for(const phase of ['in','out','wait','loading']){x.app.entryGame.cinematic.phase=phase;x.tick()}
 assert.equal(x.count.render,10);assert.equal(x.f.heldFrames,0);
});
check('mobile startup, resize and gameplay resume render immediately and reset held history',()=>{
 const x=fixture();x.app.villaMobilePerformance=true;x.app.entryGame.owner='start';x.app.entryGame.ready=false;
 x.tick();x.tick();assert.equal(x.count.render,2);x.app.entryGame.ready=true;x.tick();assert.equal(x.count.render,2);
 x.app.engine.onResize[0]();x.tick();assert.equal(x.count.render,3);assert.equal(x.app.post._hasPrev,false);assert.equal(x.app.post.taau._needsRestart,true);
 x.tick();assert.equal(x.count.render,3);x.app.entryGame.owner='play';x.tick();assert.equal(x.count.render,4);assert.equal(x.f.held,false);assert.equal(x.f.heldReason,null);assert.equal(x.app._fps.lastAt,null);
 assert.equal(x.count.game,6);assert.equal(x.count.input,6);
});
check('movie completion directly into mobile pause refreshes its possibly changed camera once',()=>{
 const x=fixture();x.app.villaMobilePerformance=true;x.tick();Object.assign(x.app.entryGame.cinematic,{active:true,phase:'film'});x.tick();assert.equal(x.f.heldReason,'film');
 x.app.entryGame.cinematic.active=false;x.app.entryGame.owner='pause';x.tick();assert.equal(x.count.render,2);assert.equal(x.f.held,false);x.tick();assert.equal(x.count.render,2);assert.equal(x.f.heldReason,'pause');
 assert.equal(x.f.heldFilmFrames,1);assert.equal(x.f.heldMobileFrames,1);assert.equal(x.count.game,4);assert.equal(x.count.input,4);
});
check('mobile held updates may start a CG without double updating; its next fade tick renders',()=>{
 const x=fixture();x.app.villaMobilePerformance=true;x.app.entryGame.owner='start';x.tick();
 x.app.entryGame.update=()=>{x.count.game++;Object.assign(x.app.entryGame.cinematic,{active:true,phase:'in'})};
 x.tick();assert.equal(x.count.game,2);assert.equal(x.count.render,1);x.tick();assert.equal(x.count.game,3);assert.equal(x.count.render,2);assert.equal(x.f.held,false);
});
check('mobile held frames flush pending uploads without scheduling hidden world renders',()=>{
 const x=fixture();x.app.villaMobilePerformance=true;x.app.entryGame.owner='pause';x.tick();x.app.gpu.encoder={};x.tick();x.tick();
 assert.equal(x.count.render,1);assert.equal(x.count.submit,1);assert.equal(x.count.audio,2);assert.equal(x.count.ui,2);assert.equal(x.count.heldSamples,2);
});
console.log(JSON.stringify({passed:tests,scope:'frame scheduling; not GPU or gameplay performance'}));
