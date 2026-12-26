const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const clamp=value=>Math.max(0,Math.min(1,value));
export const LETTER_OPEN_SECONDS=1.1;
export const LETTER_CLOSE_SECONDS=.42;
const moon='<svg viewBox="0 0 60 60" fill="none" aria-hidden="true"><circle cx="30" cy="30" r="24"/><circle cx="30" cy="30" r="20"/><path d="M32 15a16 16 0 1 0 13 26A18 18 0 0 1 32 15Z"/><path d="m40 17 1.6 4.4L46 23l-4.4 1.6L40 29l-1.6-4.4L34 23l4.4-1.6Z"/></svg>';

/** Only actual correspondence gets an envelope; epilogue pages stay freely pageable. */
export function letterRitualIdentity(html,owner,view){
 if(!String(html).includes('letter-sheet'))return null;
 if(owner==='letter')return'birthday';
 return owner==='memories'&&['messages','future','voucher'].includes(view)?view:null;
}

export class LetterRitual{
 constructor(game,{now=()=>performance.now(),reduced=()=>globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches===true}={}){
  this.game=game;this.now=now;this.reduced=reduced;this.state='idle';this.current=null;this.voices=new Set();this.resetClock();
 }
 get active(){return this.state!=='idle'}
 resetClock(){this.clock=this.now()}
 suspend(){this.stopSound();this.resetClock()}
 /** render must be the raw panel renderer, not Game.panel (which calls present). */
 present(html,owner,render){
  this.cancel();
  const id=letterRitualIdentity(html,owner,this.game.memorial?.view);if(!id)return false;
  this.current={html,owner,render,id};
  if(this.game.story.letterRitualRead?.[id])this.read();
  else this.seal();
  return true;
 }
 seal(){
  if(!this.current)return;
  const g=this.game,c=this.current;if(g.voice?.current?.moment==='letter')g.voice.stop();
  const recipient=escape(g.config?.recipient||'XXX'),sender=escape(g.config?.sender||'关山月');
  const close=c.owner==='letter'?'close':'memory-back';
  c.render(`<div class="letter-toolbar"><span>拾光岛 <i>·</i> 私人藏信</span><button class="letter-dismiss" data-action="${close}" aria-label="收好这封信"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button></div><div class="letter-ritual-scene"><p class="letter-ritual-overline">一封来自月亮的信</p><div class="letter-envelope" aria-label="写给${recipient}的信封"><div class="letter-envelope-back"></div><div class="letter-envelope-paper" aria-hidden="true"><span>${recipient}，生日快乐</span><i></i><i></i><i></i><small>——${sender}</small></div><div class="letter-envelope-front"><span class="letter-envelope-rule"></span><h2>${recipient}<span>亲启</span></h2><p>${sender}<span>缄</span></p></div><div class="letter-envelope-flap" aria-hidden="true"></div><button class="letter-wax-seal" data-action="letter-ritual-open" aria-label="拆开这封信">${moon}<span>拆开这封信</span></button></div><p class="letter-ritual-hint" role="status">轻触月亮封印，展开信笺</p><button class="letter-ritual-skip" data-action="letter-ritual-skip">直接读信 <span aria-hidden="true">↗</span></button></div>`);
  const p=g.root.querySelector('#panel');p.classList.add('letter-stationery-panel','letter-ritual-panel');p.setAttribute('aria-label','一封来自月亮的信');
  this.state='sealed';this.elapsed=0;this.resetClock();this.paint();
  p.querySelector('[data-action="letter-ritual-open"]')?.focus({preventScroll:true});
 }
 read(mark=true){
  const c=this.current;if(!c)return;
  const wantsEpilogue=c.id==='birthday'&&this.game.story.afterPartyEntered&&String(this.game.config?.epilogueLetter||'').trim()&&!String(this.game.config.epilogueLetter).startsWith('【待作者填写');
  const needsRecord=!this.game.story.letterRitualRead?.[c.id]||(c.id==='birthday'&&!this.game.story.letterRead)||(wantsEpilogue&&!this.game.story.epilogueLetterRead);
  if(mark&&needsRecord){
   const g=this.game,prior=g.story.letterRitualRead,letterRead=g.story.letterRead,epilogueRead=g.story.epilogueLetterRead;
   g.story.letterRitualRead={...prior,[c.id]:true};
   if(c.id==='birthday'){
    g.story.letterRead=true;
    if(wantsEpilogue)g.story.epilogueLetterRead=true;
   }
   if(g.save()===false){
    // Keep the letter readable, but don't pretend its first-open record was saved.
    if(prior===undefined)delete g.story.letterRitualRead;else g.story.letterRitualRead=prior;
    if(letterRead===undefined)delete g.story.letterRead;else g.story.letterRead=letterRead;
    if(epilogueRead===undefined)delete g.story.epilogueLetterRead;else g.story.epilogueLetterRead=epilogueRead;
   }
  }
  this.state='reading';this.elapsed=0;this.resetClock();
  const html=c.html.replace('<button class="letter-dismiss"','<button class="letter-ritual-replay" data-action="letter-ritual-replay" title="再看一次拆信">再拆一次</button><button class="letter-dismiss"');
  c.render(html);const p=this.game.root.querySelector('#panel');p.classList.remove('letter-ritual-panel','letter-ritual-opening','letter-ritual-closing');p.classList.add('letter-stationery-panel');
  p.querySelector('.letter-scroll')?.focus({preventScroll:true});
 }
 action(action){
  if(!String(action).startsWith('letter-ritual-'))return false;
  if(!this.current||this.game.owner!==this.current.owner||this.game.orientationSuspended||globalThis.document?.hidden)return true;
  if(action==='letter-ritual-open'&&this.state==='sealed'){
   this.playPaper();if(this.reduced()){this.read();return true}
   this.state='opening';this.elapsed=0;this.resetClock();
   const p=this.game.root.querySelector('#panel');p.classList.add('letter-ritual-opening');
   const seal=p.querySelector('[data-action="letter-ritual-open"]');if(seal)seal.disabled=true;
   const status=p.querySelector('.letter-ritual-hint');if(status)status.textContent='信笺慢慢展开了';
  }else if(action==='letter-ritual-skip'&&['sealed','opening'].includes(this.state))this.read();
  else if(action==='letter-ritual-replay'&&this.state==='reading')this.seal();
  return true;
 }
 /** Defers only reading -> close; returns true when it owns the callback. */
 close(callback){
  if(!this.active)return false;
  if(this.state==='closing')return true;
  if(this.state!=='reading'||this.reduced()){
   this.cancel();callback();return true;
  }
  this.playPaper(true);this.state='closing';this.elapsed=0;this.onClosed=callback;this.resetClock();
  const p=this.game.root.querySelector('#panel');p.classList.add('letter-ritual-closing');
  for(const button of p.querySelectorAll('button'))button.disabled=true;
  this.paint();return true;
 }
 update(dt,paused=false){
  const now=this.now(),seconds=Math.max(0,(now-this.clock)/1000);this.clock=now;
  if(!this.current)return;
  const g=this.game;
  if(paused||g.owner==='pause'||g.orientationSuspended||globalThis.document?.hidden){this.stopSound();return}
  // A different owner must never receive a late reveal/close from this letter.
  if(g.owner!==this.current.owner){this.cancel();return}
  if(this.state==='opening'){
   this.elapsed+=seconds;this.paint();if(this.elapsed>=LETTER_OPEN_SECONDS)this.read();
  }else if(this.state==='closing'){
   this.elapsed+=seconds;this.paint();
   if(this.elapsed>=LETTER_CLOSE_SECONDS){const callback=this.onClosed;this.cancel();callback?.()}
  }
 }
 paint(){
  const p=this.game.root.querySelector('#panel');if(!p)return;
  const t=this.state==='opening'?clamp(this.elapsed/LETTER_OPEN_SECONDS):0;
  p.style.setProperty('--letter-seal',String(clamp(t/.23)));
  p.style.setProperty('--letter-flap',String(clamp((t-.13)/.42)));
  p.style.setProperty('--letter-emerge',String(clamp((t-.43)/.57)));
  p.style.setProperty('--letter-fold',String(this.state==='closing'?clamp(this.elapsed/LETTER_CLOSE_SECONDS):0));
 }
 cancel(){
  this.stopSound();this.current=null;this.state='idle';this.onClosed=null;this.elapsed=0;this.resetClock();
  const p=this.game.root.querySelector('#panel');
  p?.classList.remove('letter-ritual-panel','letter-ritual-opening','letter-ritual-closing');
  if(p)for(const name of['--letter-seal','--letter-flap','--letter-emerge','--letter-fold'])p.style.removeProperty(name);
 }
 playPaper(closing=false){
  const g=this.game,a=g.app?.audio,ctx=a?.ctx,m=g.music,volume=Number(m?.volume);
  if(!this.current||g.owner!==this.current.owner||!ctx||ctx.state!=='running'||a.muted||m?.muted||m?.paused||m?.gamePaused||!Number.isFinite(volume)||volume<=0||g.orientationSuspended||globalThis.document?.hidden)return false;
  this.stopSound();const voice={source:null,filter:null,gain:null};this.voices.add(voice);
  try{
   const duration=closing?.28:.4,buffer=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*duration),ctx.sampleRate),samples=buffer.getChannelData(0);
   let seed=71023;for(let i=0;i<samples.length;i++){seed=(1664525*seed+1013904223)>>>0;samples[i]=(seed/2147483648-1)*(.68+.32*Math.sin(i/ctx.sampleRate*90))}
   voice.source=ctx.createBufferSource();voice.source.buffer=buffer;
   voice.filter=ctx.createBiquadFilter();voice.filter.type='bandpass';voice.filter.frequency.value=closing?950:1350;voice.filter.Q.value=.65;
   voice.gain=ctx.createGain();const at=ctx.currentTime+.004,level=.022*Math.min(1,volume);
   voice.gain.gain.setValueAtTime(0,at);voice.gain.gain.linearRampToValueAtTime(level,at+.045);voice.gain.gain.linearRampToValueAtTime(level*.3,at+duration*.65);voice.gain.gain.linearRampToValueAtTime(0,at+duration);
   voice.source.connect(voice.filter);voice.filter.connect(voice.gain);voice.gain.connect(a.limiter||ctx.destination);
   voice.source.onended=()=>this.release(voice);voice.source.start(at);voice.source.stop(at+duration+.01);return true;
  }catch{this.release(voice,true);return false}
 }
 release(voice,stop=false){
  if(voice.source){voice.source.onended=null;if(stop)try{voice.source.stop()}catch{}}
  for(const node of[voice.source,voice.filter,voice.gain])try{node?.disconnect()}catch{}
  this.voices.delete(voice);
 }
 stopSound(){for(const voice of[...this.voices])this.release(voice,true)}
}
