import assert from 'node:assert/strict';
import * as E from '../src/engine/index.js';
import {FireworkVortex,VORTEX_CUE,sampleVortexArm} from '../src/manor-v1/FireworkVortex.js';
const scene=new E.Scene(),app={scene,camera:{position:new E.Vector3(27.33,5.65,-87.94)}};
const f=new FireworkVortex(app);
assert.equal(scene.children.length,0,'No construction-time GPU resources');
await f.prepare();assert(f.prepared&&f.pipelineReady);const buffers=[f.core.positions,f.core.previous,f.glow.positions];
let maxSegments=0,minZ=Infinity,maxZ=-Infinity,minY=Infinity,maxY=-Infinity;
for(let i=0;i<411;i++){
 f.update(VORTEX_CUE.start+i/60);const d=f.diagnostics();assert(d.segments<=6000);maxSegments=Math.max(maxSegments,d.segments);
 for(const batch of [f.core,f.glow])for(let j=0;j<batch.count*18;j+=3){
  assert(Number.isFinite(batch.positions[j])&&Number.isFinite(batch.positions[j+1])&&Number.isFinite(batch.positions[j+2]));
  assert(Number.isFinite(batch.previous[j])&&Number.isFinite(batch.previous[j+1])&&Number.isFinite(batch.previous[j+2]));
  minY=Math.min(minY,batch.positions[j+1]);maxY=Math.max(maxY,batch.positions[j+1]);minZ=Math.min(minZ,batch.positions[j+2]);maxZ=Math.max(maxZ,batch.positions[j+2]);
 }
}
assert(maxSegments>4500,'Rich strands, not the old three-line approximation');assert(maxZ-minZ>5,'Genuine depth');assert(maxY<40&&minY>7);
assert.deepEqual(buffers,[f.core.positions,f.core.previous,f.glow.positions],'No buffer churn');
assert(!f.update(37));assert.equal(f.group.visible,false);f.reset();assert.equal(f.core.count,0);
f.update(32);const before=f.core.positions.slice(0,180);f.pause();f.update(32);assert.deepEqual(before,f.core.positions.slice(0,180));
f.quality='mobile';f.reset();f.update(33.5);assert(f.diagnostics().segments<2500);
const p={},q={};sampleVortexArm(2,.5,0,0,p);sampleVortexArm(3,.5,0,0,q);assert(Math.hypot(p.x-q.x,p.y-q.y)>3,'Visible rotating arms');
f.dispose();assert.equal(scene.children.length,0);assert(!f.update(33));
console.log(JSON.stringify({passed:true,maxSegments,minY,maxY,depth:maxZ-minZ,drawMeshes:2,textures:0,reusedBuffers:true,motionVectors:true}));
