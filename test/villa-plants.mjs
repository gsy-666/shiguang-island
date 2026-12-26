import assert from 'node:assert/strict';
import {foldedLeaf,shrubGeometry,flowerGeometry} from '../src/manor-v1/VillaPlants.js';
const shrubs=shrubGeometry();
assert.equal(shrubs.length,2,'one opaque colour batch each');
assert.equal(shrubGeometry(),shrubs,'reuse shrub geometry cache');
const leaves=foldedLeaf();
assert.equal(leaves.index.count/3,16);
const variants=['daisy','pink','blue'];
const all=[leaves,...shrubs];
for(const id of variants){
 const planted=flowerGeometry(id),bloom=flowerGeometry(id,true);
 assert.equal(planted.length,3);assert.equal(bloom.length,3);
 assert.equal(bloom[0].attributes.position.count,planted[0].attributes.position.count*5);
 assert.ok(bloom[1].attributes.position.count>planted[1].attributes.position.count);
 all.push(...planted,...bloom);
}
for(const g of all){
 g.computeBoundingBox();g.computeBoundingSphere();
 assert.ok(Number.isFinite(g.boundingSphere.radius)&&g.boundingSphere.radius>0);
 for(const name of ['position','normal','uv'])assert.ok(g.attributes[name].array.every(Number.isFinite),name);
 assert.ok(g.index.array.every(i=>i<g.attributes.position.count));
 const n=g.attributes.normal;for(let i=0;i<n.count;i++){const length=Math.hypot(n.getX(i),n.getY(i),n.getZ(i));assert.ok(length>.99&&length<1.01);}
}
const triangles=shrubs.reduce((n,g)=>n+g.index.count/3,0);
assert.ok(triangles<=1100,'shrub triangle budget');
console.log(`Villa plants: ${all.length} geometries valid; shrub ${triangles} triangles / 2 draw calls; planted/full flower variants pass`);

