import {StorageBuffer} from '../gpu/Texture.js';
// A primitive owns its deformation stream. Four vec4s/vertex: position, normal,
// tangent, previous position. All source targets remain available in sparse/packed CPU views.
export class MorphState{
 constructor(primitive){
  this.primitive=primitive;this.count=primitive.attributes.POSITION.array.length/3;
  this.data=new Float32Array(this.count*16);this.previousWeights=null;this.initial=true;
  this.buffer=new StorageBuffer({label:'morph-current-previous',count:this.count*4,type:'vec4f'});
  this.uploadBytes=0;this.totalUploadBytes=0;this.updateMs=0;
 }
 update(weights,resetHistory=false){
  const start=performance.now(),D=this.data,N=this.count;
  let changed=!this.previousWeights||weights.some((w,i)=>w!==this.previousWeights[i]);
  this.uploadBytes=0;
  if(!changed&&!this.moving&&!resetHistory)return;
  for(let i=0;i<N;i++){const o=i*16;D[o+12]=D[o];D[o+13]=D[o+1];D[o+14]=D[o+2];if(changed)D.fill(0,o,o+12);}
  if(changed)for(let k=0;k<weights.length;k++){
   const weight=weights[k];if(!Number.isFinite(weight))throw Error('Nonfinite morph weight');if(weight===0)continue;
   const target=this.primitive.targets[k];if(!target)throw Error('Morph primitive target mismatch');
   for(const [name,offset]of [['POSITION',0],['NORMAL',4],['TANGENT',8]]){
    const a=target[name];if(!a)continue;
    if(a.count!==N||a.itemSize!==3)throw Error('Morph vertex count mismatch');
    if(a.array){const v=a.array;for(let i=0;i<N;i++){const o=i*16+offset,j=i*3;D[o]+=v[j]*weight;D[o+1]+=v[j+1]*weight;D[o+2]+=v[j+2]*weight;}}
    if(a.sparse){const {indices:I,values:V}=a.sparse;for(let i=0;i<I.length;i++){if(I[i]>=N)throw Error('Morph sparse vertex outside primitive');const o=I[i]*16+offset,j=i*3;D[o]+=V[j]*weight;D[o+1]+=V[j+1]*weight;D[o+2]+=V[j+2]*weight;}}
   }
  }
  if(this.initial||resetHistory)for(let i=0;i<N;i++){const o=i*16;D[o+12]=D[o];D[o+13]=D[o+1];D[o+14]=D[o+2];}
  this.buffer.write(D);this.uploadBytes=D.byteLength;this.totalUploadBytes+=D.byteLength;this.previousWeights=Float32Array.from(weights);this.moving=changed;this.initial=false;this.updateMs=performance.now()-start;
 }
 hold(){if(this.previousWeights)this.update(this.previousWeights,true);}
 dispose(){this.buffer.destroy();this.data=null;this.previousWeights=null;}
}
