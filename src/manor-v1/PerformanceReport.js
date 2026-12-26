// Opt-in, visible diagnostics. No save data, URLs or recipient content are read.
const FRAME_CAPACITY=18000,PHASE_CAPACITY=120;
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const round=value=>finite(value)?Math.round(value*100)/100:null;
const emptyResources=()=>({count:0,transferSize:0,encodedBodySize:0,network:0,cache:0,unknown:0,unavailableTransfer:0,unavailableBody:0});

function addResource(total,entry){
 const transfer=entry.transferSize,body=entry.encodedBodySize;
 total.count++;
 if(finite(transfer)&&transfer>=0)total.transferSize+=transfer;else total.unavailableTransfer++;
 if(finite(body)&&body>=0)total.encodedBodySize+=body;else total.unavailableBody++;
 // A zero-sized/opaque entry is NOT proof of a cache hit. A revalidated
 // response with transferSize > 0 still incurred a network transfer.
 if(finite(transfer)&&transfer>0)total.network++;
 else if(transfer===0&&finite(body)&&body>0)total.cache++;
 else total.unknown++;
 return total;
}

export function resourceTotals(entries){return entries.reduce(addResource,emptyResources())}

export function loaderIntervals(loading,until){
 const events=Array.isArray(loading?.events)?loading.events:[],stages=[],markers=[];
 let omitted=0,firstOmittedStageAt=null;
 for(const event of events){
  if(typeof event?.phase!=='string'||!finite(event.at)||event.at>until)continue;
  const target=/(?:-end|-done|-complete)$/.test(event.phase)?markers:stages;
  if(target.length>=PHASE_CAPACITY){omitted++;if(target===stages&&firstOmittedStageAt===null)firstOmittedStageAt=event.at;continue}
  target.push({phase:event.phase,at:event.at});
 }
 stages.sort((a,b)=>a.at-b.at);
 return {
  current:typeof loading?.phase==='string'?loading.phase:null,
  failed:!!loading?.failure,
  startedAtMs:round(loading?.started),
  // These are observed stage transitions, not exclusive CPU/GPU durations.
  phases:stages.map((stage,index)=>{const end=stages[index+1]?.at??firstOmittedStageAt??until;return {phase:stage.phase,startMs:round(stage.at),endMs:round(end),durationMs:round(Math.max(0,end-stage.at))}}),
  markers:markers.map(event=>({phase:event.phase,atMs:round(event.at)})),omitted,
 };
}

class FrameWindow{
 constructor(){this.values=new Float64Array(FRAME_CAPACITY);this.reset()}
 reset(){this.length=0;this.cursor=0;this.samples=0;this.duration=0;this.over50=0;this.baselines=0;this.invalid=0}
 add(ms){this.values[this.cursor]=ms;this.cursor=(this.cursor+1)%FRAME_CAPACITY;this.length=Math.min(this.length+1,FRAME_CAPACITY);this.samples++;this.duration+=ms;if(ms>50)this.over50++}
 summary(){
  const values=Array.from(this.values.subarray(0,this.length)).sort((a,b)=>a-b);
  const percentile=p=>values.length?round(values[Math.max(0,Math.ceil(values.length*p)-1)]):null;
  return {
   samples:this.samples,sampledDurationMs:round(this.duration),over50ms:this.over50,
   retainedSamples:this.length,capacity:FRAME_CAPACITY,discardedSamples:this.samples-this.length,
   retainedDurationMs:round(values.reduce((sum,value)=>sum+value,0)),
   retainedOver50ms:values.filter(value=>value>50).length,
   p50Ms:percentile(.5),p95Ms:percentile(.95),p99Ms:percentile(.99),
   baselineFramesExcluded:this.baselines,invalidTimestampsExcluded:this.invalid,
  };
 }
}

export class PerformanceReport{
 constructor(app,game,loading){
  this.enabled=app?.qs?.has('diagnostics')===true;
  if(!this.enabled)return;
  this.app=app;this.game=game;this.loading=loading;this.clock=globalThis.performance;
  this.navigationStart=this.clock.getEntriesByType('navigation')[0]?.startTime||0;
  this.sceneReadyAt=null;this.readyAt=null;this.firstPlayableAt=null;this.resourceCheckpoints={};
  this.frames=new FrameWindow();this.lastFrame=null;this.running=true;this.startedAt=this.clock.now();this.stoppedAt=null;
  this.resources=emptyResources();this.resourceMode='buffer-snapshot';this.bufferFullEvents=0;
  this.onBufferFull=()=>{this.bufferFullEvents++};
  this.clock.addEventListener?.('resourcetimingbufferfull',this.onBufferFull);
  try{
   this.observer=new PerformanceObserver(list=>{for(const entry of list.getEntries())addResource(this.resources,entry)});
   this.observer.observe({type:'resource',buffered:true});this.resourceMode='buffered-observer';
  }catch{this.observer?.disconnect();this.observer=null}
  this.onVisibility=()=>{this.lastFrame=null};
  document.addEventListener('visibilitychange',this.onVisibility);
  this.mount();this.render(true);this.timer=setInterval(()=>this.render(),1000);
 }
 mount(){
  const element=(tag,text,parent)=>{const node=document.createElement(tag);if(text)node.textContent=text;parent?.append(node);return node};
  const root=this.root=element('aside');root.id='manor-performance-report';root.setAttribute('aria-label','只读性能诊断');
  root.style.cssText='position:fixed;left:12px;bottom:24px;z-index:10000;width:min(390px,calc(100vw - 24px));max-height:72vh;overflow:auto;box-sizing:border-box;padding:9px 12px;border:1px solid #c4b38788;border-radius:9px;background:#14232ded;color:#f5efdf;font:12px/1.55 system-ui,sans-serif;box-shadow:0 4px 24px #0005;pointer-events:auto;text-align:left';
  this.details=element('details',null,root);this.summary=element('summary','性能诊断',this.details);this.summary.style.cssText='cursor:pointer;font:inherit';
  const body=element('div',null,this.details);body.style.cssText='padding-top:8px';
  element('p','只统计前台正常游玩。采样按钮不改变游戏或存档。',body).style.cssText='margin:0 0 8px;font:inherit;color:inherit';
  this.readout=element('pre',null,body);this.readout.style.cssText='margin:0 0 8px;white-space:pre-wrap;font:inherit;color:inherit';
  const actions=element('div',null,body);actions.style.cssText='display:flex;gap:6px;flex-wrap:wrap';
  const button=(label,handler)=>{const node=element('button',label,actions);node.type='button';node.style.cssText='margin:0;padding:5px 8px;border:1px solid #c4b38788;border-radius:4px;background:transparent;color:inherit;font:inherit;cursor:pointer';node.onclick=handler;return node};
  this.startButton=button('开始新一段',()=>this.start());this.stopButton=button('停止采样',()=>this.stop());
  this.exportButton=button('展开 JSON',()=>{this.json.hidden=!this.json.hidden;this.exportButton.textContent=this.json.hidden?'展开 JSON':'收起 JSON';this.render(true)});
  this.json=element('pre',null,body);this.json.id='manor-performance-json';this.json.hidden=true;this.json.tabIndex=0;this.json.setAttribute('aria-label','性能报告 JSON');
  this.json.style.cssText='margin:8px 0 0;white-space:pre-wrap;overflow-wrap:anywhere;font:11px/1.45 ui-monospace,monospace;color:inherit;user-select:text;max-height:40vh;overflow:auto';
  element('p','帧分位数取最近最多 18,000 个有效间隔。资源总量只涵盖 Resource Timing 可见条目；0 字节不自动视为缓存。',body).style.cssText='margin:8px 0 0;font:11px/1.5 system-ui,sans-serif;color:#dbd3bf';
  this.details.addEventListener('toggle',()=>{if(this.details.open)this.render(true)});
  for(const name of ['pointerdown','pointerup','click','keydown','keyup'])root.addEventListener(name,event=>event.stopPropagation());
  document.body.append(root);
 }
 readResources(){
  if(this.observer){for(const entry of this.observer.takeRecords())addResource(this.resources,entry)}
  else this.resources=resourceTotals(this.clock.getEntriesByType('resource'));
  return {...this.resources};
 }
 markSceneReady(){
  if(!this.enabled||this.sceneReadyAt!==null)return;
  this.sceneReadyAt=this.clock.now();this.resourceCheckpoints.sceneReady=this.readResources();this.render(true);
 }
 markReady(){
  if(!this.enabled||this.readyAt!==null)return;
  this.readyAt=this.clock.now();this.lastFrame=null;
  this.resourceCheckpoints.loaderReleased=this.readResources();this.render(true);
 }
 eligible(active){
  const game=this.game||this.app.entryGame;
  if(typeof document.hasFocus==='function'&&!document.hasFocus())return false;
  return active===true&&this.readyAt!==null&&!document.hidden&&game?.ready===true&&game.owner==='play'&&!game.orientationSuspended&&!game.cinematic?.active&&!this.loading?.active&&!this.app.engine?.meshRenderer?.precompiling;
 }
 sample(now,active){
  if(!this.enabled)return;
  if(!finite(now)||now<this.readyAt){this.lastFrame=null;this.frames.invalid++;return}
  if(!this.eligible(active)){this.lastFrame=null;return}
  if(this.firstPlayableAt===null){this.firstPlayableAt=now;this.resourceCheckpoints.firstPlayable=this.readResources()}
  if(!this.running){this.lastFrame=null;return}
  if(this.lastFrame===null){this.lastFrame=now;this.frames.baselines++;return}
  const elapsed=now-this.lastFrame;this.lastFrame=now;
  if(elapsed<=0){this.frames.invalid++;this.lastFrame=null;return}
  this.frames.add(elapsed);
 }
 start(){
  if(!this.enabled)return;
  this.frames.reset();this.lastFrame=null;this.startedAt=this.clock.now();this.stoppedAt=null;this.running=true;this.render(true);
 }
 stop(){
  if(!this.enabled)return;
  this.running=false;this.stoppedAt=this.clock.now();this.lastFrame=null;this.render(true);
 }
 snapshot(){
  if(!this.enabled)return null;
  const now=this.clock.now(),navigation=this.clock.getEntriesByType('navigation')[0];
  return {
   schema:'manor-performance-v1',capturedAtMs:round(now),
   entryMode:this.app.progressiveEntry?'regional':'full-reference',
   assetCacheMode:this.app.qs?.has('freshAssets')?'runtime-fetch-reload':'normal',
   environment:{visibility:document.visibilityState,focused:document.hasFocus?.()??null,width:globalThis.innerWidth,height:globalThis.innerHeight,dpr:globalThis.devicePixelRatio,renderScale:this.app.settings?.renderScale},
   preparation:this.app.entryPreparation?.diagnostics()||null,
   loadingGame:this.loading?.miniGame?.diagnostics?.()||null,
   terrainGeneration:this.app.terrainData?.generationDiagnostics||null,
   milestones:{navigationStartMs:round(this.navigationStart),sceneReadyMs:this.sceneReadyAt===null?null:round(this.sceneReadyAt-this.navigationStart),loaderReleasedMs:this.readyAt===null?null:round(this.readyAt-this.navigationStart),firstPlayableMs:this.firstPlayableAt===null?null:round(this.firstPlayableAt-this.navigationStart)},
   navigation:navigation?{transferSize:finite(navigation.transferSize)?navigation.transferSize:null,encodedBodySize:finite(navigation.encodedBodySize)?navigation.encodedBodySize:null}:null,
   resources:{...this.readResources(),mode:this.resourceMode,bufferFullEvents:this.bufferFullEvents,checkpoints:this.resourceCheckpoints},
   loader:loaderIntervals(this.loading,this.readyAt??now),
   frames:{running:this.running,startedAtMs:round(this.startedAt),stoppedAtMs:round(this.stoppedAt),eligibleNow:this.eligible(true),...this.frames.summary()},
   definitions:{
    milestones:'Durations from navigation start. sceneReady is automatic strict GPU preparation completion, before any loading-game wait or fade. loaderReleased includes the loading-game user wait and exit fade. firstPlayable is the first foreground play frame after loader release and also includes invitation/CG/user waiting.',
    resources:'Resource entries only; document navigation is separate. transferSize includes response headers, encodedBodySize includes cached response bodies. Network: transferSize > 0. Cache: transferSize = 0 and encodedBodySize > 0. Other entries: unknown, including timing restrictions and zero-byte bodies. Browser timing buffers may omit earlier entries; counters are not packet capture.',
    loader:'Intervals between recorded stage changes; parallel work may overlap. Completion markers are listed separately.',
    frames:'CPU-side frame callback intervals, not GPU execution time or display presentation. Only foreground ready/play frames; pause, CG, orientation suspension, precompile and each resumed first frame excluded. Percentiles use nearest rank over the retained window. Counts and sampledDurationMs cover the whole current segment.',
   },
  };
 }
 render(force=false){
  if(!this.enabled)return;
  this.summary.textContent=`性能诊断 · ${this.running?'采样中':'已停止'} · ${this.frames.samples} 个间隔`;
  if(!force&&!this.details.open)return;
  const report=this.snapshot(),m=report.milestones,r=report.resources,f=report.frames;
  const time=value=>value===null?'待记录':`${(value/1000).toFixed(2)} s`,ms=value=>value===null?'—':`${value.toFixed(1)} ms`;
  this.readout.textContent=`小岛就绪 ${time(m.sceneReadyMs)}\n加载页退出 ${time(m.loaderReleasedMs)}\n首次可操作 ${time(m.firstPlayableMs)}\n资源传输 ${(r.transferSize/1000000).toFixed(2)} MB · 编码体积 ${(r.encodedBodySize/1000000).toFixed(2)} MB\n网络 ${r.network} · 缓存 ${r.cache} · 未知 ${r.unknown}\np50 ${ms(f.p50Ms)} · p95 ${ms(f.p95Ms)} · p99 ${ms(f.p99Ms)}\n>50 ms ${f.over50ms} 次 · 有效采样 ${time(f.sampledDurationMs)}\n${f.samples} 个间隔 · 分位数保留 ${f.retainedSamples} 个`;
  this.stopButton.disabled=!this.running;
  if(!this.json.hidden)this.json.textContent=JSON.stringify(report,null,2);
 }
 dispose(){
  if(!this.enabled)return;
  clearInterval(this.timer);this.observer?.disconnect();this.clock.removeEventListener?.('resourcetimingbufferfull',this.onBufferFull);document.removeEventListener('visibilitychange',this.onVisibility);this.root.remove();this.enabled=false;
 }
}
