import {Matrix4, Quaternion, Vector3} from '../engine/math/index.js';

// A small seat pose for the existing terrace interaction. This only modifies
// the tactical character's current frame and never loads outfit-specific clips.
function attachSeatPose(model){
 const joints=new Map(model.gltf.nodes.map((n,i)=>[n.name,i]));
 const targets=new Map([
  ['LeftUpLeg','LeftLeg',[.035,-.22,1]],['RightUpLeg','RightLeg',[-.035,-.22,1]],
  ['LeftLeg','LeftFoot',[0,-1,0]],['RightLeg','RightFoot',[0,-1,0]],
  ['LeftFoot','LeftToeBase',[0,-.60,.80]],['RightFoot','RightToeBase',[0,-.60,.80]],
 ].map(([name,child,dir])=>[joints.get(name),{child:joints.get(child),direction:new Vector3(...dir).normalize()}]));
 const world=model.gltf.nodes.map(()=>new Matrix4()),identity=new Matrix4();
 const t=new Vector3(),q=new Quaternion(),s=new Vector3(),parentQ=new Quaternion(),axis=new Vector3(),rotation=new Quaternion();
 model.seatBlend=0;
 model.poseModifier=m=>{
  const k=m.seatBlend;if(k<.0001)return;
  // This rig uses centimetres and differently oriented local axes for each leg.
  // Work in model space, then convert back through the current parent transform.
  for(const i of m.order){
   const l=m.local[i],parent=m.parent[i]<0?identity:world[m.parent[i]],target=targets.get(i);
   if(i===joints.get('Hips')){
    t.fromArray(l.t).applyMatrix4(parent).add(new Vector3(0,-.27*k,-.04*k)).applyMatrix4(parent.clone().invert()).toArray(l.t);
   }
   if(target&&target.child!=null){
    parent.decompose(t,parentQ,s);q.fromArray(l.r);
    axis.fromArray(m.local[target.child].t).applyQuaternion(q).applyQuaternion(parentQ).normalize();
    rotation.setFromUnitVectors(axis,target.direction);
    rotation.premultiply(parentQ.clone().invert()).multiply(parentQ).multiply(q);
    q.slerp(rotation,k).toArray(l.r);
   }
   world[i].compose(t.fromArray(l.t),q.fromArray(l.r),s.fromArray(l.s)).premultiply(parent);
  }
 };
}

export class TacticalActor{
 constructor(model){this.model=model;this.clip='Idle';this.events=[];this.visualGroundOffset=0;attachSeatPose(model);
  // In a narrow stairwell the camera may legitimately sit inside the capsule.
  // Dissolve only nearby character fragments, retaining the chosen look direction.
  for(const material of model.materials||[]){
   material.surface+=`\nlet cameraDither=fract(52.9829189*fract(dot(in.pixel,vec2f(0.06711056,0.00583715))));
s.alpha*=select(0.0,1.0,cameraDither<mat.opacity);\n`;
   material.alphaTest=Math.max(material.alphaTest,.001);material.needsUpdate=true;
  }
 }
 setCameraClearance(camera,position){
  const y=Math.max(position.y+.2,Math.min(position.y+1.65,camera.position.y));
  const d=Math.hypot(camera.position.x-position.x,camera.position.y-y,camera.position.z-position.z);
  const u=Math.max(0,Math.min(1,(d-.6)/.65));this.cameraOpacity=u*u*(3-2*u);
  for(const material of this.model.materials)material.opacity=this.cameraOpacity;
 }
 update(dt,{position,heading,speed,fast=false,playing=true,seatBlend=0,groundOffset=0}){
  const model=this.model,next=speed>.05?(fast?'Run':'Walk'):'Idle';
  model.seatBlend=seatBlend;
  if(next!==this.clip){this.clip=next;model.play(next,{fade:.15});this.events.push({type:'gait',next,t:performance.now()})}
  const action=model.layers.find(l=>l.target===1);
  if(action&&next!=='Idle')action.speed=Math.max(.2,speed*action.clip.duration/(next==='Run'?2.45:2.06));
  if(playing)model.update(dt);else model.hold();
  // A millimetre-scale render-only sole clearance in the dining area. The
  // capsule, floor collision, world height and gait speed remain untouched.
  this.visualGroundOffset+=(groundOffset-this.visualGroundOffset)*(1-Math.exp(-12*dt));
  model.group.position.copy(position);model.group.position.y+=this.visualGroundOffset;model.group.rotation.y=heading;
 }
 diagnostics(){return{active:'tactical',visible:this.model.group.parent&&this.model.group.visible?['tactical']:[],clip:this.clip,events:this.events.slice(-20)}}
}
