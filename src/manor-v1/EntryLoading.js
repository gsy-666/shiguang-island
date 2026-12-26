// Formal entry only. Phase labels describe work; bytes count completed responses,
// including cached bodies. Neither is an estimate of the remaining download.
const PHASES=new Map([
 [ .02,['device','正在准备小岛','正在准备浏览器与显卡。'] ],
 [ .04,['sky','正在准备天空','天空资源下载后，还需要解码与准备画面。'] ],
 [ .06,['island','正在生成岛屿','正在生成地形与海岸。'] ],
 [ .12,['village','正在准备海岸房屋','正在生成房屋与步道。'] ],
 [ .14,['plants','正在准备岛上的植物','正在生成植物与周围景物。'] ],
 [ .19,['shore','正在准备海浪与岸边景物','资源下载、解码与场景准备可能交错进行。'] ],
 [ .23,['reef','正在准备海里的景物','正在生成海底与礁石。'] ],
 [ .3,['ocean','正在准备海面','正在准备海浪模拟。'] ],
 [ .34,['materials','正在准备画面材质','资源下载结束后，仍需要准备 GPU 材质。'] ],
 [ .36,['gpu','正在准备岛上的光影','正在编译画面程序，这不是下载百分比。'] ],
 [ .96,['warmup','正在检查岛屿画面','正在等待首帧绘制完成。'] ],
]);

export class EntryLoading{
 constructor(app){
  this.app=app;this.root=document.querySelector('#loader');this.miniGame=this.root.loadingMiniGame;this.phase='entry';this.started=performance.now();this.stageAt=this.started;this.lastActivity=this.started;this.active=true;this.events=[];
  this.status=this.root.querySelector('.loader-status');this.note=this.root.querySelector('.loader-note');this.meta=this.root.querySelector('.loader-pct');this.time=this.root.querySelector('.loader-time');
  this.resources=document.createElement('p');this.resources.className='loader-resources';this.root.querySelector('.loader-bar').after(this.resources);
  this.retry=document.createElement('button');this.retry.id='entry-retry';this.retry.type='button';this.retry.textContent='重新准备小岛';this.retry.hidden=true;this.root.querySelector('.loader-panel').append(this.retry);
  // A document reload discards the failed device, listeners and pending requests.
  // Never construct another App on top of a partly initialized scene.
  this.retry.onclick=()=>{if(this.reloading)return;this.reloading=true;this.retry.disabled=true;this.retry.textContent='正在重新准备…';location.reload()};
  this.paint=()=>this.update();this.visibility=()=>{if(!document.hidden)this.update()};
  document.addEventListener('visibilitychange',this.visibility);
  // Resource completions can arrive in a burst. The existing 500 ms display
  // timer coalesces them; each response must not rewrite the loading layout.
  this.observer=new PerformanceObserver(()=>{this.lastActivity=performance.now()});this.observer.observe({type:'resource',buffered:true});
  this.timer=setInterval(this.paint,500);this.setPhase('entry','正在准备小岛','首次进入需要下载资源，并准备画面。');
 }
 setLoading(p){const phase=PHASES.get(p);if(phase)this.setPhase(...phase)}
 characterStep(phase){
  if(phase==='parse-start')this.setPhase('character-parse','正在解析角色模型','角色资源已接收，正在解析模型与动作。');
  else if(phase==='decode-start')this.setPhase('character-decode','正在解码角色并准备模型','正在解码角色贴图，并创建模型与材质。');
  else this.events.push({phase:'character-'+phase,at:performance.now()});
 }
 setPhase(phase,title,note){
  if(!this.active)return;this.phase=phase;this.stageAt=performance.now();this.lastActivity=this.stageAt;this.baseNote=note;this.status.textContent=title;this.note.textContent=note;this.meta.textContent='准备中';this.retry.hidden=true;this.root.dataset.phase=phase;
  this.events.push({phase,at:this.stageAt});this.update();
 }
 preparation(phase){
  const scope=this.scenePass?'别墅与海上旅程':'岛屿';
  if(phase==='shore-assets'){this.setPhase('shore-assets','正在接收岸边景物','已同步准备现有画面，完整景物到齐后即可进入。');return}
  const copy={pipelines:[`正在准备${scope}的光影`,'正在等待画面程序编译完成；已接收的资源不代表画面已经就绪。'],materials:[`正在准备${scope}的景物`,'正在创建材质与渲染程序，必要景物准备完成后才能进入。'],submit:['马上就好，正在检查画面','正在等待 GPU 完成首帧绘制。']};
  if(copy[phase])this.setPhase((this.scenePass?'scene-':'base-')+phase,...copy[phase]);
 }
 update(){
  if(!this.active)return;
  const now=performance.now(),seconds=Math.floor((now-this.started)/1000),time=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');if(this.time.textContent!==time)this.time.textContent=time;
  const entries=performance.getEntriesByType('resource').filter(e=>e.responseEnd>0),bytes=entries.reduce((sum,e)=>sum+e.encodedBodySize,0);
  const received=`已接收资源 ${(bytes/1000000).toFixed(1)} MB · ${entries.length} 份（含缓存）`;if(this.resources.textContent!==received)this.resources.textContent=received;
  const slow=now-this.lastActivity>30000;this.retry.hidden=!slow;
  const note=slow?`${this.baseNote} 此阶段等待较久。可以继续等待，或重新准备小岛。`:this.baseNote;if(this.note.textContent!==note)this.note.textContent=note;
  this.root.classList.toggle('entry-slow',slow);
 }
 stop(){clearInterval(this.timer);this.observer.disconnect();document.removeEventListener('visibilitychange',this.visibility);this.active=false}
 error(error){
  this.miniGame?.error();
  this.stop();this.root.classList.add('tw-error');this.meta.textContent='未能进入';this.status.textContent='小岛还没有准备好';
  this.note.textContent=this.phase==='device'?'请检查浏览器是否支持 WebGPU，并开启硬件加速；然后重新准备。':'资源或画面准备失败。请检查网络连接，再重新准备小岛。';this.resources.textContent='重试会重新打开本页，已保存的生日进度会保留。';
  this.retry.hidden=false;this.events.push({phase:'failed',at:performance.now(),during:this.phase});
  // Technical error stays in diagnostics, never includes saved recipient text.
  this.failure=String(error?.message||error);
 }
 async hideLoader(){
  this.setPhase('ready','小岛准备好了','随时可以登岛，也可以再接住一束光。');this.meta.textContent='就绪';this.root.classList.add('entry-ready');this.stop();
  await this.miniGame?.ready();
  this.events.push({phase:'entry-chosen',at:performance.now()});
  this.root.classList.add('tw-hidden');await new Promise(resolve=>setTimeout(resolve,matchMedia('(prefers-reduced-motion: reduce)').matches?0:920));
  this.miniGame?.dispose();this.root.style.display='none';
 }
 diagnostics(){return{phase:this.phase,events:this.events,failure:this.failure||null}}
}
