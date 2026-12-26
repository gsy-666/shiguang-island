import {NIGHT_HOUR,formatHour,forwardHours,isStarHour,timeName} from './IslandTime.js';
import './time-control.css';

const dial=()=>`<svg viewBox="0 0 280 280" aria-hidden="true"><circle class="time-orbit" cx="140" cy="140" r="124"/><circle class="time-inner-orbit" cx="140" cy="140" r="110"/>${Array.from({length:24},(_,i)=>`<path class="time-tick" transform="rotate(${i*15} 140 140)" d="M140 20v${i%6===0?12:5}"/>`).join('')}<path class="time-sun-path" d="M239 140a99 99 0 0 1-198 0"/><path class="time-moon-path" d="M41 140a99 99 0 0 1 198 0"/><text x="140" y="10">00</text><text x="273" y="144">06</text><text x="140" y="279">12</text><text x="7" y="144">18</text><g id="time-hand"><path d="M140 50v-19"/><circle cx="140" cy="39" r="5"/></g><path class="time-moon" d="M145 71a12 12 0 1 0 8 20 12 12 0 0 1-8-20Z"/><text class="time-dial-value" x="140" y="148" id="time-dial-value"></text><text class="time-dial-name" x="140" y="173" id="time-dial-name"></text><path class="time-wave" d="M110 199q10-7 20 0t20 0 20 0"/></svg>`;
export class TimeControl{
 constructor(game){
  this.game=game;this.pending=null;this.source='menu';
  const button=document.createElement('button');button.id='island-time';button.textContent='调整时间';button.title='调整时间 · T';button.onclick=()=>this.open();game.root.querySelector('#pause').before(button);this.button=button;
  this.keydown=e=>{if(e.code!=='KeyT'||e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.target.closest?.('input,textarea,select,[contenteditable=true]'))return;if(game.orientationSuspended||game.cinematic?.active)return;if(game.owner==='time'){e.preventDefault();game.closePanel()}else if(game.owner==='play'&&!game.night.fireworksActive&&!game.night.transition){e.preventDefault();this.open()}};
  // The prototype's capture guard delegates T here before blocking engine debug time.
 }
 open(source='menu',selected=NIGHT_HOUR){
  const g=this.game;if(!(source==='constellation'?['play','sky','memories','epilogue']:['play','sky','night']).includes(g.owner)||g.orientationSuspended||g.cinematic?.active||g.cruise.transfer)return;
  if(g.cruise.whaleEncounter?.active){g.toast('掌舵、下水或返岸后，就能自由调整时间。');return}
  if(g.night.fireworksActive){g.toast('等这一场烟花落下，再调整时间。');return}
  if(g.night.transition){g.toast('天色正在变化，稍等一会儿。');return}
  this.source=source;this.selected=selected;this.from=g.app.settings.timeOfDay;this.pending=null;
  g.panel(`<div class="time-heading"><small>拾光岛 / 把时间留给风景</small><h2>${source==='constellation'?'等小太阳的星光':source==='sky'?'等一片星空':'让时光慢慢走'}</h2><p>${source==='constellation'?'小太阳星座要等夜色。选「星夜」，等星星亮起后就能亲手连接。':source==='sky'?'现在天空还亮。选好星夜，留在这里等灯光与星星亮起。':'挑一个喜欢的时刻，看看同一座小岛的另一面。'}</p></div><div class="time-layout"><div class="time-clock">${dial()}<label for="time-hour">选择时刻 <span>拖动滑杆 · 每格 15 分钟</span></label><input id="time-hour" type="range" min="0" max="95" step="1" value="${Math.round(selected*4)}" aria-label="选择小岛时间"/></div><div class="time-selection"><div class="time-current">此刻 <strong>${formatHour(this.from)}</strong><span>→</span>想停在 <strong id="time-target"></strong></div><div class="time-presets" aria-label="推荐时刻"><button data-time-preset="16.25"><span>☀</span>午后<small>16:15</small></button><button data-time-preset="18.25"><span>◒</span>黄昏<small>18:15</small></button><button data-time-preset="21.25"><span>☾</span>星夜<small>21:15 · 适合观星</small></button></div><p id="time-guidance"></p><p class="time-progress" role="status" aria-live="polite" id="time-progress"></p><button id="time-confirm" data-action="time-wait"></button><button id="time-cancel" data-action="close">再散步一会儿 <kbd>Esc</kbd></button><small class="time-footnote">调整天色不会重置生日进度。<br>等待时按 P 暂停，Esc 取消。</small></div></div>`,'time');
  const panel=g.root.querySelector('#panel');panel.classList.add('time-control-panel');
  panel.querySelector('#time-hour').oninput=e=>{this.selected=Number(e.target.value)/4;this.paint()};
  for(const preset of panel.querySelectorAll('[data-time-preset]'))preset.onclick=()=>{if(this.pending)return;this.selected=Number(preset.dataset.timePreset);panel.querySelector('#time-hour').value=Math.round(this.selected*4);this.paint()};
  this.paint();panel.querySelector('#time-confirm').focus({preventScroll:true});
 }
 paint(){
  const g=this.game,p=g.root.querySelector('#panel');if(g.owner!=='time')return;
  const waiting=!!this.pending,hour=waiting?g.app.settings.timeOfDay:this.selected,night=isStarHour(this.selected);
  p.querySelector('#time-hand').setAttribute('transform',`rotate(${hour*15} 140 140)`);
  p.querySelector('#time-dial-value').textContent=formatHour(hour);p.querySelector('#time-dial-name').textContent=waiting?'时光流转中':timeName(hour);
  p.querySelector('#time-target').textContent=formatHour(this.selected);
  p.querySelector('#time-hour').disabled=waiting;p.querySelector('#time-hour').setAttribute('aria-valuetext',formatHour(this.selected)+'，'+timeName(this.selected));
  for(const b of p.querySelectorAll('[data-time-preset]')){b.disabled=waiting;b.setAttribute('aria-pressed',String(Number(b.dataset.timePreset)===this.selected))}
  p.querySelector('#time-guidance').textContent=night?(g.birthdayCompleted?'星夜适合观星和烟花。别墅、步道和小艇的灯会随天色亮起。':'可以先欣赏夜色。生日烟花会在餐桌许愿后开启。'):this.source==='sky'?'这个时刻还看不到星空；选「星夜 21:15」就能在这里继续观星。':this.selected>=17.5&&this.selected<19.5?'落日前后，海面会染上暖色。想看星空，可以选 19:30 之后。':'适合沿海岸散步、看花，或在明亮的海面乘船。';
  const sameTime=forwardHours(this.from,this.selected)<1/60;const confirm=p.querySelector('#time-confirm');confirm.disabled=waiting||sameTime;confirm.textContent=waiting?'正在等待…':sameTime?'已经是这个时刻':`等到 ${formatHour(this.selected)} · ${timeName(this.selected)}`;
  const remaining=forwardHours(this.from,this.selected),hours=Math.floor(remaining),minutes=Math.round((remaining-hours)*60);
  const progress=p.querySelector('#time-progress'),message=waiting?'海风还在，天色正慢慢改变。':sameTime?'此刻正好，不必等待。':`岛上时间向前 ${hours} 小时 ${minutes} 分钟 · 约 5 秒`;if(progress.textContent!==message)progress.textContent=message;
  p.querySelector('#time-cancel').innerHTML=waiting?'取消等待 <kbd>Esc</kbd>':'再散步一会儿 <kbd>Esc</kbd>';
  p.classList.toggle('time-waiting',waiting);
 }
 confirm(){
  const g=this.game;if(g.owner!=='time'||this.pending||forwardHours(this.from,this.selected)<1/60)return;
  if(!g.night.setTime(this.selected,{duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:5}))return;
  this.pending={from:this.from,to:this.selected,source:this.source};g.resetInput();this.paint();g.root.querySelector('#time-cancel').focus({preventScroll:true});
 }
 cancelWait(){if(!this.pending)return;const from=this.pending.from;this.pending=null;this.game.night.cancelTime();this.game.night.setTime(from,{immediate:true});}
 update(){
  const g=this.game;this.button.disabled=!!g.cruise.whaleEncounter?.active||g.owner!=='play'||g.orientationSuspended||!!g.cinematic?.active||g.night.fireworksActive||!!g.night.transition;
  const title=`调整时间 · T · 当前 ${formatHour(g.app.settings.timeOfDay)}`;if(this.button.title!==title)this.button.title=title;
  if(g.owner!=='time'||g.orientationSuspended||document.hidden)return;
  if(this.pending&&!g.night.transition){
   const request=this.pending;this.pending=null;
   if(g.birthdayCompleted&&g.night.isNight&&!g.story.birthdayNight){g.story.birthdayNight=true;g.events.push({type:'birthday-night-begin',source:'time-picker',t:performance.now()})}
   g.cruise.whaleEncounter?.releaseTime({restore:false});
   const saved=g.save();g.closePanel();
   if(request.source==='constellation'&&g.night.isNight){g.constellation.open()}
   else if(request.source==='sky'&&g.night.isNight){
    // A first birthday-night wait hands off through its film, then resumes
    // this requested interaction after finish, skip or playback failure.
    if(!(g.birthdayCompleted&&g.cinematic?.play('night',{after:'sky'})))g.openSky();
   }
   else if(saved)g.toast(g.night.isNight?'已是 '+formatHour(request.to)+'。到海景露台按 E，就能观星。':'已是 '+formatHour(request.to)+'，继续沿海风散步吧。');
   return;
  }
  if(this.pending){const p=g.root.querySelector('#panel'),hour=g.app.settings.timeOfDay;p.querySelector('#time-hand').setAttribute('transform',`rotate(${hour*15} 140 140)`);const value=p.querySelector('#time-dial-value'),text=formatHour(hour);if(value.textContent!==text)value.textContent=text;}
 }
}
