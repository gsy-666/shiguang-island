const SCOPES=Object.freeze({arrival:'play',letter:'letter',epilogue:'epilogue'});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp=x=>Math.max(0,Math.min(1,x));

// Author-supplied recordings only. Empty slots never create media elements.
export function voiceClip(config,moment,base=globalThis.document?.baseURI||'https://example.com/'){
 if(!Object.hasOwn(SCOPES,moment))return null;
 const raw=config?.voiceMoments?.[moment];
 if(!raw||typeof raw.src!=='string'||typeof raw.text!=='string')return null;
 const src=raw.src.trim(),text=raw.text.trim();
 if(!src||!text||text.startsWith('【待作者填写'))return null;
 try{
  const url=new URL(src,base),origin=new URL(base).origin;
  if(!['http:','https:'].includes(url.protocol)||url.origin!==origin||url.username||url.password)return null;
  return{src:url.href,text};
 }catch{return null}
}

export class VoiceMoments{
 constructor(game,options={}){
  this.game=game;this.current=null;this.sequence=0;this.disposed=false;
  this.makeAudio=options.createAudio||(()=>new Audio());this.setTimer=options.setTimer||setTimeout;this.clearTimer=options.clearTimer||clearTimeout;this.timeout=options.timeout??15000;
  this.onVisibility=()=>{if(globalThis.document?.hidden)this.suspend()};
  this.onBlur=()=>this.suspend();
  globalThis.document?.addEventListener?.('visibilitychange',this.onVisibility);
  globalThis.window?.addEventListener?.('blur',this.onBlur);
 }
 clip(moment){return voiceClip(this.game.config,moment)}
 level(){const music=Number(this.game.music?.volume),master=Number(this.game.app?.audio?.volume??1);return Number.isFinite(music)&&Number.isFinite(master)?clamp(music)*clamp(master):0}
 allowed(moment){
  const g=this.game,m=g.music,a=g.app?.audio;
  return !this.disposed&&g.owner===SCOPES[moment]&&!g.orientationSuspended&&!globalThis.document?.hidden
   &&!m?.muted&&!m?.paused&&!m?.gamePaused&&!a?.muted&&(!a?.ctx||a.ctx.state==='running')&&this.level()>0;
 }
 play(moment){
  const clip=this.clip(moment);if(!clip||!this.allowed(moment))return false;
  this.stop();
  const entry={moment,clip,audio:null,status:'loading',attempt:0,lastTime:0};this.current=entry;
  try{
   const audio=this.makeAudio();entry.audio=audio;audio.preload='none';audio.loop=false;audio.volume=this.level();audio.muted=false;
   audio.onplaying=()=>{if(this.current!==entry)return;if(entry.status==='suspended'){audio.pause();return}if(!this.allowed(moment)){this.suspend();return}entry.status='playing';this.clearWatch(entry);this.game.music?.setDucked(true);this.refreshControls()};
   audio.onended=()=>{if(this.current===entry)this.stop()};
   audio.onerror=()=>this.fail(entry);
   audio.onwaiting=()=>{if(this.current===entry&&entry.status!=='suspended')this.watch(entry)};
   audio.onstalled=()=>{if(this.current===entry&&entry.status!=='suspended'&&audio.readyState<3)this.watch(entry)};
   audio.ontimeupdate=()=>{if(this.current===entry&&audio.currentTime>entry.lastTime){entry.lastTime=audio.currentTime;this.clearWatch(entry)}};
   audio.src=clip.src;
   return this.begin(entry);
  }catch{this.fail(entry);return false}
 }
 begin(entry){
  if(this.current!==entry||!this.allowed(entry.moment))return false;
  const attempt=++this.sequence;entry.attempt=attempt;entry.status='loading';entry.audio.volume=this.level();this.watch(entry);this.refreshControls();
  try{
   Promise.resolve(entry.audio.play()).then(()=>{
    if(this.current!==entry||entry.attempt!==attempt)return;
    if(!this.allowed(entry.moment))this.suspend();
   }).catch(()=>{if(this.current===entry&&entry.attempt===attempt)this.fail(entry)});
   return true;
  }catch{this.fail(entry);return false}
 }
 watch(entry){
  if(entry.timer!=null)return;
  const at=entry.audio.currentTime;
  entry.timer=this.setTimer(()=>{entry.timer=null;if(this.current!==entry||entry.status==='suspended')return;if(entry.audio.currentTime>at)return;this.fail(entry)},this.timeout);
 }
 clearWatch(entry){if(entry.timer!=null){this.clearTimer(entry.timer);entry.timer=null}}
 suspend(){
  const entry=this.current;if(!entry||entry.status==='suspended')return false;
  entry.attempt=++this.sequence;entry.status='suspended';this.clearWatch(entry);entry.audio?.pause();this.game.music?.setDucked(false);this.refreshControls();return true;
 }
 resume(moment=this.current?.moment){
  const entry=this.current;if(!entry||entry.moment!==moment||entry.status!=='suspended'||!this.allowed(moment))return false;
  return this.begin(entry);
 }
 stop(){
  const entry=this.current;if(!entry)return;
  this.current=null;entry.attempt=++this.sequence;this.clearWatch(entry);
  const audio=entry.audio;
  if(audio){audio.onplaying=audio.onended=audio.onerror=audio.onwaiting=audio.onstalled=audio.ontimeupdate=null;try{audio.pause();audio.removeAttribute('src');audio.load()}catch{}}
  this.game.music?.setDucked(false);this.refreshControls();
 }
 fail(entry){if(this.current!==entry)return;this.stop();this.game.toast?.('这段录音暂时没能播放，可以再试一次。文字仍在这里。')}
 update(){
  const entry=this.current;if(!entry)return;
  const g=this.game;
  // Rewatching the opening temporarily covers a paused page. Keep its recording
  // and playhead, but require the same explicit resume after returning.
  if(g.cinematic?.presentationReturn){this.suspend();return}
  // A pause keeps the playhead, but changing scenes releases the recording.
  if(g.owner!=='pause'&&g.owner!==SCOPES[entry.moment]){this.stop();return}
  if(!this.allowed(entry.moment)){this.suspend();return}
  entry.audio.volume=this.level(); // Does not resume an interrupted recording.
 }
 labels(moment){
  const entry=this.current?.moment===moment?this.current:null,status=entry?.status;
  return{active:!!entry,playing:status==='playing'||status==='loading',main:status==='suspended'?'继续听':status==='playing'||status==='loading'?'暂停这段话':'听关山月说',status:status==='suspended'?'已暂停，点「继续听」接着听。':status==='playing'?'正在播放关山月的录音。':status==='loading'?'正在打开这段录音…':''};
 }
 controls(moment){
  const clip=this.clip(moment);if(!clip)return '';
  const state=this.labels(moment);
  return `<div class="voice-moment" data-voice-moment="${moment}" role="group" aria-label="关山月的录音"><div class="manor-actions"><button type="button" data-action="voice-toggle" data-id="${moment}" data-voice-main aria-pressed="${state.playing}">${state.main}</button><button type="button" data-action="voice-replay" data-id="${moment}" data-voice-replay${state.active?'':' hidden'}>从头听</button><button type="button" data-action="voice-stop" data-id="${moment}" data-voice-stop${state.active?'':' hidden'}>停止朗读</button></div><p class="voice-status" data-voice-status role="status" aria-live="polite">${state.status}</p><p class="manor-letter voice-transcript">${esc(clip.text)}</p></div>`;
 }
 refreshControls(){
  for(const node of this.game.root?.querySelectorAll?.('[data-voice-moment]')||[]){
   const state=this.labels(node.dataset.voiceMoment),main=node.querySelector('[data-voice-main]');
   if(main){main.textContent=state.main;main.setAttribute('aria-pressed',String(state.playing))}
   const replay=node.querySelector('[data-voice-replay]'),stop=node.querySelector('[data-voice-stop]'),status=node.querySelector('[data-voice-status]');
   if(replay)replay.hidden=!state.active;if(stop)stop.hidden=!state.active;if(status)status.textContent=state.status;
  }
 }
 action(action,id){
  if(!['voice-toggle','voice-replay','voice-stop'].includes(action))return false;
  if(!Object.hasOwn(SCOPES,id)||this.game.owner!==SCOPES[id])return true;
  if(action==='voice-stop'){if(this.current?.moment===id)this.stop();return true}
  if(action==='voice-replay'){this.play(id);return true}
  const entry=this.current?.moment===id?this.current:null;
  if(entry&&entry.status!=='suspended')this.suspend();else if(entry)this.resume(id);else this.play(id);
  return true;
 }
 dispose(){this.stop();this.disposed=true;globalThis.document?.removeEventListener?.('visibilitychange',this.onVisibility);globalThis.window?.removeEventListener?.('blur',this.onBlur)}
}
