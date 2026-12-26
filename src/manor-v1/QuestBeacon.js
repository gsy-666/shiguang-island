import * as E from '../engine/index.js';
import {Material} from '../engine/render/Material.js';
import {markerTarget,beaconAnchor} from './QuestState.js';

// One depth-tested world marker, never a through-wall HUD label or a new light.
export class QuestBeacon{
 constructor(game){
  this.game=game;this.clock=performance.now();this.phase=0;this.wasActive=false;this.target=null;
  this.group=new E.Group();this.group.name='journey-object-beacon';this.group.visible=false;game.app.scene.add(this.group);
  this.material=new Material({name:'journey-gold',color:'#f3cf85',emissive:'#49341a',lit:false});
  this.mesh=new E.Mesh(new E.PolyhedronGeometry([1,0,0,-1,0,0,0,1,0,0,-1,0,0,0,1,0,0,-1],[0,2,4,4,2,1,1,2,5,5,2,0,0,4,3,4,1,3,1,5,3,5,0,3],.085,0),this.material);
  this.mesh.scale.y=1.55;this.mesh.castShadow=false;this.group.add(this.mesh);
  this.ring=new E.Mesh(new E.TorusGeometry(.23,.009,4,24),this.material);this.ring.rotation.x=Math.PI/2;this.ring.position.y=-1.55;this.ring.castShadow=false;this.group.add(this.ring);
 }
 update(){
  const g=this.game,now=performance.now(),active=g.owner==='play'&&!g.orientationSuspended&&!document.hidden;
  const dt=active&&this.wasActive?Math.min(.1,Math.max(0,(now-this.clock)/1000)):0;this.clock=now;this.wasActive=active;
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)this.phase+=dt;
  this.target=document.hidden?null:markerTarget(g,g.walkbook?.currentKey());this.group.visible=!!this.target;
  if(!this.target)return;
  const t=this.target,anchor=beaconAnchor(g,t),bob=Math.sin(this.phase*2)*.035;this.group.position.set(anchor.x,anchor.y+anchor.lift+bob,anchor.z);
  const camera=g.app.camera?.position,scale=camera?Math.min(1,Math.max(.25,camera.distanceTo(this.group.position)/4)):1;
  this.mesh.scale.set(scale,scale*1.55,scale);this.mesh.rotation.y=this.phase*.65;
  this.ring.position.y=-anchor.lift-bob+.04;this.ring.visible=g.near?.id===t.id||t.id==='pier';
 }
 diagnostics(){return{visible:this.group.visible,target:this.target?.id||null,position:this.group.position.toArray(),phase:this.phase}}
 dispose(){this.group.removeFromParent();this.mesh.geometry.dispose();this.ring.geometry.dispose();this.material.dispose()}
}
