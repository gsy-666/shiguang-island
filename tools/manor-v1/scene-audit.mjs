// CPU reproduction against the actual villa geometry; no browser/profile writes.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import * as E from '../../src/engine/index.js';
import {constrainCamera} from '../../src/birthday/CameraCollision.js';
import {Colliders} from '../../src/world/Colliders.js';

export async function villaFixture(terrainData={heightAt:()=>2.8}){
 const file=path.resolve('src/manor-v1/Villa.js');
 let source=fs.readFileSync(file,'utf8').replace("import content from './author-content.json';",'const content='+fs.readFileSync('src/manor-v1/author-content.json','utf8')+';');
 source=source.replace(/from ['"](\.[^'"]+)['"]/g,(_,p)=>'from '+JSON.stringify(pathToFileURL(path.resolve(path.dirname(file),p)).href));
 const {Villa}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const app={scene:new E.Scene(),camera:new E.PerspectiveCamera(),colliders:new Colliders(),terrainData};
 return{app,villa:new Villa(app)};
}
export function cameraMethod(){
 const source=fs.readFileSync('src/birthday/Prototype.js','utf8').replace(/\r/g,'');
 const match=source.match(/ camera\(dt\)\{([\s\S]*?)\n \}\n diagnostics/);
 if(!match)throw Error('Camera method changed; review the source extraction');
 return new Function('E','constrainCamera','return function(dt){'+match[1]+'\n}')(E,constrainCamera);
}
export function walkProbe(app,start,delta){
 const p=new E.Vector3(...start),trail=[p.toArray()];
 for(let i=0;i<100;i++){
  const old=p.clone();p.x+=delta[0]/100;p.z+=delta[1]/100;
  app.colliders.resolveCapsule(p,.25,1.75,.4);
  const h=Math.max(app.terrainData.heightAt(p.x,p.z),app.colliders.groundHeightAt(p.x,p.z,old.y+.42));
  if(h<.2||h-old.y>.42)p.copy(old);else p.y=h;
  trail.push(p.toArray());
 }
 return{start,end:p.toArray(),maxDrop:Math.max(...trail.slice(1).map((p,i)=>trail[i][1]-p[1])),trail};
}
async function main(){
 const {app,villa}=await villaFixture(),reports=[];
 const cases=[
  ['balcony-east',[31.7,6.6,-97],[1.5,0]],
  ['balcony-north',[31.2,6.6,-95.3],[0,1.2]],
  ['stairs-east',[21.82,4.82,-96.0],[1.5,0]],
  ['stairs-west',[21.82,4.82,-96.0],[-1.5,0]],
  ['bed',[27.35,6.6,-96.2],[0,-1.6]],
  ['music-table',[30.15,6.6,-97.2],[0,-1.0]],
 ];
 for(const[name,start,delta]of cases)reports.push({name,...walkProbe(app,start,delta)});
 const camera=cameraMethod(),views=[];
 for(const start of [[25,3.4,-98.2],[29,3.4,-97],[23.5,6.6,-96],[30.2,6.6,-97.5]]){
  const g={app,owner:'play',yaw:0,pitch:.62,distance:6,cameraPos:null};app.player={position:new E.Vector3(...start)};villa.update(app.player.position);
  for(let i=0;i<8;i++){g.yaw=i*Math.PI/4;g.cameraPos=null;camera.call(g,1/60);views.push({player:start,yaw:g.yaw,camera:app.camera.position.toArray(),aboveVisibleRoof:villa.groups['deep-eaves'].visible&&app.camera.position.y>9.15,insideUpperSlab:app.camera.position.y>6.38&&app.camera.position.y<6.6})}
 }
 const out=process.argv[2];if(!out)throw Error('Output JSON required');
 fs.writeFileSync(out,JSON.stringify({method:'Actual Villa and Colliders CPU fixture; terrain held at 2.8m to isolate built surfaces. Walking uses production capsule and height-query sequence; camera uses current production method.',walking:reports,views},null,2));
 console.log(JSON.stringify({walking:reports.map(({name,start,end,maxDrop})=>({name,start,end,maxDrop})),views:views.length,aboveRoof:views.filter(x=>x.aboveVisibleRoof).length,insideSlab:views.filter(x=>x.insideUpperSlab).length},null,2));
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.resolve('tools/manor-v1/scene-audit.mjs'))await main();
