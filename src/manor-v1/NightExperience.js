import * as E from '../engine/index.js';
import {Material} from '../engine/render/Material.js';
import {LAYERS} from '../engine/render/SceneRenderer.js';
import {FestivalFireworks} from './FestivalFireworks.js';
import {FireworkSoundscape} from './FireworkSoundscape.js';
import {NIGHT_HOUR,nightAmount,isStarHour,sampleTime,savedIslandTime} from './IslandTime.js';

const rand=n=>{const x=Math.sin(n*127.1+78.233)*43758.5453;return x-Math.floor(x)};

// Villa art only. Story, music, character and save ownership stay in ManorGame.
export class NightExperience{
 constructor(app,villa,restored=false,hour){
  this.app=app;this.villa=villa;app.settings.timeOfDay=savedIslandTime(hour,restored);app.settings.timeSpeed=0;this.progress=nightAmount(app.settings.timeOfDay);this.transition=null;
  this.baseExposure=app.settings.exposure;this.time=0;this.flash=0;
  this.particles=[];this.lastVisualClock=performance.now();
  this.group=new E.Group();this.group.name='villa-birthday-night-art';app.scene.add(this.group);
  this.lights=[];this.lenses=[];this.fireflies=[];this.poolLines=[];
  this.buildHouseLights();this.buildFireflies();this.buildFireworks();
  // Low material bounce belongs only to the villa, so the island stays dark.
  this.bounce=[
   [villa.material('plaster'),[.027,.017,.009]],
   [villa.material('limestone'),[.019,.012,.006]],
   [villa.material('stone'),[.012,.008,.004]],
   [villa.material('wood'),[.006,.0035,.002]],
   [villa.material('oak'),[.005,.003,.0018]],
   [villa.material('deck'),[.004,.0025,.0016]],
   [villa.material('linen'),[.005,.0038,.0025]],
   [villa.material('marble'),[.020,.015,.009]],
   [villa.material('fabric'),[.010,.0075,.0045]],
   [villa.material('curtain'),[.009,.007,.004]],
   [villa.material('sand'),[.004,.003,.002]],
  ];
  app.settings.exposure=this.baseExposure+.12*this.progress;
 }
 at(x,y,z){return new E.Vector3(this.villa.origin.x+x,this.villa.origin.y+y,this.villa.origin.z+z)}
 mesh(geometry,material,position){const mesh=new E.Mesh(geometry,material);mesh.position.copy(position);mesh.castShadow=false;mesh.receiveShadow=false;this.group.add(mesh);return mesh}
 light(position,color,intensity,range,extras={}){const source=this.app.localLights.add({position,color:new E.Color(...color),intensity,range,kind:'villa-birthday-night',scale:this.progress,...extras});this.lights.push(source);return source}
 buildHouseLights(){
  const housing=new Material({name:'night-bronze-housing',color:'#3b3b36',metalness:.32,roughness:.52});
  const warm=new Material({name:'night-warm-diffuser',color:'#d4a573',emissive:'#81512d',lit:false});
  const ceilingWarm=new Material({name:'night-ceiling-diffuser',color:'#bfa184',emissive:'#49301e',lit:false});
  const line=new Material({name:'night-hidden-facade-line',color:'#755c42',emissive:'#382319',lit:false});
  const blue=new Material({name:'night-pool-cove',color:'#5d8794',emissive:'#244b5a',lit:false});
  const bulb=(x,y,z,r,material=warm)=>{const lens=this.mesh(new E.SphereGeometry(r,10,7),material,this.at(x,y,z));lens.visible=this.progress>.12;this.lenses.push(lens);return lens};
  const downlight=(x,y,z,intensity,range,r=.1)=>{
   this.mesh(new E.CylinderGeometry(r*1.5,r*1.5,.045,12),housing,this.at(x,y+.04,z));
   const obstacle=this.villa.collision(x,y,z,r*3+.16,r*2+.10,r*3+.16,{solid:false,tag:'villa-ceiling-light'});obstacle.cameraOnly=true;obstacle.cameraGroup=this.group;
   bulb(x,y,z,r,ceilingWarm);this.light(this.at(x,y,z),[1,.70,.42],intensity,range);
  };
  const together=this.villa.togetherSetting;if(together){this.light(together.lampPosition,[1,.76,.48],2.4,4.5);const glow=this.mesh(new E.SphereGeometry(.045,8,6),warm,together.lampPosition.clone().add(new E.Vector3(0,-.18,0)));glow.visible=this.progress>.12;this.lenses.push(glow)}
  // Existing room lights remain focused on places people use, not on the whole island.
  downlight(2.1,3.13,-7.2,3.2,6.3,.115);
  // The point source follows the new chandelier rather than floating ahead
  // of it. Its opal globes are part of the villa's daytime geometry as well.
  this.light(this.at(0,2.66,-8.20),[1,.78,.55],5.0,4.8);
  // Warmth returns from the set table and limestone wall, with a quiet cool
  // contribution through the sea glazing. These light the room, not the actor.
  this.light(this.at(-1.45,1.52,-8.4),[1,.76,.51],2.7,3.8);
  this.light(this.at(0,1.65,-8.18),[1,.72,.47],1.15,2.7);
  this.light(this.at(-3.7,2.00,-8.45),[1,.59,.34],2.1,4.1);
  this.light(this.at(3.20,1.45,-5.05),[.37,.62,.72],1.8,4.4);
  downlight(5.15,5.32,-10.55,3.8,4.2,.085);
  downlight(0,3.37,-14.15,8.0,9,.11);
  // The occupied upper rooms contribute a little real light through existing
  // sea-facing glazing; the lower living light remains the visual anchor.
  this.light(this.at(-2.55,4.60,-4.70),[1,.70,.46],3.8,5.5);
  this.light(this.at(1.25,4.68,-4.72),[1,.72,.50],3.1,5.4);
  for(const x of[.85,3.83])this.light(this.at(x,4.60,-10.91),[1,.80,.58],2.4,2.4);
  // The living room has a separate shaded lamp and a cool pool-side bounce.
  bulb(7.93,1.91,-10.76,.075);
  this.light(this.at(7.89,1.91,-10.65),[1,.76,.52],6.2,4.4);
  for(const x of[3.76,6.60])this.light(this.at(x,2.22,-12.52),[1,.78,.55],3.4,4.5);
  this.light(this.at(5.1,1.16,-4.34),[.32,.61,.78],3.2,5.8);
  // A pair of real porch sconces, plus warm uplight that lets stone and timber read from the path.
  for(const x of[-1.88,1.88]){
   this.mesh(new E.BoxGeometry(.16,.34,.10),housing,this.at(x,2.45,-13.48));
   const pane=this.mesh(new E.BoxGeometry(.09,.23,.055),warm,this.at(x,2.45,-13.57));pane.visible=this.progress>.12;this.lenses.push(pane);
   this.light(this.at(x,2.44,-13.75),[1,.66,.38],11,10);
   const strip=this.mesh(new E.BoxGeometry(.035,1.50,.040),line,this.at(x,1.78,-13.55));strip.visible=this.progress>.18;this.lenses.push(strip);
  }
  // The plaster itself carries a soft localized garden-side bounce; no flat
  // transparent wash plane is needed in front of the facade.
  for(const [x,y,z,w]of[[2.7,3.24,-3.29,10.8],[.03,6.30,-3.31,8.9]]){
   const edge=this.mesh(new E.BoxGeometry(w,.026,.028),line,this.at(x,y,z));edge.visible=this.progress>.18;this.lenses.push(edge);
  }
  for(const [x,y,z,w]of[[0,3.37,-14.70,4.30],[-2.95,3.42,-13.58,4.1],[.15,6.28,-13.56,7.8]]){
   const cove=this.mesh(new E.BoxGeometry(w,.020,.028),line,this.at(x,y,z));cove.visible=false;this.lenses.push(cove);
  }
  for(const [x,z]of[[-4.35,-13.42],[4.58,-13.42],[8.10,-5.05]]){
   this.mesh(new E.CylinderGeometry(.09,.10,.07,10),housing,this.at(x,.67,z));
   bulb(x,.73,z,.057);
   this.light(this.at(x,.82,z),[1,.63,.36],13,7.5,{dir:new E.Vector3(0,1,0),cosInner:.72,cosOuter:.08});
  }
  // The sea-facing glazing is lit from the occupied room, never by an opaque fake window.
  for(const x of[.2,5.2])this.light(this.at(x,2.75,-4.38),[1,.71,.48],5.8,7.2);
  // Low path lights follow the existing forecourt and shore approach, outside the walkable centre.
  const ground=(x,z)=>this.app.terrainData.heightAt(x,z);
  for(const [x,z]of[[20,-102.8],[22.8,-103.7],[27.2,-105.0],[22.7,-107.4],[27.1,-109.1],[23.4,-111.5]]){
   const y=ground(x,z);
   this.mesh(new E.CylinderGeometry(.075,.11,.38,10),housing,new E.Vector3(x,y+.20,z));
   const lens=this.mesh(new E.CylinderGeometry(.060,.060,.045,10),warm,new E.Vector3(x,y+.41,z));lens.visible=this.progress>.12;this.lenses.push(lens);
   this.light(new E.Vector3(x,y+.44,z),[1,.64,.38],2.4,4.0);
  }
  // A subdued cove line makes the basin legible while the water stays dark and reflective.
  for(const [x,y,z,w,h,d]of[[3.36,.41,.5,.025,.025,4.45],[6.94,.41,.5,.025,.025,4.45],[5.15,.41,-1.89,3.28,.025,.025]]){
   const m=this.mesh(new E.BoxGeometry(w,h,d),blue,this.at(x,y,z));m.visible=this.progress>.18;this.poolLines.push(m);
  }
  for(const [x,z]of[[3.43,-1.45],[6.86,1.95]])this.light(this.at(x,.54,z),[.32,.64,.80],4.5,4.2);
  for(const [x,z]of[[1.0,-1.7],[1.0,3.2],[8.25,3.4]]){
   this.mesh(new E.CylinderGeometry(.09,.10,.07,10),housing,this.at(x,.57,z));
   bulb(x,.64,z,.055,new Material({name:'night-deck-warm-'+x+'-'+z,color:'#bda177',emissive:'#614229',lit:false}));
   this.light(this.at(x,.70,z),[1,.67,.43],2.8,4.0);
  }
  const rail=this.mesh(new E.BoxGeometry(7.7,.022,.025),line,this.at(4.90,1.35,4.73));rail.visible=false;this.lenses.push(rail);
  downlight(9.83,3.08,.15,2.5,4.5,.065);
  // The existing sofa / tea table / drink corner gets its own small, shaded
  // source so it reads as a place to stay, rather than another hotel light.
  const table=this.villa.teaTable,lampX=table.x+.17,lampZ=table.z-.14;
  this.mesh(new E.CylinderGeometry(.062,.072,.045,12),housing,this.at(lampX,table.top+.0225,lampZ)).name='pavilion-table-lamp-base';
  bulb(lampX,table.top+.095,lampZ,.049);
  this.light(this.at(lampX,table.top+.17,lampZ),[1,.61,.37],3.1,3.6);
  this.mesh(new E.BoxGeometry(.09,.29,.13),housing,this.at(11.43,1.78,2.10));
  bulb(11.33,1.73,2.10,.055);
  this.light(this.at(11.24,1.72,2.10),[1,.66,.40],5.2,4.4);
  // The sea remains dark; broken faint streaks catch a little sky and home light.
  const seaGlint=new Material({name:'birthday-sea-glints',color:'#8ca6ab',emissive:'#264047',lit:false,transparent:true,opacity:0,depthWrite:false,side:'double',surface:'let d=in.uv-vec2f(0.5,0.5);let broken=0.55+0.45*sin(in.P.x*4.9+frame.time*.8)*sin(in.P.z*5.7-frame.time*.65);s.alpha*=exp(-21.0*d.x*d.x-5.0*d.y*d.y)*broken;'});
  this.seaGlint=seaGlint;this.seaGlintMeshes=[];
  for(const [x,z,w,d]of[[17,-47,5.5,11],[22,-44,3.7,8],[12,-52,4.2,9],[24,-66,3.1,6.3],[27,-61,2.1,5.1]]){
   const m=this.mesh(new E.PlaneGeometry(w,d),seaGlint,new E.Vector3(x,.38,z));m.rotation.x=-Math.PI/2;m.layers.set(LAYERS.TRANSPARENT);m.visible=false;this.seaGlintMeshes.push(m);
  }
  // Separate table votives remain lit after the cake candles have been blown out.
  for(const x of[-.94,.88]){
   this.mesh(new E.CylinderGeometry(.050,.054,.075,12),housing,this.at(x,1.34,-7.73));
   bulb(x,1.40,-7.73,.028);
  }
  // A burst briefly lights the terrace rail and the sea-facing side of a
  // nearby character through the same scene-light path as the architecture.
  this.flashLight=this.light(this.at(2.0,2.35,4.6),[.81,.82,.88],8.8,10.5);this.flashLight.scale=0;
 }
 buildFireflies(){
  const mat=new Material({name:'summer-firefly',color:'#ada966',emissive:'#494b24',lit:false});
  const geo=new E.SphereGeometry(.030,6,4);
  // Same 24 fireflies as V2: small uneven gatherings near planted beds, the
  // pool edge and the path, with two higher drifters rather than a uniform grid.
  const patches=[[20.8,-104.8,5,true],[28.0,-103.1,4,true],[19.7,-97.5,3,true],[26.1,-89.1,5,false],[33.0,-86.8,5,false],[26.7,-84.4,2,false]];
  let i=0;
  for(const [cx,cz,count,onTerrain]of patches)for(let j=0;j<count;j++,i++){
   const x=cx+(rand(i+4)-.5)*1.15,z=cz+(rand(i+44)-.5)*1.25;
   const floor=onTerrain?this.app.terrainData.heightAt(x,z):this.villa.origin.y+.54;
   const y=floor+.35+rand(i+88)*.68+(i%11===0?.42:0);
   const base=new E.Vector3(x,y,z),mesh=this.mesh(geo,mat,base);mesh.frustumCulled=false;mesh.visible=false;
   this.fireflies.push({mesh,base,phase:rand(i+102)*Math.PI*2,speed:.35+rand(i+130)*.39});
  }
 }
 buildFireworks(){
  this.fireworkSound=new FireworkSoundscape(this.app);
  this.poolFlash=new Material({name:'birthday-pool-firework-glint',color:'#f4ce8b',emissive:'#f4ce8b',lit:false,transparent:true,opacity:0,depthWrite:false,side:'double',surface:'let d=in.uv-vec2f(.5,.5);s.alpha*=exp(-8.0*d.x*d.x-11.0*d.y*d.y);'});
  const pool=this.mesh(new E.PlaneGeometry(3.3,4.5),this.poolFlash,this.at(5.15,.46,.5));pool.rotation.x=-Math.PI/2;pool.layers.set(LAYERS.TRANSPARENT);
  this.glassFlash=new Material({name:'birthday-glass-firework-glint',color:'#f4ce8b',emissive:'#b27962',lit:false,transparent:true,opacity:0,depthWrite:false,side:'double',surface:'let d=in.uv-vec2f(.5,.5);s.alpha*=exp(-6.0*d.x*d.x-5.0*d.y*d.y);'});
  const glass=this.mesh(new E.PlaneGeometry(5.3,2.35),this.glassFlash,this.at(.38,2.02,-3.90));glass.layers.set(LAYERS.TRANSPARENT);
  this.festival=new FestivalFireworks(this.app,(shot,index)=>{
   if(this.festival?.vortex?.mix>.5)return;
   this.flash=Math.max(this.flash,index>=10?1:.72);this.poolFlash.color=shot.color;this.glassFlash.color=shot.color;this.playBurstSound(index);
  },(_shot,index,elapsed)=>this.fireworkSound.launch(index,elapsed));this.shots=this.festival.shots;
  this.starMaterial=new Material({name:'birthday-discovered-star',color:'#fff0c9',emissive:'#ffe2a0',lit:false});
  this.birthdayStar=this.mesh(new E.SphereGeometry(.13,6,4),this.starMaterial,new E.Vector3(16,28,-35));this.birthdayStar.visible=false;this.starDiscovered=false;
 }
 setBirthdayStar(color='gold',discovered=false){const palette={gold:'#ffd087',pink:'#ffa1c3',blue:'#8bccff'};const c=palette[color]||palette.gold;this.starMaterial.color=c;this.starMaterial.emissive=c;this.starDiscovered=discovered;}
 get fireworkAge(){return this.festival?.age??-1}
 get burstCount(){return this.festival?.burstCount??0}
 get isNight(){return !this.transition&&isStarHour(this.app.settings.timeOfDay)&&this.progress>=.98}
 setTime(hour,{immediate=false,duration=5}={}){if(!Number.isFinite(hour)||hour<0||hour>=24||this.fireworksActive||this.transition)return false;this.app.settings.timeSpeed=0;if(immediate){this.app.settings.timeOfDay=hour;this.progress=nightAmount(hour)}else this.transition={from:this.app.settings.timeOfDay,to:hour,elapsed:0,duration};this.resetClock();return true}
 cancelTime(){if(!this.transition)return;this.app.settings.timeOfDay=this.transition.from;this.progress=nightAmount(this.transition.from);this.transition=null;this.resetClock()}
 beginNight(){if(this.isNight||this.transition)return false;return this.setTime(NIGHT_HOUR)}
 resetClock(){this.lastVisualClock=performance.now()}
 launch(color='gold'){if(!this.isNight)return false;const started=this.festival.launch(color);if(started){this.fireworkSound.reset();this.resetClock();}return started}
 stop(){this.festival.stop();this.fireworkSound.stop();this.flash=0;this.flashLight.scale=0;this.poolFlash.opacity=0;this.glassFlash.opacity=0}
 get fireworksActive(){return this.fireworkAge>=0}
 playBurstSound(index){this.fireworkSound.burst(index)}

 update(dt,paused=false){
  const now=performance.now(),elapsed=Math.max(0,(now-this.lastVisualClock)/1000);this.lastVisualClock=now;
  if(paused){this.festival.vortex.pause();this.fireworkSound.pause();return;}
  // Art follows real time; capsule physics deliberately keeps its own capped step.
  dt=elapsed;this.time+=dt;
  if(this.transition){const t=this.transition;t.elapsed=Math.min(t.duration,t.elapsed+dt);this.app.settings.timeOfDay=sampleTime(t.from,t.to,t.elapsed,t.duration);if(t.elapsed>=t.duration)this.transition=null}
  this.progress=nightAmount(this.app.settings.timeOfDay);
  this.flash*=Math.exp(-dt*2.5);
  // Geometry, reflected light and sound must sample the same show frame.
  this.festival.update(dt);
  const ref=this.festival.vortex;
  if(ref?.visible){
   const mediaTime=ref.mediaTime;
   for(const [at,amount]of[[.55,.7],[.85,.85],[1.30,.65],[2.25,1]]){
    const age=mediaTime-at;
    if(age>=0&&age<.18){this.flash=Math.max(this.flash,amount*Math.exp(-age*12));this.poolFlash.color='#c6ccff';this.glassFlash.color='#c6ccff';}
   }
  }
  this.app.settings.exposure=this.baseExposure+.12*this.progress+.014*this.flash;
  this.app.birthdayStarBoost=1+.35*this.progress;
  for(const [mat,rgb]of this.bounce)mat.emissive.setRGB(rgb[0]*this.progress*(1+.34*this.flash),rgb[1]*this.progress*(1+.34*this.flash),rgb[2]*this.progress*(1+.34*this.flash));
  this.seaGlint.opacity=.12*this.progress;
  for(const m of this.seaGlintMeshes)m.visible=this.progress>.35;
  this.poolFlash.opacity=.22*this.flash;
  this.glassFlash.opacity=.15*this.flash;
  if(this.app.waterMaterial?.uniforms?.birthdayNight){
   this.app.waterMaterial.uniforms.birthdayNight.value=this.progress;
   this.app.waterMaterial.uniforms.birthdayFlash.value=this.flash;
  }
  for(const light of this.lights)light.scale=this.progress;
  this.flashLight.scale=this.progress*this.flash;
  for(const lens of this.lenses)lens.visible=this.progress>.12;
  for(const line of this.poolLines)line.visible=this.progress>.18;
  for(const fly of this.fireflies){const t=this.time*fly.speed+fly.phase,glow=.55+.45*Math.sin(t*2.3);fly.mesh.visible=this.progress>.60&&glow>.46;if(fly.mesh.visible){fly.mesh.position.set(fly.base.x+Math.sin(t*.81)*.22,fly.base.y+Math.sin(t*1.17)*.15,fly.base.z+Math.cos(t*.73)*.20);fly.mesh.scale.setScalar((.48+.42*glow)*this.progress)}}
  this.birthdayStar.visible=this.progress>.98&&this.starDiscovered;
  this.birthdayStar.scale.setScalar(1+.15*Math.sin(this.time*1.3));
  this.fireworkSound.updateReference(this.festival.vortex.mediaTime,this.festival.vortex.mix>.001);
 }
 diagnostics(){return{nightProgress:this.progress,transitioning:!!this.transition,fireworksActive:this.fireworksActive,burstCount:this.burstCount,liveParticles:this.festival.active,firefliesVisible:this.fireflies.filter(f=>f.mesh.visible).length,exposure:this.app.settings.exposure,festival:this.festival.diagnostics(),sound:this.fireworkSound.diagnostics()}}
}
