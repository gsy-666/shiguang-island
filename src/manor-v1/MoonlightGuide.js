import * as E from '../engine/index.js';
import {Material} from '../engine/render/Material.js';
import {planWalk} from './WalkNavigation.js';
import {crescentProfile,moonlightActive,moonlightSamples} from './MoonlightPath.js';
import './moonlight.css';

// Original crescent: two meeting arcs, not a font/texture asset. Its open side
// faces right. The same symbol represents 关山月 throughout this guidance.
export function crescentGeometry(padding=0){
 const {vertices,indices}=crescentProfile(padding);
 const geometry=new E.BufferGeometry();geometry.setAttribute('position',new E.Float32BufferAttribute(vertices,3));geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}

export class MoonlightGuide{
 constructor(game){
  this.game=game;this.enabled=true;this.phase=0;this.clock=performance.now();this.lastPlanAt=-Infinity;this.samples=[];this.key=null;this.introElapsed=0;this.introDone=false;
  this.motion=matchMedia('(prefers-reduced-motion: reduce)');this.scratch=new E.Vector3();
  this.group=new E.Group();this.group.name='moonlight-walk-guidance';this.group.visible=false;game.app.scene.add(this.group);
  this.dayColor=new E.Color('#a3dcfa');this.nightColor=new E.Color('#fff0cf');this.dayGlow=new E.Color('#1c425b');this.nightGlow=new E.Color('#6d613c');
  this.material=new Material({name:'moonlight-stardust',color:this.dayColor,emissive:this.dayGlow,lit:false,transparent:true,side:'double',depthWrite:false,uniforms:{phase:['f32',0],motion:['f32',0],daylight:['f32',1]},surface:'let wave = 0.65 + 0.35 * cos(in.uv.y * 1.8 - mat.phase * 2.8); s.albedo = mix(vec3f(0.006, 0.022, 0.045), s.albedo, in.uv.x); s.emissive *= in.uv.x; let edgeAlpha = mix(0.36, 0.9, mat.daylight); let coreAlpha = mix(0.8, 0.94, mat.daylight) + mat.motion * wave * 0.06; s.alpha = mix(edgeAlpha, coreAlpha, in.uv.x) * (1.0 - smoothstep(10.0, 15.0, in.uv.y));'});
  this.geometry=new E.BufferGeometry();this.positions=new Float32Array(32*48*3);this.normals=new Float32Array(this.positions.length);this.uv=new Float32Array(32*48*2);
  this.geometry.setAttribute('position',new E.BufferAttribute(this.positions,3));this.geometry.setAttribute('normal',new E.BufferAttribute(this.normals,3));this.geometry.setAttribute('uv',new E.BufferAttribute(this.uv,2));this.geometry.setDrawRange(0,0);
  this.trail=new E.Mesh(this.geometry,this.material);this.trail.frustumCulled=false;this.group.add(this.trail);
  this.moonMaterial=new Material({name:'moonlight-crescent',color:this.dayColor,emissive:this.dayGlow,lit:false,transparent:true,side:'double',opacity:.97,depthWrite:false});
  this.outlineMaterial=new Material({name:'moonlight-navy-outline',color:'#102c45',lit:false,transparent:true,side:'double',opacity:.94,depthWrite:false});
  this.moon=new E.Mesh(crescentGeometry(),this.moonMaterial);this.moon.scale.setScalar(.24);this.moon.renderOrder=11;this.group.add(this.moon);
  this.moonOutline=new E.Mesh(crescentGeometry(.075),this.outlineMaterial);this.moonOutline.position.z=-.012;this.moonOutline.renderOrder=10;this.moon.add(this.moonOutline);
  this.ring=new E.Mesh(new E.TorusGeometry(.28,.009,4,36),this.moonMaterial);this.ring.rotation.x=Math.PI/2;this.ring.renderOrder=11;this.group.add(this.ring);
  this.ringOutline=new E.Mesh(new E.TorusGeometry(.28,.023,6,36),this.outlineMaterial);this.ringOutline.position.z=.009;this.ringOutline.renderOrder=10;this.ring.add(this.ringOutline);
  this.button=document.createElement('button');this.button.id='moonlight-guide';this.button.textContent='月光引路';this.button.setAttribute('aria-pressed','true');this.button.title='月光引路 · 跟着关山月留下的星光走';
  game.root.querySelector('.header-actions').prepend(this.button);
  this.note=document.createElement('aside');this.note.id='moonlight-note';this.note.hidden=true;this.note.setAttribute('role','status');this.note.innerHTML='<span aria-hidden="true">☾</span><div>XXX，跟着月光慢慢走。<small>我想给你看的，都在前面。<br>——关山月</small></div>';
  game.root.append(this.note);
  this.button.onclick=()=>{
   if(this.button.disabled)return;
   if(!game.walkbook.currentKey()){game.walkbook.open();game.toast('在手记里选一处风景，月光就会带你去。');return}
   if(game.journey.quiet){game.journey.setQuiet(false,true);this.enabled=true}else this.enabled=!this.enabled;
   this.lastPlanAt=-Infinity;this.update();game.app.engine.domElement.focus({preventScroll:true});
  };
 }
 reveal(){this.enabled=true;this.lastPlanAt=-Infinity}
 rebuild(plan){
  const g=this.game;
  this.samples=moonlightSamples(plan,(x,z,y)=>g.app.player.groundAt(x,z,y),p=>{
   this.scratch.set(...p);g.app.colliders.resolveCapsule(this.scratch,.25,1.75,.4);return this.scratch.toArray();
  });
  let vertex=0;
  for(const [i,s]of this.samples.entries()){
   const [x,y,z]=s.position,size=i%3===0?.18:.075;
   for(const layer of [0,1]){const r=size*(layer?1:1.42);for(let t=0;t<8;t++){
    const a=t*Math.PI/4,b=(t+1)*Math.PI/4,ra=t%2?r*.22:r,rb=(t+1)%2?r*.22:r;
    for(const [dx,dz]of [[0,0],[Math.cos(a)*ra,Math.sin(a)*ra],[Math.cos(b)*rb,Math.sin(b)*rb]]){
     const v=vertex++;this.positions.set([x+dx,y+layer*.003,z+dz],v*3);this.normals.set([0,1,0],v*3);this.uv.set([layer,s.distance],v*2);
    }
   }}
  }
  for(const attribute of Object.values(this.geometry.attributes))attribute.needsUpdate=true;
  this.geometry.setDrawRange(0,vertex);
  this.lead=this.samples.reduce((best,s)=>!best||Math.abs(s.distance-4)<Math.abs(best.distance-4)?s:best,null);
  this.arrived=!!plan?.arrived;this.plan=plan;
 }
 update(){
  const g=this.game,now=performance.now(),dt=Math.min(.1,Math.max(0,(now-this.clock)/1000));this.clock=now;
  const active=moonlightActive(g,document.hidden),key=g.walkbook.currentKey();
  this.button.disabled=g.owner!=='play'||g.orientationSuspended||!!g.cinematic?.active||!!g.cruise?.active||!!g.night?.fireworksActive;
  this.button.setAttribute('aria-pressed',String(this.enabled&&!g.journey.quiet&&!!key));
  this.group.visible=active&&this.enabled&&!!key;this.note.hidden=true;
  if(!this.group.visible)return;
  const p=g.app.player.position,moved=!this.lastPosition||p.distanceTo(this.lastPosition)>.12;
  if(key!==this.key||this.lastPlanAt===-Infinity||(now-this.lastPlanAt>250&&moved)){this.key=key;this.rebuild(planWalk(p,key));this.lastPlanAt=now;this.lastPosition=p.clone()}
  if(!this.motion.matches)this.phase+=dt;
  this.material.set('phase',this.phase);this.material.set('motion',this.motion.matches?0:1);
  // Cool, outlined symbols separate from pale sand in daylight. The same
  // shapes soften to warm moonlight at night; no extra light or HUD plate.
  const night=Math.min(1,Math.max(0,g.night?.progress||0));
  this.material.set('daylight',1-night);
  for(const material of [this.material,this.moonMaterial]){material.color.copy(this.dayColor).lerp(this.nightColor,night);material.emissive.copy(this.dayGlow).lerp(this.nightGlow,night)}
  this.outlineMaterial.opacity=.94-.52*night;
  this.moon.visible=this.ring.visible=!!this.lead;
  if(this.lead){
   const [x,y,z]=this.lead.position;
   this.moon.position.set(x,y+1.5+(this.motion.matches?0:Math.sin(this.phase*1.8)*.045),z);this.moon.quaternion.copy(g.app.camera.quaternion);
   this.moon.scale.setScalar(.24*Math.min(1,Math.max(.35,g.app.camera.position.distanceTo(this.moon.position)/4)));
   this.ring.position.set(x,y,z);this.ring.scale.setScalar(this.arrived?1:.65);
  }
  this.trail.visible=!this.arrived;
  if(!this.introDone&&!g.walkbook.ribbonPending&&!g.journey.invitation&&g.welcome?.invite.hidden){this.introElapsed+=dt;this.note.hidden=this.introElapsed>9;this.introDone=this.introElapsed>9}
 }
 diagnostics(){return{enabled:this.enabled,visible:this.group.visible,target:this.key,samples:this.samples.length,arrived:this.arrived,reducedMotion:this.motion.matches}}
 dispose(){this.group.removeFromParent();this.geometry.dispose();this.moon.geometry.dispose();this.moonOutline.geometry.dispose();this.ring.geometry.dispose();this.ringOutline.geometry.dispose();this.material.dispose();this.moonMaterial.dispose();this.outlineMaterial.dispose();this.button.remove();this.note.remove()}
}
