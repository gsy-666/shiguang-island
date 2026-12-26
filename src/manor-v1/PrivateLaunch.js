import * as E from '../engine/index.js';
import {Material} from '../engine/render/Material.js';
import {rod} from '../world/boat/GeoKit.js';

// Original native 4.6 m electric day launch. No licensed external asset or deep propeller.
export const LAUNCH={length:4.6,beam:2.0,draft:.22,deck:.70,berthX:23,berthZ:-16,pierEnd:-15.8};
export class PrivateLaunch{
 constructor(){
  this.group=new E.Group();this.group.name='private-electric-launch';
  this.materials={shell:new Material({color:'#ede8dc',roughness:.32,side:'double'}),teak:new Material({color:'#96704a',roughness:.65,surface:'s.albedo*=0.91+0.055*sin(in.P.z*63.0);'}),trim:new Material({color:'#254e58',roughness:.4}),metal:new Material({color:'#aaa99f',metalness:.7,roughness:.3}),linen:new Material({color:'#d8d2bf',roughness:.92}),glass:new Material({color:'#bad3d0',transparent:true,opacity:.28,depthWrite:false,side:'double',roughness:.15})};
  const station=[];for(let i=0;i<=46;i++){const z=-2.3+i*.1,t=(z+2.3)/4.6,w=z<.9?.87+.13*Math.sin(t*Math.PI):Math.max(.055,Math.sqrt(Math.max(0,1-((z-.9)/1.4)**2))*.96);station.push({z,w})}
  const pos=[],idx=[];
  for(const{z,w}of station){const gate=z>-1.35&&z<-.35;for(const[x,y]of[[-w,.93],[-w*.92,.10],[-w*.48,-.18],[0,-.22],[w*.48,-.18],[w*.92,.10],[w,gate?.70:.93]])pos.push(x,y,z)}
  for(let j=0;j<station.length-1;j++)for(let k=0;k<6;k++){const a=j*7+k,b=a+7;idx.push(a,a+1,b,a+1,b+1,b)}
  const hull=new E.BufferGeometry();hull.setAttribute('position',new E.Float32BufferAttribute(pos,3));hull.setIndex(idx);hull.computeVertexNormals();this.add(hull,'shell');
  // Solid interior sole follows the same outline; separate from the outer hull surface.
  const deck=[],di=[];for(const{z,w}of station){deck.push(-w*.92,.70,z,w*.92,.70,z)}for(let j=0;j<station.length-1;j++){const a=j*2;di.push(a,a+2,a+1,a+1,a+2,a+3)}
  const sole=new E.BufferGeometry();sole.setAttribute('position',new E.Float32BufferAttribute(deck,3));sole.setIndex(di);sole.computeVertexNormals();this.add(sole,'teak');
  this.box(0,.83,-2.26,1.72,.23,.10,'shell');
  for(const side of[-1,1])for(let i=0;i<station.length-1;i++){const a=station[i],b=station[i+1];if(side===1&&a.z>-1.4&&a.z<-.3)continue;this.add(rod(new E.Vector3(side*a.w,.95,a.z),new E.Vector3(side*b.w,.95,b.z),.027,8),'trim')}
  // Bow upholstered bench, aft bench, and a small helm leave a real starboard boarding gate.
  this.box(0,.88,1.10,1.50,.20,.53,'linen',.10);this.box(0,1.10,1.35,1.34,.37,.16,'linen',.08);
  this.box(0,.88,-1.76,1.42,.20,.48,'linen',.09);this.box(0,1.11,-2.04,1.45,.40,.14,'linen',.06);
  this.box(-.45,.97,.10,.48,.53,.40,'shell',.08);this.box(-.45,1.26,.03,.50,.07,.44,'teak',.025);
  const wheel=this.add(new E.TorusGeometry(.16,.018,8,24),'metal');wheel.position.set(-.45,1.29,-.21);wheel.rotation.x=-.45;
  this.box(-.45,1.50,.27,.57,.36,.035,'glass',.01);
  for(const x of[-.72,.72])for(const z of[-1.9,1.5]){const cleat=this.add(rod(new E.Vector3(x-.075,.99,z),new E.Vector3(x+.075,.99,z),.015,8),'metal')}
  for(const z of[-1.45,.85]){const f=this.add(new E.CylinderGeometry(.095,.095,.45,12),'linen');f.position.set(1.03,.48,z)}
  // Twin recessed electric waterjets: the draft remains the hull's 0.22 m.
  for(const x of[-.44,.44]){const jet=this.add(new E.TorusGeometry(.07,.018,8,16),'trim');jet.position.set(x,.04,-2.31)}
 }
 add(geometry,material){const m=new E.Mesh(geometry,this.materials[material]);m.castShadow=material!=='glass';m.receiveShadow=true;this.group.add(m);return m}
 box(x,y,z,w,h,d,m,r=.02){const o=this.add(new E.RoundedBoxGeometry(w,h,d,2,r),m);o.position.set(x,y,z);return o}
 dispose(){this.group.removeFromParent();this.group.traverse(o=>o.geometry?.dispose());for(const m of Object.values(this.materials))m.dispose()}
}
