import * as E from '../engine/index.js';
import {Material} from '../engine/render/Material.js';

// Four small sources reuse the existing eight-light budget. The lamps belong
// to the launch/shore; the moon lift belongs only to the occupied night cruise.
export class CruiseLighting {
 constructor(cruise){
  this.cruise=cruise;this.game=cruise.game;this.app=cruise.app;this.blend=0;this.clock=performance.now();this.wasActive=false;
  this.group=new E.Group();this.group.name='private-launch-night-lamps';cruise.boat.add(this.group);
  this.housing=new Material({name:'launch-lamp-bronze',color:'#4a514b',metalness:.35,roughness:.55});
  this.diffuser=new Material({name:'launch-lamp-warm-glass',color:'#d4b783',emissive:'#60401e',lit:false});
  this.dayGlass=new E.Color('#3b4038');this.nightGlass=this.diffuser.color.clone();this.lampGlow=this.diffuser.emissive.clone();
  this.lenses=[];this.sources=[];this.boatLights=[];
  for(const [x,y,z,power] of (cruise.native?[]:[[-.76,1.20,-1.58,4.2],[.70,1.20,.96,4.8]])){
   this.mesh(new E.CylinderGeometry(.085,.10,.045,12),this.housing,x,y-.09,z);
   const lens=this.mesh(new E.CylinderGeometry(.061,.067,.13,12),this.diffuser,x,y,z);this.lenses.push(lens);
   this.mesh(new E.CylinderGeometry(.095,.085,.035,12),this.housing,x,y+.084,z);
   const local=new E.Vector3(x,y+.05,z),boat=cruise.boat;
   const source=this.add({position:new E.Vector3(),local,color:new E.Color(1,.72,.44),intensity:power,range:4.8,kind:'private-launch-warm',update(){this.position.copy(local).applyMatrix4(boat.matrixWorld)}});
   this.boatLights.push(source);
  }
  // Existing twin anchor lanterns now cast real light onto the platform.
  for(const side of [-1,1])this.add({position:new E.Vector3(30+side*1.32,cruise.shorePoint.y+.55,-58.65),color:new E.Color(1,.72,.46),intensity:5.2,range:6,kind:'private-anchor-warm'});
 }
 mesh(geometry,material,x,y,z){const m=new E.Mesh(geometry,material);m.position.set(x,y,z);m.castShadow=false;this.group.add(m);return m}
 add(source){source.enabled=false;source.scale=0;this.app.localLights.add(source);this.sources.push(source);return source}
 update(){
  const g=this.game,now=performance.now(),active=!document.hidden&&!g.orientationSuspended&&['play','transfer'].includes(g.owner);
  const dt=active&&this.wasActive?Math.min(.1,Math.max(0,(now-this.clock)/1000)):0;this.clock=now;this.wasActive=active;
  const night=Math.max(0,Math.min(1,g.night.progress)),target=this.cruise.aboard?night:0;
  this.blend+=(target-this.blend)*(1-Math.exp(-2.4*dt));if(Math.abs(target-this.blend)<.001)this.blend=target;
  this.app.cruiseNightLift=this.blend;
  for(const source of this.sources){source.enabled=night>.001;source.scale=night;source.update?.()}
  this.diffuser.color.copy(this.dayGlass).lerp(this.nightGlass,night);this.diffuser.emissive.copy(this.lampGlow).multiplyScalar(night);
 }
 diagnostics(){return{blend:this.blend,sources:this.sources.length,activeSources:this.sources.filter(s=>s.enabled).length,boatLamps:this.boatLights.map(s=>({position:s.position.toArray(),scale:s.scale}))}}
 dispose(){this.app.cruiseNightLift=0;for(const source of this.sources){const i=this.app.localLights.sources.indexOf(source);if(i>=0)this.app.localLights.sources.splice(i,1)}this.group.removeFromParent();this.group.traverse(o=>o.geometry?.dispose());this.housing.dispose();this.diffuser.dispose()}
}
