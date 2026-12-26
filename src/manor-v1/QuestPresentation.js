import {CHAPTERS,CHAPTER_NUMBERS,QUESTS,immersiveReason,stageMilestone} from './QuestState.js';
import {QuestBeacon} from './QuestBeacon.js';
import {MoonlightGuide} from './MoonlightGuide.js';
import './quest.css';
import './hud-icons.css';

export class QuestPresentation{
 constructor(game){
  this.game=game;this.beacon=new QuestBeacon(game);this.clock=performance.now();this.wasActive=false;this.elapsed=0;this.peek=false;this.reason='';this.stage=null;this.notice=null;
  const r=game.root;this.label=document.createElement('small');this.label.id='quest-chapter';game.journey.detail.prepend(this.label);
  this.help=document.createElement('button');this.help.id='quest-help';this.help.textContent='看看路线 · M';this.help.onclick=()=>game.walkbook.open();
  const actions=document.createElement('div');actions.className='quest-route-actions';actions.append(this.help,game.journey.toggle);game.journey.route.append(actions);
  this.reveal=document.createElement('button');this.reveal.id='quest-reveal';this.reveal.hidden=true;this.reveal.textContent='显示指引';this.reveal.setAttribute('aria-pressed','false');this.reveal.onclick=()=>{if(game.owner!=='play')return;this.peek=!this.peek;this.update();game.app.engine.domElement.focus({preventScroll:true})};r.querySelector('.header-actions').prepend(this.reveal);
  this.noticeEl=document.createElement('div');this.noticeEl.id='quest-notice';this.noticeEl.hidden=true;this.noticeEl.setAttribute('role','status');this.noticeEl.setAttribute('aria-live','polite');this.noticeEl.innerHTML='<span aria-hidden="true">◇</span><div><small>旅程更新</small><strong></strong></div>';r.append(this.noticeEl);
  this.heading=r.querySelector('header h1');this.footer=r.querySelector('footer');this.noticeText=this.noticeEl.querySelector('strong');
  r.querySelector('header small').textContent='拾 光 岛　/　一段属于你的旅程';
  game.walkbook.button.textContent='旅程手记';game.walkbook.button.title='旅程手记 · M';
  r.querySelector('#memories').title='珍藏 · 回看祝福、收藏卡和照片';r.querySelector('#pause').title='暂停 · Esc';game.journey.quietToggle.title='安静散步 · 收起指引，留出风景';
  this.keyHandler=e=>{if(e.code!=='KeyM'||e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.target.closest?.('input,textarea,select,[contenteditable=true]'))return;if(game.orientationSuspended||game.cinematic?.active)return;if(game.owner==='atlas'){e.preventDefault();game.closePanel()}else if(game.owner==='play'&&!game.cruise.aboard){e.preventDefault();game.walkbook.open()}};
  window.addEventListener('keydown',this.keyHandler);
  this.moonlight=new MoonlightGuide(game);game.moonlight=this.moonlight;
 }
 update(){
  const g=this.game,r=g.root,now=performance.now(),active=g.owner==='play'&&!g.orientationSuspended&&!document.hidden&&!g.cinematic?.active;
  const dt=active&&this.wasActive?Math.min(.2,Math.max(0,(now-this.clock)/1000)):0;this.clock=now;this.wasActive=active;
  const stage=g.journey.stage,quest=QUESTS[stage]||QUESTS.arrival;
  if(stage!==this.stage){const notice=stageMilestone(this.stage,stage);if(notice){this.notice=notice;this.elapsed=0;if(this.noticeText.textContent!==notice)this.noticeText.textContent=notice;}this.stage=stage}
  const reason=immersiveReason(g);if(this.reason!==reason){this.peek=false;this.reason=reason}
  const revealHidden=!reason||!active;if(this.reveal.hidden!==revealHidden)this.reveal.hidden=revealHidden;const revealLabel=this.peek?'收起界面':'显示指引';if(this.reveal.textContent!==revealLabel)this.reveal.textContent=revealLabel;const pressed=String(this.peek);if(this.reveal.getAttribute('aria-pressed')!==pressed)this.reveal.setAttribute('aria-pressed',pressed);
  r.classList.toggle('quest-immersive',!!reason&&!this.peek);r.classList.toggle('quest-playing',active);r.classList.toggle('quest-overlay',g.owner!=='play');
  r.classList.toggle('quest-at-target',active&&!!g.near&&g.near.id===g.walkbook.currentKey());
  const selected=g.walkbook.selected,chapterLabel=(selected?'探索':'主线')+' · '+CHAPTER_NUMBERS[quest.chapter]+' / '+CHAPTERS[quest.chapter];if(this.label.textContent!==chapterLabel)this.label.textContent=chapterLabel;
  const heading=CHAPTERS[quest.chapter];if(this.heading.textContent!==heading)this.heading.textContent=heading;
  const helpDisabled=!active||!!g.cruise.aboard;if(this.help.disabled!==helpDisabled)this.help.disabled=helpDisabled;
  const layered=!!g.walkbook.ribbonPending||g.journey.invitation||!g.welcome.invite.hidden;
  r.classList.toggle('quest-handoff',layered);r.classList.toggle('quest-taught',g.welcome.primer.step==='done'||!g.welcome.primer.enabled);
  // Give the next scene and existing invitations priority; notices count only visible play time.
  const noticeVisible=active&&!reason&&!layered&&!g.journey.quiet&&!!this.notice;
  if(noticeVisible)this.elapsed+=dt;if(this.elapsed>3.6)this.notice=null;
  const noticeHidden=!noticeVisible||!this.notice;if(this.noticeEl.hidden!==noticeHidden)this.noticeEl.hidden=noticeHidden;
  const footer=g.welcome.primer.step==='done'||!g.welcome.primer.enabled?'M 手记 · T 时间 · E 互动 · Esc 暂停':'WASD 移动 · 鼠标拖动视角 · E 互动 · T 时间';if(this.footer.textContent!==footer)this.footer.textContent=footer;
  this.beacon.update();this.moonlight.update();
  if(this.moonlight.group.visible&&this.moonlight.arrived&&this.moonlight.lead&&this.beacon.target?.id===this.moonlight.key)this.beacon.group.visible=false;
 }
 diagnostics(){return{stage:this.stage,immersive:this.reason,peek:this.peek,notice:this.notice,beacon:this.beacon.diagnostics(),moonlight:this.moonlight.diagnostics()}}
 dispose(){window.removeEventListener('keydown',this.keyHandler);this.beacon.dispose();this.moonlight.dispose()}
}
