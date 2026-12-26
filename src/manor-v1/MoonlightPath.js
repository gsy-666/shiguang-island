// The light follows measured walk corridors. It never draws a shortcut from the
// player to a distant waypoint, rounds a corner, or changes the player's position.
export const MOONLIGHT_REACH=14;
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
// Expand the outside and contract the cut-out independently. Scaling a second
// crescent would leave its inner edge exposed on only one side of the moon.
export function crescentProfile(padding=0){
 const vertices=[],indices=[],steps=36,outer=1+padding,inner=1-padding,offset=.5;
 const intersection=(outer*outer-inner*inner+offset*offset)/(2*offset);
 const outerStart=Math.acos(intersection/outer),innerStart=Math.acos((intersection-offset)/inner);
 for(let i=0;i<=steps;i++){
  const a=outerStart+i/steps*(2*Math.PI-2*outerStart),b=innerStart+i/steps*(2*Math.PI-2*innerStart);
  vertices.push(outer*Math.cos(a),outer*Math.sin(a),0,offset+inner*Math.cos(b),inner*Math.sin(b),0);
  if(i<steps){const n=i*2;indices.push(n,n+1,n+2,n+1,n+3,n+2)}
 }
 return{vertices,indices};
}
export function routePointAt(points,d){
 if(!points?.length)return null;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],length=distance(a,b);
  if(length<.00001)continue;
  if(d<=length)return a.map((v,j)=>v+(b[j]-v)*d/length);
  d-=length;
 }
 return points.at(-1).slice();
}
export function moonlightSamples(plan,groundAt,clearance=p=>p){
 if(!plan?.routePoints?.length)return [];
 const points=plan.routePoints,total=points.slice(1).reduce((n,p,i)=>n+distance(points[i],p),0);
 const reach=Math.min(total,plan.offPath>4?4:MOONLIGHT_REACH),result=[];
 const sample=d=>{
  const p=routePointAt(points,d),h=groundAt(p[0],p[2],p[1]+.42);
  if(!Number.isFinite(h)||h<.2||Math.abs(h-p[1])>1.5)return;
  const q=clearance([p[0],h,p[2]]);
  if(!q||!q.every(Number.isFinite)||Math.hypot(q[0]-p[0],q[2]-p[2])>.55)return;
  const floor=groundAt(q[0],q[2],h+.42);
  if(!Number.isFinite(floor)||Math.abs(floor-h)>.42)return;
  result.push({position:[q[0],floor+.075,q[2]],distance:d});
 };
 for(let d=.5;d<reach;d+=.5)sample(d);
 sample(reach);
 return result;
}
export function moonlightActive(g,hidden=false){
 return g.owner==='play'&&!hidden&&!g.orientationSuspended&&!g.cinematic?.active&&!g.journey?.quiet&&!g.night?.fireworksActive&&!g.night?.transition&&!g.cruise?.active;
}
