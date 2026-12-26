import * as T from '../engine/index.js';
import {Material} from '../engine/render/Material.js';

const PI=Math.PI,TAU=PI*2;

// Soft surfaces of revolution with averaged seam normals. Profiles begin and
// end at a tiny radius, so the rendered cake and platter have closed centres.
function loft(profile,segments=48,rows=12,warp=null){
  const curve=new T.CatmullRomCurve3(profile.map(p=>new T.Vector3(p[1],p[0],p[2]??p[1])),false,'catmullrom',.25);
  const pos=[],uv=[],idx=[];
  for(let j=0;j<=rows;j++){
    const t=j/rows,p=curve.getPoint(t);
    for(let i=0;i<=segments;i++){
      const a=i/segments*TAU,v=[Math.sin(a)*Math.max(.001,p.x),p.y,Math.cos(a)*Math.max(.001,p.z)];
      if(warp)warp(v,a,t);
      pos.push(...v);uv.push(i/segments,t);
      if(j<rows&&i<segments){const n=j*(segments+1)+i;idx.push(n,n+1,n+segments+1,n+1,n+segments+2,n+segments+1);}
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();
  const ns=geo.attributes.normal;
  for(let j=0;j<=rows;j++){
    const a=j*(segments+1),b=a+segments,n=new T.Vector3().fromBufferAttribute(ns,a).add(new T.Vector3().fromBufferAttribute(ns,b)).normalize();
    ns.setXYZ(a,n.x,n.y,n.z);ns.setXYZ(b,n.x,n.y,n.z);
  }
  return geo;
}
function tube(points,r,segments=24,sides=6){
  return new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p))),segments,r,sides,false);
}

// A thin closed petal with a cupped centre and rolled edge, also reused for
// the small dark green leaves. It catches light from either side without a
// double-sided shader or a texture download.
function petal(length,width,lift,rows=5,columns=4){
  const pos=[],uv=[],idx=[],stride=columns+1,layerSize=(rows+1)*stride;
  for(let side=0;side<2;side++)for(let j=0;j<=rows;j++)for(let i=0;i<=columns;i++){
    const t=j/rows,u=i/columns*2-1;
    const half=width*Math.pow(Math.max(.015,Math.sin(t*PI)),.72);
    pos.push(u*half,lift*Math.sin(t*PI*.88)+width*.32*u*u*Math.sin(t*PI)+(side?-.006:.006),length*t);
    uv.push(i/columns,t);
  }
  for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
    const a=j*stride+i,b=a+1,c=a+stride,d=c+1;
    idx.push(a,c,b,b,c,d,a+layerSize,b+layerSize,c+layerSize,b+layerSize,d+layerSize,c+layerSize);
  }
  const border=[];
  for(let i=0;i<=columns;i++)border.push(i);
  for(let j=1;j<=rows;j++)border.push(j*stride+columns);
  for(let i=columns-1;i>=0;i--)border.push(rows*stride+i);
  for(let j=rows-1;j>0;j--)border.push(j*stride);
  for(let i=0;i<border.length;i++){
    const a=border[i],b=border[(i+1)%border.length];
    idx.push(a,b,a+layerSize,b,b+layerSize,a+layerSize);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(idx);geo.computeVertexNormals();return geo;
}
function mesh(parent,geometry,material,name){
  const m=new T.Mesh(geometry,material);m.name=name;m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;
}

export function createCake(scene){
  const cake=new T.Group();cake.name='hero-cake';cake.scale.setScalar(.33);scene.add(cake);
  const cream=new Material({name:'cake-ivory-buttercream',color:'#fff1d9',roughness:.74,
    surface:`let spatula=sin(in.P.y*115.0+sin(in.P.x*31.0+in.P.z*23.0)*1.1);s.albedo*=0.979+spatula*0.018;`});
  const petals=new Material({name:'cake-ivory-sugar-petals',color:'#fff7e8',roughness:.67});
  const porcelain=new Material({name:'cake-ivory-porcelain',color:'#eee3cd',roughness:.24});
  const gold=new Material({name:'cake-brushed-champagne',color:'#c7a466',roughness:.32,metalness:.68});
  const leaf=new Material({name:'cake-sage-leaves',color:'#4c6650',roughness:.84});
  const pollen=new Material({name:'cake-soft-gold-centres',color:'#e3bd66',roughness:.7});
  const wax=new Material({name:'cake-ivory-candle-wax',color:'#f3e4c5',roughness:.65});
  const wick=new Material({name:'cake-charred-wick',color:'#3a2a22',roughness:.96});
  const flameMat=new Material({name:'cake-candle-flame',color:'#ffdf96',emissive:'#ffc15a',lit:false});
  const batches=new Map();
  const add=(mat,geometry)=>{if(!batches.has(mat))batches.set(mat,[]);batches.get(mat).push(geometry);};

  // Ivory porcelain platter with a recessed well, a champagne foot, and
  // two fine metallic rims rather than a large bright gold block.
  add(porcelain,loft([[.025,.001],[.026,.89],[.045,.99],[.085,1.01],[.105,.99],[.075,.91],[.071,.001]],48,8));
  add(gold,loft([[.012,.001],[.013,.62],[.030,.67],[.045,.67],[.049,.63],[.049,.001]],48,6));
  add(gold,loft([[.078,.998],[.089,1.012],[.099,.998]],48,3));
  add(gold,loft([[.065,.86],[.070,.87],[.076,.86]],48,3));

  // One generous tier, matching the film's hand-finished ivory cake.
  add(cream,loft([[.071,.001],[.073,.66],[.10,.742],[.18,.753],[.68,.753],[.785,.74],[.835,.68],[.837,.001]],56,12,
    (v,a,t)=>{const r=1+(.003*Math.sin(a*13+t*9)+.002*Math.sin(a*23-t*12))*Math.sin(PI*t);v[0]*=r;v[2]*=r;}));
  const shell=loft([[0,.001],[.012,.065],[.045,.075],[.083,.052],[.117,.024],[.128,.001]],12,5,
    (v,a,t)=>{const k=1+.20*Math.cos(a*6+t*4.8);v[0]*=k;v[2]*=k;v[0]+=.046*t*t;});
  for(let i=0;i<26;i++){
    const a=i/26*TAU;
    add(cream,shell.clone().scale(1.05,1.04,1.20).rotateY(a).translate(Math.sin(a)*.681,.807,Math.cos(a)*.681));
  }
  for(let i=0;i<30;i++){
    const a=i/30*TAU;
    add(cream,shell.clone().scale(.72,.58,.91).rotateY(a).translate(Math.sin(a)*.754,.088,Math.cos(a)*.754));
  }

  // Asymmetrical sugar flowers sit clear of the three candle positions.
  const sugarPetal=petal(.225,.087,.048);
  const sugarLeaf=petal(.26,.058,.028,4,2);
  const centre=new T.SphereGeometry(.033,8,5);
  function flower(x,y,z,size,tilt,turn){
    for(let j=0;j<5;j++)add(petals,sugarPetal.clone().rotateY(j/5*TAU+.18).scale(size,size,size).rotateX(tilt).rotateY(turn).translate(x,y,z));
    add(pollen,centre.clone().scale(size,.45*size,size).rotateX(tilt).rotateY(turn).translate(x,y+.012,z));
  }
  flower(.37,.85,.29,.98,.12,-.4);
  flower(.32,.20,-.72,.82,-1.18,-.28);
  flower(.60,.23,-.55,.64,-1.03,-.75);
  for(const [x,y,z,turn,tilt,size] of [
    [.36,.85,.28,.2,.12,1.18],[.38,.85,.30,1.4,.12,1.12],[.37,.85,.29,2.6,.12,.97],
    [.32,.18,-.72,-1.3,-.9,1.06],[.32,.18,-.72,1.9,-.9,.95],[.60,.20,-.55,-1.6,-.72,1.0],
  ])add(leaf,sugarLeaf.clone().scale(size,size,size).rotateY(turn).rotateX(tilt).translate(x,y,z));

  // All fixed decorations are merged by material. Only the candles/flames
  // remain individually addressable, keeping the hero cake inexpensive.
  for(const [mat,geometries] of batches){
    const geo=T.mergeGeometries(geometries);geo.computeBoundingSphere();mesh(cake,geo,mat,mat.name);
    for(const source of geometries)source.dispose();
  }
  shell.dispose();sugarPetal.dispose();sugarLeaf.dispose();centre.dispose();

  // BirthdayRitual requires exactly three direct flame-* children in order.
  const candleBody=loft([[0,.001],[.008,.027],[.407,.027],[.427,.024],[.425,.001]],16,6);
  const helix=[];
  for(let j=0;j<=35;j++){const t=j/35,a=t*TAU*3.5;helix.push([Math.sin(a)*.0272,.018+t*.388,Math.cos(a)*.0272]);}
  const candleStripe=tube(helix,.0037,40,4);
  const candleWick=tube([[0,.419,0],[.003,.46,0]],.0055,4,5);
  const flameGeo=loft([[0,.001],[.024,.034],[.065,.025],[.12,.001]],16,8);
  for(let i=0;i<3;i++){
    const x=(i-1)*.235,z=i===1?-.15:0,candle=new T.Group();candle.name='candle-'+i;candle.position.set(x,.842,z);candle.userData.noBatch=true;cake.add(candle);
    mesh(candle,candleBody,wax,'candle-wax');mesh(candle,candleStripe,gold,'candle-gold-spiral');mesh(candle,candleWick,wick,'candle-wick');
    const flame=mesh(cake,flameGeo,flameMat,'flame-'+i);flame.position.set(x,1.296,z);flame.castShadow=false;flame.receiveShadow=false;flame.userData.noBatch=true;
  }
  cake.userData.artDirection='ivory-buttercream-champagne-v1';
  return cake;
}
