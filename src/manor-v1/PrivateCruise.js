import * as E from '../engine/index.js';
import {PrivateLaunch,LAUNCH} from './PrivateLaunch.js';
import {CruiseLighting} from './CruiseLighting.js';
const clamp=E.MathUtils.clamp,up=new E.Vector3(0,1,0);
const smooth=t=>t*t*(3-2*t);

// A bounded, voluntary guided cruise, not the upstream fishing/driving mode.
// Boarding uses an explicit fade-out shuttle. The same actor rides in boat space.
export class PrivateCruise{
 constructor(game){
  this.game=game;this.app=game.app;this.launch=new PrivateLaunch();this.boat=this.launch.group;this.app.scene.add(this.boat);
  this.z=LAUNCH.berthZ;this.yaw=0;this.heave=0;this.pitch=0;this.roll=0;this.state='docked';this.speed=0;this.aboard=false;this.rider=new E.Vector3();this.events=[];this.minClearance=Infinity;this.groundContacts=0;this.blockedMoves=0;this.travel=0;this.transfer=null;this.returned=false;
  this.slot=this.app.query.allocate('privateLaunch',5);this.queryOffsets=[[0,0],[0,1.7],[0,-1.7],[-.65,0],[.65,0]];
  this.buildAnchor();this.makeUI();this.pose(0);this.lighting=new CruiseLighting(this);
 }
 get sailing(){return this.state!=='docked'}
 log(type,detail={}){this.events.push({type,time:performance.now(),z:this.z,...detail});if(this.events.length>100)this.events.shift()}
 buildAnchor(){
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
 nearAnchor(){const p=this.app.player.position;return !this.aboard&&Math.hypot(p.x-this.shorePoint.x,p.z-this.shorePoint.z)<2&&Math.abs(p.y-this.shorePoint.y)<.5}
 migrateSavedPosition(position){
  if(!position)return null;const[x,y,z]=position;
  if(x>28.6&&x<31.4&&z>-61&&z<-15.6&&Math.abs(y-1.41)<.10){this.migratedCheckpoint=true;return this.shorePoint.toArray()}
  return position;
 }
 makeUI(){
  const r=document.createElement('div');r.id='private-cruise';r.hidden=true;r.style='position:fixed;bottom:72px;right:24px;z-index:20;padding:12px 16px;border-radius:12px;background:#10252ce8;color:#fff;max-width:290px';
  r.innerHTML='<div id="cruise-status"></div><div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap"><button id="cruise-toggle">停留</button><button id="cruise-return">返回泊位 · R</button><button id="cruise-shore">返回别墅步道</button></div>';this.game.root.append(r);this.ui=r;
  r.querySelector('#cruise-toggle').onclick=()=>this.interact();r.querySelector('#cruise-return').onclick=()=>this.returnHome();r.querySelector('#cruise-shore').onclick=()=>this.beginTransfer('shore');
  const f=document.createElement('div');f.id='private-transfer';f.hidden=true;f.setAttribute('role','status');f.setAttribute('aria-live','polite');f.style='position:fixed;inset:0;z-index:70;background:#102229;display:none;align-items:center;justify-content:center;color:#f5ead6;pointer-events:none;opacity:0;text-align:center';f.innerHTML='<div><p id="private-transfer-label"></p><small>Esc · 暂停</small></div>';this.game.root.append(f);this.fadeUI=f;this.game.root.querySelector('#paused').style.zIndex='100';
 }
 beginTransfer(direction){
  if(this.transfer||this.game.owner!=='play'||this.state!=='docked')return false;
  if(direction==='boat'?!this.nearAnchor():!this.aboard)return false;
  if(direction==='boat'&&this.clearance()<.15){this.game.toast('小艇暂时无法接驳，请稍等。');return false}
  this.transfer={direction,elapsed:0,committed:false,opacity:0};this.game.owner='transfer';this.game.resetInput();this.game.save();this.fadeUI.hidden=false;this.fadeUI.style.display='flex';this.fadeUI.style.opacity='0';this.fadeUI.querySelector('#private-transfer-label').textContent=direction==='boat'?'前往私人小艇':'返回别墅步道';this.log('transfer-start',{direction});return true;
 }
 advanceTransfer(dt){
  const t=this.transfer;if(!t)return;t.elapsed=Math.min(1.05,t.elapsed+dt);
  t.opacity=t.elapsed<.45?smooth(t.elapsed/.45):t.elapsed<.60?1:1-smooth((t.elapsed-.60)/.45);this.fadeUI.style.opacity=String(t.opacity);
  if(t.elapsed>=.45&&!t.committed){
   const g=this.game,p=this.app.player.position,from=p.toArray();
   if(t.direction==='boat'){this.aboard=true;this.returned=false;this.rider.set(.15,LAUNCH.deck,-.65);p.copy(this.boat.localToWorld(this.rider.clone()));g.heading=this.yaw;g.yaw=Math.PI;g.pitch=.10}
   else{this.aboard=false;p.copy(this.shorePoint);g.heading=Math.PI;g.yaw=0;g.pitch=.10}
   g.resetInput();g.cameraPos=null;t.committed=true;this.log('transfer-commit',{direction:t.direction,opacity:t.opacity,from,to:p.toArray()});g.save();
  }
  if(t.elapsed>=1.05){this.log('transfer-finish',{direction:t.direction});this.transfer=null;this.fadeUI.hidden=true;this.fadeUI.style.display='none';this.game.owner='play';this.game.resetInput();this.app.engine.domElement.focus({preventScroll:true})}
 }
 floorAt(x,z){return this.app.reef?.floorHeightAt(x,z)??this.app.terrainData.heightAt(x,z)}
 clearance(z=this.z,yaw=this.yaw){
  const co=Math.cos(yaw),si=Math.sin(yaw);let min=Infinity;
  // Dense conservative bottom envelope, including roll/pitch and real reef floor.
  for(let x=-1;x<=1.001;x+=.25)for(let zz=-2.3;zz<=2.301;zz+=.23){const wx=LAUNCH.berthX+x*co+zz*si,wz=z-x*si+zz*co;const bottom=this.heave-LAUNCH.draft-Math.abs(x*Math.sin(this.roll))-Math.abs(zz*Math.sin(this.pitch));min=Math.min(min,bottom-this.floorAt(wx,wz))}
  return min;
 }
 pose(dt){
  const q=this.app.query,co=Math.cos(this.yaw),si=Math.sin(this.yaw);
  this.queryOffsets.forEach(([x,z],i)=>q.setPoint(this.slot+i,LAUNCH.berthX+x*co+z*si,this.z-x*si+z*co));
  if(dt>0&&q.cpuValid&&q.resultInputs[this.slot*4]===LAUNCH.berthX){
   const h=this.queryOffsets.map((_,i)=>q.get(this.slot+i).height),k=1-Math.exp(-3*dt);
   if(h.every(Number.isFinite)){this.heave+=(h.reduce((a,b)=>a+b,0)/5-this.heave)*k;this.pitch+=(clamp((h[2]-h[1])/3.4,-.07,.07)-this.pitch)*k;this.roll+=(clamp((h[4]-h[3])/1.3,-.07,.07)-this.roll)*k}
  }
  this.boat.position.set(LAUNCH.berthX,this.heave,this.z);this.boat.rotation.set(this.pitch,this.yaw,this.roll,'YXZ');this.boat.updateWorldMatrix(true,true);
 }
 deckLocal(x,z){const n=up.clone().applyQuaternion(this.boat.quaternion),p=this.boat.localToWorld(new E.Vector3(0,LAUNCH.deck,0));const y=p.y-(n.x*(x-p.x)+n.z*(z-p.z))/n.y;const local=this.boat.worldToLocal(new E.Vector3(x,y,z));return{local,y}}
 support(x,z){
  const{local,y}=this.deckLocal(x,z);if(Math.abs(local.x)<.76&&local.z>-1.40&&local.z<.72)return{y,kind:'deck',local};
  return null;
 }
 constrain(old){
  if(!this.aboard)return false;const p=this.app.player.position,s=this.support(p.x,p.z);
  if(s){p.y=s.y;this.rider.copy(s.local);this.rider.y=LAUNCH.deck;return true}
  if(this.aboard){p.copy(old);return true}return false;
 }
 interact(){
  if(this.game.owner!=='play')return false;
  if(!this.aboard)return this.nearAnchor()?this.beginTransfer('boat'):false;
  if(this.state==='docked'){if(this.returned)return this.beginTransfer('shore');this.state='departing';this.transition=0;this.localHeading=this.game.heading-this.yaw;this.log('departure-requested')}
  else if(this.state==='outbound'){this.state='rest';this.log('pause-at-sea')}
  else if(this.state==='rest'&&this.z<29.99){this.state='outbound';this.log('continue-cruise')}
  return true;
 }
 returnHome(){if(!this.aboard||this.game.owner!=='play')return;if(this.state==='docked')return this.beginTransfer('shore');if(['departing','returning','turn-home','turn-berth','reverse','mooring'].includes(this.state))return;this.state=this.z>13?'turn-home':'reverse';this.log('return-requested')}
 advance(dt){
  if(this.state==='departing'){this.transition+=dt;if(this.transition>=1.6){this.state='outbound';this.log('departed')}}
  if(this.state==='mooring'){this.transition+=dt;if(this.transition>=1.6){this.state='docked';this.returned=true;this.log('berthed');this.game.save()}}
  let target=0;
  if(this.state==='outbound')target=1.8;
  if(this.state==='returning')target=-1.8;
  if(this.state==='reverse')target=-Math.min(1.05,Math.max(.12,(this.z-LAUNCH.berthZ)*.8));
  this.speed+=(target-this.speed)*(1-Math.exp(-1.9*dt));
  if(this.state==='turn-home'||this.state==='turn-berth'){
   if(Math.abs(this.speed)<.035){const goal=this.state==='turn-home'?Math.PI:0,delta=goal-this.yaw,step=Math.sign(delta)*Math.min(Math.abs(delta),.42*dt),next=this.yaw+step;if(this.clearance(this.z,next)>.15)this.yaw=next;else{this.blockedMoves++;this.state='rest'}if(Math.abs(goal-this.yaw)<.0001){this.state=goal===0?'reverse':'returning';this.log(this.state)}}
  }
  let next=this.z+this.speed*dt;
  if(this.state==='outbound'&&next>=30){next=30;this.speed=0;this.state='rest';this.log('sea-view-stop')}
  if(this.state==='returning'&&next<=13){next=13;this.speed=0;this.state='turn-berth';this.log('final-approach')}
  if(this.state==='reverse'&&next<=LAUNCH.berthZ+.015){next=LAUNCH.berthZ;this.speed=0;this.state='mooring';this.transition=0;this.yaw=0;this.log('moored')}
  if(Math.abs(next-this.z)>.00001){if(this.clearance(next)>.15){this.travel+=Math.abs(next-this.z);this.z=next}else{this.speed=0;this.blockedMoves++;this.state='rest';this.log('clearance-stop')}}
 }
 update(dt,paused){
  if(!paused){if(this.transfer)this.advanceTransfer(dt);if(this.sailing)this.advance(dt);this.pose(dt);if(this.aboard){this.app.player.position.copy(this.boat.localToWorld(this.rider.clone()));if(this.sailing)this.game.heading=this.localHeading+this.yaw}const clearance=this.clearance();this.minClearance=Math.min(this.minClearance,clearance);if(clearance<0)this.groundContacts++}
  if(this.app.input.hit('KeyR')&&!paused)this.returnHome();
  const busy=paused||!!this.transfer,end=this.state==='rest'&&this.z>=29.99;this.ui.hidden=!this.aboard;
  this.ui.querySelector('#cruise-status').textContent=this.state==='docked'?(this.returned?'已回到泊位 · 可返回别墅步道':'私人小艇 · 开始海上散步'):end?'在海风里停一会儿 · R 返回泊位':this.state==='rest'?'海风里停一会儿 · 可继续或返回':['returning','turn-home','turn-berth','reverse','mooring'].includes(this.state)?'正在缓缓返回小艇泊位':'沿岸慢慢离开 · 可随时停留或返回';
  const toggle=this.ui.querySelector('#cruise-toggle');toggle.textContent=this.state==='docked'?(this.returned?'返回别墅步道 · E':'出发 · E'):this.state==='rest'?'继续 · E':'停留 · E';toggle.hidden=end;toggle.disabled=!['docked','rest','outbound'].includes(this.state)||busy;
  const back=this.ui.querySelector('#cruise-return');back.hidden=this.state==='docked';back.disabled=['departing','returning','turn-home','turn-berth','reverse','mooring'].includes(this.state)||busy;
  const shore=this.ui.querySelector('#cruise-shore');shore.hidden=this.state!=='docked'||this.returned;shore.disabled=busy;
 }
 orientActor(){if(this.aboard){const g=this.game;g.model.group.quaternion.copy(this.boat.quaternion).multiply(new E.Quaternion().setFromAxisAngle(up,g.heading-this.yaw))}}
 hint(){if(this.aboard)return this.state==='docked'?(this.returned?'E · 返回别墅步道':'E · 出发，也可选择返回别墅步道'):this.state==='rest'&&this.z>=29.99?'拖动看海 · R 返回泊位':'拖动看海 · E 停留 / 继续 · R 返回泊位';return this.nearAnchor()?'E · 前往私人小艇':null}
 safeSavePosition(){return this.aboard||this.transfer?this.shorePoint.clone():null}
 diagnostics(){return{lighting:this.lighting.diagnostics(),state:this.state,aboard:this.aboard,position:this.boat.position.toArray(),yaw:this.yaw,pitch:this.pitch,roll:this.roll,speed:this.speed,shorePoint:this.shorePoint.toArray(),anchorDimensions:[3.2,3.0],transfer:this.transfer?{...this.transfer}:null,returned:this.returned,clearance:this.clearance(),minimumClearance:this.minClearance,groundContacts:this.groundContacts,blockedMoves:this.blockedMoves,travel:this.travel,events:this.events.slice(-30)}}
 dispose(){this.lighting.dispose();this.ui.remove();this.fadeUI.remove();this.launch.dispose();this.anchorGroup.removeFromParent();this.anchorGroup.traverse(o=>o.geometry?.dispose());for(const c of this.anchorColliders){const all=this.app.colliders.boxes,i=all.indexOf(c);if(i>=0)all.splice(i,1)}if(this.game.owner==='transfer')this.game.owner='play';this.transfer=null}
}
