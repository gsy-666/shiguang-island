import {invitationCopy} from './InvitationCopy.js';
import {restartJourney} from './JourneyRestart.js';
import './journey-controls.css';

// Re-reading is a presentation over the existing start/pause state. It never
// enters the game, moves the player, or edits the invitation's first-visit facts.
export class JourneyControls {
 constructor(game){
  this.game=game;this.mode=null;this.trigger=null;this.filmPending=false;
  const hasFilms=game.cinematic?.mediaAvailable!==false;
  const makeActions=(prefix)=>{
   const group=document.createElement('div');group.className='journey-return-actions';
   group.innerHTML=`<button type="button" id="${prefix}-opening"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M3 5h18v14H3zM3 5l9 7 9-7M3 19l6-6m12 6-6-6"/></svg><span>重看开篇<small>${hasFilms?'重新拆信与看短片':'重新拆信'} · 保留进度</small></span></button><button type="button" id="${prefix}-restart" class="journey-restart-link">重新开始旅程</button>`;
   group.querySelector(`#${prefix}-opening`).onclick=e=>this.open('opening',e.currentTarget);
   group.querySelector(`#${prefix}-restart`).onclick=e=>this.open('restart',e.currentTarget);
   return group;
  };
  this.startActions=makeActions('welcome');
  this.startActions.hidden=!game.welcome?.returning&&!Object.keys(game.saved.raw||{}).length;
  const start=game.root.querySelector('#start'),letter=start.querySelector('.arrival-letter')||start;
  letter.append(this.startActions);
  this.pauseActions=makeActions('pause');
  const paused=game.root.querySelector('#paused');(paused.querySelector('.cg-replays')||paused.querySelector('.filing-note'))?.before(this.pauseActions);
  if(!this.pauseActions.parentNode)paused.append(this.pauseActions);
  const dialog=document.createElement('dialog');dialog.id='journey-return-dialog';dialog.setAttribute('aria-labelledby','journey-return-title');
  dialog.innerHTML='<div class="journey-return-sheet"></div>';document.body.append(dialog);this.dialog=dialog;this.sheet=dialog.firstElementChild;
  dialog.addEventListener('cancel',e=>{e.preventDefault();this.close()});
  dialog.addEventListener('click',e=>{const action=e.target.closest('button[data-journey-action]')?.dataset.journeyAction;if(action==='close')this.close();else if(action==='unseal')this.unseal();else if(action==='film')this.playFilm();else if(action==='restart')this.confirmRestart()});
  this.keydown=e=>{if(!dialog.open)return;this.game.resetInput();e.stopImmediatePropagation();if(['Escape','KeyP'].includes(e.code)){e.preventDefault();if(e.code==='Escape')this.close()}};
  window.addEventListener('keydown',this.keydown,true);
 }
 allowed(){const g=this.game;return g.ready===true&&!g.restartRequested&&!g.cinematic?.active&&!g.orientationSuspended&&!document.hidden&&['start','pause'].includes(g.owner)}
 open(mode,trigger){
  if(!this.allowed()||this.dialog.open)return false;
  this.mode=mode;this.trigger=trigger;this.game.resetInput();
  if(mode==='opening')this.drawOpening();else this.drawRestart();
  this.dialog.showModal();this.dialog.scrollTop=0;
  this.sheet.querySelector('[data-journey-action="unseal"],[data-journey-action="close"]')?.focus({preventScroll:true});
  return true;
 }
 drawOpening(){
  const copy=invitationCopy(this.game.config,{}, {dedicated:true,entered:false});
  this.dialog.classList.remove('journey-confirm-restart');
  this.sheet.innerHTML=`<div class="journey-replay-envelope"><div class="journey-envelope-art" aria-hidden="true"></div><small>一封只给你的邀请</small><h2 id="journey-return-title"></h2><p>给小太阳</p><button type="button" data-journey-action="unseal">拆开这封信 <span aria-hidden="true">↗</span></button></div><article class="journey-replay-letter" hidden><small>一封写给小太阳的邀请</small><h2 tabindex="-1"></h2><p class="journey-replay-dedication"></p><p class="journey-replay-body"></p><p class="journey-replay-signature"></p><div class="journey-replay-chapters"></div><button type="button" data-journey-action="film">播放开场短片 <span aria-hidden="true">▷</span></button></article><p class="journey-replay-note">重看结束后回到这里，旅程进度会保留。</p><p class="journey-return-status" role="status" aria-live="polite"></p><button type="button" data-journey-action="close" class="journey-return-back">收好，返回</button>`;
  const art=this.game.welcome?.envelope?.querySelector('svg');
  if(art)this.sheet.querySelector('.journey-envelope-art').append(art.cloneNode(true));
  else this.sheet.querySelector('.journey-envelope-art').innerHTML='<svg viewBox="0 0 420 240" fill="none"><rect x="18" y="20" width="384" height="200" rx="3"/><path d="m19 22 191 132L401 22m-382 196 128-94m254 94-128-94"/><circle cx="210" cy="153" r="25"/><circle cx="210" cy="153" r="10"/></svg>';
  this.sheet.querySelector('#journey-return-title').textContent=copy.addressee;
  this.sheet.querySelector('.journey-replay-letter h2').textContent=copy.heading;
  this.sheet.querySelector('.journey-replay-dedication').textContent=copy.dedication;
  this.sheet.querySelector('.journey-replay-body').textContent=copy.body;
  this.sheet.querySelector('.journey-replay-signature').textContent=copy.signature;
  for(const [i,label] of copy.chapters.entries()){const span=document.createElement('span');span.textContent=String(i+1).padStart(2,'0')+' / '+label;this.sheet.querySelector('.journey-replay-chapters').append(span)}
  const filmButton=this.sheet.querySelector('[data-journey-action="film"]');
  if(filmButton)filmButton.hidden=this.game.cinematic?.mediaAvailable===false;
  this.dialog.setAttribute('aria-labelledby','journey-return-title');
 }
 unseal(){
  if(this.mode!=='opening'||!this.allowed())return;
  this.sheet.querySelector('.journey-replay-envelope').hidden=true;
  const letter=this.sheet.querySelector('.journey-replay-letter'),title=letter.querySelector('h2');letter.hidden=false;title.id='journey-letter-title';
  this.dialog.setAttribute('aria-labelledby',title.id);this.dialog.scrollTop=0;title.focus({preventScroll:true});
 }
 playFilm(){
  if(this.mode!=='opening'||!this.allowed()||this.sheet.querySelector('.journey-replay-letter').hidden)return;
  this.dialog.close();this.filmPending=true;
  const done=()=>{this.filmPending=false;this.mode=null;this.game.resetInput();this.focusReturn()};
  const played=this.game.cinematic.play('invitation',{presentationOnly:true,onReturn:done});
  if(!played){this.filmPending=false;this.dialog.showModal();this.sheet.querySelector('.journey-return-status').textContent='现在暂时不能播放，可以稍后再试。'}
 }
 drawRestart(){
  const hasFilms=this.game.cinematic?.mediaAvailable!==false;
  this.dialog.classList.add('journey-confirm-restart');this.dialog.setAttribute('aria-labelledby','journey-return-title');
  this.sheet.innerHTML=`<small>从最初的海风，再走一次</small><h2 id="journey-return-title">重新开始这段旅程？</h2><p>会重置这台浏览器里当前旅程的进度、愿望和设置，从开篇重新开始。${hasFilms?'章节短片也会重新自动播放。':''}</p><p>已保存到相册的照片、已下载的图片不会删除，其他旅程的存档不受影响。重开前会保留一份当前存档备份。</p><p class="journey-replay-note">只想再看信${hasFilms?'和开场短片':''}，可以返回后选择“重看开篇”。</p><p class="journey-return-status" role="status" aria-live="polite"></p><div class="journey-reset-actions"><button type="button" data-journey-action="close">保留进度，返回</button><button type="button" data-journey-action="restart" class="journey-reset-confirm">确认重新开始</button></div>`;
 }
 confirmRestart(){
  const g=this.game;if(this.mode!=='restart'||(!g.restartRequested&&!this.allowed()))return;
  const confirm=this.sheet.querySelector('[data-journey-action="restart"]'),cancel=this.sheet.querySelector('[data-journey-action="close"]'),status=this.sheet.querySelector('.journey-return-status');
  if(confirm.disabled)return;confirm.disabled=true;
  try{
   if(!g.restartRequested){
    if(!g.save())throw new Error('Current progress could not be saved');
    restartJourney(g.invitationSession,localStorage);g.restartRequested=true;g.resetInput();
   }
   cancel.disabled=true;status.textContent='已备份原旅程，正在重新打开小岛…';location.reload();
  }catch{
   if(g.restartRequested){confirm.textContent='重新载入小岛';status.textContent='旅程已重置，请点击重新载入小岛。'}
   else status.textContent='暂时无法安全备份或重置，当前旅程没有删除。可以返回继续游玩。';
   confirm.disabled=false;
  }
 }
 focusReturn(){if(!document.hidden&&!this.game.orientationSuspended&&this.trigger?.isConnected)this.trigger.focus({preventScroll:true})}
 close(){if(this.game.restartRequested||this.filmPending)return;this.dialog.close();this.mode=null;this.game.resetInput();this.focusReturn()}
 dispose(){if(this.filmPending)this.game.cinematic.finish('dispose');this.dialog.remove();this.startActions.remove();this.pauseActions.remove();window.removeEventListener('keydown',this.keydown,true)}
}
