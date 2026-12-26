import './birthday-card.css';

// Existing printed artwork with a lazy native WebGPU card/rig performance.
// Accessible DOM controls and the canvas export do not reuse old Three shaders.
export const BIRTHDAY_CARD_DEFAULTS=Object.freeze({
 title:'今天的寿星',subtitle:'新一岁限定',edition:'001 / 001',collection:'拾光岛 · 生日限定',
 description:'小屋里，藏着为你准备的一份祝福。',
 backLine:'这一张没有重复款，因为本来就是为你准备的。',
 wish:'愿新一岁，平安自在，常有小小的欢喜。',
 assets:Object.freeze({background:'./manor-v1/card/background.webp',subject:'./manor-v1/card/subject.webp',text:'./manor-v1/card/text.png'}),
 parameters:Object.freeze({subjectScale:1.28}),
 flowerPattern:'default-meadow',flowerPatterns:Object.freeze({'default-meadow':Object.freeze({petal:'#d2a395',leaf:'#819683'})})
});
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const aborted=()=>new DOMException('卡片查看已关闭','AbortError');
const element=(tag,className,text)=>{const e=document.createElement(tag);if(className)e.className=className;if(text!=null)e.textContent=text;return e};
const color=(value,fallback)=>/^#[\da-f]{6}$/i.test(value||'')?value:fallback;

// Width-aware wrapping is shared by the card back and export. No blessing is
// truncated silently: long author text is fitted within the available height.
export function wrapCardText(ctx,text,width){
 const rows=[];
 for(const paragraph of String(text??'').split('\n')){
  let line='';
  for(const char of [...paragraph]){
   if(line&&ctx.measureText(line+char).width>width){rows.push(line);line=''}
   line+=char;
  }
  rows.push(line);
 }
 return rows;
}
function fittedText(ctx,text,{x,y,width,height,size,minSize=18,lineHeight=1.6,fill='#365749'}){
 let rows;
 for(;size>=minSize;size--){ctx.font=`${size}px "Microsoft YaHei", "PingFang SC", sans-serif`;rows=wrapCardText(ctx,text,width);if(rows.length*size*lineHeight<=height)break}
 if(size<minSize)throw new Error('卡片祝福过长，请先缩短配置文字再导出');
 ctx.fillStyle=fill;ctx.textAlign='center';ctx.textBaseline='middle';
 const start=y+(height-(rows.length-1)*size*lineHeight)/2;
 rows.forEach((line,i)=>ctx.fillText(line,x,start+i*size*lineHeight));
}
function roundedPath(ctx,x,y,w,h,r){ctx.beginPath();ctx.roundRect(x,y,w,h,r)}

export class BirthdayCard{
 constructor(config={},context={}){
  this.config={...BIRTHDAY_CARD_DEFAULTS,...config,assets:{...BIRTHDAY_CARD_DEFAULTS.assets,...config.assets},parameters:{...BIRTHDAY_CARD_DEFAULTS.parameters,...config.parameters}};
  this.context=context;this.disposed=false;this.ready=false;this.flipped=false;this.rotation={x:0,y:0};this.urls=[];this.images={};this.controller=new AbortController();
 }
 get state(){return{ready:this.ready,disposed:this.disposed,flipped:this.flipped,dragging:this.pointer!=null,rotation:{...this.rotation},mode:this.performance?'webgpu-approved-performance':'dom-layered',performance:this.performance?.diagnostics(),lineartEnabled:false}}
 listen(target,type,handler,options={}){target.addEventListener(type,handler,{...options,signal:this.controller.signal})}
 checkActive(){if(this.disposed)throw aborted()}
 async loadImage(key){
  const url=new URL(this.config.assets[key],document.baseURI);
  if(url.origin!==location.origin||!['http:','https:'].includes(url.protocol))throw new Error('卡片图层必须来自当前本地项目');
  const response=await fetch(url,{signal:this.controller.signal});
  if(!response.ok)throw new Error(`卡片图层加载失败（${key}，${response.status}）`);
  const blob=await response.blob();this.checkActive();
  const src=URL.createObjectURL(blob);this.urls.push(src);
  const img=new Image();this.images[key]=img;img.src=src;await img.decode();this.checkActive();
  if(!img.naturalWidth||!img.naturalHeight)throw new Error(`卡片图层为空（${key}）`);
  return img;
 }
 async mount(container,{onClose}={}){
  this.checkActive();if(this.root)throw new Error('卡片查看已打开');
  if(!container?.append)throw new Error('卡片查看容器不可用');
  this.onClose=onClose;this.root=element('div','birthday-card-viewer');
  const title=element('h2','bc-heading',this.config.title);
  const meta=element('p','bc-meta',`${this.config.collection} · ${this.config.edition}`);
  const status=element('p','bc-status','正在取出这张生日卡……');status.setAttribute('role','status');
  const stage=element('div','bc-stage');stage.tabIndex=0;stage.setAttribute('role','group');stage.setAttribute('aria-label','生日收藏卡。拖动或使用方向键观察；Enter 翻面，R 复位。');
  const object=element('div','bc-object');const front=element('div','bc-face bc-front'),back=element('div','bc-face bc-back');object.append(front,back);stage.append(object);
  const hint=element('p','bc-hint','连续拖动看正反面 · 轻点卡边弹一弹 · Enter 翻面 / R 复位');
  const controls=element('div','bc-controls');
  const flip=element('button','bc-flip','翻到背面'),reset=element('button','bc-reset','复位'),close=element('button','bc-close','收好卡片');
  const flick=element('button','bc-flick','弹一弹'),replay=element('button','bc-replay','再看拆卡'),skip=element('button','bc-skip','跳过演出');skip.hidden=true;
  for(const b of [flip,reset,close,flick,replay,skip])b.type='button';flip.disabled=reset.disabled=flick.disabled=replay.disabled=true;controls.append(flip,reset,flick,replay,skip,close);this.inspectButtons=[flip,reset,flick,replay];this.skipButton=skip;
  const blessing=element('p','bc-accessible',`${this.config.backLine} ${this.config.wish}`);blessing.setAttribute('aria-live','polite');
  this.root.append(title,meta,status,stage,hint,controls,blessing);container.append(this.root);
  this.stage=stage;this.object=object;this.flipButton=flip;this.status=status;
  // Some touch browsers suppress the compatibility click immediately after a
  // fast captured drag. Activate the real touch release, and consume only its
  // corresponding compatibility click on this same button; keyboard clicks stay.
  const activate=(button,action)=>{let down,lastTouch=-Infinity;
   this.listen(button,'pointerdown',e=>{if(e.pointerType==='touch'||e.pointerType==='pen')down={id:e.pointerId,x:e.clientX,y:e.clientY}});
   this.listen(button,'pointerup',e=>{if(down?.id!==e.pointerId)return;const tap=Math.hypot(e.clientX-down.x,e.clientY-down.y)<8;down=null;if(tap&&!button.disabled){e.preventDefault();lastTouch=performance.now();action()}});
   this.listen(button,'pointercancel',()=>{down=null});
   this.listen(button,'click',e=>{if(e.detail>0&&performance.now()-lastTouch<600)return;action()});
  };
  activate(close,()=>{const callback=this.onClose;this.dispose();callback?.()});
  activate(flip,()=>this.flip());activate(reset,()=>this.reset());
  activate(flick,()=>this.performance?.flick());activate(replay,()=>{this.reset();this.performance?.begin(true)});activate(skip,()=>this.performance?.skip());
  this.listen(stage,'keydown',e=>{
   if(!this.ready||this.performance?.reveal)return;
   const k=e.key.toLowerCase();
   if(k==='enter'){e.preventDefault();this.flip()}else if(k==='r'){e.preventDefault();this.reset()}
   else if(k.startsWith('arrow')){e.preventDefault();this.rotation.x=clamp(this.rotation.x+(k==='arrowup'?-4:k==='arrowdown'?4:0),-21.77,21.77);this.rotation.y+=(k==='arrowleft'?-15:k==='arrowright'?15:0);this.applyPose()}
  });
  this.listen(stage,'pointerdown',e=>{
   if(!this.ready||this.performance?.reveal||this.pointer!=null||e.button!==0)return;
   e.preventDefault();this.pointer=e.pointerId;this.last={x:e.clientX,y:e.clientY};this.dragStart={...this.last};this.dragMoved=false;stage.setPointerCapture(e.pointerId);stage.classList.add('bc-dragging');stage.focus({preventScroll:true});
  });
  this.listen(stage,'pointermove',e=>{
   if(this.pointer!==e.pointerId)return;e.preventDefault();
   if(Math.hypot(e.clientX-this.dragStart.x,e.clientY-this.dragStart.y)>7)this.dragMoved=true;
   this.rotation.y+=(e.clientX-this.last.x)*180/(stage.getBoundingClientRect().width*.36);this.rotation.x=clamp(this.rotation.x+(e.clientY-this.last.y)*.003*180/Math.PI,-21.77,21.77);this.last={x:e.clientX,y:e.clientY};this.applyPose();
  });
  this.listen(stage,'pointerup',e=>{if(this.pointer!==e.pointerId)return;const tap=!this.dragMoved&&Math.hypot(e.clientX-this.dragStart.x,e.clientY-this.dragStart.y)<=7;this.releasePointer();if(tap&&this.performance?.edgeAt(e.clientX,e.clientY))this.performance.flick('edge')});
  for(const type of ['pointercancel','lostpointercapture'])this.listen(stage,type,e=>{if(this.pointer===e.pointerId)this.releasePointer()});
  let timeout;
  try{
   // A loading viewer can be closed at any time. Asset failures and timeouts
   // reject mount, so the game cannot mark a failed/unfinished card as claimed.
   const images=await Promise.race([
    Promise.all(['background','subject','text'].map(key=>this.loadImage(key))),
    new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error('卡片加载超时，请重试')),20000)})
   ]);this.checkActive();
   for(const [i,key] of ['background','subject','text'].entries()){
    const img=images[i];img.className=`bc-layer bc-${key}`;img.alt=key==='text'?`${this.config.title} · ${this.config.subtitle} · ${this.config.edition}`:'';img.draggable=false;front.append(img);
   }
   const subjectSize=1/clamp(Number(this.config.parameters.subjectScale)||1.28,.5,2);
   object.style.setProperty('--bc-subject-size',`${subjectSize*100}%`);
   front.append(element('span','bc-pearl'));const backCanvas=this.drawBack();backCanvas.setAttribute('aria-hidden','true');back.append(backCanvas);
   this.backCanvas=backCanvas;this.applyPose();
   if(this.context.game){const {CardPerformance}=await import('./CardPerformance.js');this.checkActive();this.performance=new CardPerformance(this,this.context.game);await this.performance.mount(stage,{reveal:this.context.reveal});
    await new Promise((resolve,reject)=>{const signal=this.controller.signal,cancel=()=>reject(aborted());signal.addEventListener('abort',cancel,{once:true});const frame=()=>{if(this.disposed)return cancel();if(this.performance.frames>1&&this.performance.revealComplete){signal.removeEventListener('abort',cancel);resolve()}else requestAnimationFrame(frame)};frame()});this.checkActive();}
   status.hidden=true;
   // Wait for a real visible frame after decode and DOM attachment. If the tab
   // is hidden, this stays pending until it can present, or rejects on close.
   await new Promise((resolve,reject)=>{
    const signal=this.controller.signal;const cancel=()=>reject(aborted());signal.addEventListener('abort',cancel,{once:true});
    requestAnimationFrame(()=>requestAnimationFrame(()=>{signal.removeEventListener('abort',cancel);this.disposed?reject(aborted()):resolve()}));
   });this.checkActive();
   const bounds=stage.getBoundingClientRect();
   // Landscape uses display:contents on the viewer to place the actual stage
   // beside its controls. Visibility belongs to that stage, not its boxless parent.
   if(!this.root.isConnected||!stage.getClientRects().length||bounds.width<=0||bounds.height<=0||document.hidden)throw new Error('卡片还没有显示，请重新打开后领取');
   this.ready=true;this.inspectButtons.forEach(b=>b.disabled=false);stage.focus({preventScroll:true});return this;
  }catch(error){
   const failed=error.name!=='AbortError';this.dispose();if(failed)throw new Error(error.message||'卡片未能加载，请重试',{cause:error});throw error;
  }finally{clearTimeout(timeout)}
 }
 releasePointer(){
  if(this.pointer!=null){try{if(this.stage?.hasPointerCapture(this.pointer))this.stage.releasePointerCapture(this.pointer)}catch{}}
  this.pointer=null;this.stage?.classList.remove('bc-dragging');
 }
 applyPose(){
  if(!this.object)return;
  const {x,y}=this.rotation;this.flipped=Math.cos(y*Math.PI/180)<0;this.object.style.transform=`rotateX(${x}deg) rotateY(${y}deg)`;
  this.object.style.setProperty('--bc-shine',`${50+y*1.3}%`);this.object.style.setProperty('--bc-parallax-x',`${-y*.055}px`);this.object.style.setProperty('--bc-parallax-y',`${x*.055}px`);
  this.flipButton.textContent=this.flipped?'翻回正面':'翻到背面';
  this.flipButton.setAttribute('aria-pressed',String(this.flipped));
 }
 flip(){if(!this.ready||this.disposed||this.performance?.reveal)return;this.releasePointer();const base=this.flipped?0:180;this.rotation={x:0,y:base+Math.round((this.rotation.y-base)/360)*360};this.applyPose()}
 reset(){if(!this.ready||this.disposed)return;this.releasePointer();this.flipped=false;this.rotation={x:0,y:0};this.applyPose()}
 setPaused(paused){if(paused)this.releasePointer();this.performance?.setPaused(paused)}
 update(dt,paused=false){this.performance?.setPaused(paused);this.performance?.update(dt);if(this.performance){const revealing=this.performance.reveal;this.inspectButtons?.forEach(b=>b.disabled=!this.ready||revealing);this.skipButton.hidden=!revealing;if(!this.ready)this.status.textContent=revealing?'双手把这份小小的祝福交到你手上……':'正在准备卡片检视……'}this.applyPose()}
 drawBack(){
  const c=document.createElement('canvas');c.width=1024;c.height=1536;const ctx=c.getContext('2d');if(!ctx)throw new Error('浏览器暂时无法生成卡片图片');
  ctx.fillStyle='#f4efdf';ctx.fillRect(0,0,1024,1536);ctx.strokeStyle='#b9a67a';ctx.lineWidth=2;roundedPath(ctx,45,45,934,1446,25);ctx.stroke();
  const patterns=this.config.flowerPatterns||BIRTHDAY_CARD_DEFAULTS.flowerPatterns;const pattern=patterns[this.config.flowerPattern]||BIRTHDAY_CARD_DEFAULTS.flowerPatterns['default-meadow'];
  ctx.save();ctx.translate(512,350);ctx.fillStyle=color(pattern.petal,'#d2a395');
  for(let i=0;i<5;i++){ctx.rotate(Math.PI*2/5);ctx.beginPath();ctx.ellipse(0,-30,20,36,0,0,Math.PI*2);ctx.fill()}
  ctx.fillStyle='#b99c5c';ctx.beginPath();ctx.arc(0,0,14,0,Math.PI*2);ctx.fill();ctx.restore();
  fittedText(ctx,this.config.backLine,{x:512,y:485,width:740,height:370,size:52,minSize:24});
  ctx.strokeStyle='#b8a778';ctx.beginPath();ctx.moveTo(440,946);ctx.lineTo(584,946);ctx.stroke();
  fittedText(ctx,this.config.wish,{x:512,y:1000,width:730,height:270,size:40,minSize:20,fill:'#6a7a62'});
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#8c866d';ctx.font='24px "Microsoft YaHei", "PingFang SC", sans-serif';ctx.fillText(this.config.edition,512,1390);
  return c;
 }
 async exportImage(){
  this.checkActive();if(!this.ready)throw new Error('请等卡片完整显示后再保存');
  // Draw actual decoded artwork into a new canvas. The output contains both
  // front and full blessing; exporting a CSS screenshot would lose those layers.
  const c=document.createElement('canvas');c.width=2240;c.height=1712;const ctx=c.getContext('2d');if(!ctx)throw new Error('浏览器暂时无法生成纪念图片');
  ctx.fillStyle='#e7e3d8';ctx.fillRect(0,0,c.width,c.height);
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#365749';ctx.font='32px "Microsoft YaHei", "PingFang SC", sans-serif';ctx.fillText(this.config.collection,1120,48);
  const left=64,top=88,gap=64,width=1024,height=1536;
  ctx.save();roundedPath(ctx,left,top,width,height,28);ctx.clip();ctx.drawImage(this.images.background,left,top,width,height);
  const scale=1/clamp(Number(this.config.parameters.subjectScale)||1.28,.5,2);ctx.drawImage(this.images.subject,left+width*(1-scale)/2,top+height*(1-scale)/2,width*scale,height*scale);ctx.drawImage(this.images.text,left,top,width,height);ctx.restore();
  ctx.save();roundedPath(ctx,left+width+gap,top,width,height,28);ctx.clip();ctx.drawImage(this.drawBack(),left+width+gap,top,width,height);ctx.restore();
  ctx.fillStyle='#747967';ctx.font='22px "Microsoft YaHei", "PingFang SC", sans-serif';ctx.fillText('正面',left+width/2,1667);ctx.fillText('背面 · 生日祝福',left+width+gap+width/2,1667);
  const blob=await new Promise((resolve,reject)=>{try{c.toBlob(b=>b?resolve(b):reject(new Error('纪念图片未能生成，请重试')),'image/png')}catch(error){reject(error)}});this.checkActive();
  return{blob,filename:'拾光岛-生日收藏卡.png'};
 }
 dispose(){
  if(this.disposed)return;this.disposed=true;this.ready=false;this.releasePointer();this.controller.abort();this.performance?.dispose();this.root?.remove();
  for(const img of Object.values(this.images))img.src='';for(const url of this.urls)URL.revokeObjectURL(url);this.urls=[];this.images={};this.backCanvas=null;this.onClose=null;
 }
}
