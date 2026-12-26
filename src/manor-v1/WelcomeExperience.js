import {ArrivalPrimer} from './ArrivalPrimer.js';
import {invitationCopy} from './InvitationCopy.js';
import './welcome.css';

export class WelcomeExperience {
 constructor(game){
  this.session=game.invitationSession;this.dedicated=this.session?.active===true;
  const copy=invitationCopy(game.config,game.story,{dedicated:this.dedicated,entered:this.session?.hasEntered(game.saved.raw)});
  this.game=game;this.returning=copy.returning;this.primer=new ArrivalPrimer(this.dedicated?!this.session.hasEntered(game.saved.raw):!game.saved.position&&!copy.returning);this.lastCompleted=!!game.story.fireworksCompleted;this.pending=false;this.invited=false;this.elapsed=0;this.resetClock();
  const r=game.root,start=r.querySelector('#start');start.classList.add('island-invitation');start.setAttribute('aria-labelledby','arrival-title');start.querySelector('small').textContent=copy.eyebrow;
  const title=start.querySelector('h2');title.id='arrival-title';title.textContent=copy.heading;const body=start.querySelector('p');body.textContent=copy.body;body.classList.add('arrival-body');start.querySelector('#begin').textContent=copy.begin;
  const dedication=document.createElement('p');dedication.className='arrival-dedication';dedication.textContent=copy.dedication;title.after(dedication);
  const seal=document.createElement('div');seal.className='arrival-seal';seal.setAttribute('aria-hidden','true');seal.innerHTML='<svg viewBox="0 0 80 80" stroke-linecap="round" stroke-linejoin="round"><circle cx="40" cy="34" r="13"/><path d="M40 7v7m0 40v7M13 34h7m40 0h7M21 15l5 5m28 28 5 5M59 15l-5 5M26 48l-5 5M19 68q10-7 21 0t21 0"/></svg>';start.prepend(seal);
  const chapters=document.createElement('div');chapters.className='arrival-chapters';for(const [index,label] of copy.chapters.entries()){const chapter=document.createElement('span'),number=document.createElement('b');number.textContent=String(index+1).padStart(2,'0');chapter.append(number,document.createTextNode(' '+label));chapters.append(chapter)}start.querySelector('#begin').before(chapters);
  this.voiceIntro=document.createElement('aside');this.voiceIntro.id='arrival-voice';this.voiceIntro.innerHTML=game.voice?.controls('arrival')||'';this.voiceIntro.hidden=true;game.journey.detail.append(this.voiceIntro);this.voiceIntro.onclick=e=>{const b=e.target.closest('[data-action]');if(b)game.voice?.action(b.dataset.action,b.dataset.id)};
  this.start=start;this.sealed=false;
  if(this.dedicated){
   start.classList.add('birthday-invitation');start.setAttribute('aria-modal','true');
   const signature=document.createElement('p');signature.className='arrival-signature';signature.textContent=copy.signature;body.after(signature);
   this.letter=document.createElement('div');this.letter.className='arrival-letter';
   while(start.firstChild)this.letter.append(start.firstChild);start.append(this.letter);
   this.envelope=document.createElement('div');this.envelope.className='arrival-envelope';
   this.envelope.innerHTML='<svg class="invitation-envelope-drawing" viewBox="0 0 420 240" fill="none" aria-hidden="true"><rect x="18" y="20" width="384" height="200" rx="3"/><path class="invitation-flap" d="m19 22 191 132L401 22"/><path d="m19 218 128-94m254 94-128-94"/><circle cx="210" cy="153" r="25"/><circle cx="210" cy="153" r="10"/><path d="M210 135v4m0 28v4m-18-18h4m28 0h4m-31-13 3 3m20 20 3 3m0-26-3 3m-20 20-3 3"/></svg><small>一封只给你的邀请</small><h2 id="invitation-envelope-title"></h2><p>给小太阳</p><button type="button" id="open-invitation" aria-controls="invitation-letter">拆开这封信 <span aria-hidden="true">↗</span></button>';
   this.envelope.querySelector('h2').textContent=copy.addressee;this.letter.id='invitation-letter';start.prepend(this.envelope);
   this.sealed=!this.session.hasEntered(game.saved.raw);this.letter.hidden=this.sealed;this.envelope.hidden=!this.sealed;start.classList.toggle('invitation-sealed',this.sealed);
   start.setAttribute('aria-labelledby',this.sealed?'invitation-envelope-title':'arrival-title');
   this.envelope.querySelector('button').onclick=()=>this.openInvitation();
  }
  start.addEventListener('keydown',e=>{if(e.code!=='Tab')return;e.stopPropagation();const items=[...start.querySelectorAll('button:not(:disabled),input:not(:disabled),a[href]')].filter(x=>x.getClientRects().length),first=items[0],last=items.at(-1);if(!first)return;if(e.shiftKey&&(document.activeElement===first||!items.includes(document.activeElement))){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}});
  this.tip=document.createElement('div');this.tip.id='first-walk-tip';this.tip.hidden=true;game.journey.detail.append(this.tip);this.tip.onclick=e=>{if(e.target.closest('button')){this.primer.dismiss();this.tip.hidden=true;game.app.engine.domElement.focus({preventScroll:true})}};
  this.help=document.createElement('button');this.help.id='first-walk-help';this.help.textContent='再看操作提示';this.help.onclick=()=>{if(game.owner!=='pause'||game.pauseReturnOwner!=='play')return;game.resume();this.primer=new ArrivalPrimer();game.journey.setQuiet(false,true);game.journey.setFolded(false);game.app.engine.domElement.focus({preventScroll:true})};r.querySelector('#resume').after(this.help);
  this.invite=document.createElement('aside');this.invite.id='today-invitation';this.invite.hidden=true;this.invite.setAttribute('aria-label','今天的明信片邀请');this.invite.innerHTML='<small>烟花落下以后</small><h2>把这一夜，带回去。</h2><p>还有几句话，留在热闹之后。读完，也可以把今天收进明信片。</p><div><button id="today-open">读一段生日尾声</button><button id="today-later">再看一会儿海</button></div>';r.append(this.invite);
  this.invite.querySelector('#today-open').onclick=()=>{if(game.owner!=='play')return;this.dismiss();game.epilogue.open()};this.invite.querySelector('#today-later').onclick=()=>{this.dismiss();game.app.engine.domElement.focus({preventScroll:true})};
  document.addEventListener('visibilitychange',()=>this.resetClock());
 }
 openInvitation(){
  if(!this.sealed||this.game.owner!=='start'||this.game.orientationSuspended)return;
  this.sealed=false;this.envelope.hidden=true;this.letter.hidden=false;this.start.classList.remove('invitation-sealed');this.start.classList.add('invitation-opened');this.start.setAttribute('aria-labelledby','arrival-title');this.start.scrollTop=0;
  const title=this.start.querySelector('#arrival-title');title.tabIndex=-1;title.focus({preventScroll:true});
 }
 canBegin(){return !this.sealed}
 wantsInvitationFilm(){return this.dedicated&&!this.sealed&&!this.game.cinematic?.seen.has('invitation')}
 focusEntry(){(this.sealed?this.envelope.querySelector('button'):this.start.querySelector('#begin')).focus({preventScroll:true})}
 resetClock(){this.clock=performance.now();this.wasActive=false}
 dismiss(){this.pending=false;this.invite.hidden=true}
 interacted(){this.primer.interacted=true}
 update(){
  const g=this.game,now=performance.now(),active=g.owner==='play'&&!g.orientationSuspended&&!document.hidden&&!g.cruise.aboard&&!g.night.fireworksActive;
  const dt=active&&this.wasActive?Math.min(.25,Math.max(0,(now-this.clock)/1000)):0;this.clock=now;this.wasActive=active;
  this.help.disabled=g.owner!=='pause'||g.pauseReturnOwner!=='play';
  this.voiceIntro.hidden=!active||!this.voiceIntro.innerHTML||g.journey.quiet;
  this.primer.update(g.app.player.position,g.yaw,active);const step=this.primer.step,coarse=matchMedia('(pointer:coarse)').matches;
  this.tip.hidden=!active||!this.primer.enabled||step==='done'||g.journey.quiet||!!g.walkbook.ribbonPending;
  if(this.tipKey!==step+coarse){this.tipKey=step+coarse;const copy={walk:['先走几步',coarse?'推动左侧摇杆，沿木栈道向前。':'按住 W 向前走；A、S、D 可以调整方向。'],look:['看看周围',coarse?'在右侧拖动，转头看看海。':'按住鼠标拖动，转头看看海。'],interact:['把好奇留给沿途',coarse?'靠近花圃或餐桌，轻点「互动」。':'靠近花圃或餐桌，出现提示时按 E。'],done:['','']}[step];this.tip.innerHTML=`<small>第一次来 · ${['walk','look','interact'].indexOf(step)+1}/3</small><strong>${copy[0]}</strong><p>${copy[1]}</p><button type="button">我会了，收起提示</button>`}
  if(!this.lastCompleted&&g.story.fireworksCompleted){this.pending=true;this.elapsed=0}this.lastCompleted=!!g.story.fireworksCompleted;
  const eligible=active&&!g.journey.invitation&&!g.walkbook.ribbonPending;
  if(this.pending&&g.journey.quiet)this.dismiss();
  if(this.pending&&eligible){this.elapsed+=dt;if(this.elapsed>17||this.invited&&g.actualSpeed>.05)this.dismiss();else if(this.elapsed>=5)this.invited=true}
  this.invite.hidden=!this.pending||!this.invited||!eligible;
  g.memorial.postcard.flush();
 }
 diagnostics(){return{invitation:{returning:this.returning,dedicated:this.dedicated,sealed:this.sealed},primer:{enabled:this.primer.enabled,step:this.primer.step},ending:{pending:this.pending,invited:this.invited,visible:!this.invite.hidden,elapsed:this.elapsed}}}
}
