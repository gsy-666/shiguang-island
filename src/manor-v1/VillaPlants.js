import { BufferGeometry } from '../engine/geometry/BufferGeometry.js';
import { Float32BufferAttribute } from '../engine/geometry/BufferAttribute.js';
import { mergeGeometries } from '../engine/geometry/BufferGeometryUtils.js';
import * as E from '../engine/index.js';

// Folded blades have a raised midrib and tapered, curved tips. Opaque geometry
// avoids alpha sorting/overdraw; two merged colour batches per shrub.
export function foldedLeaf(length=.36,width=.095,bend=.12){
 const p=[],idx=[],uv=[];
 for(let j=0;j<=4;j++){const t=j/4,w=Math.max(.018,Math.sin(Math.PI*t))*width;for(let k=-1;k<=1;k++){p.push(k*w,length*t,bend*t*t+(k===0?width*.23*Math.sin(Math.PI*t):0));uv.push((k+1)/2,t);}}
 for(let j=0;j<4;j++)for(let k=0;k<2;k++){const a=j*3+k;idx.push(a,a+3,a+1,a+1,a+3,a+4);}
 const g=new BufferGeometry().setAttribute('position',new Float32BufferAttribute(p,3)).setAttribute('uv',new Float32BufferAttribute(uv,2)).setIndex(idx);g.computeVertexNormals();return g;
}
let shrubCache;
export function shrubGeometry(){
 if(shrubCache)return shrubCache;
 const batches=[[],[]];
 for(let stem=0;stem<9;stem++){
  const a=stem*2.399963,r=.07+stem%3*.05,h=.35+(stem%4)*.075;
  batches[stem%2].push(new E.CylinderGeometry(.007,.012,h+.10,5).translate(Math.cos(a)*r,(h+.10)/2,Math.sin(a)*r));
  for(let level=0;level<3;level++)for(let side=0;side<2;side++){
   const yaw=a+side*Math.PI+level*.48;
   const leaf=foldedLeaf(.25+level*.035,.065+level*.008,.11);
   leaf.rotateX(.85-level*.13).rotateY(yaw).translate(Math.cos(a)*r,.07+level*h*.39,Math.sin(a)*r);
   batches[(stem+level)%2].push(leaf);
  }
 }
 shrubCache=batches.map(b=>{const g=mergeGeometries(b);g.computeBoundingBox();g.computeBoundingSphere();return g;});return shrubCache;
}
export function flowerGeometry(id,full=false){
 const petals=[],centres=[],stems=[],points=full?[[0,0],[-.20,.03],[.18,.10],[-.09,-.19],[.13,-.17]]:[[0,0]];
 for(let n=0;n<points.length;n++){
  const [x,z]=points[n],h=.32+(n%3)*.045;
  stems.push(new E.CylinderGeometry(.009,.012,h,5).translate(x,h/2,z));
  for(let s=0;s<2;s++)stems.push(foldedLeaf(.13,.038,.025).rotateX(.95).rotateY(s*Math.PI+n).translate(x,h*.35+s*.065,z));
  const count=id==='daisy'?11:id==='pink'?8:6;
  for(let i=0;i<count;i++){const a=i*2*Math.PI/count;petals.push(foldedLeaf(id==='daisy'?.095:.115,id==='blue'?.045:.037,.026).rotateX(Math.PI/2-.16).rotateY(a).translate(x,h,z));}
  centres.push(new E.SphereGeometry(id==='daisy'?.032:.022,8,5).scale(1,.45,1).translate(x,h+.004,z));
 }
 return [mergeGeometries(stems),mergeGeometries(petals),mergeGeometries(centres)];
}



