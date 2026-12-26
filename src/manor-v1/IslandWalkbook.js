import {islandAtlas} from './IslandAtlas.js';
import {planWalk,walkBearing,bearingText,walkMarks} from './WalkNavigation.js';
import {QUESTS,CHAPTERS,CHAPTER_NUMBERS} from './QuestState.js';
import './walkbook.css';

export const WALK_PLACES={
 arrival:{title:'花园门廊',note:'沿海岸石径，走进为你准备的家。',floor:'户外',near:'从门廊走进去，生日餐桌在一层。'},
 cake:{title:'生日餐桌',note:'点亮蜡烛，给今天留一个愿望。',floor:'一层',near:'靠近餐桌按 E；礼物也可以从「珍藏」打开。'},
 flower:{title:'花间小事',note:'挑一种颜色，让它留在岛上。',floor:'花圃',near:'靠近花种按 E，挑一包喜欢的颜色。'},
 letter:{title:'餐厅里的信',note:'有些话，想在你来到这里时说。',floor:'一层',near:'靠近餐厅的信按 E，慢慢读。'},
 music:{title:'二层八音盒',note:'为房间选一首歌，再坐下看看海。',floor:'二层',near:'靠近八音盒按 E，可以换曲和调音量。'},
 seat:{title:'看海的座位',note:'坐一会儿，也是一段完整的旅程。',floor:'二层露台',near:'靠近座位按 E，慢慢坐下。'},
 night:{title:'窗边的夜晚',note:'许愿时，窗外的黄昏会慢慢变成星夜。',floor:'一层',near:'想重看另一种天色，可以靠近窗边按 E，或按 T。'},
 sky:{title:'海景露台',note:'白天看看海，生日夜里看看星空。',floor:'泳池边',near:'靠近露台按 E；白天可直接等到夜晚，许愿后可看烟花。'},
 pier:{title:'出海与潜水',note:'岸上的灯，会等你回来。',floor:'私人步道',near:'靠近接驳点按 E，选择自由驾驶或珊瑚海潜水。'},
};
WALK_PLACES.together={title:'两个人的海',note:'两把椅子，两杯饮料。想看海的时候，可以在这里坐一会儿。',floor:'海岸步道旁',near:'靠近双人座位前按 E，一起坐一会儿。'};
const handoffs={arrival:['海风把今天留下','沿石径走进门廊，生日餐桌在一层。','arrival'],night:['把夜晚点亮','沿别墅通道去海景露台。烟花由你决定何时开始。','sky'],voyage:['岸上的灯会等你','已经在甲板上。点击掌舵后 WASD 驾驶；也可停船下水，R 随时返岸。',null]};

export class IslandWalkbook{
 constructor(game){
  this.game=game;this.selected=null;this.lastPlanAt=-Infinity;this.plan=null;this.ribbonElapsed=0;
  const r=game.root;this.button=document.createElement('button');this.button.id='walkbook';this.button.textContent='散步图';this.button.disabled=true;this.button.onclick=()=>this.open();r.querySelector('.header-actions').prepend(this.button);
  this.nav=document.createElement('div');this.nav.id='walk-navigation';this.nav.hidden=true;this.nav.innerHTML='<span class="walk-arrow" aria-hidden="true">↑</span><span class="walk-step"></span>';game.journey.detail.append(this.nav);
  this.ribbon=document.createElement('aside');this.ribbon.id='chapter-handoff';this.ribbon.hidden=true;this.ribbon.setAttribute('aria-live','polite');this.ribbon.innerHTML='<small>拾光岛 · 下一页</small><h2></h2><p></p><div><button id="handoff-map">看看散步图</button><button id="handoff-close">继续散步</button></div>';r.append(this.ribbon);
  this.ribbon.querySelector('#handoff-map').onclick=()=>{this.dismiss();this.open()};this.ribbon.querySelector('#handoff-close').onclick=()=>{this.dismiss();game.app.engine.domElement.focus({preventScroll:true})};this.resetClock();
  if(game.saved.position){const note=document.createElement('p');note.className='walk-return';note.textContent='上次的进度留在这里。继续散步，也可以从「珍藏」回看今天。';r.querySelector('#begin').before(note);r.querySelector('#begin').textContent='继续上次的散步 · 开启声音'}
 }
 resetClock(){this.clock=performance.now()}
 dismiss(){this.ribbonPending=false;this.ribbon.hidden=true}
 handoff(key){
  const copy=handoffs[key];if(!copy)return;this.ribbon.querySelector('h2').textContent=copy[0];this.ribbon.querySelector('p').textContent=copy[1];this.ribbonElapsed=0;this.ribbonPending=true;this.resetClock();
  // A chapter suggestion may replace the previous automatic destination, but
  // never overwrites a place the guest deliberately picked from the map.
  if(!this.selected&&copy[2])this.suggested=copy[2];this.lastPlanAt=-Infinity;
 }
 map(){
  const position=this.game.app.player.position,target=this.currentKey();
  return islandAtlas({position:position.toArray(),path:target?planWalk(position,target)?.path||[]:[],target});
 }
 open(){
  const g=this.game;if(g.owner!=='play'||g.orientationSuspended||g.cruise.aboard)return;this.dismiss();
  const marks=walkMarks(g),current=this.currentKey(),quest=QUESTS[g.journey.stage]||QUESTS.arrival;
  g.panel(`<div class="walkbook-heading"><div class="atlas-heading-copy"><small>旅 程 手 记 <span> / SHIGUANG ISLAND</span></small><h2>海岸漫游图<span class="atlas-title-seal" aria-hidden="true">拾光</span></h2></div><p>把脚步交给小径，<br>把今天留给自己。</p><button data-action="close" aria-label="收好旅程手记"><span>收好手记</span><kbd>M</kbd><span aria-hidden="true">×</span></button></div>
  <div class="walkbook-spread"><div class="walkbook-map"><div class="atlas-map-sheet">${this.map()}</div><div class="atlas-map-legend"><span><i class="atlas-key-you"></i>你在这里</span><span><i class="atlas-key-route"></i>当前路线</span><span><i class="atlas-key-target"></i>目的地</span><small>步道示意 · 别墅内按楼层探索</small></div></div>
  <div class="walkbook-index"><div class="quest-journal-current"><small>主线 · ${CHAPTER_NUMBERS[quest.chapter]} / ${CHAPTERS[quest.chapter]}</small><strong>${quest.title}</strong><p>${quest.note}</p><button data-action="walk-main">跟随当前主线 <span aria-hidden="true">↗</span></button></div>
  <div class="atlas-index-heading"><span>沿途停留</span><small>十处风景 / 自由探索</small></div><div class="walkbook-places" aria-label="岛上地点目录">${Object.entries(WALK_PLACES).map(([key,place],index)=>`<button data-action="walk-choose" data-id="${key}" aria-pressed="${current===key}" title="${place.note}"><span class="walk-place-number" aria-hidden="true">${String(index+1).padStart(2,'0')}</span><span class="walk-place-copy"><strong>${place.title}${key===quest.target?'<span class="quest-place-kind">主线</span>':''}</strong><small>${place.floor}${current===key?' · 正在指引':''}</small></span><span class="walk-place-go" aria-hidden="true">${current===key?'◇':'↗'}</span></button>`).join('')}</div><button class="walk-unpin" data-action="walk-clear">自由散步 <span>· 收起指定地点</span></button></div></div>
  <div class="walkbook-marks"><span class="atlas-keepsake-icon" aria-hidden="true">❧</span><small>拾得的记忆</small><div>${marks.length?marks.map(([,text])=>`<span>${text}</span>`).join(''):'<p>纸页还空着，等你把今天慢慢写满。</p>'}</div><span class="atlas-folio" aria-hidden="true">ISLAND JOURNAL / 01</span></div>`,'atlas');
  const panel=g.root.querySelector('#panel');panel.classList.add('island-walkbook-panel');panel.setAttribute('aria-label','旅程手记 · 海岸漫游图');
  // The shared panel may have been scrolled while reading a letter or picking a
  // distant destination. Every new journal opening starts with the current quest.
  panel.scrollTop=0;
 }
 action(action,id){
  if(!['walk-choose','walk-clear','walk-main'].includes(action))return false;if(this.game.owner!=='atlas')return true;
  if(action==='walk-choose'&&!WALK_PLACES[id])return true;
  this.selected=action==='walk-choose'?id:null;this.suggested=null;this.plan=null;this.lastPlanAt=-Infinity;this.game.closePanel();if(this.selected||action==='walk-main'){this.game.journey.setQuiet(false,true);this.game.journey.setFolded(false);this.game.moonlight?.reveal();this.game.toast(this.selected?'跟着月光，去'+WALK_PLACES[id].title+'。':'月光已接回当前主线。沿途仍可以自由探索。')}return true;
 }
 defaultPlace(){return QUESTS[this.game.journey.stage]?.target||null}
 currentKey(){return this.selected||this.suggested||this.defaultPlace()}
 visited(id){if(this.selected!==id)return;this.lastVisited=id;this.selected=null;this.suggested=null;this.plan=null;this.lastPlanAt=-Infinity}
 update(){
  const g=this.game,now=performance.now(),elapsed=Math.max(0,(now-this.clock)/1000);this.clock=now;const playing=g.owner==='play'&&!g.orientationSuspended&&!document.hidden;
  if(this.suggested==='arrival'&&g.journey.stage!=='arrival'||this.suggested==='sky'&&g.journey.stage==='wander'){this.suggested=null;this.lastPlanAt=-Infinity}
  if(this.selected==='arrival'&&g.manor.zone==='indoor')this.visited('arrival');
  if(this.selected==='pier'&&g.cruise.aboard)this.visited('pier');
  this.button.disabled=!playing||g.cruise.aboard;
  if(this.ribbonPending&&playing){this.ribbonElapsed+=elapsed;if(g.actualSpeed>.05||this.ribbonElapsed>7||g.journey.quiet||g.night.fireworksActive)this.dismiss()}
  this.ribbon.hidden=!this.ribbonPending||!playing;
  const key=this.currentKey();this.nav.hidden=!playing||!key||g.cruise.aboard||g.cruise.nearAnchor()||g.night.fireworksActive;
  if(this.nav.hidden)return;
  if(now-this.lastPlanAt>250||this.plan?.key!==key){this.plan=planWalk(g.app.player.position,key);this.lastPlanAt=now}
  if(!this.plan){this.nav.hidden=true;return}
  const angle=walkBearing(g.app.player.position,this.plan.point,g.yaw),place=WALK_PLACES[key];
  this.nav.querySelector('.walk-arrow').style.transform=`rotate(${angle}rad)`;
  this.nav.querySelector('.walk-step').textContent=this.plan.arrived?place.near:this.plan.offPath>2.5?'先回到附近步道，再沿提示前进':`${bearingText(angle)} · 到${place.title}约 ${Math.ceil(this.plan.remaining)} m${['music','seat'].includes(key)&&g.manor.level===0?' · 走别墅左侧楼梯':''}`;
  if(!this.selected&&g.journey.stage==='night'&&!this.plan.arrived)this.nav.querySelector('.walk-step').textContent='T 等到星夜 · '+this.nav.querySelector('.walk-step').textContent;
  if(this.selected){g.root.querySelector('#stage').textContent=place.title;g.root.querySelector('#direction').textContent=place.note}
 }
 diagnostics(){return{selected:this.selected,suggested:this.suggested||null,route:this.plan?{key:this.plan.key,arrived:this.plan.arrived,remaining:this.plan.remaining,offPath:this.plan.offPath,path:this.plan.path}:null,chapterVisible:!this.ribbon.hidden,marks:walkMarks(this.game).map(([key])=>key)}}
}
