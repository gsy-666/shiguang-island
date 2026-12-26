// V3's approved 3.65 s pose/tip-anchor choreography, adapted to native WebGPU skinning.
// A canvas view shares the island's GPU device, encoder and frame loop; no Three shaders.
import {Scene,Group,Mesh,BufferGeometry,BufferAttribute,OrthographicCamera,Vector3,Quaternion,Matrix4,Color} from '../engine/index.js';
import {parseGLB} from '../engine/loaders/GLTF.js';
import {SkinnedModel} from '../engine/render/Skinning.js';
import {Material} from '../engine/render/Material.js';
import {GPU} from '../engine/gpu/GPU.js';
import {Texture} from '../engine/gpu/Texture.js';
import {createViewUniforms,setFrameCamera} from '../engine/render/Frame.js';

const root=import.meta.env.BASE_URL+'manor-v1/card/performance/';
const ease=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)},lerp=(a,b,t)=>a+(b-a)*t;
const AX=new Vector3(1,0,0),AY=new Vector3(0,1,0),AZ=new Vector3(0,0,1);
const displayOutput='r.color = vec4f(pow(max(r.color.rgb, vec3f(0.0)), vec3f(1.0/2.2)), r.color.a);';
async function resource(name,signal,json=false){const r=await fetch(root+name,{signal});if(!r.ok)throw Error('拆卡演出资源未能读取（'+name+'，'+r.status+'）');return json?r.json():r.arrayBuffer()}
function texture(canvas){const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;return new Texture({width:canvas.width,height:canvas.height,format:'rgba8unorm-srgb',data:new Uint8Array(data),sampler:'linearClamp'})}

export class CardPerformance{
 constructor(card,game){this.card=card;this.game=game;this.app=game.app;this.elapsed=0;this.reveal=false;this.revealComplete=true;this.flickAge=99;this.flicks=0;this.frames=0;this.paused=false;this.models=[];this.textures=[];this.materials=[];this.geometry=[];this.events=[];this.disposed=false}
 async mount(stage,{reveal=false}={}){
  const signal=this.card.controller.signal;
  const [handData,cardData,pose,sound]=await Promise.all([resource('right-hand-rig.glb',signal),resource('card.glb',signal),resource('pose.json',signal,true),resource('flick.wav',signal)]);this.card.checkActive();
  this.pose=pose;this.scene=new Scene();this.root=new Group();this.scene.add(this.root);this.camera=new OrthographicCamera(-10,10,6,-6,.1,100);this.camera.position.z=20;
  const hand=parseGLB(handData);for(const name of pose.bones)if(!hand.nodes.some(n=>n.name===name))throw Error('手部缺少真实骨骼：'+name);
  for(let i=0;i<2;i++){
   const m=await SkinnedModel.create(hand);this.models.push(m);if(this.disposed||signal.aborted){m.dispose();this.card.checkActive()}
   for(const mat of m.materials){mat.lit=false;mat.surface+='\ns.albedo *= 0.62 + 0.38 * max(dot(normalize(s.normal),normalize(vec3f(-0.4,0.7,1.0))),0.0);';mat.output=displayOutput;mat.version++}
   m.poseModifier=()=>this.poseHand(i);this.scene.add(m.group);
  }
  this.bones=hand.nodes.reduce((o,n,i)=>(o[n.name]=i,o),{});
  const front=document.createElement('canvas');front.width=1024;front.height=1536;const c=front.getContext('2d'),images=this.card.images;
  c.drawImage(images.background,0,0,1024,1536);const scale=1/this.card.config.parameters.subjectScale;c.drawImage(images.subject,1024*(1-scale)/2,1536*(1-scale)/2,1024*scale,1536*scale);c.drawImage(images.text,0,0,1024,1536);
  const frontTex=texture(front),backTex=texture(this.card.drawBack());this.textures.push(frontTex,backTex);
  // The approved back mesh shares front-facing UVs; V3 explicitly mirrored U.
  const face=(name,tex,back=false)=>new Material({name,lit:false,textures:{cardPrint:tex},surface:`s.albedo = textureSample(cardPrint,smpLinearClamp,${back?'vec2f(1.0-in.uv.x,in.uv.y)':'in.uv'}).rgb;`,output:displayOutput});
  const mats={web_front:face('birthday-card-front',frontTex),web_back:face('birthday-card-back',backTex,true),web_edge:new Material({name:'birthday-card-edge',lit:false,color:new Color('#bdad8b'),output:displayOutput}),web_gold:new Material({name:'birthday-card-gold',lit:false,color:new Color('#bca56b'),output:displayOutput})};this.materials.push(...Object.values(mats));
  const g=parseGLB(cardData),build=index=>{const n=g.nodes[index],group=new Group();group.position.fromArray(n.t);group.quaternion.fromArray(n.r);group.scale.fromArray(n.s);
   if(n.mesh!=null)for(const p of g.meshes[n.mesh]){const geo=new BufferGeometry();for(const [a,k]of [['POSITION','position'],['NORMAL','normal'],['TEXCOORD_0','uv']])if(p.attributes[a])geo.setAttribute(k,new BufferAttribute(p.attributes[a].array,p.attributes[a].itemSize));if(p.indices)geo.setIndex(new BufferAttribute(p.indices,1));const role=g.materials[p.material]?.name;if(!mats[role])throw Error('卡片缺少已知材质角色：'+role);const mesh=new Mesh(geo,mats[role]);mesh.frustumCulled=false;group.add(mesh);this.geometry.push(geo)}
   for(const child of n.children)group.add(build(child));return group};for(const index of g.roots)this.root.add(build(index));
  this.canvas=document.createElement('canvas');this.canvas.className='bc-gpu';this.canvas.setAttribute('aria-hidden','true');stage.append(this.canvas);this.stage=stage;this.context=this.canvas.getContext('webgpu');if(!this.context)throw Error('浏览器暂时无法显示 WebGPU 手部演出');this.format=navigator.gpu.getPreferredCanvasFormat();this.context.configure({device:GPU.device,format:this.format,alphaMode:'premultiplied'});
  this.depth=new Texture({width:1,height:1,format:'depth32float',usage:['render']});this.block=createViewUniforms('birthday-card-view');this.app.presentationViews??=new Set();this.app.presentationViews.add(this);
  try{const ctx=this.app.audio?.ctx;if(ctx)this.sound=await ctx.decodeAudioData(sound)}catch{this.soundUnavailable=true}
  this.card.checkActive();this.begin(false);
  // Compile both skins and both card faces before starting the timed performance.
  // The shared renderer skips pending pipelines; counting submitted blank frames
  // would otherwise consume the first part of the hand entrance.
  const mr=this.app.engine.meshRenderer,precompiling=mr.precompiling;
  try{mr.precompiling=true;const pass={kind:'color',late:false,colorFormats:[this.format],depthFormat:'depth32float',depthCompare:'greater-equal',passKey:`color.0.${this.format}.depth32float.greater-equal..`},items=mr.collect(this.scene,{kind:'color',cull:false});
   for(const item of [...items.opaque,...items.transparent])mr._pipeline(item.material,mr._cachedLayout(item.object,item.geometry,item.material),pass);
  }finally{mr.precompiling=precompiling}
  await GPU.pipelinesReady();this.card.checkActive();
  if([...mr.pipelines.values()].some(p=>p.handle.failed&&/birthday-card|skin/i.test(p.label)))throw Error('卡片演出材质未能完成编译，请重试');
  stage.classList.add('bc-native');this.prepared=true;this.begin(reveal);return this;
 }
 joint(h,name,x=0,z=0,y=0){const m=this.models[h],i=this.bones[name];new Quaternion().fromArray(m.rest[i].r).multiply(new Quaternion().setFromAxisAngle(AZ,z)).multiply(new Quaternion().setFromAxisAngle(AY,y)).multiply(new Quaternion().setFromAxisAngle(AX,x)).toArray(m.local[i].r)}
 finger(h,n,angles,spread=0){angles.forEach((a,i)=>this.joint(h,n+'_'+i,a,i===0?spread:0))}
 poseHand(h){const grip=this.pose.pinch.angles;
  if(h===0){const open=this.open||0;this.finger(0,'index',grip.slice(0,3).map(x=>lerp(x,-.10,open)));for(const [n,v]of [['middle',.48],['ring',.56],['pinky',.64]])this.finger(0,n,[.96,1.2,.78].map(x=>-x*v*(1-.4*open)));for(let i=0;i<3;i++)this.joint(0,'thumb_'+i,lerp(grip[i+3],-.08,open),i===0?grip[6]*(1-open):0,i===0?grip[7]*(1-open):0)}
  else{const release=this.release??1;this.finger(1,'index',[-.05,-.08,-.06],-.35);this.finger(1,'ring',[-.65,-.98,-.65]);this.finger(1,'pinky',[-.72,-1.05,-.70]);this.finger(1,'middle',[-.65,-1.10,-.75].map((a,i)=>lerp(a,[-.40,-.32,-.18][i],release)),lerp(.22,0,release));for(let i=0;i<3;i++)this.joint(1,'thumb_'+i,grip[i+3]*.82,i===0?-.10:0,i===0?.10:0)}
 }
 pad(h,n){const m=this.models[h];m.group.updateMatrixWorld(true);return new Vector3(...this.pose.tipAnchors[n].pad).applyMatrix4(new Matrix4().fromArray(m.world,this.bones[n+'_2']*16)).applyMatrix4(m.group.matrixWorld)}
 animate(t){
  const age=t-1.8,k=age>=0?Math.exp(-age*13)*Math.sin(age*35):0;this.root.position.set(-.45-.09*k,.30-.10*k,0);this.root.scale.setScalar(.74);this.root.rotation.set(.02+.045*k,-.04+.03*k,-.035+.018*k);this.root.updateMatrixWorld(true);
  const entering=ease(t/.50),rightIn=ease((t-.85)/.45),release=ease((t-1.665)/.12),rightOut=ease((t-2)/.58),open=ease((t-2.85)/.25),leftOut=ease((t-3)/.55),floating=ease((t-3)/.65),left=this.models[0],right=this.models[1];left.group.visible=t<3.55;right.group.visible=t>.85&&t<2.58;
  left.group.scale.set(-.72,.72,.72);left.group.quaternion.copy(this.root.quaternion).multiply(new Quaternion().setFromAxisAngle(AZ,-.16));left.group.position.set(0,0,0);this.open=0;left.update(0);const gripCenter=this.pad(0,'index').add(this.pad(0,'thumb')).multiplyScalar(.5),holdTarget=this.root.localToWorld(new Vector3(-3.12,-1.60,-.0225));left.group.position.copy(holdTarget.clone().sub(gripCenter));left.group.position.x-=leftOut*4+(1-entering)*.55;left.group.position.y-=leftOut*5+(1-entering)*2;this.open=open;left.update(0);
  right.group.scale.setScalar(.72);right.group.rotation.set(.04,.85,.70);right.group.position.set(0,0,0);this.release=1;right.update(0);const skim=ease((t-1.785)/.095),edge=this.root.localToWorld(new Vector3(3.15,-1.12+.1*skim,.005));right.group.position.copy(edge.clone().sub(this.pad(1,'middle')));right.group.position.x+=4.5*(1-rightIn)+5*rightOut;right.group.position.y-=2.7*(1-rightIn)+3*rightOut;this.release=release;right.update(0);
  if(floating>0){this.root.position.lerp(new Vector3(),floating);this.root.scale.setScalar(lerp(.74,.92,floating));this.root.rotation.x*=1-floating;this.root.rotation.y*=1-floating;this.root.rotation.z*=1-floating}
  this.contact={holdTarget:holdTarget.toArray(),indexPad:this.pad(0,'index').toArray(),thumbPad:this.pad(0,'thumb').toArray(),edge:edge.toArray(),middlePad:this.pad(1,'middle').toArray(),release,open};
 }
 begin(reveal){this.silence();this.elapsed=0;this.reveal=reveal;this.revealComplete=!reveal;this.soundScheduled=false;this.contactCounted=false;this.card.releasePointer();this.card.rotation={x:0,y:0};this.card.flipped=false;this.update(0)}
 setPaused(paused){if(paused===this.paused)return;this.paused=paused;if(paused){this.silence();this.soundScheduled=false}}
 playSound(delay=0,offset=0){const ctx=this.app.audio?.ctx,m=this.game.music;if(!this.sound||ctx?.state!=='running'||m.muted||this.app.audio?.muted||this.paused)return;this.silence();const source=ctx.createBufferSource(),gain=ctx.createGain();source.buffer=this.sound;gain.gain.value=m.volume;source.connect(gain);gain.connect(this.app.audio.limiter||ctx.destination);source.start(ctx.currentTime+Math.max(0,delay),Math.max(0,offset));this.source=source;source.onended=()=>{source.disconnect();gain.disconnect();if(this.source===source)this.source=null};this.events.push({type:'sound',elapsed:this.elapsed,delay,offset})}
 silence(){if(this.source){try{this.source.stop()}catch{}this.source=null}}
 flick(origin='button'){if(this.reveal||this.paused||this.flickAge<.9)return false;this.flickAge=-.015;this.flicks++;this.playSound();this.events.push({type:'flick',origin,elapsed:this.elapsed});return true}
 skip(){this.elapsed=3.65;this.silence();this.update(0)}
 update(dt){if(this.disposed||!this.root||this.paused)return;if(!this.prepared)dt=0;this.elapsed+=dt;this.flickAge+=dt;
  if(this.reveal){if(!this.soundScheduled){const remaining=1.785-this.elapsed;if(remaining>=0)this.playSound(remaining);else if(-remaining<(this.sound?.duration||0))this.playSound(0,-remaining);this.soundScheduled=true}this.animate(this.elapsed);if(this.elapsed>=1.8&&!this.contactCounted){this.flicks++;this.contactCounted=true;this.events.push({type:'approved-middle-contact',elapsed:this.elapsed,timeline:1.8})}if(this.elapsed>=3.65){this.reveal=false;this.revealComplete=true;this.models.forEach(m=>m.group.visible=false)}}
  else{this.models.forEach(m=>m.group.visible=false);const age=this.flickAge,q=age>=0?Math.sin(age*85)*Math.exp(-age*16)*.015:0;this.root.position.set(0,0,0);this.root.scale.setScalar(.92);this.root.rotation.set(this.card.rotation.x*Math.PI/180+q,this.card.rotation.y*Math.PI/180,q*.3,'YXZ')}
 }
 render(){if(this.disposed||this.game.orientationSuspended||this.game.owner!=='card'||!this.canvas?.isConnected||!this.stage.getClientRects().length)return;
  const r=this.stage.getBoundingClientRect(),w=Math.max(1,Math.round(r.width)),h=Math.max(1,Math.round(r.height));if(w!==this.canvas.width||h!==this.canvas.height){this.canvas.width=w;this.canvas.height=h;this.depth.resize(w,h)}
  const a=w/h,framing=this.reveal?lerp(5.633333,4.8,ease((this.elapsed-3)/.65)):4.8,hh=Math.max(framing,4.3/a);Object.assign(this.camera,{left:-hh*a,right:hh*a,top:hh,bottom:-hh});this.camera.updateProjectionMatrix();setFrameCamera(this.camera,w,h,{block:this.block});
  this.app.engine.meshRenderer.render(this.scene,{kind:'color',label:'birthday-card-native-view',camera:this.camera,frameBlock:this.block,colorViews:[this.context.getCurrentTexture().createView()],colorFormats:[this.format],clearColors:[[0,0,0,0]],depthView:this.depth.view(),depthFormat:'depth32float',clearDepth:0,cull:false});GPU.onSubmit(null,()=>{if(!this.disposed)this.frames++});
 }
 edgeAt(x,y){if(this.reveal)return false;const r=this.stage.getBoundingClientRect(),ndc=new Vector3((x-r.x)/r.width*2-1,1-(y-r.y)/r.height*2,1),far=ndc.clone();far.z=0;this.camera.updateMatrixWorld(true);const inv=this.camera.projectionMatrix.clone().invert();ndc.applyMatrix4(inv).applyMatrix4(this.camera.matrixWorld);far.applyMatrix4(inv).applyMatrix4(this.camera.matrixWorld);this.root.updateMatrixWorld(true);this.root.worldToLocal(ndc);this.root.worldToLocal(far);const d=far.sub(ndc);if(Math.abs(d.z)<1e-7)return false;const t=-ndc.z/d.z;if(t<0||t>1)return false;ndc.addScaledVector(d,t);return Math.abs(ndc.x)<=3.25&&Math.abs(ndc.y)<=4.85&&(Math.abs(ndc.x)>2.55||Math.abs(ndc.y)>4.1)}
 diagnostics(){return{nativeWebGPU:true,sharedDevice:true,prepared:!!this.prepared,elapsed:this.elapsed,duration:3.65,reveal:this.reveal,revealComplete:this.revealComplete,frames:this.frames,hands:this.models.map(m=>m.group.visible),flicks:this.flicks,contact:this.contact,jointsFinite:this.models.every(m=>m.jointData.every(Number.isFinite)),events:this.events.slice(-10)}}
 dispose(){if(this.disposed)return;this.disposed=true;this.silence();this.app.presentationViews?.delete(this);this.models.forEach(m=>m.dispose());this.geometry.forEach(g=>g.dispose());this.materials.forEach(m=>m.dispose());this.textures.forEach(t=>t.destroy());this.depth?.destroy();this.block?.buffer?.destroy?.();this.context?.unconfigure();this.canvas?.remove()}
}
