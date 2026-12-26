import * as E from '../engine/index.js';

// A small native finish kit: no texture downloads, changes to the floor plan,
// or new floor-level obstacles. Repeated details are merged by material.
export const LUXURY_COLORS={
 wood:'#67462f',oak:'#a17a50',deck:'#a58059',dark:'#302b26',bronze:'#8b714c',
 linen:'#f0e7d6',fabric:'#e8ddc7',plaster:'#f2eade',roof:'#3d3731',glass:'#b0c9cc',
 marble:'#eee6d7',walnutFlute:'#775234',brass:'#c4a063',sunGold:'#d8b56f',velvet:'#94764e',
 curtain:'#ece1cb',lampSilk:'#f3e7cf',silkRug:'#c2ae8a',porcelain:'#f5ead4',opal:'#fff0d2',ink:'#263b43',
};
export const LUXURY_FINISHES={
 brass:{metalness:.72,roughness:.31},sunGold:{metalness:.15,roughness:.4},bronze:{metalness:.45,roughness:.43},
 marble:{roughness:.32},porcelain:{roughness:.24},velvet:{roughness:.84},
 curtain:{roughness:.93},wood:{roughness:.48},oak:{roughness:.55},
 opal:{roughness:.4},
};
export const LUXURY_SURFACES={
 sunGold:`s.emissive+=vec3f(0.08,0.045,0.012)*frame.night;`,
 marble:`let q=in.P.xz+in.P.yy*0.38;
 let flow=q.x*0.52+q.y*0.31+sin(q.y*0.63)*0.37+sin(q.x*1.42+q.y*0.8)*0.10;
 let vein=1.0-smoothstep(0.015,0.060,abs(sin(flow*3.1)));
 let soft=1.0-smoothstep(0.03,0.18,abs(sin(flow*3.1+0.06)));
 s.albedo*=1.0-soft*0.045-vein*0.105;s.roughness=0.32;s.clearcoat=0.18;s.clearcoatRoughness=0.36;`,
 wood:`let grain=sin(in.P.x*7.0+sin(in.P.z*0.9)*2.0);let fine=sin(in.P.x*36.0+sin(in.P.z*2.1)*2.0);s.albedo*=0.94+grain*0.035+fine*0.012;s.roughness=0.48;`,
 oak:`let grain=sin(in.P.x*12.0+sin(in.P.z*1.2)*2.0);s.albedo*=0.95+grain*0.035;s.roughness=0.55;`,
 walnutFlute:`let groove=0.5+0.5*cos((in.P.x+in.P.z)*76.0);s.albedo*=0.77+0.23*groove;s.roughness=0.48;`,
 velvet:`s.sheenColor=vec3f(0.16,0.115,0.065);s.sheenRoughness=0.72;s.roughness=0.84;`,
 curtain:`let weave=sin(in.P.x*55.0)*sin(in.P.y*63.0);s.albedo*=0.985+weave*0.008;s.sheenColor=vec3f(0.12,0.10,0.07);s.sheenRoughness=0.8;`,
 silkRug:`let threads=sin(in.P.x*65.0)*sin(in.P.z*65.0);let motif=sin(in.P.x*4.3+in.P.z*3.1)*sin(in.P.x*3.1-in.P.z*4.3);s.albedo*=0.96+0.025*threads+0.035*motif;s.roughness=0.94;`,
 opal:`s.emissive+=vec3f(0.30,0.19,0.085)*frame.night;`,
 lampSilk:`s.roughness=0.9;s.albedo*=0.98+0.02*sin(in.P.y*75.0);s.emissive+=vec3f(0.42,0.29,0.15)*frame.night;`,
};

function mergeStatic(group){
 const buckets=new Map();
 for(const mesh of [...group.children]){
  if(!mesh.isMesh||mesh.material.transparent)continue;
  const key=mesh.material.id+':'+mesh.castShadow+':'+!!mesh.geometry.index;
  if(!buckets.has(key))buckets.set(key,[]);
  buckets.get(key).push(mesh);
 }
 for(const meshes of buckets.values()){
  if(meshes.length<2)continue;
  const geo=E.mergeGeometries(meshes.map(m=>{m.updateMatrix();return m.geometry.clone().applyMatrix4(m.matrix)}));
  if(!geo)throw new Error('Luxury finish geometry cannot be merged');
  const combined=new E.Mesh(geo,meshes[0].material);
  combined.name='salon-batch-'+meshes[0].material.name;
  combined.castShadow=meshes[0].castShadow;combined.receiveShadow=true;
  for(const mesh of meshes)group.remove(mesh);
  group.add(combined);
 }
}

export function buildLuxuryInterior(v){
 const salon=v.group('salon-finishes');
 const upper=new E.Group();upper.name='villa-upper-tailored-finishes';v.groups['upper-furniture'].add(upper);
 const ceiling=new E.Group();ceiling.name='villa-salon-cove';v.groups['interior-ceiling'].add(ceiling);
 const mesh=(g,geo,x,y,z,c,o={})=>v.mesh(g,geo,x,y,z,c,o);
 const box=(g,x,y,z,w,h,d,c)=>v.box(g,x,y,z,w,h,d,c,{shadow:false});
 const round=(g,x,y,z,w,h,d,c,r=.025)=>v.round(g,x,y,z,w,h,d,c,r,{shadow:false});
 const ring=(g,x,y,z,r,t=.008,c='brass')=>{const m=mesh(g,new E.TorusGeometry(r,t,6,40),x,y,z,c,{shadow:false});m.rotation.x=Math.PI/2;return m};
 const sphere=(g,x,y,z,r,c,scale=null)=>{const m=mesh(g,new E.SphereGeometry(r,16,10),x,y,z,c,{shadow:false});if(scale)m.scale.set(...scale);return m};
 const frame=(g,x,y,z,w,h,c='brass')=>{
  for(const xx of[x-w/2,x+w/2])round(g,xx,y,z,.022,h,.025,c,.007);
  for(const yy of[y-h/2,y+h/2])round(g,x,yy,z,w,.022,.025,c,.007);
 };
 // Panelled rear wall stays flush against the existing structural wall.
 for(const [x,w]of[[-3.45,2.88],[4.87,6.13]]){
  box(salon,x,1.96,-12.895,w,2.87,.045,'wood');
  box(salon,x,.65,-12.85,w,.18,.055,'walnutFlute');
  box(salon,x,3.30,-12.85,w,.06,.06,'brass');
 }
 for(const x of[2.25,3.55,4.85,6.15,7.45]){
  round(salon,x,1.96,-12.852,1.16,2.38,.035,'linen',.035);
  frame(salon,x,1.96,-12.822,1.19,2.42);
 }
 // A dark silk-backed brass relief over the console, with moon and sun motifs.
 round(salon,5.17,2.14,-12.77,2.70,1.32,.08,'wood',.035);
 round(salon,5.17,2.14,-12.715,2.58,1.20,.025,'ink',.018);
 frame(salon,5.17,2.14,-12.685,2.63,1.25);
 mesh(salon,new E.TorusGeometry(.29,.012,6,44),4.57,2.16,-12.66,'sunGold',{shadow:false});
 sphere(salon,4.57,2.16,-12.67,.19,'sunGold',[1,1,.10]);
 const crescent=mesh(salon,new E.TorusGeometry(.29,.034,7,44,Math.PI*1.35),5.75,2.16,-12.66,'porcelain',{shadow:false});crescent.rotation.z=.30;
 for(let i=0;i<12;i++){const a=i*Math.PI/6;const m=box(salon,4.57+Math.sin(a)*.36,2.16+Math.cos(a)*.36,-12.66,.012,.065,.012,'sunGold');m.rotation.z=-a;}
 // Curtains hang in fixed glass bays, never in the pool door opening.
 for(const x of[-2.26,2.94,7.98]){
  for(let n=0;n<5;n++){
   const fold=mesh(salon,new E.CylinderGeometry(.047,.061,2.69,10),x+(n-2)*.072,1.92,-4.135,'curtain');
   fold.scale.z=.72;
  }
  box(salon,x,3.31,-4.13,.46,.07,.16,'wood');
  box(salon,x,3.255,-4.24,.45,.018,.025,'brass');
 }
 // Recessed ceiling coves and bronze joinery follow the existing tray.
 for(const x of[-1.96,3.65]){
  box(ceiling,x,3.27,-8.40,.025,.025,7.46,'opal');
  box(ceiling,x,3.185,-8.40,.035,.035,7.45,'brass');
 }
 for(const z of[-12.10,-4.68])box(ceiling,.84,3.27,z,5.64,.025,.025,'opal');
 // Two slender oval tiers, warm opal globes and finely suspended brass arms.
 for(const y of[2.75,2.91]){const r=ring(salon,0,y,-8.2,.62,.015);r.scale.set(1.32,.65,1);}
 for(const x of[-.58,.58]){
  v.cylinder(salon,x,3.15,-8.2,.007,.48,'brass');
  ring(salon,x,3.39,-8.2,.055,.010);
 }
 for(let i=0;i<8;i++){
  const a=i*Math.PI/4,x=Math.cos(a)*.81,z=-8.2+Math.sin(a)*.40;
  v.cylinder(salon,x,2.72,z,.009,.12,'brass');
  sphere(salon,x,2.62,z,.09,'opal',[1,.90,1]);
 }
 const pendant=v.collision(0,2.77,-8.20,1.85,.54,1.02,{solid:false,tag:'villa-salon-chandelier-camera'});
 pendant.cameraOnly=true;pendant.cameraGroup=salon;
 // Wall sconces are shallow enough to remain inside the wall's capsule margin.
 for(const x of[3.76,6.60]){
  round(salon,x,2.22,-12.75,.11,.53,.045,'brass',.018);
  v.cylinder(salon,x,2.22,-12.66,.055,.36,'opal');
  ring(salon,x,2.42,-12.66,.060,.009);ring(salon,x,2.02,-12.66,.060,.009);
 }
 // Tailored upholstery and metal feet, contained by the existing sofa proxy.
 for(const x of[4.4,5.22,6.04]){
  round(salon,x,1.38,-10.53,.70,.014,.018,'porcelain',.006);
  round(salon,x,.987,-9.62,.70,.012,.016,'porcelain',.005);
 }
 for(const x of[3.84,6.60])for(const z of[-10.69,-9.69])ring(salon,x,.53,z,.037,.008);
 const throwCloth=round(salon,6.13,1.003,-9.96,.49,.018,.75,'velvet',.008);throwCloth.rotation.y=.08;
 for(let i=0;i<7;i++)box(salon,5.91+i*.06,1.008,-9.57,.012,.01,.07,'linen');
 // Metal inlays define stone tops without introducing more solid obstacles.
 for(const z of[-8.91,-7.49])box(salon,0,1.227,z,2.94,.022,.012,'brass');
 for(const x of[-1.47,1.47])box(salon,x,1.227,-8.2,.012,.022,1.42,'brass');
 for(const z of[-8.77,-7.97])box(salon,5.16,.805,z,1.38,.016,.009,'brass');
 // Fine porcelain, cutlery and stemware around the central cake.
 const plateGeo=new E.LatheGeometry([[0,0],[.10,0],[.145,.008],[.17,.022],[.17,.029],[.145,.018],[.10,.012],[0,.012]].map(([x,y])=>new E.Vector2(x,y)),36);
 for(const [x,z]of[[-.81,-8.62],[.80,-8.62]]){
  mesh(salon,plateGeo,x,1.268,z,'porcelain',{shadow:false});ring(salon,x,1.297,z,.16,.003);
  for(const dx of[-.23,.23])round(salon,x+dx,1.282,z,.018,.012,.22,'brass',.005);
  round(salon,x,1.303,z,.12,.012,.16,'linen',.008);
 }
 for(const x of[-.72,.70]){
  const z=-7.76;ring(salon,x,1.279,z,.057,.005);
  v.cylinder(salon,x,1.34,z,.009,.12,'brass');
  mesh(salon,new E.LatheGeometry([[.008,0],[.048,.02],[.069,.08],[.062,.12]].map(([a,b])=>new E.Vector2(a,b)),24),x,1.397,z,'glass',{transparent:true,opacity:.29,depthWrite:false,roughness:.10,side:'double',shadow:false});
  ring(salon,x,1.517,z,.062,.004);
 }
 // Pleated lampshade replaces the square bedside light blocks.
 for(const x of[.85,3.83]){
  ring(upper,x,4.31,-11.0,.11,.010);v.cylinder(upper,x,4.43,-11.0,.018,.24,'brass');
  mesh(upper,new E.CylinderGeometry(.13,.21,.26,24,1,true),x,4.64,-11.0,'lampSilk',{side:'double'});
  ring(upper,x,4.51,-11.0,.21,.006);ring(upper,x,4.77,-11.0,.13,.006);
  sphere(upper,x,4.57,-11.0,.055,'opal');
 }
 // A quilt, folded runner and separate pillows read as a made bed.
 round(upper,2.35,3.712,-10.20,3.55,.018,2.85,'silkRug',.04);
 round(upper,2.35,4.302,-10.25,2.04,.035,1.84,'fabric',.06);
 round(upper,2.35,4.326,-9.80,2.04,.018,.54,'velvet',.018);
 for(const x of[1.85,2.85]){const p=round(upper,x,4.40,-10.87,.85,.18,.43,'porcelain',.085);p.rotation.x=.07;}
 for(const x of[1.39,3.31])box(upper,x,4.332,-9.80,.018,.008,.51,'brass');
 // Upper headboard has stitched divisions; all remain within the old bed.
 for(const x of[1.35,1.75,2.15,2.55,2.95,3.35])box(upper,x,4.43,-11.235,.009,.43,.008,'linen');
 mergeStatic(salon);mergeStatic(upper);mergeStatic(ceiling);
 v.luxury={version:1,groups:[salon,upper,ceiling]};
}
