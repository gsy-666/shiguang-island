import {Vector3} from '../engine/math/index.js';

// A swept camera volume catches thin glazing and slabs even at the far zoom.
// Floors can block the camera without becoming walls for the walking capsule.
function boxEntry(origin,delta,b,pad){
 const ox=origin.x-b.center.x,oz=origin.z-b.center.z;
 const o=[ox*b.cos-oz*b.sin,origin.y-b.center.y,ox*b.sin+oz*b.cos];
 const d=[delta.x*b.cos-delta.z*b.sin,delta.y,delta.x*b.sin+delta.z*b.cos];
 const h=[b.half.x+pad,b.half.y+pad,b.half.z+pad];
 let near=0,far=1;
 for(let i=0;i<3;i++){
  if(Math.abs(d[i])<1e-9){if(Math.abs(o[i])>h[i])return 1;continue}
  let a=(-h[i]-o[i])/d[i],z=(h[i]-o[i])/d[i];if(a>z)[a,z]=[z,a];
  near=Math.max(near,a);far=Math.min(far,z);if(near>far)return 1;
 }
 return near;
}
function cylinderEntry(origin,delta,c,pad){
 const x=origin.x-c.x,z=origin.z-c.z,r=c.radius+pad;
 const a=delta.x*delta.x+delta.z*delta.z,b=2*(x*delta.x+z*delta.z),q=x*x+z*z-r*r;
 let near=0,far=1;
 if(a<1e-9){if(q>0)return 1}else{
  const disc=b*b-4*a*q;if(disc<0)return 1;
  near=Math.max(near,(-b-Math.sqrt(disc))/(2*a));far=Math.min(far,(-b+Math.sqrt(disc))/(2*a));
 }
 if(Math.abs(delta.y)<1e-9){if(origin.y<c.yMin-pad||origin.y>c.yMax+pad)return 1}else{
  let lo=(c.yMin-pad-origin.y)/delta.y,hi=(c.yMax+pad-origin.y)/delta.y;
  if(lo>hi)[lo,hi]=[hi,lo];near=Math.max(near,lo);far=Math.min(far,hi);
 }
 return near<=far?near:1;
}
const NETS=[[41.8,-64.2,.25,3.2],[74.6,-58.6,-.12,3.2],[86.4,-64,.3,3.2],[5.5,-136.5,.35,3]];
function visible(group){for(let g=group;g;g=g.parent)if(!g.visible)return false;return true}
export function constrainCamera(app,target,wanted,out=new Vector3(),radius=.18){
 const delta=new Vector3().subVectors(wanted,target),length=delta.length();if(length<1e-8)return out.copy(target);
 let fraction=1;
 for(const b of app.colliders.boxes){
  if(!(b.solid||b.walkable||b.cameraOnly)||b.cameraGroup&&!visible(b.cameraGroup))continue;
  fraction=Math.min(fraction,boxEntry(target,delta,b,radius));
 }
 for(const c of app.colliders.cylinders)fraction=Math.min(fraction,cylinderEntry(target,delta,c,radius));
 for(const[x,z,yaw,width]of NETS){
  if(Math.hypot(target.x-x,target.z-z)>length+width)continue;
  const y=app.terrainData.heightAt(x,z);
  fraction=Math.min(fraction,boxEntry(target,delta,{center:{x,y:y+1.05,z},half:{x:width/2,y:1.05,z:.025},cos:Math.cos(yaw),sin:Math.sin(yaw)},radius));
 }
 // Terrain is continuous rather than a box. Bound each sample step to 8 cm.
 const steps=Math.max(1,Math.ceil(length*fraction/.08));
 for(let i=1;i<=steps;i++){
  const u=fraction*i/steps,x=target.x+delta.x*u,y=target.y+delta.y*u,z=target.z+delta.z*u;
  if(y<app.terrainData.heightAt(x,z)+radius){fraction=fraction*(i-1)/steps;break}
 }
 if(fraction<1)fraction=Math.max(0,fraction-.025/length);
 return out.copy(target).addScaledVector(delta,fraction);
}
