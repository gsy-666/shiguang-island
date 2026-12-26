// glTF channel sampler shared by the native pose evaluator and compatibility tests.
export function sampleChannel(ch,t,out){
 const T=ch.times,V=ch.values,w=ch.components||(ch.path==='rotation'?4:3),n=T.length,cubic=ch.interpolation==='CUBICSPLINE';
 let k=0,f=0;
 if(t>=T[n-1])k=n-1;
 else if(t>T[0]){k=ch._k||0;if(k>=n-1||T[k]>t)k=0;while(k<n-2&&T[k+1]<=t)k++;f=(t-T[k])/(T[k+1]-T[k]);}
 ch._k=k;
 const a=(cubic?k*3+1:k)*w;
 if(k===n-1||t<=T[0]||ch.step||ch.interpolation==='STEP')for(let c=0;c<w;c++)out[c]=V[a+c];
 else if(cubic){const h=T[k+1]-T[k],u=f*f,v=u*f;for(let c=0;c<w;c++)out[c]=(2*v-3*u+1)*V[a+c]+(v-2*u+f)*h*V[a+w+c]+(-2*v+3*u)*V[a+3*w+c]+(v-u)*h*V[a+2*w+c];}
 else if(ch.path==='rotation'){
  const b=a+w;let d=0;for(let c=0;c<4;c++)d+=V[a+c]*V[b+c];const sign=d<0?-1:1;d=Math.min(1,Math.abs(d));
  const angle=Math.acos(d),sin=Math.sin(angle),wa=sin>1e-5?Math.sin((1-f)*angle)/sin:1-f,wb=sign*(sin>1e-5?Math.sin(f*angle)/sin:f);
  for(let c=0;c<4;c++)out[c]=wa*V[a+c]+wb*V[b+c];
 }else for(let c=0;c<w;c++)out[c]=V[a+c]*(1-f)+V[a+w+c]*f;
 if(ch.path==='rotation'){const length=Math.hypot(out[0],out[1],out[2],out[3]);for(let c=0;c<4;c++)out[c]/=length||1;}
 return out;
}
