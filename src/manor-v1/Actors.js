import {GPU} from '../engine/gpu/GPU.js';
import {SkinnedModel} from '../engine/render/Skinning.js';
import {loadGLB} from '../engine/loaders/GLTF.js';
import {Quaternion, Vector3} from '../engine/math/index.js';

const X=new Vector3(1,0,0);
function attachSeatPose(model){
 const joints=new Map(model.gltf.nodes.map((n,i)=>[n.name,i]));model.seatBlend=0;
 model.poseModifier=m=>{
  const k=m.seatBlend;if(k<.0001)return;
  const hips=m.local[joints.get('Hips')];if(hips){hips.t[1]-=.27*k;hips.t[2]-=.06*k}
  for(const [name,radians] of [['Spine',.13],['LeftUpLeg',-1.13],['RightUpLeg',-1.13],['LeftLeg',1.40],['RightLeg',1.40],['LeftFoot',-.24],['RightFoot',-.24],['LeftArm',-.19],['RightArm',-.19],['LeftForeArm',-.25],['RightForeArm',-.25]]){
   const index=joints.get(name);if(index==null)continue;const l=m.local[index];new Quaternion().fromArray(l.r).multiply(new Quaternion().setFromAxisAngle(X,radians*k)).toArray(l.r);
  }
 };
}

// Formal manor entry owns only tactical and explorer characters.
// Aurora and its large resources remain on separate diagnostic pages.
export class Actors{
 constructor(app,tactical){this.app=app;this.models={tactical};attachSeatPose(tactical);this.active='tactical';this.serial=0;this.pending=new Map();this.clip='Idle';this.events=[];}
 async prepare(id){
  if(id!=='tactical'&&id!=='explorer')throw Error('Unavailable outfit '+id);
  if(this.models[id])return this.models[id];
  if(this.pending.has(id))return this.pending.get(id);
  const task=(async()=>{
   const g=await loadGLB(import.meta.env.BASE_URL+'manor-v1/explorer-shared-identity.glb');
   const target=await SkinnedModel.create(g);target.group.scale.setScalar(1.2);
   for(const m of target.materials)m.underwaterLighting='lite';
   const source=this.models.tactical,byName=new Map(g.nodes.map((n,i)=>[n.name,i]));
   for(const [key,clip] of source.clips){target.clips.set(key,{...clip,channels:clip.channels.map(c=>{
    const name=source.gltf.nodes[c.node].name,node=byName.get(name);
    if(node==null)throw Error('Explorer missing animated node '+name);
    return {...c,node};
   })});}
   attachSeatPose(target);target.play('Idle',{fade:.001});target.update(0);
   GPU.submit();await GPU.queue.onSubmittedWorkDone();this.models.explorer=target;return target;
  })();this.pending.set(id,task);try{return await task}finally{this.pending.delete(id)}
 }
 async switchTo(id){
  const serial=++this.serial;if(this.active===id)return true;
  const from=this.active,target=await this.prepare(id);if(serial!==this.serial)return false;
  const old=this.models[from];old.hold();old.group.removeFromParent();
  target.group.visible=true;this.app.scene.add(target.group);this.active=id;this.clip='Idle';
  target.play('Idle',{fade:.001});target.update(0);
  this.events.push({type:'switch',from,to:id,t:performance.now()});return true;
 }
 update(dt,{position,heading,speed,fast=false,playing=true,seatBlend=0}){
  const id=this.active,model=this.models[id],next=speed>.05?(fast?'Run':'Walk'):'Idle';
  model.seatBlend=seatBlend;
  if(next!==this.clip){this.clip=next;model.play(next,{fade:.15});this.events.push({type:'gait',id,next,t:performance.now()})}
  const action=model.layers.find(l=>l.target===1);
  if(action&&next!=='Idle')action.speed=Math.max(.2,speed*action.clip.duration/(next==='Run'?2.45:2.06));
  if(playing)model.update(dt);else model.hold();
  model.group.position.copy(position);model.group.rotation.y=heading;
 }
 diagnostics(){return{active:this.active,visible:Object.entries(this.models).filter(([,m])=>!!m.group.parent&&m.group.visible).map(([k])=>k),cached:Object.keys(this.models),pending:[...this.pending.keys()],clip:this.clip,events:this.events.slice(-20)}}
 dispose(){++this.serial;for(const m of Object.values(this.models)){m.group.removeFromParent();m.dispose()}this.models={}}
}
