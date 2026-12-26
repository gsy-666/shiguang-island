import assert from 'node:assert/strict';
import * as E from '../src/engine/index.js';
import {journeyStage} from '../src/manor-v1/JourneyGuide.js';
import {JourneyCamera} from '../src/manor-v1/JourneyCamera.js';
const state={birthdayCompleted:false,indoor:false,cardClaimed:false,birthdayNight:false,fireworksCompleted:false,photoAvailable:false,giftDeclined:false};
assert.equal(journeyStage(state),'arrival');assert.equal(journeyStage({...state,indoor:true}),'candles');
assert.equal(journeyStage({...state,birthdayCompleted:true}),'gift');
assert.equal(journeyStage({...state,birthdayCompleted:true,giftDeclined:true}),'night');
assert.equal(journeyStage({...state,birthdayCompleted:true,cardClaimed:true}),'night');
assert.equal(journeyStage({...state,birthdayCompleted:true,birthdayNight:true}),'sky');
assert.equal(journeyStage({...state,birthdayCompleted:true,birthdayNight:true,fireworksCompleted:true}),'photo');
assert.equal(journeyStage({...state,birthdayCompleted:true,birthdayNight:true,fireworksCompleted:true,photoAvailable:true}),'wander');
assert.equal(journeyStage({...state,photoAvailable:true}),'arrival','old picture cannot advance an incomplete birthday');
let now=1000,reduced=false;Object.defineProperty(performance,'now',{configurable:true,value:()=>now});globalThis.innerWidth=1280;globalThis.innerHeight=800;globalThis.matchMedia=()=>({matches:reduced});
try{
 const game={yaw:.2,pitch:.1,distance:4,app:{camera:new E.PerspectiveCamera(),player:{position:new E.Vector3(0,0,0)}},cameraPos:null,camera(){this.app.camera.position.set(0,2,4);this.app.camera.lookAt(new E.Vector3(0,1.25,0))}};game.camera();
 const cue=new JourneyCamera(game),target=new E.Vector3(0,1,0),focus=new E.Vector3(1,1,-1);cue.begin('cake');const original=cue.saved;now=1300;cue.focus(focus,target,{x:.1,y:0,w:1,h:1});assert.equal(cue.phase,'in');assert.equal(cue.elapsed,.3);assert(game.app.camera.position.distanceTo(focus)>.1);
 cue.begin('cake');assert.equal(cue.saved,original,'redraw does not replace snapshot');assert.equal(cue.elapsed,.3);now=20000;cue.resetClock();now=20300;cue.focus(focus,target);assert.equal(cue.phase,'hold');assert.equal(cue.elapsed,.6,'paused interval excluded');
 cue.leave();assert.equal(game.yaw,.2);now=20525;game.camera();cue.returnFrame();assert.equal(cue.phase,'out');assert.equal(cue.elapsed,.225);const before=game.app.camera.position.clone();cue.cancelReturn('input');assert.equal(cue.phase,'idle');assert.equal(game.app.camera.position.distanceTo(before),0);const manualYaw=game.yaw;now=23000;cue.returnFrame();assert.equal(game.yaw,manualYaw,'old return never replays after cancellation');
 cue.begin('stars');cue.leave();now+=450;game.camera();cue.returnFrame();assert.equal(cue.phase,'idle');assert.equal(game.app.camera.view?.enabled||false,false);
 cue.begin('cake');now+=300;cue.focus(focus,target,{x:.1,y:0,w:1,h:1});cue.leave();now+=150;game.camera();cue.returnFrame();const currentFacing=game.app.camera.quaternion.clone(),currentPosition=game.app.camera.position.clone(),currentView={...game.app.camera.view};cue.cancelReturn('mouse');game.app.camera.position.copy(currentPosition);game.app.camera.lookAt(game.app.player.position.clone().add(new E.Vector3(0,1.25,0)));cue.followFrame();assert(game.app.camera.quaternion.angleTo(currentFacing)<1e-6,'cancel preserves actual orientation rather than snapping toward player');assert.deepEqual(game.app.camera.view,currentView);const handoff=cue.manualRotation.clone();now+=2000;cue.returnFrame();assert.deepEqual(cue.manualRotation.toArray(),handoff.toArray(),'no automatic orientation pullback');cue.abandon('photo-compose');assert.equal(cue.manualRotation,null);
 cue.begin('cake');now+=300;cue.focus(focus,target);cue.leave();now+=100;game.camera();cue.returnFrame();const interrupted=game.app.camera.position.clone(),interruptedView=game.app.camera.view?{...game.app.camera.view}:null;cue.begin('cake');assert.equal(game.app.camera.position.distanceTo(interrupted),0,'rapid reentry keeps the current pose');assert.equal(cue.from.position.distanceTo(interrupted),0);assert.deepEqual(cue.from.view,interruptedView?.enabled?{x:interruptedView.offsetX/interruptedView.fullWidth,y:interruptedView.offsetY/interruptedView.fullHeight,w:interruptedView.width/interruptedView.fullWidth,h:interruptedView.height/interruptedView.fullHeight}:null);
 cue.abandon('photo-compose');assert.equal(game.app.camera.position.distanceTo(interrupted),0,'higher priority composition receives actual position');assert.equal(cue.phase,'idle');
 reduced=true;cue.begin('cake');cue.focus(focus,target);assert.equal(cue.phase,'hold');cue.leave();game.camera();cue.returnFrame();assert.equal(cue.phase,'idle');
 console.log(JSON.stringify({status:'pass',existingFactsOnly:true,snapshotOnce:true,activeClock:true,cancelDoesNotReplay:true,reducedMotion:true,method:'Unit state/camera fixture; actual browser checked separately'}));
}finally{delete performance.now;delete globalThis.innerWidth;delete globalThis.innerHeight;delete globalThis.matchMedia}
