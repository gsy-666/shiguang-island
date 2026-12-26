import {Vector3} from '../engine/index.js';

export function canSeaSimulate(g){return g.owner==='play'&&!g.orientationSuspended&&!g.cinematic?.active&&!globalThis.document?.hidden}
// Manor walking rejects ground below .2 m. Keep the native wading controller
// until both feet are supported on dry ground, with a small shoreline margin.
function hasShoreSupport(p,minHeight){
 if(p.mode!=='walk'||!p.grounded||!p.position.toArray().every(Number.isFinite))return false;
 const ground=p.groundAt(p.position.x,p.position.z,p.position.y+.42);
 return Number.isFinite(ground)&&ground>=minHeight&&Math.abs(p.position.y-ground)<.06;
}
export function canResumeShoreWalk(p){return hasShoreSupport(p,.25)}
// Use the actual deck exits, transformed with the boat, so either shore-side
// landing remains reachable after the native walker hands control to Manor.
const boardingPoint=new Vector3(),boardingEye=new Vector3(),boardingRay=new Vector3();
export function nearSeaBoardingPoint(p){
 // Once ashore, Manor can walk back down to .2 m; its .25 m handoff margin
 // must not remove the return action at that last strip of reachable beach.
 const b=p.boat;if(!b||p.busy||!hasShoreSupport(p,.2))return false;
 boardingEye.copy(p.position);boardingEye.y+=1;
 for(const exit of b.model.exitPoints){
  b.toWorld(exit,boardingPoint);
  if(Math.hypot(boardingPoint.x-p.position.x,boardingPoint.z-p.position.z)>=3.2||Math.abs(boardingPoint.y-p.position.y)>=3.2)continue;
  boardingPoint.y+=.9;boardingRay.subVectors(boardingPoint,boardingEye);
  const distance=boardingRay.length();
  if(distance<.001||!p.colliders||p.colliders.raycast(boardingEye,boardingRay.multiplyScalar(1/distance),distance)>=distance-.05)return true;
 }
 return false;
}
export function seaPrompt(p){
 if(p.mode==='boat')return '离开船舵';
 return {'Take the helm':'坐到船舵前','Board boat':'登上船','Step ashore':'踏上岸边','Jump overboard':'下水游泳'}[p.prompt?.text]||null;
}
// Find a clear mooring near the reef, including the hull footprint, not only its centre.
export function reefMooring(reef,terrain,center){
 for(const dz of [24,32,40,48])for(const dx of [0,-12,12,-24,24]){
  const p=new Vector3(center.x+dx,0,center.z+dz);let clear=true;
  for(let x=-3;x<=3;x+=1.5)for(let z=-5;z<=5;z+=1){if(Math.max(terrain.heightAt(p.x+x,p.z+z),reef.floorHeightAt(p.x+x,p.z+z))>-2.8)clear=false}
  if(clear)return p;
 }
 return null;
}
export function resetSeaBoat(b,point,heading=0){
 b.position.copy(point);b.quaternion.setFromAxisAngle(new Vector3(0,1,0),heading);
 b.velocity.set(0,0,0);b.angular.set(0,0,0);
 for(const key of ['throttle','throttleTarget','steer','rpm','speed','forwardSpeed','thrust','slam','_acc','_age'])b[key]=0;
 b.driven=false;b.moored=true;b.mooring.anchor.copy(point);b.mooring.heading=heading;b.hasWater=false;
 for(const key of ['waterH','waterV','waterOff','hEff','gx','gz'])b[key].fill(0);
 b._qVersion=b.query.version;b._qTime=b.query.resultTime;b.apply();b.queueQueries();
}

// The original deck keeps the visitor inside the rail. The front viewing area
// exposes a deliberate exit; simply walking around must never drop them overboard.
export function bowDivePoint(p){
 const b=p.boat;
 if(!b||p.mode!=='deck'||p.busy||!p.deckGrounded||p.deckPos.z<2.4)return null;
 const point=b.toWorld(new Vector3(0,0,b.model.lines.zBow+.9),new Vector3());
 point.y=b.position.y-.2;
 for(const dx of[-.35,0,.35])for(const dz of[-.35,0,.35]){
  const floor=p.groundAt(point.x+dx,point.z+dz,point.y+1);
  if(!Number.isFinite(floor)||b.position.y-floor<1.8)return null;
 }
 const safe=point.clone();p.colliders?.resolveCapsule(safe,.25,1,0);
 if(safe.distanceToSquared(point)>.0001)return null;
 return point;
}
export function bowDiveIntent(p,input){
 if(!input.hit('Space'))return false;
 const forward=Number(input.down('KeyW'))-Number(input.down('KeyS'));
 const right=Number(input.down('KeyD'))-Number(input.down('KeyA'));
 return Math.cos(p.deckYaw)*forward+Math.sin(p.deckYaw)*right>.35;
}
