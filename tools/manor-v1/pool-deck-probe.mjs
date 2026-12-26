import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import * as E from '../../src/engine/index.js';
import {TerrainData} from '../../src/world/TerrainData.js';
import {Village} from '../../src/world/Village.js';
import {Rand} from '../../src/world/Props.js';
import {mulberry32} from '../../src/util/Noise.js';
import {villaFixture} from './scene-audit.mjs';

export async function poolFixture(){
 const terrain=new TerrainData(),village=Object.create(Village.prototype);
 village.terrain=terrain;
 const specs=village._layout(new Rand(mulberry32(90210)));
 specs.houses=specs.houses.filter(h=>!['A','B','S3'].includes(h.name));
 village._flattenPads(specs);
 return villaFixture(terrain);
}
export function walk(app,start,target){
 const p=new E.Vector3(...start),trail=[p.toArray()];
 const steps=Math.max(1,Math.ceil(Math.hypot(target[0]-p.x,target[1]-p.z)/.025));
 const dx=(target[0]-p.x)/steps,dz=(target[1]-p.z)/steps;
 for(let n=0;n<steps;n++){
  const old=p.clone();p.x+=dx;p.z+=dz;
  app.colliders.resolveCapsule(p,.25,1.75,.4);
  const h=Math.max(app.terrainData.heightAt(p.x,p.z),app.colliders.groundHeightAt(p.x,p.z,old.y+.42));
  if(h<.2||h-old.y>.42||old.y-h>.6)p.copy(old);else p.y=h;
  trail.push(p.toArray());
 }
 return {end:p.toArray(),trail};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const {app}=await poolFixture(),cases=[];
 for(const z of [-90.6,-87.5,-86,-84.3]){
  const start=[25.15,app.terrainData.heightAt(25.15,z),z];
  const r=walk(app,start,[27.5,z]);
  cases.push({start,end:r.end,deckTop:3.4,burial:3.4-r.end[1],enteredDeck:r.end[0]>25.85,trail:r.trail});
 }
 fs.writeFileSync(process.argv[2],JSON.stringify({method:'Production procedural terrain with village pad flattening and formal house exclusions; actual Villa / Colliders; Game 0.42 m climb and 0.6 m drop limits.',cases},null,2));
 console.log(JSON.stringify(cases.map(({trail,...c})=>c),null,2));
}
