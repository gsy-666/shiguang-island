import * as E from '../engine/index.js';
import {Material} from '../engine/render/Material.js';
import {createCake} from '../birthday/Cake.js';

// V3 manor.js layout in metres. Only the world origin changes for the Tidewater coast.
export const MANOR_ORIGIN={x:25,y:2.55,z:-87.5};
const C={stone:'#999786',plaster:'#c8b998',wood:'#806347',floor:'#a68a61',dark:'#503c2d',linen:'#d7c6a5',green:'#557666',roof:'#526951',glass:'#718d86'};
export class Manor{
 constructor(app){this.app=app;this.origin={...MANOR_ORIGIN};this.groups={};this.colliders=[];this.level=0;this.zone='outdoor';this.interactions=[];this.build();}
 at(x,z){return{x:this.origin.x+x,z:this.origin.z+z}}
 local(p){return{x:p.x-this.origin.x,y:p.y-this.origin.y,z:p.z-this.origin.z}}
 group(name){const g=new E.Group();g.name='manor-'+name;this.app.scene.add(g);this.groups[name]=g;return g}
 box(g,x,y,z,w,h,d,color,opts={}){const m=new E.Mesh(new E.BoxGeometry(w,h,d),new Material({color:C[color]||color,roughness:opts.roughness??.9}));m.position.set(this.origin.x+x,this.origin.y+y,this.origin.z+z);m.castShadow=opts.shadow!==false;m.receiveShadow=true;g.add(m);return m}
 cylinder(g,x,y,z,r,h,color){const m=new E.Mesh(new E.CylinderGeometry(r,r,h,12),new Material({color:C[color]||color,roughness:.88}));m.position.set(this.origin.x+x,this.origin.y+y,this.origin.z+z);m.castShadow=true;g.add(m);return m}
 collision(x,y,z,w,h,d,{walkable=false,solid=true,tag='manor',floor=0}={}){const b=this.app.colliders.addBox(new E.Vector3(this.origin.x+x,this.origin.y+y,this.origin.z+z),new E.Vector3(w/2,h/2,d/2),0,{walkable,solid,tag});b.manorFloor=floor;this.colliders.push(b);return b}
 part(g,x,y,z,w,h,d,color,collision=null){this.box(g,x,y,z,w,h,d,color);if(collision)this.collision(x,y,z,w,h,d,collision)}
 sign(g,label,x,y,z,width=1.45){const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;const c=canvas.getContext('2d');c.fillStyle='#4d6158';c.fillRect(0,0,512,128);c.strokeStyle='#d8c99a';c.lineWidth=5;c.strokeRect(7,7,498,114);c.fillStyle='#f3e7cb';c.font='bold 61px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(label,256,67);const m=new E.Mesh(new E.PlaneGeometry(width,width/4),new Material({color:'#f4e3c5',roughness:.9}));m.position.set(this.origin.x+x,this.origin.y+y,this.origin.z+z);g.add(m);return m}
 item(id,label,x,y,z,r,floor=0){const p=this.at(x,z);this.interactions.push({id,label,x:p.x,y:this.origin.y+y,z:p.z,r,floor});}
 build(){
  const base=this.group('foundation'),lower=this.group('lower'),front=this.group('front'),upper=this.group('upper'),walls=this.group('upper-walls'),roof=this.group('roof'),stairs=this.group('stairs'),furniture=this.group('furniture'),deck=this.group('terrace'),details=this.group('details');
  // V3 footprint, continuous threshold, two independent walkable slabs and twenty 0.16 m risers.
  this.part(base,0,.27,-8,8.9,.36,8.6,'stone');this.collision(0,.445,-8,8.45,.11,8,{walkable:true,solid:false,tag:'manor-lower-floor'});
  this.box(lower,0,.445,-8,8.45,.11,8,'floor');
  this.part(base,0,.10,-2.20,3.2,.30,1.10,'stone',{walkable:true,solid:false,tag:'manor-porch-step'});
  this.part(base,0,.365,-3.27,3.2,.17,1.4,'stone',{walkable:true,solid:false,tag:'manor-threshold'});
  for(const side of[-1,1])this.part(lower,side*4.25,2.05,-8,.20,3.1,8.1,'plaster',{tag:'manor-outer-wall'});
  this.part(lower,0,2.05,-12,8.5,3.1,.20,'plaster',{tag:'manor-back-wall'});
  for(const x of[-2.91,2.91])this.part(front,x,2.02,-4,2.7,3.04,.22,'wood',{tag:'manor-front-wall'});
  for(const x of[-1.48,1.48])this.box(front,x,1.97,-3.87,.17,2.94,.24,'dark');
  this.box(front,0,3.32,-3.89,3,.22,.29,'dark');this.box(front,0,3.48,-3.22,3.35,.12,1.4,'wood');
  this.box(front,0,3.32,-3.68,1.5,.28,.08,'green');
  for(const x of[-1.6,1.6])this.part(front,x,1.95,-2.62,.1,2.95,.1,'dark',{tag:'manor-porch-post'});
  this.part(upper,.98,3.59,-8,6.42,.22,8,'floor',{walkable:true,solid:false,tag:'manor-upper-floor',floor:1});
  this.part(upper,-3.21,3.59,-11.75,1.99,.22,1.6,'floor',{walkable:true,solid:false,tag:'manor-upper-landing',floor:1});
  // Close the measured 0.12 m support seam between tread 20 and the main upper slab.
  this.part(upper,-2.36,3.59,-10.73,.45,.22,.74,'floor',{walkable:true,solid:false,tag:'manor-stair-bridge',floor:1});
  for(let i=0;i<20;i++){const z=-5.25-(i+.5)*.28,y=.5+(i+1)*.16;this.part(stairs,-3.18,y-.08,z,1.65,.16,.282,'floor',{walkable:true,solid:false,tag:'manor-step-'+(i+1),floor:i===19?1:0});}
  for(const x of[-4.02,-2.30]){for(let i=0;i<=10;i++){const z=-5.25-i*.56,y=.5+i*.32;this.box(stairs,x,y+.47,z,.045,.94,.045,'wood')}const rail=this.box(stairs,x,3.02,-8.05,.06,.06,6.35,'dark');rail.rotation.x=.52;}
  this.part(walls,-4.25,5,-8.325,.2,2.6,8.65,'wood',{tag:'manor-upper-west'});
  this.part(walls,0,5,-4,8.5,2.5,.20,'wood',{tag:'manor-upper-front'});
  this.part(walls,1.075,5,-12,6.35,2.5,.20,'wood',{tag:'manor-upper-back'});
  for(const z of[-11.45,-7.35,-4.8])this.box(walls,4.25,5,z,.19,2.6,1.2,'wood');
  this.part(walls,.28,4.95,-8.3,.14,2.5,3.25,'plaster',{tag:'manor-room-partition',floor:1});
  // A compact pitched silhouette; the roof and upper slab are hidden by the interior camera rule.
  for(const [cx,width,depth,rise]of[[-1.5,6.45,8.9,1.60],[3.1,3.6,8.8,1.12]])for(const side of[-1,1]){const r=this.box(roof,cx+side*width/4,6.35+rise/2,-8,width/2+.12,.14,depth,'roof');r.rotation.z=side*(Math.atan2(rise,width/2));}
  // The east deck and the accepted seat dimensions remain separate pieces.
  this.part(deck,5.78,3.59,-9.5,3.13,.22,4.3,'floor',{walkable:true,solid:false,tag:'manor-terrace',floor:1});
  for(const z of[-11.65,-7.35])for(let x=4.4;x<=7.35;x+=.5)this.box(deck,x,4.15,z,.05,.9,.05,'dark');
  for(let z=-11.65;z<=-7.35;z+=.5)this.box(deck,7.35,4.15,z,.05,.9,.05,'dark');
  this.part(furniture,-.60,4.82,-11.45,1.45,2.24,.58,'green',{tag:'manor-wardrobe',floor:1});
  for(const x of[-.97,-.23])this.box(furniture,x,4.82,-11.137,.67,2.04,.035,'wood');
  this.box(furniture,-1.87,4.94,-11.99,.76,2.26,.13,'dark');this.box(furniture,-1.87,4.96,-11.905,.62,2.10,.025,'glass');
  this.box(furniture,-1.50,3.717,-9.25,1.05,.018,1.4,'plaster');
  this.part(furniture,5.95,4.36,-9.10,1.28,.14,.58,'wood',{tag:'manor-seat',floor:1});
  this.box(furniture,5.95,4.44,-9.07,1.17,.07,.49,'linen');this.box(furniture,5.95,4.76,-9.38,1.28,.47,.075,'wood');
  for(const x of[5.46,6.44])this.box(furniture,x,4.01,-9.10,.075,.62,.48,'dark');
  this.part(furniture,5.15,4.63,-10.6,1.3,.16,.8,'dark',{tag:'manor-music-box',floor:1});
  this.box(details,5.15,4.77,-10.6,1.08,.12,.69,'green');this.box(details,5.15,4.87,-10.6,.91,.025,.56,'linen');
  this.box(furniture,0,.82,-8.2,3.7,.08,2.8,'plaster');this.box(furniture,0,1.1,-8.2,1.1,.12,.8,'wood');
  this.cake=createCake(this.app.scene);this.cake.position.set(this.origin.x,this.origin.y+1.23,this.origin.z-8.2);
  for(const x of[-1.02,.98]){this.box(furniture,x,1.05,-7.62,.52,.8,.42,'wood');const display=this.cylinder(details,x,1.48,-7.62,.16,.14,x<0?'glass':'linen');display.visible=false;if(x<0)this.drinkDisplay=display;else this.rewardDisplay=display}
  this.box(details,1.65,1.3,-3.3,.38,.02,.28,'linen');
  this.item('cake','生日蛋糕',0,1.2,-7.05,1.45);this.item('wardrobe','打开衣帽间',-.60,4.6,-10.35,1.3,1);
  this.item('music','打开八音盒',5.15,4.7,-9.4,1.45,1);this.item('seat','坐在露台看海',4.8,4,-9.1,1.25,1);
  this.item('letter','看看门边的信',1.65,1.3,-3.3,1.2);
  this.item('flower','看看花种',-2.65,.7,-2.35,1.4);
  this.entry=this.at(0,-2.15);this.fitting=this.at(-1.5,-9.25);this.seat=this.at(5.95,-9.1);
 }
 applyStory(story,birthdayCompleted){
  this.letterVisible=story.afterPartyEntered===true;
  this.drinkDisplay.visible=!!story.selectedDrinkId;
  this.rewardDisplay.visible=!!story.blindBoxRewardId;
  for(const child of this.cake.children)if(child.name.startsWith('flame-'))child.visible=!birthdayCompleted;
 }
 inCore(x,z,margin=0){const p=this.local({x,z,y:0});return Math.abs(p.x)<4.28+margin&&p.z<-3.85+margin&&p.z>-12.7-margin}
 inTerrace(x,z){const p=this.local({x,z,y:0});return p.x>4.05&&p.x<7.35&&p.z>-11.65&&p.z<-7.35}
 onStair(x,z){const p=this.local({x,z,y:0});return p.x>-4.04&&p.x<-2.32&&p.z<-5.25&&p.z>-10.85}
 update(position){const p=this.local(position),was=this.zone;this.level=p.y>2.15&&this.inCore(position.x,position.z,.35)||p.y>2.15&&this.inTerrace(position.x,position.z)?1:0;const inside=this.inCore(position.x,position.z,was==='indoor'?.42:-.02)||this.level===1&&this.inTerrace(position.x,position.z);this.zone=inside?'indoor':'outdoor';this.groups.roof.visible=!inside;this.groups.front.visible=!inside;this.groups['upper-walls'].visible=!inside;this.groups.upper.visible=!inside||this.level===1;return was!==this.zone}
 nearest(position){let best=null,distance=Infinity;for(const i of this.interactions){if(i.floor!==this.level||i.id==='letter'&&!this.letterVisible)continue;const d=Math.hypot(position.x-i.x,position.z-i.z);if(d<i.r&&d<distance){best=i;distance=d}}return best}
}
