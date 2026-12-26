import * as E from '../engine/index.js';
import {Material} from '../engine/render/Material.js';
import {createCake} from '../birthday/Cake.js';
import content from './author-content.json';
import {buildTogetherSeatSetting} from './TogetherSeatSetting.js';
import {shrubGeometry,flowerGeometry} from './VillaPlants.js';
import {LUXURY_COLORS,LUXURY_SURFACES,LUXURY_FINISHES,buildLuxuryInterior} from './VillaLuxury.js';

// The V3 story IDs and two-floor interaction sequence survive; the architecture
// is a new Tidewater-native modern villa, not a re-skinned copy of the old hut.
export const VILLA_ORIGIN={x:25,y:2.9,z:-87.5};
const C={stone:'#b9ae98',limestone:'#d6c9ae',plaster:'#f0ede6',wood:'#936b46',oak:'#ad8054',deck:'#a9865d',dark:'#303b3a',bronze:'#685544',linen:'#e2d9c9',fabric:'#e7ddc9',rug:'#aaa18f',olive:'#798b70',green:'#607669',roof:'#414743',glass:'#8eb8b6',pool:'#5aa9ae',poolDeep:'#246776',sand:'#d4c2a1',warm:'#e2b27a',...LUXURY_COLORS};
const SURFACE={
 stone:`let band=0.5+0.5*sin(in.P.y*16.0+sin(in.P.x*2.8)*0.7);let fleck=fract(sin(dot(in.P.xz,vec2f(12.9898,78.233)))*43758.5453);s.albedo*=0.88+band*0.10+fleck*0.045;s.roughness=0.82;`,
 limestone:`let band=0.5+0.5*sin(in.P.y*22.0+sin(in.P.z*3.2)*0.6);let pore=fract(sin(dot(in.P.xz,vec2f(19.19,71.71)))*19341.7);s.albedo*=0.89+band*0.09+pore*0.035;s.roughness=0.78;`,
 plaster:`let grain=fract(sin(dot(in.P.xz,vec2f(17.13,47.91)))*32941.7);s.albedo*=0.965+grain*0.045;s.roughness=0.91;
 let gardenFace=exp(-18.0*pow(in.P.z+100.55,2.0));
 let porchLeft=exp(-0.70*pow(in.P.x-21.8,2.0)-0.72*pow(in.P.y-4.7,2.0));
 let porchRight=exp(-0.60*pow(in.P.x-30.2,2.0)-0.78*pow(in.P.y-4.6,2.0));
 let upperRoom=exp(-0.17*pow(in.P.x-25.4,2.0)-1.6*pow(in.P.y-7.9,2.0));
 s.emissive+=frame.night*gardenFace*(porchLeft+porchRight+upperRoom*0.48)*vec3f(0.16,0.090,0.043);`,
 wood:`let grain=sin(in.P.x*24.0+sin(in.P.z*3.0)*1.7);let fine=sin(in.P.x*83.0+in.P.z*1.9);s.albedo*=0.86+grain*0.085+fine*0.018;s.roughness=0.62;`,
 oak:`let grain=sin(in.P.x*21.0+sin(in.P.z*3.2)*1.5);s.albedo*=0.9+grain*0.075;s.roughness=0.58;`,
 deck:`let grain=sin(in.P.z*25.0+sin(in.P.x*3.1)*1.4);s.albedo*=0.87+grain*0.08;s.roughness=0.69;`,
 linen:`let weave=sin(in.P.x*75.0)*sin(in.P.z*75.0);s.albedo*=0.965+weave*0.025;s.roughness=0.91;`,
 fabric:`let weave=sin(in.P.x*82.0)*sin(in.P.z*82.0);s.albedo*=0.955+weave*0.035;s.roughness=0.94;`,
 rug:`let weave=sin(in.P.x*96.0)*sin(in.P.z*96.0);s.albedo*=0.94+weave*0.04;s.roughness=0.98;`,
 pool:`let a=in.P.x*8.0+frame.time*0.55;let b=in.P.z*7.0-frame.time*0.43;let wave=sin(a)*sin(b);s.albedo*=0.87+0.13*wave;s.normal=normalize(in.N+vec3f(cos(a)*0.035,0.0,cos(b)*0.035));s.roughness=0.13;let ripple=0.55+0.45*wave;let warm=pow(max(sin(in.P.x*11.0+frame.time*0.63)*sin(in.P.z*7.0-frame.time*0.31),0.0),7.0);s.emissive+=frame.night*(vec3f(0.003,0.010,0.015)*ripple+vec3f(0.018,0.009,0.003)*warm);`,
 ...LUXURY_SURFACES,
};
export class Villa{
 constructor(app){this.app=app;this.origin={...VILLA_ORIGIN};this.groups={};this.colliders=[];this.materials=new Map();this.level=0;this.zone='outdoor';this.interactions=[];this.build()}
 at(x,z){return{x:this.origin.x+x,z:this.origin.z+z}}
 local(p){return{x:p.x-this.origin.x,y:p.y-this.origin.y,z:p.z-this.origin.z}}
 recoverGroundPenetration(p){
  // Migrate only legacy feet just below a solid ground-level slab. There is
  // no traversable space underneath these podiums; never snap to an upper floor.
  if(![p.x,p.y,p.z].every(Number.isFinite))return false;
  let top=p.y;
  for(const b of this.colliders){
   if(!['villa-ground-floor','villa-pool-deck','villa-pool-lounge-deck'].includes(b.tag))continue;
   if(b.top<=p.y+.001||b.top-p.y>.75)continue;
   const [x,z]=this.app.colliders._toLocal(b,p.x,p.z);
   if(Math.abs(x)<=b.half.x&&Math.abs(z)<=b.half.z)top=Math.max(top,b.top);
  }
  if(top===p.y)return false;
  p.y=top;return true;
 }
 group(name){const g=new E.Group();g.name='villa-'+name;this.app.scene.add(g);this.groups[name]=g;return g}
 material(color,opts={}){opts={...LUXURY_FINISHES[color],...opts};const key=JSON.stringify([color,opts.roughness,opts.metalness,opts.transparent,opts.opacity,opts.depthWrite,opts.side,opts.emissive,opts.lit]);if(!this.materials.has(key))this.materials.set(key,new Material({name:'villa-'+color+'-'+this.materials.size,color:C[color]||color,roughness:opts.roughness??.82,metalness:opts.metalness??0,transparent:!!opts.transparent,opacity:opts.opacity??1,depthWrite:opts.depthWrite??true,side:opts.side||'front',emissive:opts.emissive,lit:opts.lit??true,surface:SURFACE[color]||''}));return this.materials.get(key)}
 mesh(g,geometry,x,y,z,color,opts={}){const m=new E.Mesh(geometry,this.material(color,opts));m.position.set(this.origin.x+x,this.origin.y+y,this.origin.z+z);m.castShadow=opts.shadow!==false;m.receiveShadow=true;g.add(m);return m}
 box(g,x,y,z,w,h,d,color,opts={}){const mesh=this.mesh(g,new E.BoxGeometry(w,h,d),x,y,z,color,opts);if(g===this.groups['interior-ceiling']||g===this.groups['deep-eaves']){const b=this.collision(x,y,z,w,h,d,{solid:false,tag:'villa-camera-ceiling'});b.cameraOnly=true;b.cameraGroup=g}return mesh}
 round(g,x,y,z,w,h,d,color,r=.06,opts={}){return this.mesh(g,new E.RoundedBoxGeometry(w,h,d,2,r),x,y,z,color,opts)}
 cylinder(g,x,y,z,r,h,color){return this.mesh(g,new E.CylinderGeometry(r,r,h,16),x,y,z,color)}
 taper(g,x,y,z,top,bottom,h,color){return this.mesh(g,new E.CylinderGeometry(top,bottom,h,10),x,y,z,color)}
 collision(x,y,z,w,h,d,{walkable=false,solid=true,allowStep=true,tag='villa',floor=0}={}){const b=this.app.colliders.addBox(new E.Vector3(this.origin.x+x,this.origin.y+y,this.origin.z+z),new E.Vector3(w/2,h/2,d/2),0,{walkable,solid,allowStep,tag});b.villaFloor=floor;this.colliders.push(b);return b}
 part(g,x,y,z,w,h,d,color,collision=null,opts={}){const m=this.box(g,x,y,z,w,h,d,color,opts);if(collision)this.collision(x,y,z,w,h,d,collision);return m}
 glass(g,x,y,z,w,h,d,collision=false){const m=this.box(g,x,y,z,w,h,d,'glass',{transparent:true,opacity:.28,depthWrite:false,roughness:.18,shadow:false,side:'double'});if(collision)this.collision(x,y,z,w,h,d,{tag:'villa-glazing'});return m}
 item(id,label,x,y,z,r,floor=0){const p=this.at(x,z);this.interactions.push({id,label,x:p.x,y:this.origin.y+y,z:p.z,r,floor})}
 build(){
  const base=this.group('stone-podium'),lower=this.group('lower'),front=this.group('garden-facade'),upper=this.group('upper'),upperShell=this.group('upper-shell'),upperFront=this.group('upper-front'),roof=this.group('deep-eaves'),glass=this.group('glazing'),wood=this.group('timber-screens'),ceiling=this.group('interior-ceiling'),stairs=this.group('stairs'),furniture=this.group('furniture'),upperFurniture=this.group('upper-furniture'),balcony=this.group('sea-balcony'),pool=this.group('pool-terrace'),pavilion=this.group('pool-pavilion'),garden=this.group('private-garden'),path=this.group('shore-path'),pier=this.group('private-pier'),details=this.group('details');
  // Unequal stone and timber volumes make a sheltered garden entry and a sea wing.
  this.box(base,1.6,.15,-8.5,14.2,.30,9.6,'stone');
  this.box(base,4.9,.13,.4,8.35,.26,8.95,'stone');
  this.part(lower,1.6,.445,-8.5,13.5,.11,9.0,'marble',{walkable:true,tag:'villa-ground-floor'});
  this.part(base,0,.15,-14.67,3.25,.30,1.2,'stone',{walkable:true,solid:false,tag:'villa-garden-step'});
  this.part(base,0,.36,-13.70,3.25,.18,1.4,'stone',{walkable:true,solid:false,tag:'villa-garden-threshold'});
  this.box(front,-3.0,2.05,-13.03,4.3,3.1,.21,'plaster');this.collision(-3,2.05,-13.03,4.3,3.1,.21,{tag:'villa-garden-wall'});
  this.box(front,5.0,2.05,-13.03,6.5,3.1,.21,'plaster');this.collision(5,2.05,-13.03,6.5,3.1,.21,{tag:'villa-garden-wall'});
  this.box(front,0,3.39,-13.03,2.85,.22,.32,'wood');
  // A thick garden-side portal and a shaded arrival announce a private home.
  this.box(front,-4.35,2.0,-13.21,1.48,2.9,.16,'limestone');
  this.box(front,-5.04,2.0,-13.35,.11,3.1,.28,'stone');
  for(const x of[-1.58,1.58]){this.box(front,x,1.99,-13.30,.22,3.04,.34,'oak');this.box(front,x,.58,-13.48,.28,.22,.38,'limestone')}
  this.box(front,0,3.48,-13.32,3.35,.24,.55,'oak');
  this.box(front,0,3.62,-14.18,4.85,.22,1.75,'wood');
  // A deep, quiet stone portal frames the glass rather than relying on flat paint.
  for(const x of[-1.93,1.93])this.box(front,x,2.04,-13.65,.27,3.18,.75,'limestone');
  this.box(front,0,3.65,-13.70,4.13,.35,.85,'limestone');
  this.box(front,0,3.39,-14.51,4.65,.095,1.62,'oak');
  for(const x of[-2.23,2.23])this.box(front,x,2.03,-14.73,.16,3.0,.16,'dark');
  for(let x=-2.25;x<=2.25;x+=.45)this.box(front,x,3.48,-14.25,.07,.07,1.65,'oak');
  this.box(front,0,.47,-14.15,3.12,.045,1.05,'limestone');
  for(const x of[-1.48,1.48])this.box(front,x,1.98,-13.12,.10,2.92,.14,'dark');
  this.entryDoors=[-1,1].map(side=>{const mesh=this.glass(front,side*.78,1.94,-13.11,1.32,2.72,.045);const collider=this.collision(side*.78,1.94,-13.11,1.32,2.72,.045,{tag:'villa-sliding-door'});return{side,mesh,collider}});this.entryOpen=0;
  this.part(lower,-5.12,2.02,-8.5,.22,3.1,9.0,'stone',{tag:'villa-west-wall'});
  // Limestone anchors the sea facade; the broad central glazing retains the pool view.
  this.part(lower,-3.82,2.02,-4.01,2.63,3.1,.30,'limestone',{tag:'villa-seaward-stone'});
  // The sea facade reads as a weighted stone-and-timber composition: a low
  // plinth, a broad deep header and two distinct end piers around the glazing.
  this.box(base,1.61,.50,-3.75,13.63,.30,.68,'stone');
  this.box(wood,2.85,3.55,-3.64,11.20,.42,.69,'oak');
  this.box(wood,2.85,3.27,-3.48,11.20,.075,.41,'bronze');
  this.box(lower,-2.48,2.04,-3.69,.24,3.05,.61,'limestone');
  this.box(lower,8.48,2.04,-3.65,.34,3.05,.72,'limestone');
  for(const x of[-5.05,-4.12,-3.19,-2.52])this.box(lower,x,2.03,-3.83,.035,2.97,.035,'stone');
  this.glass(glass,.38,2.02,-3.99,5.78,3.1,.075,true);
  this.glass(glass,7.75,2.02,-3.99,1.16,3.1,.075,true);
  for(const x of[-2.53,-.85,.82,2.49,3.36,7.1,8.3])this.box(wood,x,2.03,-3.88,.075,3.18,.15,'dark');
  this.box(wood,1.6,3.53,-3.91,13.5,.17,.28,'oak');
  this.box(wood,.38,.55,-3.89,5.88,.12,.24,'stone');
  // The east facade opens to the pool between two tall glass bays.
  for(const [z,d]of[[-5.0,2.0],[-11.1,3.75]]){this.glass(glass,8.35,2.02,z,.07,3.1,d,true);for(const edge of[-1,1])this.box(wood,8.34,2.0,z+edge*d/2,.08,3.1,.08,'dark')}
  this.box(wood,8.34,3.53,-8.05,.15,.13,9.05,'wood');
  for(let z=-12.65;z<-4.3;z+=.75)this.box(wood,-5.3,2.05,z,.09,3.08,.11,'wood');
  for(let z=-11.8;z<-4.5;z+=.52)this.box(wood,8.55,2.03,z,.075,3.0,.11,'oak');
  this.box(wood,8.52,.65,-8.5,.14,.25,8.9,'limestone');
  // Side privacy blades shelter the house while leaving the established
  // east-side walk-through and the west shore approach clear.
  for(const x of[-6.22,10.18]){
   const east=x>0;
   this.box(wood,x,east?1.16:.66,-9.12,.36,east?1.48:.48,6.75,'limestone');
   for(let z=-11.9;z<-6.1;z+=.37)this.box(wood,x,east?2.20:1.69,z,.115,east?.80:1.77,.10,'oak');
   this.box(wood,x,2.62,-9.12,.18,.12,6.75,'bronze');
   this.collision(x,1.42,-9.12,.36,2.48,6.75,{tag:'villa-private-side-screen'});
  }
  for(const x of[-4.9,8.2])this.box(wood,x,.58,-8.5,.12,.18,9.2,'dark');
  // These undersides remain when the upper roof is culled for the ground-floor camera.
  this.box(ceiling,1.05,3.43,-8.0,6.1,.11,7.72,'plaster');
  this.box(ceiling,6.11,3.43,-8.5,4.45,.12,8.6,'plaster');
  for(const z of[-12.48,-11.70,-10.92,-10.14,-9.36,-8.58,-7.80,-7.02,-6.24,-5.46,-4.68])this.box(ceiling,6.1,3.32,z,4.34,.07,.075,'oak');
  this.box(ceiling,3.95,3.31,-8.48,.10,.13,8.7,'oak');
  this.box(ceiling,8.23,3.31,-8.48,.10,.13,8.7,'oak');
  // Recessed tray edge gives the daylight ceiling a deliberate section.
  for(const x of[-2.08,3.77])this.box(ceiling,x,3.19,-8.42,.13,.22,7.82,'oak');
  for(const z of[-12.32,-4.48])this.box(ceiling,.84,3.19,z,5.78,.22,.13,'oak');
  this.box(ceiling,.86,3.35,-8.40,5.55,.035,7.54,'linen',{shadow:false});
  for(const z of[-11.82,-9.52,-7.22,-4.92])this.box(ceiling,.75,3.31,z,5.95,.10,.10,'oak');
  // Twenty 0.16 m risers now climb from the garden side toward the sea.
  this.part(upper,.98,3.59,-8.45,6.42,.22,8.9,'wood',{walkable:true,solid:false,tag:'villa-upper-floor',floor:1});
  this.part(upper,-3.21,3.59,-5.02,1.99,.22,1.37,'wood',{walkable:true,solid:false,tag:'villa-upper-landing',floor:1});
  this.part(upper,-2.36,3.59,-5.57,.45,.22,.79,'wood',{walkable:true,solid:false,tag:'villa-stair-bridge',floor:1});
  for(let i=0;i<20;i++){const z=-10.85+(i+.5)*.28,y=.5+(i+1)*.16;this.collision(-3.18,y-.08,z,1.65,.16,.282,{walkable:true,solid:false,tag:'villa-step-'+(i+1),floor:i===19?1:0});this.round(stairs,-3.18,y-.025,z,1.7,.055,.31,'oak',.026);this.box(stairs,-3.18,y-.061,z+.139,1.7,.032,.032,'bronze')}
  for(const x of[-4.02,-2.30]){for(let i=0;i<=5;i++)this.box(stairs,x,1.02+i*.63,-10.83+i*1.11,.032,1.0,.032,'dark');const rail=this.box(stairs,x,3.02,-8.05,.045,.055,6.35,'oak');rail.rotation.x=-.52}
  // Match the ascending handrails while leaving the top bridge open to the room.
  for(const x of[-4.02,-2.30])for(let i=0;i<(x===-2.30?18:20);i++)this.collision(x,1+(i+1)*.16,-10.85+(i+.5)*.28,.10,1,.282,{tag:'villa-stair-rail'});
  this.part(upperShell,-5.12,5.02,-8.65,.22,2.65,8.7,'stone',{tag:'villa-upper-west',floor:1});
  this.part(upperShell,.2,5.02,-13.0,8.25,2.65,.23,'plaster',{tag:'villa-upper-rear',floor:1});
  this.collision(.28,4.95,-8.3,.14,2.5,3.25,{tag:'villa-room-divider',floor:1});
  this.box(upperShell,.28,3.98,-8.3,.15,.54,3.25,'wood');
  for(let z=-9.82;z<=-6.78;z+=.35)this.box(upperShell,.28,5.05,z,.13,2.10,.08,'wood');
  this.box(upperShell,.28,6.14,-8.3,.15,.12,3.25,'wood');
  // An actual recessed opening in the upper stone volume, not a decal window.
  for(const x of[-3.96,-2.04])this.part(upperFront,x,5.02,-3.96,.52,2.45,.27,'plaster',{tag:'villa-upper-seaward-jamb',floor:1});
  for(const [y,h]of[[4.02,.45],[6.10,.35]])this.part(upperFront,-3.0,y,-3.96,1.43,h,.27,'plaster',{tag:'villa-upper-seaward-spandrel',floor:1});
  this.glass(upperFront,-3.0,5.04,-4.03,1.38,1.72,.055,true);
  for(const x of[-3.73,-2.27])this.box(upperFront,x,5.03,-3.79,.075,1.83,.20,'oak');
  this.box(upperFront,-3.0,5.92,-3.80,1.53,.085,.20,'oak');
  this.box(upperFront,-3.0,4.14,-3.80,1.53,.11,.25,'limestone');
  this.glass(upperFront,.65,5.02,-3.96,5.1,2.45,.07,true);
  this.box(upperFront,-.4,6.32,-3.96,8.1,.20,.28,'oak');
  for(const x of[-1.88,-.55,.78,2.11,3.2])this.box(upperFront,x,5.0,-3.87,.075,2.52,.15,'dark');
  this.box(upperFront,.65,3.81,-3.89,5.2,.10,.18,'stone');
  this.box(upperFront,-4.77,5.03,-3.46,.46,2.63,1.18,'limestone');
  this.box(upperFront,4.08,5.02,-3.56,.34,2.48,.83,'limestone');
  this.box(upperFront,-.36,6.33,-3.47,9.23,.34,.62,'limestone');
  this.box(roof,-.35,6.52,-8.5,10.4,.24,10.35,'roof');
  this.box(roof,5.85,6.52,-8.5,7.15,.24,10.35,'roof');
  this.box(roof,-.35,6.37,-8.5,10.25,.035,10.2,'#927252',{lit:false,shadow:false});
  this.box(roof,5.85,6.37,-8.5,7.0,.035,10.2,'#927252',{lit:false,shadow:false});
  this.box(roof,-.35,6.31,-3.32,10.5,.16,.5,'wood');this.box(roof,5.85,6.31,-3.32,7.2,.16,.5,'wood');
  for(const x of[-5.45,9.4])this.box(roof,x,6.32,-8.5,.14,.26,10.35,'dark');
  for(let z=-12.7;z<-3.7;z+=.53)this.box(roof,6.0,6.19,z,6.85,.045,.08,'oak');
  this.box(roof,2.7,6.23,-13.55,17.0,.22,.12,'bronze');
  this.box(roof,2.05,6.34,-3.19,14.9,.38,.53,'wood');
  this.box(roof,2.05,6.08,-3.08,14.9,.055,.25,'bronze');
  this.box(roof,-4.55,5.61,-8.58,.14,1.7,7.8,'limestone');
  // A quiet balcony remains upstairs; the seaward lower deck surrounds a closed pool.
  // Overlap the upper floor by 0.2 m: the former 2.5 cm seam dropped the player en route to the music box.
  this.part(balcony,5.67,3.59,-9.5,3.35,.22,4.3,'deck',{walkable:true,solid:false,tag:'villa-sea-balcony',floor:1});
  for(let z=-11.65;z<=-7.35;z+=.54)this.box(balcony,7.34,4.12,z,.055,.84,.055,'dark');
  this.glass(balcony,7.37,4.13,-9.5,.035,.69,4.30,true);
  // Continuous physical rails guard the exposed slab edges, with the room access open.
  for(const z of[-11.65,-7.35]){this.glass(balcony,5.77,4.13,z,3.2,.69,.035,true);this.box(balcony,5.77,4.50,z,3.2,.045,.055,'oak')}
  for(const[x,z,w,d]of[[-2.25,-9.45,.055,6.9],[-3.22,-4.36,1.95,.055],[4.19,-5.65,.055,3.3],[4.19,-12.27,.055,1.26]]){
   this.glass(upper,x,4.13,z,w,.69,d,true);this.box(upper,x,4.50,z,w,.045,d,'oak');
  }
  // Use the same four slabs for rendering and collision. Their solid sides
  // stop low-ground entry underneath the deck; the existing steps remain usable.
  // The basin has no invisible walkable floor at deck height.
  for(const [x,z,w,d]of[[2.145,.4,2.59,8.8],[7.905,.4,2.09,8.8],[5.15,-2.905,3.42,2.19],[5.15,3.805,3.42,1.99]])this.part(pool,x,.41,z,w,.18,d,'deck',{walkable:true,tag:'villa-pool-deck'});
  // A recessed basin with tiled bottom, vertical walls, coping and translucent ripples.
  this.box(pool,5.15,.11,.50,3.48,.16,4.7,'poolDeep',{shadow:false});
  for(const x of[3.43,6.87])this.box(pool,x,.29,.5,.085,.31,4.7,'limestone');
  for(const z of[-1.82,2.82])this.box(pool,5.15,.29,z,3.48,.31,.085,'limestone');
  for(let x=3.54;x<6.85;x+=.39)this.box(pool,x,.197,.5,.012,.005,4.53,'#9abcbc',{shadow:false});
  for(let z=-1.7;z<2.78;z+=.39)this.box(pool,5.15,.197,z,3.3,.005,.012,'#9abcbc',{shadow:false});
  this.box(pool,5.15,.29,-1.55,2.75,.17,.45,'limestone');
  this.box(pool,5.15,.444,.50,3.4,.018,4.62,'pool',{transparent:true,opacity:.79,depthWrite:false,roughness:.13,shadow:false,side:'double'});
  for(const x of[3.26,7.04])this.round(pool,x,.53,.5,.18,.12,4.96,'limestone',.045);
  for(const z of[-2.0,3.0])this.round(pool,5.15,.53,z,3.95,.12,.18,'limestone',.045);
  for(const x of[3.25,7.05])this.collision(x,.98,.5,.16,1.0,4.95,{tag:'closed-pool-edge'});
  for(const z of[-2.0,3.0])this.collision(5.15,.98,z,3.95,1.0,.16,{tag:'closed-pool-edge'});
  for(const x of[.87,8.93])this.box(pool,x,.95,4.76,.14,1.00,.16,'dark');
  // The private-pier path leaves the raised terrace through a real opening.
  // The former uninterrupted, non-solid glass let the player fall off the
  // 0.54 m podium and then return underneath its one-way walkable surface.
  for(const [x,w]of[[2.5,3.275],[7.4,3.075]]){
   this.glass(pool,x,.98,4.76,w,.72,.05,true);
   this.box(pool,x,.51,4.77,w,.08,.18,'limestone');
   this.box(pool,x,1.37,4.77,w,.07,.10,'oak');
  }
  for(const x of[4.15,5.85])this.box(pool,x,.95,4.76,.10,1.00,.16,'dark');
  for(let i=0;i<3;i++){
   const z=5.05+i*.60,top=.32-i*.18;
   const ground=this.app.terrainData.heightAt(this.origin.x+5,this.origin.z+z)-this.origin.y;
   const h=Math.max(.18,top-ground+.03);
   this.part(pool,5,top-h/2,z,1.70,h,.70,'limestone',{walkable:true,solid:false,tag:'villa-private-path-step-'+(i+1)});
  }
  // The garden path reaches the west side near the stargazing spot. Give
  // that existing approach two real risers instead of a half-metre step up.
  for(let i=0;i<2;i++){
   const x=.55-i*.60,z=3.65,top=.32-i*.18;
   const ground=this.app.terrainData.heightAt(this.origin.x+x,this.origin.z+z)-this.origin.y;
   const h=Math.max(.18,top-ground+.03);
   this.part(pool,x,top-h/2,z,.70,h,1.50,'limestone',{walkable:true,tag:'villa-west-pool-step-'+(i+1)});
  }
  // Keep a continuous aisle along the pool; the formerly staggered second
  // lounger pinched off the existing sea-view guidance route once made solid.
  this.lounger(pool,1.38,-.85);this.lounger(pool,1.48,1.48);
  for(let z=-3.5;z<=3.65;z+=.58){this.box(pool,.84,.51,z,2.15,.018,.035,'bronze');this.box(pool,8.35,.51,z,1.24,.018,.035,'bronze')}
  // A modest shaded lounge wing gives the water a deliberate second edge.
  // It extends the existing deck, without touching the sea, route or pier.
  this.box(pavilion,9.83,.13,.20,4.15,.38,7.65,'stone');
  this.part(pavilion,9.83,.43,.20,4.15,.20,7.65,'deck',{walkable:true,tag:'villa-pool-lounge-deck'});
  for(const x of[8.33,11.33])for(const z of[-3.15,3.55]){
   this.box(pavilion,x,1.82,z,.17,2.72,.17,'dark');
   this.box(pavilion,x,.57,z,.28,.23,.28,'limestone');
   this.collision(x,1.82,z,.17,2.72,.17,{tag:'villa-pavilion-post'});
   this.collision(x,.57,z,.28,.23,.28,{allowStep:false,tag:'villa-pavilion-post-base'});
  }
  for(const x of[8.33,11.33])this.box(pavilion,x,3.18,.20,.19,.16,7.30,'oak');
  for(let z=-3.15;z<=3.55;z+=.34)this.box(pavilion,9.83,3.20,z,3.22,.075,.10,'oak');
  const shade=this.collision(9.83,3.2,.20,3.22,.16,7.30,{solid:false,tag:'villa-pavilion-camera-shade'});shade.cameraOnly=true;shade.cameraGroup=pavilion;
  this.box(pavilion,11.66,.89,.20,.27,.95,7.6,'limestone');
  for(let z=-3.2;z<3.65;z+=.31)this.box(pavilion,11.63,1.94,z,.11,1.52,.075,'wood');
  this.collision(11.66,1.45,.20,.30,2.25,7.60,{tag:'villa-pavilion-screen'});
  this.lounger(pavilion,9.03,-.30);this.lounger(pavilion,10.46,-2.05);
  // A small private conversation corner, oriented toward the pool. It stays
  // inside the shaded wing, clear of the open deck and the route to the stars.
  this.outdoorSofa(pavilion);
  // Leave 70 cm between the table and sofa, enough for the walking capsule.
  const teaX=9.18,teaZ=1.84;
  this.teaTable={x:teaX,z:teaZ,top:.7925};
  this.round(pavilion,teaX,.75,teaZ,.82,.085,.80,'oak',.045);
  for(const dx of[-.33,.33])for(const dz of[-.29,.29])this.taper(pavilion,teaX+dx,.62,teaZ+dz,.034,.026,.23,'dark');
  this.collision(teaX,.66,teaZ,.82,.40,.80,{allowStep:false,tag:'villa-pavilion-tea-table'});
  this.cylinder(pavilion,teaX-.19,.82,teaZ-.11,.084,.018,'limestone');
  this.mesh(pavilion,new E.CylinderGeometry(.040,.034,.12,14,1,true),teaX-.19,.89,teaZ-.11,'glass',{transparent:true,opacity:.31,depthWrite:false,side:'double',shadow:false});
  this.mesh(pavilion,new E.CylinderGeometry(.034,.032,.075,14),teaX-.19,.88,teaZ-.11,'#aa9877',{transparent:true,opacity:.65,depthWrite:false,shadow:false});
  this.round(pavilion,teaX+.20,.82,teaZ+.12,.20,.025,.16,'linen',.012,{shadow:false});
  this.box(pavilion,11.08,.645,3.18,.39,.29,.40,'stone');
  this.collision(11.08,.645,3.18,.39,.29,.40,{allowStep:false,tag:'villa-pavilion-planter'});
  this.shrub(pavilion,11.08,3.18,.62,.786);
  this.box(pavilion,9.79,.54,4.08,4.02,.11,.26,'limestone');
  for(const x of[7.95,11.60])this.box(pavilion,x,.99,4.08,.12,.95,.12,'dark');
  this.glass(pavilion,9.78,1.03,4.08,3.6,.72,.04,true);
  // The shore path leads to a compact boarding transfer point. The long
  // private pier is superseded by the explicit shuttle transition.
  const pathPoints=[[25,-84],[18,-85],[17.5,-94],[18,-102],[25,-103],[30,-84],[30.5,-78],[29.8,-72],[30.3,-66],[30,-60],[18,-108],[25,-108]];
  const pathSegments=[[0,1],[1,2],[2,3],[3,10],[10,11],[11,4],[5,6],[6,7],[7,8],[8,9]];
  for(const [j,k]of pathSegments){
   const [x,z]=pathPoints[j],[xx,zz]=pathPoints[k],len=Math.hypot(xx-x,zz-z),shore=j>=5&&j<=8;
   for(let d=0;d<len;d+=shore?.78:.85){
    const u=d/len,wx=x+(xx-x)*u,wz=z+(zz-z)*u,h=this.app.terrainData.heightAt(wx,wz);
    const m=new E.Mesh(new E.RoundedBoxGeometry(shore?1.18:.53,.045,shore?.69:.62,2,.018),this.material(shore?'limestone':'sand'));
    m.position.set(wx,h+.025,wz);m.rotation.y=Math.atan2(xx-x,zz-z);m.receiveShadow=true;path.add(m)
   }
  }
  this.privateGarden(garden);
  this.birthdayFlowerGarden();
  for(const z of[-2.6]){this.taper(pavilion,11.13,.76,z,.22,.16,.46,'stone');this.cylinder(pavilion,11.13,.98,z,.20,.025,'#544337');this.shrub(pavilion,11.13,z,.72,.995);this.collision(11.13,.76,z,.44,.46,.44,{allowStep:false,tag:'villa-pavilion-planter'});}
  // V3 birthday objects are placed as lived-in dining, dressing and music corners.
  this.furnish(furniture,wood,details,upperFurniture);
  buildLuxuryInterior(this);
  this.item('cake','生日蛋糕',0,1.2,-9.35,1.45);
  this.item('drink','看看三杯特调',3.16,1.3,-11.35,1.35);
  this.item('wardrobe','看看镜前准备空间',-.60,4.6,-10.35,1.3,1);
  this.item('music','打开八音盒',5.15,4.7,-10.3,1.5,1);
  this.item('seat','坐在露台看海',4.8,4,-9.1,1.25,1);
  this.item('letter','看看餐厅的信',1.65,1.3,-11.5,1.2);
  this.item('night','点亮生日夜',5.55,1.5,-11.55,1.15);
  // The upper music terrace sits under a deep eave; the open pool deck is the
  // actual sea-and-sky viewpoint, with no ceiling between the player and stars.
  this.item('sky','在泳池海景露台观星',1.1,.9,3.65,1.2);
  this.item('flower','看看花种',-2.65,.7,-2.35,1.4);
  buildTogetherSeatSetting(this);
  this.entry=this.at(0,-14.67);this.fitting=this.at(-1.5,-9.25);this.seat=this.at(5.95,-9.1);this.pier=this.at(5,34.2);
 }
 lounger(g,x,z){
  for(const side of[-.38,.38]){this.round(g,x+side,.66,z,.065,.10,2.05,'oak',.025);for(const end of[-.8,.8])this.taper(g,x+side,.575,z+end,.045,.028,.19,'dark')}
  this.round(g,x,.715,z,.75,.11,1.74,'fabric',.05);
  const back=this.round(g,x,.93,z-.72,.75,.10,.76,'fabric',.05);back.rotation.x=-.43;
  this.round(g,x,.61,z+.02,.64,.045,1.72,'oak',.018);
  // The cushion is below the usual step limit, but cannot support a standing
  // walker. Keep both the frame and the inclined back physically impassable.
  this.collision(x,.64,z,.83,.26,2.05,{allowStep:false,tag:'villa-pool-lounger'});
  this.collision(x,.93,z-.72,.75,.41,.74,{allowStep:false,tag:'villa-pool-lounger-back'});
 }
 outdoorSofa(g){
  this.round(g,10.71,.65,1.85,.83,.15,1.83,'wood',.06);
  for(const z of[1.38,2.30])this.round(g,10.70,.79,z,.71,.16,.85,'fabric',.06);
  this.round(g,11.10,1.00,1.85,.17,.57,1.90,'linen',.07);
  for(const z of[.91,2.79])this.round(g,10.70,.94,z,.79,.34,.16,'wood',.06);
  for(const z of[1.30,2.37]){
   const cushion=this.round(g,10.93,1.01,z,.075,.35,.38,'linen',.03,{shadow:false});cushion.rotation.z=.10;
  }
  const sofaThrow=this.round(g,10.68,.879,1.86,.55,.018,.40,'olive',.008,{shadow:false});sofaThrow.rotation.y=-.08;
  for(const x of[10.39,11.02])for(const z of[1.01,2.69])this.taper(g,x,.53,z,.045,.03,.20,'dark');
  this.collision(10.71,.84,1.85,.84,.71,1.93,{tag:'villa-pavilion-outdoor-sofa'});
 }
 shrub(g,x,z,scale=1,rootY=null){
  const ground=rootY??(this.app.terrainData.heightAt(this.origin.x+x,this.origin.z+z)-this.origin.y);
  const turn=Math.sin(x*12.7+z*4.1)*Math.PI;
  for(const [i,geo]of shrubGeometry().entries()){
   const m=this.mesh(g,geo,x,ground,z,i===0?'#436b51':'#779462',{side:'double',roughness:.86,shadow:scale>.6});
   m.scale.set(scale,scale,scale);m.rotation.y=turn;
  }
 }
 birthdayFlowerGarden(){
  const g=this.group('birthday-garden'),x=-2.65,z=-2.35;
  const y=this.app.terrainData.heightAt(this.origin.x+x,this.origin.z+z)-this.origin.y;
  this.birthdayGarden=g;
  this.round(g,x,y+.065,z,.82,.12,.66,'stone',.05,{shadow:false});
  this.round(g,x,y+.13,z,.70,.035,.54,'#544337',.025,{shadow:false});
  this.round(g,x+.35,y+.18,z-.26,.18,.15,.14,'oak',.018,{shadow:false});
  this.box(g,x+.35,y+.26,z-.26,.14,.014,.11,'linen',{shadow:false});
  this.gardenFlowers=new Map();
  for(const [id,color]of[['daisy','#f6edcc'],['pink','#e599b2'],['blue','#839ee1']]){
   const stages=[];
   for(const full of[false,true]){
    const group=new E.Group();group.name='garden-'+id+(full?'-bloom':'-planted');g.add(group);
    const geo=flowerGeometry(id,full);
    for(let i=0;i<3;i++)this.mesh(group,geo[i],x,y+.15,z,i===0?'#416f48':i===1?color:id==='daisy'?'#d8ac4e':'#ece0b8',{side:'double',shadow:false});
    group.visible=false;stages.push(group);
   }
   this.gardenFlowers.set(id,stages);
  }
 }
 privateGarden(g){
  const ground=(x,z)=>this.app.terrainData.heightAt(this.origin.x+x,this.origin.z+z)-this.origin.y;
  // Thin irregular aggregate shoulders sit in the terrain, softening the formerly
  // ruler-straight change from stepping stone to sand and low island grass.
  const edgeGeo=new E.SphereGeometry(1,12,7);
  for(const [x,z,sx,sz,turn] of [[-1.72,-18.95,1.14,.73,.19],[1.53,-18.55,1.28,.66,-.21],[-1.97,-17.83,.92,.72,-.28],[1.84,-17.43,1.10,.70,.27],[-1.70,-16.68,1.16,.67,.17],[1.77,-16.20,.96,.79,-.13],[-1.61,-15.48,1.04,.56,.31],[1.85,-15.18,1.19,.63,-.20]]){
   const m=this.mesh(g,edgeGeo,x,ground(x,z)+.004,z,'#626352',{shadow:false});m.scale.set(sx*.55,.010,sz*.51);m.rotation.y=turn;
  }
  for(const [x,z] of [[-2.28,-18.55],[2.31,-18.14],[-2.33,-16.42],[2.29,-16.80]])this.shrub(g,x,z,.36);
  // Loose stones and low plants break the straight seam without adding a new
  // barrier or replacing the native sand and grass of the island.
  for(const [x,z,s]of[[-1.63,-19.25,.20],[1.97,-18.60,.17],[-1.77,-17.93,.14],[2.16,-17.30,.19],[-1.92,-16.70,.16],[1.91,-16.07,.18],[-1.80,-15.62,.16],[1.96,-15.20,.20]]){
   const y=ground(x,z);this.round(g,x,y+.028,z,s*1.8,.045,s,'stone',.026,{shadow:false});
  }
  for(const [x,z]of[[-2.55,-18.90],[2.64,-17.85],[-2.59,-16.73],[2.62,-15.93],[-2.45,-15.18],[2.55,-14.96]])this.shrub(g,x,z,.24);
  // The entry becomes a short planted forecourt. Its center remains the same
  // usable door and threshold; the raised borders screen nearby village clutter.
  for(const x of[-5.03,5.03]){
   const z=-17.1,y=ground(x,z);
   this.round(g,x,y+.36,z,.63,.70,4.45,'limestone',.055);
   this.collision(x,y+.36,z,.63,.70,4.45,{tag:'private-entry-forecourt'});
   this.box(g,x,y+.73,z,.65,.08,4.45,'stone');
   for(const dz of[-1.38,0,1.38])this.shrub(g,x-(x>0?.55:-.55),z+dz,.95);
  }
  for(const [z,w,turn]of[[-18.78,2.85,-.055],[-17.73,3.10,.04],[-16.61,2.75,-.045],[-15.61,3.08,.035]]){
   const y=ground(0,z);
   const stone=this.round(g,0,y+.025,z,w,.055,.75,'limestone',.055,{shadow:false});stone.rotation.y=turn;
  }
  // Stone thresholds and an intentionally broken boundary leave the garden
  // entry and the existing shore route unobstructed.
  for(const [x,z,w,d]of[[-3.82,-15.25,4.0,.32],[5.07,-15.25,6.0,.32],[-5.93,-9.6,.32,9.8],[-1.35,8.72,2.4,.32],[2.2,8.72,.8,.32],[8.57,8.72,2.65,.32]]){
   const y=ground(x,z);this.round(g,x,y+.27,z,w,.48,d,'limestone',.055);
   this.collision(x,y+.27,z,w,.48,d,{tag:'private-garden-boundary'});
   this.box(g,x,y+.53,z,w,.05,d,'stone');
  }
  for(const [x,z]of[[-4.9,-14.7],[-3.3,-14.85],[3.2,-14.85],[5.0,-14.7],[-5.45,-10.8],[-5.45,-7.8],[-2.8,8.2],[2.35,8.2],[8.3,8.2],[9.1,7.2]])this.shrub(g,x,z,.9);
  for(const [x,z,s]of[[-4.88,.9,1.12],[-4.28,2.25,.77],[-5.12,3.35,.98],[-4.40,4.83,1.12],[-5.02,6.56,.86]])this.shrub(g,x,z,s);
  // Short planted bays soften the private seaward boundary without enclosing
  // the established opening to the pool-to-pier route.
  for(const x of[-1.85,2.25,8.5]){
   const z=8.02,y=ground(x,z);
   this.round(g,x,y+.15,z,1.35,.25,.68,'stone',.06);
   this.box(g,x,y+.29,z,1.18,.045,.55,'sand');
   this.shrub(g,x,z,.78,y+.3125);
  }
  for(const [x,z]of[[-3.4,-14.05],[3.65,-14.05],[-4.65,-8.5],[8.2,-4.5]]){
   const y=ground(x,z);this.round(g,x,y+.1,z,1.15,.18,.78,'stone',.07);this.shrub(g,x,z,.65,y+.19)
  }
  for(const [x,z,w,d]of[[0,-15.15,2.8,.82],[0,-16.12,2.45,.58],[-1.15,-16.95,.95,.58],[.82,-17.28,.96,.62]]){
   const y=ground(x,z);this.round(g,x,y+.025,z,w,.045,d,'limestone',.025,{shadow:false})
  }
  for(const x of[-1.92,1.92]){const y=ground(x,-15.25);this.box(g,x,y+.51,-15.25,.11,.92,.11,'dark');this.box(g,x,y+1.0,-15.25,.19,.10,.19,'oak')}
  for(const x of[2.79,7.15]){
   const z=8.70,y=ground(x,z);
   this.round(g,x,y+.51,z,.43,.93,.43,'limestone',.055);
   this.collision(x,y+.51,z,.43,.93,.43,{tag:'private-shore-gate'});
   this.box(g,x,y+1.02,z,.49,.07,.49,'stone');
  }
 }
 diningChair(g,x,z,back){
  for(const dx of[-.23,.23])for(const dz of[-.23,.23])this.taper(g,x+dx,.67,z+dz,.038,.027,.34,'dark');
  this.round(g,x,.87,z,.62,.11,.59,'oak',.045);
  this.round(g,x,.935,z,.53,.075,.49,'fabric',.038);
  for(const dx of[-.24,.24])this.box(g,x+dx,1.17,z+back*.22,.045,.48,.045,'oak');
  const panel=this.round(g,x,1.19,z+back*.255,.57,.47,.075,'fabric',.035);panel.rotation.x=back*.10;
  this.box(g,x,1.42,z+back*.25,.63,.055,.08,'oak');
  this.collision(x,.92,z,.60,.82,.62,{tag:'villa-dining-chair'});
 }
 livingSofa(g){
  this.round(g,5.22,.675,-10.18,3.08,.25,1.31,'wood',.09);
  this.round(g,5.22,.76,-10.18,2.90,.18,1.17,'linen',.08);
  for(const x of[3.84,6.60])for(const z of[-10.69,-9.69])this.taper(g,x,.53,z,.047,.035,.17,'dark');
  for(const x of[4.4,5.22,6.04]){
   this.round(g,x,.89,-9.96,.81,.19,.84,'fabric',.095);
   const back=this.round(g,x,1.18,-10.66,.81,.59,.26,'linen',.09);back.rotation.x=-.10;
  }
  for(const x of[3.71,6.73])this.round(g,x,.96,-10.18,.27,.55,1.25,'fabric',.10);
  for(const [x,z,rot]of[[4.10,-10.43,-.18],[6.30,-10.43,.18]]){
   const cushion=this.round(g,x,1.15,z,.49,.42,.12,'velvet',.07);cushion.rotation.z=rot;
  }
  this.box(g,5.22,.75,-10.93,3.12,.17,.16,'bronze');
  this.collision(5.22,.83,-10.18,3.08,.72,1.31,{tag:'villa-living-sofa'});
 }
 furnish(g,wood,details,u){
  // The birthday table remains the same story object and interaction ID; only
  // its support, seating and proportions are rebuilt.
  this.round(g,0,.511,-8.20,4.0,.022,3.04,'silkRug',.011,{shadow:false});
  for(const x of[-1.96,1.96])this.box(g,x,.528,-8.20,.027,.012,3.03,'bronze',{shadow:false});
  this.round(g,0,1.17,-8.20,3.10,.17,1.52,'marble',.075);
  this.round(g,0,1.045,-8.20,2.92,.07,1.33,'wood',.037);
  for(const x of[-.96,.96])this.round(g,x,.74,-8.20,.39,.59,1.04,'walnutFlute',.065);
  this.box(g,0,1.26,-8.20,2.88,.018,.40,'linen',{shadow:false});
  // Laid places and a small shared dessert make this a prepared birthday
  // dinner while the cake and drink interaction anchors stay untouched.
  for(const x of[-.78,.78])for(const z of[-8.66]){
   this.round(details,x,1.274,z,.20,.010,.13,'linen',.006,{shadow:false});
   this.box(details,x,1.286,z,.050,.012,.13,'bronze',{shadow:false});
  }
  // Two folded linen corners and a low ceramic dish keep the place settings
  // lived-in without changing any cake or drink interaction anchor.
  for(const x of[-1.34,.50]){
   const fold=this.round(details,x,1.273,-8.57,.24,.008,.16,'linen',.004,{shadow:false});fold.rotation.y=x<0?-.22:.19;
   this.box(details,x+.055,1.279,-8.57,.055,.003,.11,'oak',{shadow:false});
  }
  this.cylinder(details,-1.30,1.268,-7.82,.105,.012,'limestone');
  this.mesh(details,new E.SphereGeometry(.031,9,6),-1.30,1.295,-7.82,'#d2b88c',{shadow:false});
  this.cylinder(details,-.07,1.29,-7.64,.15,.018,'limestone');
  for(const x of[-.12,.00])this.mesh(details,new E.SphereGeometry(.065,10,7),x,1.335,-7.64,'#b08058',{shadow:false});
  for(const x of[-.94,.88]){
   this.cylinder(details,x,1.31,-7.73,.049,.040,'bronze');
   this.cylinder(details,x,1.38,-7.73,.028,.095,'linen');
  }
  this.collision(0,.94,-8.20,3.10,.97,1.52,{tag:'villa-birthday-table'});
  this.cake=createCake(this.app.scene);this.cake.position.set(this.origin.x,this.origin.y+1.255,this.origin.z-8.2);
  this.cake.scale.setScalar(.40);
  // Keep the V3 drink IDs, vessel silhouettes and two-tone palette on the real birthday table.
  this.drinkGroups=new Map();
  const nightDrinkLook={
   'star-tide':{bottom:'#4f9bd2',top:'#826fc4'},
   huaiche:{bottom:'#dfbd82',top:'#e7a58a'},
   'mist-shore':{bottom:'#bedbd8',top:'#a9d6d2'},
  };
  for(const drink of content.shop.drinks){
   const cup=this.group('birthday-drink-'+drink.id),high=drink.visual.shape==='highball',fluted=drink.visual.shape==='fluted';
   const x=1.12,z=-8.18,h=high?.29:.20,r=high?.087:.108,base=1.27,look=nightDrinkLook[drink.id];
   this.cylinder(cup,x,base+.016,z,r+.085,.032,'limestone');
   const coasterRim=this.mesh(cup,new E.TorusGeometry(r+.068,.008,7,28),x,base+.035,z,'bronze',{shadow:false});coasterRim.rotation.x=Math.PI/2;
   this.mesh(cup,new E.CylinderGeometry(r*.87,r*.82,h*.47,20),x,base+.045+h*.235,z,look.bottom,{transparent:true,opacity:.86,depthWrite:false,roughness:.10,shadow:false});
   this.mesh(cup,new E.CylinderGeometry(r*.90,r*.87,h*.38,20),x,base+.045+h*.66,z,look.top,{transparent:true,opacity:drink.id==='mist-shore'?.52:.76,depthWrite:false,roughness:.10,shadow:false});
   this.mesh(cup,new E.CylinderGeometry(r,r*.88,h,24,1,true),x,base+.045+h*.5,z,drink.id==='mist-shore'?'#d9eeeb':'glass',{transparent:true,opacity:drink.id==='mist-shore'?.32:.19,depthWrite:false,roughness:.08,shadow:false,side:'double'});
   const rim=this.mesh(cup,new E.TorusGeometry(r*.98,.008,7,24),x,base+.05+h,z,'#e5eef0',{transparent:true,opacity:.80,depthWrite:false,roughness:.09,shadow:false});rim.rotation.x=Math.PI/2;
   if(fluted)for(let n=0;n<12;n++){const a=n*Math.PI/6;this.mesh(cup,new E.CylinderGeometry(.008,.008,h*.80,5),x+Math.cos(a)*r*.98,base+.045+h*.50,z+Math.sin(a)*r*.98,'glass',{transparent:true,opacity:.42,depthWrite:false,shadow:false})}
   if(drink.id==='star-tide'){
    for(const [dx,dz,turn]of[[-.028,-.021,.25],[.030,.009,-.3],[-.003,.034,.48],[.021,-.030,.10]]){const ice=this.box(cup,x+dx,base+.09+h*.62,z+dz,.048,.045,.047,'#d9ecf1',{transparent:true,opacity:.69,depthWrite:false,roughness:.07,shadow:false});ice.rotation.y=turn}
    this.mesh(cup,new E.SphereGeometry(.043,9,7),x+r*.46,base+.08+h,z,'#a67ad0',{shadow:false});
   }else if(drink.id==='huaiche'){
    this.mesh(cup,new E.TorusGeometry(.047,.012,5,14,Math.PI*1.2),x+r*.24,base+.07+h,z,'#efbe6b',{shadow:false});
    this.box(cup,x-r*.22,base+.10+h,z,.012,.10,.012,'#8a5a41',{shadow:false});
   }else{
    this.mesh(cup,new E.SphereGeometry(.060,12,8),x,base+.07+h,z,'#edf5ed',{transparent:true,opacity:.20,depthWrite:false,roughness:1,shadow:false});
    for(const [dx,dz]of[[-.032,.025],[.036,-.018]])this.mesh(cup,new E.SphereGeometry(.033,10,7),x+dx,base+.13+h,z+dz,'#e9f4ef',{transparent:true,opacity:.15,depthWrite:false,roughness:1,shadow:false});
   }
   cup.visible=false;this.drinkGroups.set(drink.id,cup);
  }
  // A small flower vase and wrapped display piece complete the birthday-table setting.
  this.cylinder(details,-1.16,1.39,-8.20,.13,.23,'limestone');
  for(const [dx,dz] of [[-.06,0],[.06,-.035],[0,.065]]){
   this.cylinder(details,-1.16+dx,1.62,-8.20+dz,.012,.25,'green');
   const leaf=this.mesh(details,new E.SphereGeometry(.07,9,6),-1.16+dx*1.5,1.57,-8.20+dz*1.5,'olive',{shadow:false});leaf.scale.set(.65,.28,1.15);
  }
  this.tableFlowers=new Map();
  for(const [id,color] of [['daisy','linen'],['pink','#e7a7b9'],['blue','#a3b8d9']]){
   const blooms=this.group('birthday-flower-'+id);
   for(const [dx,dz] of [[-.06,0],[.06,-.035],[0,.065]])this.mesh(blooms,new E.SphereGeometry(.055,8,6),-1.16+dx,1.76,-8.20+dz,color,{shadow:false});
   blooms.visible=false;this.tableFlowers.set(id,blooms);
  }
  this.round(details,-.99,1.37,-7.78,.34,.21,.27,'linen',.025);
  this.box(details,-.99,1.49,-7.78,.35,.035,.065,'oak');
  this.box(details,-.99,1.49,-7.78,.065,.035,.28,'oak');
  for(const z of[-9.22,-7.18])for(const x of[-.76,.76])this.diningChair(g,x,z,z<-8.2?-1:1);
  // The sculpted brass chandelier is built with the room's finish kit below.
  // A slim console by the letter instead of another solid block.
  this.round(g,2.55,1.13,-11.42,2.28,.12,.56,'marble',.05);
  for(const x of[1.52,3.58])for(const z of[-11.62,-11.22])this.taper(g,x,.80,z,.047,.029,.64,'dark');
  this.box(g,2.55,.88,-11.42,2.05,.085,.38,'wood');
  this.round(g,1.65,1.205,-11.40,.44,.025,.31,'linen',.012);
  this.rewardDisplay=this.round(details,3.12,1.28,-11.42,.28,.18,.24,'linen',.035);this.rewardDisplay.visible=false;
  this.round(g,5.16,.505,-9.11,4.37,.035,3.22,'bronze',.025,{shadow:false});
  this.round(g,5.16,.527,-9.11,4.20,.011,3.04,'silkRug',.012,{shadow:false});
  this.livingSofa(g);
  this.round(g,5.16,.78,-8.37,1.52,.12,.86,'marble',.07);
  for(const x of[4.73,5.59])this.round(g,x,.625,-8.37,.26,.31,.53,'walnutFlute',.055);
  this.collision(5.16,.75,-8.37,1.52,.28,.86,{allowStep:false,tag:'villa-coffee-table'});
  this.cylinder(details,5.03,.88,-8.39,.14,.075,'bronze');
  this.mesh(details,new E.SphereGeometry(.10,10,8),5.03,.98,-8.39,'olive');
  for(const z of[-8.48,-8.36,-8.24])this.box(details,5.48,.86,z,.30,.018,.09,'linen',{shadow:false});
  this.round(g,7.28,.83,-8.47,.72,.18,.73,'fabric',.075);
  this.round(g,7.28,1.13,-8.81,.72,.52,.18,'linen',.06);
  for(const x of[6.99,7.57])for(const z of[-8.75,-8.18])this.taper(g,x,.62,z,.038,.025,.25,'wood');
  this.cylinder(details,7.93,.90,-10.76,.17,.08,'stone');
  this.cylinder(details,7.93,1.47,-10.76,.022,1.05,'dark');
  this.taper(details,7.93,2.07,-10.76,.11,.34,.31,'linen');
  this.cylinder(details,7.93,1.90,-10.76,.22,.035,'warm');
  this.box(u,-.60,4.82,-11.45,1.45,2.24,.58,'wood');this.collision(-.60,4.82,-11.45,1.45,2.24,.58,{tag:'villa-wardrobe',floor:1});
  for(const x of[-.97,-.23])this.box(u,x,4.82,-11.137,.67,2.04,.035,'linen');
  this.box(u,-1.87,4.94,-11.99,.76,2.26,.13,'dark');this.glass(u,-1.87,4.96,-11.905,.62,2.10,.025);
  this.box(u,-1.50,3.72,-9.25,1.05,.035,1.4,'linen');this.box(u,-.8,3.95,-9.48,.52,.44,.40,'wood');
  this.round(u,2.35,4.06,-10.3,2.15,.47,2.05,'linen',.10);this.round(u,2.35,4.42,-11.33,2.25,.61,.16,'velvet',.065);
  this.collision(2.35,4.01,-10.3,2.15,.62,2.05,{tag:'villa-bed',floor:1});
  for(const x of[.85,3.83])this.round(u,x,4.0,-11.0,.43,.59,.48,'walnutFlute',.025);
  this.box(u,2.05,3.73,-5.7,.8,.10,.76,'wood');this.box(u,2.05,4.14,-6.04,.8,.72,.12,'linen');
  this.box(u,5.95,4.36,-9.10,1.28,.14,.58,'wood');this.box(u,5.95,4.44,-9.07,1.17,.07,.49,'linen');this.box(u,5.95,4.76,-9.38,1.28,.47,.075,'wood');
  this.collision(5.95,4.34,-9.19,1.28,1.28,.82,{tag:'villa-seat',floor:1});
  for(const x of[5.46,6.44])this.box(u,x,4.01,-9.10,.075,.62,.48,'dark');
  this.box(u,5.15,4.63,-10.6,1.3,.16,.8,'wood');this.box(u,5.15,4.77,-10.6,1.08,.12,.69,'green');this.box(u,5.15,4.87,-10.6,.91,.025,.56,'linen');
  this.collision(5.15,4.21,-10.6,1.3,1.02,.8,{tag:'villa-music-table',floor:1});
  // A Tidewater-native counterpart of V3's opening music box, on the reading-corner shelf.
  const musicBox=new E.Group();musicBox.name='villa-opening-music-box';musicBox.position.set(this.origin.x+5.15,this.origin.y+4.96,this.origin.z-10.6);u.add(musicBox);
  const piece=(parent,geo,x,y,z,color)=>{const mesh=new E.Mesh(geo,this.material(color));mesh.position.set(x,y,z);mesh.castShadow=true;parent.add(mesh);return mesh};
  piece(musicBox,new E.BoxGeometry(.75,.08,.46),0,0,0,'green');
  for(const x of[-.34,.34])piece(musicBox,new E.BoxGeometry(.045,.12,.46),x,.07,0,'oak');
  for(const z of[-.21,.21])piece(musicBox,new E.BoxGeometry(.75,.12,.045),0,.07,z,'oak');
  piece(musicBox,new E.BoxGeometry(.63,.018,.34),0,.055,0,'linen');
  this.musicBoxLid=new E.Group();this.musicBoxLid.position.set(0,.16,-.23);musicBox.add(this.musicBoxLid);
  piece(this.musicBoxLid,new E.BoxGeometry(.78,.05,.48),0,0,.23,'green');
  piece(this.musicBoxLid,new E.BoxGeometry(.66,.012,.36),0,-.032,.23,'linen');
  this.musicBoxRotor=new E.Group();this.musicBoxRotor.position.y=.07;musicBox.add(this.musicBoxRotor);
  piece(this.musicBoxRotor,new E.CylinderGeometry(.135,.135,.025,18),0,0,0,'bronze');
  for(let i=0;i<6;i++){const a=i*Math.PI/3;piece(this.musicBoxRotor,new E.SphereGeometry(.04,8,6),Math.sin(a)*.075,.055,Math.cos(a)*.075,'linen')}
  piece(this.musicBoxRotor,new E.SphereGeometry(.035,8,6),0,.075,0,'warm');
  this.musicBoxAngle=0;this.musicBoxSpeed=0;
  for(let x=-4.75;x<-1.75;x+=.52)this.box(wood,x,1.55,-12.88,.09,2.1,.10,'wood');
 }
 applyStory(story,birthdayCompleted){this.togetherSetting?.applyStory(story);for(const [id,stages]of this.gardenFlowers){stages[0].visible=!!story.flowerPlanted&&id===story.selectedFlower&&!birthdayCompleted;stages[1].visible=!!story.flowerPlanted&&id===story.selectedFlower&&!!birthdayCompleted;}this.letterVisible=story.afterPartyEntered===true;for(const [id,cup] of this.drinkGroups)cup.visible=id===story.selectedDrinkId;for(const [id,blooms] of this.tableFlowers)blooms.visible=id===(story.selectedFlower||'daisy');this.rewardDisplay.visible=!!story.blindBoxRewardId;for(const child of this.cake.children)if(child.name.startsWith('flame-'))child.visible=!birthdayCompleted}
 updateMusicBox(dt,open,playing){const goal=open?-1.38:0;this.musicBoxAngle+=(goal-this.musicBoxAngle)*(1-Math.exp(-dt*5));this.musicBoxLid.rotation.x=this.musicBoxAngle;this.musicBoxSpeed+=((playing?1:0)-this.musicBoxSpeed)*(1-Math.exp(-dt*7));this.musicBoxRotor.rotation.y+=dt*this.musicBoxSpeed*.65}
 inCore(x,z,margin=0){const p=this.local({x,z,y:0});return p.x>-5.15-margin&&p.x<8.35+margin&&p.z<-3.85+margin&&p.z>-13.2-margin}
 inTerrace(x,z){const p=this.local({x,z,y:0});return p.x>4.05&&p.x<7.45&&p.z>-11.75&&p.z<-7.25}
 onStair(x,z){const p=this.local({x,z,y:0});return p.x>-4.04&&p.x<-2.32&&p.z<-5.25&&p.z>-10.85}
 update(position,dt=1/60){const p=this.local(position),was=this.zone;
  const open=Math.abs(p.x)<2.6&&Math.abs(p.z+13.11)<3.2&&p.y<2.2;
  this.entryOpen+=((open?1:0)-this.entryOpen)*(1-Math.exp(-8*dt));
  for(const door of this.entryDoors){const x=this.origin.x+door.side*(.78+1.48*this.entryOpen);door.mesh.position.x=x;door.collider.center.x=x}
  this.level=p.y>2.15&&(this.inCore(position.x,position.z,.35)||this.inTerrace(position.x,position.z))?1:0;this.zone=this.inCore(position.x,position.z,was==='indoor'?.42:-.02)||this.level===1&&this.inTerrace(position.x,position.z)?'indoor':'outdoor';this.groups['deep-eaves'].visible=this.zone!=='indoor'||this.level===1;this.groups['garden-facade'].visible=this.zone!=='indoor'||this.app.camera.position.z>this.origin.z-13.2;this.groups['upper-front'].visible=this.zone!=='indoor'||this.level===1;this.groups.upper.visible=true;this.groups['interior-ceiling'].visible=this.zone==='indoor'&&this.level===0;this.groups['upper-shell'].visible=this.zone!=='indoor'||this.level===1;this.groups['upper-furniture'].visible=this.zone!=='indoor'||this.level===1;return was!==this.zone}
 nearest(position){let best=null,distance=Infinity;for(const i of this.interactions){if(i.floor!==this.level)continue;const d=Math.hypot(position.x-i.x,position.z-i.z);if(d<i.r&&d<distance){best=i;distance=d}}return best}
}
