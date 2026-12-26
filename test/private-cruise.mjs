import assert from 'node:assert/strict';
import {PrivateLaunch,LAUNCH} from '../src/manor-v1/PrivateLaunch.js';
import {PrivateCruise} from '../src/manor-v1/PrivateCruise.js';
import {Vector3} from '../src/engine/index.js';

const launch=new PrivateLaunch();launch.group.updateWorldMatrix(true,true);let low=Infinity,triangles=0;
launch.group.traverse(o=>{if(!o.geometry)return;const p=o.geometry.attributes.position;for(let i=0;i<p.count;i++){const v=new Vector3(p.getX(i),p.getY(i),p.getZ(i)).applyMatrix4(o.matrixWorld);assert.ok(v.toArray().every(Number.isFinite));low=Math.min(low,v.y)}triangles+=(o.geometry.index?.count??p.count)/3});
assert.ok(low>=-.221,'All actual geometry respects the declared shallow draft');assert.equal(LAUNCH.length,4.6);
const ctl=Object.create(PrivateCruise.prototype);Object.assign(ctl,{state:'outbound',z:-16,yaw:0,heave:0,pitch:0,roll:0,speed:0,travel:0,blockedMoves:0,events:[],game:{save(){}},clearance:()=>1});
for(let t=0;t<45;t+=1/60)ctl.advance(1/60);assert.equal(ctl.state,'rest');assert.equal(ctl.z,30);
ctl.state='turn-home';for(let t=0;t<100;t+=1/60)ctl.advance(1/60);
assert.equal(ctl.state,'docked');assert.equal(ctl.z,-16);assert.equal(ctl.returned,true);assert.ok(Math.abs(ctl.travel-92)<.01);
ctl.state='outbound';ctl.clearance=()=>-.1;const before=ctl.z;ctl.advance(.1);assert.equal(ctl.z,before);assert.equal(ctl.state,'rest','Unsafe motion must stop, never cross the floor');assert.equal(ctl.blockedMoves,1);
console.log(JSON.stringify({status:'pass',triangles,lowestGeometryY:low,continuousRoundTrip:92,unsafeMotionStopped:true}));
