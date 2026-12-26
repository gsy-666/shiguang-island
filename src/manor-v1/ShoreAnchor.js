import * as E from '../engine/index.js';

export function buildShoreAnchor(){
  const m=this.game.manor,g=m.group('private-shore-anchor'),x=30,z=-59.6;
  this.anchorGroup=g;this.anchorColliders=[];
  const floor=(xx,zz)=>this.app.terrainData.heightAt(xx,zz);
  const top=Math.max(...[-1.6,1.6].flatMap(dx=>[-1.5,1.5].map(dz=>floor(x+dx,z+dz))))+.05;
  this.shorePoint=new E.Vector3(x,top,z-.75);
  const ox=x-m.origin.x,oz=z-m.origin.z;
  m.box(g,ox,top-.08-m.origin.y,oz,3.2,.16,3.0,'wood');
  const deck=m.collision(ox,top-.08-m.origin.y,oz,3.2,.16,3.0,{walkable:true,solid:false,tag:'private-shore-anchor'});this.anchorColliders.push(deck);
  for(let zz=-1.3;zz<1.5;zz+=.38)m.box(g,ox,top+.009-m.origin.y,oz+zz,3.10,.018,.045,'deck');
  for(const dx of[-1.45,1.45])for(const dz of[-1.3,1.3]){const base=floor(x+dx,z+dz),h=top-base+.10;m.box(g,ox+dx,base+h/2-m.origin.y,oz+dz,.12,h,.12,'dark')}
  for(const dx of[-1.32,1.32]){
   m.box(g,ox+dx,top+.25-m.origin.y,oz+.95,.09,.5,.09,'dark');
   m.box(g,ox+dx,top+.52-m.origin.y,oz+.95,.21,.07,.21,'wood');
   m.box(g,ox+dx,top+.41-m.origin.y,oz+.95,.13,.14,.13,'warm',{emissive:'#80512b'});
  }
  m.round(g,ox+1.22,top+.75-m.origin.y,oz+.50,.38,.22,.07,'wood',.025);
  const marker=m.mesh(g,new E.TorusGeometry(.065,.012,8,20),ox+1.22,top+.75-m.origin.y,oz+.451,'bronze');marker.rotation.z=.20;
}
