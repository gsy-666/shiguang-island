import assert from 'node:assert/strict';
import {WALK_NODES,WALK_EDGES,WALK_TARGETS} from '../src/manor-v1/WalkPaths.js';
import {planWalk,walkBearing,walkMarks} from '../src/manor-v1/WalkNavigation.js';
let checkedRoutes=0;
for(const[key,target]of Object.entries(WALK_TARGETS))for(const p of WALK_NODES){const before=p.slice(),r=planWalk(p,key);assert(r&&r.point.every(Number.isFinite)&&Number.isFinite(r.remaining));assert.equal(r.path.at(-1),target);assert.deepEqual(p,before);for(let i=1;i<r.path.length;i++)assert(WALK_EDGES.some(([a,b])=>a===r.path[i-1]&&b===r.path[i]||b===r.path[i-1]&&a===r.path[i]));checkedRoutes++}
const upstairs=planWalk([30.45,3.4,-98.75],'music');assert(!upstairs.arrived);assert(upstairs.path.some(i=>WALK_NODES[i][0]===21.82),'ground floor to music must use left stairs');assert(upstairs.remaining>15);
const down=planWalk(WALK_NODES[WALK_TARGETS.music],'letter');assert(down.path.some(i=>WALK_NODES[i][0]===21.82));
assert.equal(planWalk(null,'cake'),null);assert.equal(planWalk([NaN,0,0],'cake'),null);assert.equal(planWalk([0,0,0],'missing'),null);
assert(Math.abs(walkBearing([0,0,0],[0,0,-10],0))<1e-6);assert(Math.abs(walkBearing([0,0,0],[10,0,0],-Math.PI/2))<1e-6);assert.equal(walkBearing([0,0,0],[10,0,0],0),Math.PI/2);
const story={fireworksSeen:true,flowerPlanted:true,birthdayStarDiscovered:false,unknownPrivate:'preserve'},g={birthdayCompleted:false,story,memorial:{progress:{cardClaimed:false},record:{},photoEphemeral:true}};const before=JSON.stringify(g);
assert.deepEqual(walkMarks(g).map(([id])=>id),['flower']);assert.equal(JSON.stringify(g),before,'reading the journal cannot write progress');g.story.fireworksCompleted=true;g.memorial.photoEphemeral=false;assert.deepEqual(walkMarks(g).map(([id])=>id),['flower','fireworks','photo']);
console.log(JSON.stringify({status:'pass',checkedRoutes,stairsBothDirections:true,existingFactsOnly:true,cameraRelativeBearing:true,method:'Graph and facts unit checks; corridor anchors are from prior real walking route'}));
