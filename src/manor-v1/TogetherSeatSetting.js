import * as E from '../engine/index.js';
import {JOURNEY_FLOWERS,selectedJourneyFlower} from './JourneyEchoes.js';

// World coordinates: this small, low deck sits beside the established shore
// path, outside the private garden and clear of its gate and the pool terrace.
export const TOGETHER_SEAT_LAYOUT=Object.freeze({
 deck:Object.freeze({x:27.4,z:-73.5,width:3.9,depth:2.5}),
 chairs:Object.freeze([{x:26.55,z:-74.0},{x:28.25,z:-74.0}].map(Object.freeze)),
 chairWidth:.90,chairDepth:.82,cushionTop:.775,
 approach:Object.freeze({x:26.55,z:-72.82}),
 shoreEntry:Object.freeze({x:30.0,z:-72.82}),
 camera:Object.freeze({x:24.2,z:-79.0,height:2.4}),
 lookAt:Object.freeze({x:28.0,z:-60.0,height:.95}),
});

export function togetherSeatGround(terrain){
 const d=TOGETHER_SEAT_LAYOUT.deck;
 let low=Infinity,high=-Infinity;
 // Match the footprint including its corners; a flat, solid podium covers the
 // slight beach slope instead of introducing a one-way floating floor.
 for(let x=-d.width/2;x<=d.width/2+.001;x+=d.width/12)
  for(let z=-d.depth/2;z<=d.depth/2+.001;z+=d.depth/12){
   const h=terrain.heightAt(d.x+x,d.z+z);low=Math.min(low,h);high=Math.max(high,h);
  }
 if(!Number.isFinite(low)||!Number.isFinite(high)||low<.5||high-low>.34)return null;
 return{floor:high+.022,bottom:low-.035,minimumTerrain:low,maximumTerrain:high};
}

export function buildTogetherSeatSetting(villa){
 if(villa.togetherSetting)return villa.togetherSetting;
 const ground=togetherSeatGround(villa.app.terrainData);
 if(!ground)return null;
 const layout=TOGETHER_SEAT_LAYOUT,d=layout.deck,g=villa.group('together-seaside'),o=villa.origin;
 const X=x=>x-o.x,Z=z=>z-o.z,Y=y=>y-o.y;
 const box=(x,y,z,w,h,depth,color,opts)=>villa.box(g,X(x),Y(y),Z(z),w,h,depth,color,opts);
 const round=(x,y,z,w,h,depth,color,r=.035,opts)=>villa.round(g,X(x),Y(y),Z(z),w,h,depth,color,r,opts);
 const cylinder=(x,y,z,r,h,color)=>villa.cylinder(g,X(x),Y(y),Z(z),r,h,color);
 const mesh=(geometry,x,y,z,color,opts)=>villa.mesh(g,geometry,X(x),Y(y),Z(z),color,opts);
 const solids=[];
 const collision=(x,y,z,w,h,depth,opts)=>{
  const b=villa.collision(X(x),Y(y),Z(z),w,h,depth,opts);solids.push(b);return b;
 };
 const floor=ground.floor,thickness=floor-ground.bottom;
 round(d.x,floor-thickness/2,d.z,d.width,thickness,d.depth,'wood',.025);
 const deck=collision(d.x,floor-thickness/2,d.z,d.width,thickness,d.depth,{walkable:true,tag:'villa-together-deck'});
 // Flush seams carry the grain across the slab; none are physical trip edges.
 for(let z=d.z-d.depth/2+.25;z<d.z+d.depth/2-.1;z+=.25)
  box(d.x,floor+.001,z,d.width-.10,.002,.012,'bronze',{shadow:false});
 for(const x of[d.x-d.width/2+.035,d.x+d.width/2-.035])
  round(x,floor-.018,d.z,.07,.045,d.depth-.025,'oak',.012);

 const chairSolids=[];
 for(const [index,c]of layout.chairs.entries()){
  const {x,z}=c;
  for(const dx of[-.36,.36])for(const dz of[-.27,.29]){
   villa.taper(g,X(x+dx),Y(floor+.335),Z(z+dz),.038,.029,.67,'wood');
   cylinder(x+dx,floor+.035,z+dz,.035,.07,'bronze');
  }
  round(x,floor+.675,z,.86,.11,.73,'oak',.045);
  round(x,floor+.735,z+.025,.75,.08,.64,'linen',.047);
  // The seat is deliberately the same height as the existing terrace rig.
  // Slim side arms remain outside its hips; the bent knees extend into the aisle.
  for(const dx of[-.43,.43]){
   round(x+dx,floor+.985,z+.025,.08,.075,.76,'oak',.024);
   for(const dz of[-.27,.27])box(x+dx,floor+.825,z+dz,.045,.29,.045,'wood');
  }
  const back=round(x,floor+1.095,z-.355,.80,.55,.09,'oak',.035);
  back.rotation.x=-.08;
  const backCushion=round(x,floor+1.075,z-.295,.72,.42,.07,'linen',.035);
  backCushion.rotation.x=-.08;
  for(const dx of[-.28,-.14,0,.14,.28])box(x+dx,floor+1.10,z-.412,.025,.44,.018,'wood');
  chairSolids.push(collision(x,floor+.72,z-.015,.94,1.44,.86,{allowStep:false,tag:'villa-together-chair-'+index}));
 }

 // A little table holds two complete place settings. No invented personal
 // memento: the second cup and the empty chair carry the invitation themselves.
 const tableX=27.4,tableZ=-73.82;
 round(tableX,floor+.60,tableZ,.49,.065,.58,'oak',.045);
 round(tableX,floor+.566,tableZ,.43,.032,.52,'wood',.025);
 for(const dx of[-.17,.17])for(const dz of[-.20,.20])
  villa.taper(g,X(tableX+dx),Y(floor+.29),Z(tableZ+dz),.026,.018,.55,'wood');
 collision(tableX,floor+.32,tableZ,.49,.64,.58,{allowStep:false,tag:'villa-together-drinks-table'});
 const drinkCenters=[];
 for(const [dx,dz]of[[-.12,-.12],[.12,.12]]){
  const x=tableX+dx,z=tableZ+dz;
  cylinder(x,floor+.645,z,.078,.020,'limestone');
  mesh(new E.CylinderGeometry(.047,.038,.13,16,1,true),x,floor+.724,z,'glass',{transparent:true,opacity:.39,depthWrite:false,side:'double',shadow:false});
  mesh(new E.CylinderGeometry(.040,.034,.082,16),x,floor+.704,z,'#cba36c',{transparent:true,opacity:.8,depthWrite:false,shadow:false});
  const rim=mesh(new E.TorusGeometry(.046,.004,5,20),x,floor+.788,z,'#e8ddc7',{roughness:.18,shadow:false});rim.rotation.x=Math.PI/2;
  drinkCenters.push(new E.Vector3(x,floor+.724,z));
 }
 // This is a visual echo of an actual choice. It fits entirely on the existing
 // table and has no collision or interaction volume of its own.
 const flowerEcho=new E.Group();flowerEcho.name='together-chosen-flower';g.add(flowerEcho);flowerEcho.visible=false;
 const flowerMesh=(geometry,x,y,z,color,opts={})=>villa.mesh(flowerEcho,geometry,X(x),Y(y),Z(z),color,{shadow:false,...opts});
 flowerMesh(new E.CylinderGeometry(.035,.050,.14,14),tableX,floor+.705,tableZ,'limestone',{roughness:.45});
 const vaseRim=flowerMesh(new E.TorusGeometry(.035,.004,5,16),tableX,floor+.775,tableZ,'bronze');vaseRim.rotation.x=Math.PI/2;
 const stems=[[-.035,-.015,.94],[.036,-.02,.98],[.007,.04,.955]],flowerGroups=new Map();
 for(const[dx,dz,y]of stems){
  const stem=flowerMesh(new E.CylinderGeometry(.004,.004,y-.76,6),tableX+dx*.5,floor+(.76+y)/2,tableZ+dz*.5,'olive');stem.rotation.z=-dx*2;
  const leaf=flowerMesh(new E.SphereGeometry(.022,7,5),tableX+dx,floor+.84,tableZ+dz,'olive');leaf.scale.set(1.3,.18,.5);leaf.rotation.z=dx>0?.35:-.35;
 }
 const petalGeometry=new E.SphereGeometry(.026,8,6),heartGeometry=new E.SphereGeometry(.011,8,6);
 for(const flower of Object.values(JOURNEY_FLOWERS)){
  const blooms=new E.Group();blooms.name='together-flower-'+flower.id;flowerEcho.add(blooms);blooms.visible=false;
  for(const[dx,dz,y]of stems){
   for(let i=0;i<flower.petals;i++){
    const a=i*Math.PI*2/flower.petals,petal=villa.mesh(blooms,petalGeometry,X(tableX+dx+.025*Math.cos(a)),Y(floor+y),Z(tableZ+dz+.025*Math.sin(a)),flower.color,{shadow:false});
    petal.scale.set(1,.20,.50);petal.rotation.y=-a;
   }
   const heart=villa.mesh(blooms,heartGeometry,X(tableX+dx),Y(floor+y+.004),Z(tableZ+dz),'warm',{shadow:false});heart.scale.y=.45;
  }
  flowerGroups.set(flower.id,blooms);
 }
 const applyStory=story=>{const selected=selectedJourneyFlower(story);flowerEcho.visible=!!selected;for(const[id,blooms]of flowerGroups)blooms.visible=id===selected?.id;return selected?.id||null};
 // One small lantern catches the evening light. NightExperience can attach
 // a light to lampPosition so the setting follows the existing day/night fade.
 const lampPosition=new E.Vector3(28.86,floor+.48,-74.21);
 cylinder(lampPosition.x,floor+.035,lampPosition.z,.095,.045,'bronze');
 cylinder(lampPosition.x,floor+.21,lampPosition.z,.073,.30,'linen');
 for(const dx of[-.07,.07])for(const dz of[-.07,.07])box(lampPosition.x+dx,floor+.22,lampPosition.z+dz,.014,.36,.014,'bronze');
 round(lampPosition.x,floor+.40,lampPosition.z,.19,.035,.19,'bronze',.012);
 collision(lampPosition.x,floor+.21,lampPosition.z,.19,.42,.19,{allowStep:false,tag:'villa-together-lantern'});

 const at=(p,y=floor)=>new E.Vector3(p.x,y,p.z);
 const seatPosition=at(layout.chairs[0]),companionPosition=at(layout.chairs[1]);
 const approach=at(layout.approach),exit=approach.clone(),interaction=approach.clone().setY(floor+.85);
 villa.item('together','一起坐一会儿',X(interaction.x),Y(interaction.y),Z(interaction.z),1.6);
 return villa.togetherSetting={
  group:g,deck,solids,chairSolids,ground,seatPosition,companionPosition,heading:0,
  approach,exit,shoreEntry:at(layout.shoreEntry,villa.app.terrainData.heightAt(layout.shoreEntry.x,layout.shoreEntry.z)),
  cameraPosition:at(layout.camera,floor+layout.camera.height),lookAt:at(layout.lookAt,floor+layout.lookAt.height),
  interaction,lampPosition,drinkCenters,flowerEcho,flowerGroups,applyStory,names:{place:'海边的两个位置',companion:'想看海时可以坐坐'},
 };
}
