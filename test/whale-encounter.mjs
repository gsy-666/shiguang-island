import assert from 'node:assert/strict';
import {Vector3,PerspectiveCamera,Ray,Box3,Quaternion,Euler} from '../src/engine/index.js';
import {WhaleBrain} from '../src/world/marine/WhaleBrain.js';
import {BoatModel} from '../src/world/BoatModel.js';
import {TerrainData} from '../src/world/TerrainData.js';
import {WhaleEncounter,whaleMooring} from '../src/manor-v1/WhaleEncounter.js';

globalThis.document={hidden:false};
const terrain=new TerrainData();
const brain=new WhaleBrain({terrain});
const nativeUpdate=function(dt){this.brain.update(dt)};
const app={
 terrainData:terrain,reef:{floorHeightAt:()=>-Infinity},
 whale:{brain,ready:true,update:nativeUpdate},
 settings:{timeOfDay:21.25,timeSpeed:.07},camera:new PerspectiveCamera(),
 player:{position:new Vector3(),mode:'deck',deckYaw:0,pitch:0,deckPos:new Vector3(),deckVel:new Vector3(),deckToWorld(){},deckBase(out){return out.setFromAxisAngle(new Vector3(0,1,0),Math.PI)},updateDeck(){},leaveHelm(){this.mode='deck'}},
 boatCtl:{model:new BoatModel(),getYaw(){return 0}},audio:{engineStop(){}},
};
const game={app,owner:'play',resetInput(){},night:{setTime(hour){app.settings.timeOfDay=hour;app.settings.timeSpeed=0;return true},cancelTime(){}}};
const encounter=new WhaleEncounter(game),checks=[];
const plan=await encounter.prepare();assert(plan);assert(plan.minDepth>3);assert(plan.routeDistance>=27);
// Densely sample between production's grid samples, including the rotated corners.
let minimum=Infinity;
for(let x=-3;x<=3;x+=.25)for(let z=-6;z<=6;z+=.25){
 const c=Math.cos(plan.heading),s=Math.sin(plan.heading),h=terrain.heightAt(plan.point.x+c*x+s*z,plan.point.z-s*x+c*z);minimum=Math.min(minimum,-h);
}
assert(minimum>3);
const sampledRoute=new Vector3();let clearance=Infinity;
for(let u=0;u<brain.length;u+=.25){brain.routeAt(u,sampledRoute);clearance=Math.min(clearance,Math.hypot(sampledRoute.x-plan.point.x,sampledRoute.z-plan.point.z))}
assert(clearance>=27);
assert.equal(whaleMooring(brain,{heightAt:()=>-2.99},app.reef),null);
assert.equal(whaleMooring(brain,terrain,{floorHeightAt:()=>-.6}),null);
checks.push('Real TerrainData and native route: rotated 6 x 12 m berth depth > 3 m, whole-loop clearance >= 27 m; shallow terrain/coral rejected');

assert.equal(app.settings.timeOfDay,21.25);assert.equal(brain.state,'cruise');
game.owner='transfer';assert(encounter.onArrive());assert.equal(encounter.savedHour,21.25);assert.equal(app.settings.timeOfDay,15.5);assert.equal(app.settings.timeSpeed,0);assert(!encounter.onArrive());
app.player.position.copy(plan.point);app.camera.position.copy(plan.point).setY(2.6);
assert.equal(encounter.focusCamera(),false);assert(encounter.focusCamera({arrival:true}));
const stateBefore={u:brain.u,y:brain.y,time:brain.time,elapsed:encounter.elapsed};
for(let i=0;i<180;i++){app.whale.update(1/60);encounter.update(1/60)}
assert.deepEqual({u:brain.u,y:brain.y,time:brain.time,elapsed:encounter.elapsed},stateBefore);
checks.push('Preparing changes neither whale nor time; arrival uses a single retained brain, daylight, and freezes through the transfer fade');

game.owner='play';let firstBlow=null,blows=0;brain.onBlow=()=>{blows++;if(firstBlow===null)firstBlow=encounter.elapsed};
for(let i=0;i<12*60;i++){app.whale.update(1/60);encounter.update(1/60)}
assert(blows>=1);assert(firstBlow>9&&firstBlow<11);assert(encounter.sawBlow);assert(brain.backDepth<1.5);
assert(Math.hypot(brain.position.x-plan.point.x,brain.position.z-plan.point.z)<65);
checks.push('Actual WhaleBrain native sequence rises and emits onBlow within 11 seconds in clear view of the berth');

let resetCalls=0,deckUpdateCalls=0;game.resetInput=()=>{resetCalls++};app.player.updateDeck=()=>{deckUpdateCalls++};
const visitorFeet=app.player.deckPos.toArray();encounter.focusCamera();
for(let i=0;i<15*60;i++){
 const beforeYaw=app.player.deckYaw,beforeFeet=app.player.deckPos.clone();
 encounter.observeNativeInput(beforeYaw,beforeFeet);app.whale.update(1/60);encounter.update(1/60);
 assert(encounter.tracking);assert(Math.abs(Math.atan2(Math.sin(app.player.deckYaw-beforeYaw),Math.cos(app.player.deckYaw-beforeYaw)))<.02,'Tracking must turn gently');
 const target=encounter.guidance().target.clone().sub(app.camera.position).normalize();
 assert(new Vector3(0,0,-1).applyQuaternion(app.camera.quaternion).dot(target)>.99,'The moving whale should stay near the centre');
}
assert.deepEqual(app.player.deckPos.toArray(),visitorFeet);assert.equal(resetCalls,0);assert.equal(deckUpdateCalls,0);
for(const intent of ['horizontal-look','vertical-look','walk']){
 encounter.focusCamera();const beforeYaw=app.player.deckYaw,beforeFeet=app.player.deckPos.clone();
 if(intent==='horizontal-look')app.player.deckYaw+=.15;
 else if(intent==='vertical-look')app.player.pitch+=.1;
 else app.player.deckPos.x+=.05;
 encounter.observeNativeInput(beforeYaw,beforeFeet);assert.equal(encounter.tracking,false,intent+' must cancel tracking');
 const yaw=app.player.deckYaw,pitch=app.player.pitch;
 for(let i=0;i<60;i++){app.whale.update(1/60);encounter.update(1/60)}
 assert.equal(app.player.deckYaw,yaw);assert.equal(app.player.pitch,pitch);
 encounter.focusCamera();assert(encounter.tracking,'A deliberate look-at action must re-enable tracking');
}
checks.push('Gentle camera tracking keeps the moving whale centred without resetting input or moving feet; horizontal/vertical look and walking cancel it, and focus re-enables it');

for(const block of ['pause','cinematic','hidden','orientation']){
 game.owner=block==='pause'||block==='cinematic'?block:'play';document.hidden=block==='hidden';game.orientationSuspended=block==='orientation';
 const before={u:brain.u,y:brain.y,time:brain.time,elapsed:encounter.elapsed,camera:app.camera.quaternion.toArray()};
 for(let i=0;i<240;i++){app.whale.update(1/60);encounter.update(1/60)}
 assert.deepEqual({u:brain.u,y:brain.y,time:brain.time,elapsed:encounter.elapsed,camera:app.camera.quaternion.toArray()},before);
}
game.owner='play';document.hidden=false;game.orientationSuspended=false;
for(let i=0;i<190*60;i++){app.whale.update(1/60);encounter.update(1/60)}
assert(encounter.sawFluke);assert.equal(encounter.state,'complete');assert.equal(encounter.guidance().stage,'complete');
encounter.stop();assert.equal(app.settings.timeOfDay,21.25);assert.equal(app.settings.timeSpeed,.07);assert.equal(app.whale.update,nativeUpdate);assert.equal(encounter.savedHour,null);
const timeBefore=brain.time;app.whale.update(.1);assert(brain.time>timeBefore);
checks.push('Pause, CG, hidden tab and orientation suspend the encounter; native fluke dive completes; stopping restores daylight preference, speed and ordinary wildlife updates');

let release,requests=0;
app.whale.ready=false;app.whaleLoader={request(){requests++;return new Promise(resolve=>{release=resolve})}};
const cancelled=encounter.prepare();await Promise.resolve();assert(encounter.isPreparing);encounter.stop();assert.equal(await cancelled,null);assert.equal(encounter.state,'idle');
release(true);await Promise.resolve();await Promise.resolve();assert.equal(encounter.state,'idle');assert.equal(encounter.onArrive(),false);assert.equal(app.settings.timeOfDay,21.25);
checks.push('Cancelling during a real pending Promise resolves immediately and a late successful load cannot revive or teleport the encounter');

const timedOut=encounter.prepare({timeoutMs:5});assert.equal(await timedOut,null);assert.equal(encounter.state,'failed');assert.match(encounter.error,/重试/);release(true);await Promise.resolve();await Promise.resolve();assert.equal(encounter.state,'failed');assert.equal(encounter.onArrive(),false);
app.whaleLoader.request=async()=>{throw Error('network failure')};assert.equal(await encounter.prepare(),null);assert.equal(encounter.state,'failed');
app.whaleLoader.request=async()=>{app.whale.ready=true;return true};assert(await encounter.prepare());assert.equal(encounter.state,'ready');encounter.stop();
checks.push('Timed-out and rejected loads are retryable, late completions cannot arrive, and a later successful retry yields a safe berth');

// A camera direction test cannot detect a wall in front of the whale. Check the
// native collider boxes AND the actual rendered boat triangles (including the
// lifejackets, cabin frames and deck gear absent from the rough collider boxes).
const model=app.boatCtl.model;model.group.updateMatrixWorld(true);
const meshes=Object.values(model.meshes).map(mesh=>{
 const geometry=mesh.geometry,position=geometry.attributes.position;
 const vertices=Array.from({length:position.count},(_,i)=>new Vector3().fromArray(position.array,i*3).applyMatrix4(mesh.matrixWorld));
 return{name:mesh.name,vertices,index:geometry.index?.array,box:new Box3().setFromPoints(vertices)};
});
const colliderBoxes=model.colliders.map(c=>({name:c.tag,box:new Box3(c.center.clone().sub(c.half),c.center.clone().add(c.half))}));
function occluder(eye,target){
 const ray=new Ray(eye.clone(),target.clone().sub(eye).normalize()),hit=new Vector3(),distance=eye.distanceTo(target);
 for(const {name,box}of colliderBoxes)if(ray.intersectBox(box,hit)&&eye.distanceTo(hit)<distance)return 'collider:'+name;
 for(const {name,vertices,index,box}of meshes){
  if(!ray.intersectBox(box,hit)||eye.distanceTo(hit)>distance)continue;
  for(let i=0;i<(index?.length??vertices.length);i+=3){
   const a=vertices[index?index[i]:i],b=vertices[index?index[i+1]:i+1],c=vertices[index?index[i+2]:i+2];
   if(ray.intersectTriangle(a,b,c,false,hit)&&eye.distanceTo(hit)<distance)return 'mesh:'+name;
  }
 }
 return null;
}
const deck=model.colliders.find(c=>c.tag==='foredeck'&&Math.abs(c.center.z-2.85)<.01);
const feet=deck.center.clone().setY(deck.center.y+deck.half.y),eye=feet.clone().add(new Vector3(0,1.62,0));
let sightRays=0;
for(const seed of [1,3,7,19]){
 const pass=new WhaleBrain({terrain,seed});pass.u=plan.startU;pass.y=-5;pass.speed=1.5;pass._place(0);pass._startSequence();
 let frames=0;
 do{
  pass.update(.1);frames++;
  if(frames%10!==0)continue;
  for(const [pitch,roll]of [[0,0],[.025,.04],[-.025,-.04]]){
   const inverse=new Quaternion().setFromEuler(new Euler(pitch,plan.heading,roll,'YXZ')).invert();
   for(const offset of [-7,0,7]){
    const target=pass.position.clone().add(new Vector3(Math.sin(pass.yaw)*offset,0,Math.cos(pass.yaw)*offset)).setY(Math.max(0,pass.y+1.2)).sub(plan.point).applyQuaternion(inverse);
    assert.equal(occluder(eye,target),null,`Native boat obstructs whale pass: seed ${seed}, time ${pass.time.toFixed(1)}, body offset ${offset}`);sightRays++;
   }
  }
 }while(pass.seq&&frames<2000);
 assert.equal(pass.seq,null,'The test must cover the complete native surfacing pass');
}
checks.push(`Open foredeck has native walkable support; ${sightRays} rays across four complete native surfacing passes, body ends and mild boat rocking miss all real colliders and rendered boat triangles`);

console.log(JSON.stringify({status:'PASS',checks,berth:plan.point.toArray(),minimumDepth:minimum,routeClearance:clearance,firstBlowSeconds:firstBlow,viewingFeet:feet.toArray(),sightRays},null,2));
