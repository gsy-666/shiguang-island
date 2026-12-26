import {QUESTS} from './QuestState.js';
// Suggestions use existing facts only. Folding and declining an invitation are session UI state.
export function journeyStage({birthdayCompleted,indoor,cardClaimed,birthdayNight,fireworksCompleted,photoAvailable,giftDeclined}){
 if(!birthdayCompleted)return indoor?'candles':'arrival';
 if(birthdayNight)return fireworksCompleted?(photoAvailable?'wander':'photo'):'sky';
 return cardClaimed||giftDeclined?'night':'gift';
}
export class JourneyGuide{
 constructor(game){
  this.game=game;this.folded=false;this.quiet=false;this.giftDeclined=false;this.invited=false;this.invitation=false;
  const r=game.root;this.route=r.querySelector('#route');this.toggle=document.createElement('button');this.toggle.id='journey-toggle';this.toggle.textContent='收起提示';this.toggle.setAttribute('aria-controls','journey-detail');this.toggle.setAttribute('aria-expanded','true');this.route.append(this.toggle);
  this.stageLabel=r.querySelector('#stage');this.directionLabel=r.querySelector('#direction');
  this.detail=document.createElement('div');this.detail.id='journey-detail';this.route.insertBefore(this.detail,this.toggle);this.detail.append(this.stageLabel,this.directionLabel,r.querySelector('#floor'));
  this.toggle.onclick=()=>{if(this.quiet){this.setQuiet(false,true);return}this.setFolded(!this.folded)};
  this.quietToggle=document.createElement('button');this.quietToggle.id='quiet-walk';this.quietToggle.textContent='安静散步';this.quietToggle.setAttribute('aria-pressed','false');this.quietToggle.disabled=true;this.quietToggle.onclick=()=>this.setQuiet(!this.quiet);r.querySelector('.header-actions').prepend(this.quietToggle);
  this.invite=document.createElement('aside');this.invite.id='journey-invitation';this.invite.hidden=true;this.invite.setAttribute('aria-label','生日礼物邀请');this.invite.innerHTML='<p>这一刻收好了。餐桌旁，还有一份礼物。</p><div><button id="journey-open-gift">拆开礼物</button><button id="journey-wander">继续散步</button></div>';r.append(this.invite);
  this.invite.querySelector('#journey-open-gift').onclick=()=>{if(game.owner!=='play'||game.orientationSuspended)return;this.dismiss();game.memorial.openCard()};
  this.invite.querySelector('#journey-wander').onclick=()=>{if(game.owner!=='play'||game.orientationSuspended)return;this.giftDeclined=true;this.dismiss();if(game.story.birthdayNight){game.walkbook.open();game.walkbook.action('walk-choose','sky')}game.app.engine.domElement.focus({preventScroll:true})};
 }
 setFolded(folded){this.folded=folded;this.toggle.textContent=folded?'散步提示':'收起提示';this.toggle.setAttribute('aria-expanded',String(!folded));this.detail.hidden=folded;this.route.classList.toggle('journey-folded',folded)}
 setQuiet(quiet,expand=false){
  if(this.game.owner!=='play'||this.game.orientationSuspended)return;
  if(quiet){this.beforeQuietFolded=this.folded;this.setFolded(true)}else this.setFolded(expand?false:!!this.beforeQuietFolded);
  this.quiet=quiet;this.game.root.classList.toggle('manor-quiet',quiet);this.quietToggle.textContent=quiet?'恢复显示':'安静散步';this.quietToggle.setAttribute('aria-pressed',String(quiet));
  this.quietToggle.title=quiet?'恢复显示 · 回到旅程指引':'安静散步 · 收起指引，留出风景';
 }
 firstBirthday(){if(this.invited)return;this.invited=true;this.invitation=true;if(this.game.story.birthdayNight){this.invite.querySelector('p').textContent='窗外已是星夜。去露台看烟花吧，餐桌旁的礼物也替你留着。';this.invite.querySelector('#journey-wander').textContent='去露台看烟花'}this.update()}
 dismiss(){this.invitation=false;this.invite.hidden=true}
 moved(){if(this.invitation)this.dismiss()}
 update(){
  const g=this.game;this.stage=journeyStage({birthdayCompleted:g.birthdayCompleted,indoor:g.manor.zone==='indoor',cardClaimed:g.memorial?.progress.cardClaimed,birthdayNight:g.story.birthdayNight,fireworksCompleted:g.story.fireworksCompleted,photoAvailable:!!(g.memorial?.record&&!g.memorial.photoEphemeral)||!!g.memorial?.album?.length,giftDeclined:this.giftDeclined});
  const disabled=g.owner!=='play'||!!g.orientationSuspended;if(this.quietToggle.disabled!==disabled)this.quietToggle.disabled=disabled;if(this.toggle.disabled!==disabled)this.toggle.disabled=disabled;
  let {title,note:where}=QUESTS[this.stage];if(this.stage==='sky'&&g.night&&!g.night.isNight){title='去海景露台，等一片星空';where='按 T 等到星夜，或在观星处按 E 直接等待。'}
  const aboard=!!g.cruise?.aboard,nearAnchor=!aboard&&!!g.cruise?.nearAnchor(),stage=aboard?'私人海上散步':nearAnchor?'私人登船接驳点':title,direction=aboard?'自由驾驶 / 潜水 · R 随时返岸':nearAnchor?'互动 · 前往出海与潜水':where;
  // The walkbook also owns these labels while exploring; compare the live DOM.
  if(this.stageLabel.textContent!==stage)this.stageLabel.textContent=stage;if(this.directionLabel.textContent!==direction)this.directionLabel.textContent=direction;
  const inviteHidden=!this.invitation||disabled||!!g.night?.fireworksActive||aboard;if(this.invite.hidden!==inviteHidden)this.invite.hidden=inviteHidden;
 }
 diagnostics(){return{stage:this.stage,folded:this.folded,quiet:this.quiet,invitationVisible:!this.invite.hidden,invited:this.invited,giftDeclined:this.giftDeclined}}
}
