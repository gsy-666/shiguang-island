import * as E from '../engine/index.js';
import {Player} from '../player/Player.js';
import {WORLD} from '../world/WorldLayout.js';
import {buildShoreAnchor} from './ShoreAnchor.js';
import {CruiseLighting} from './CruiseLighting.js';
import {canSeaSimulate,canResumeShoreWalk,nearSeaBoardingPoint,seaPrompt,reefMooring,resetSeaBoat,bowDivePoint,bowDiveIntent} from './SeaTripState.js';
import {seaAction,seaIcon} from './SeaIcons.js';
import {WhaleEncounter} from './WhaleEncounter.js';

// The original boat, rigid-body physics, deck collisions and swimmer own the sea.
// ManorGame owns the shore. Only the fade transfers ownership between them.
export class NativeSeaTrip{
 constructor(game){
  this.game=game;this.app=game.app;this.native=true;this.boat=this.app.boat.group;this.ctl=this.app.boatCtl;
  this.aboard=false;this.transfer=null;this.returned=false;this.events=[];this.queuedInteract=false;this.shoreBoatAvailable=false;
  this.whaleEncounter=new WhaleEncounter(game);this.menuRequest=0;this.menuDeparting=false;
  buildShoreAnchor.call(this);this.lighting=new CruiseLighting(this);this.makeUI();
  this.originalPhysics=this.ctl.update;
  this.ctl.update=dt=>{if(!this.active||canSeaSimulate(game))this.originalPhysics.call(this.ctl,dt)};
 }
 get active(){return this.aboard||!!this.transfer}
 get sailing(){return this.active}
 get state(){return !this.aboard||this.ctl.moored&&this.app.player.mode==='deck'?'docked':this.app.player.mode}
 get z(){return this.ctl.position.z}
 nearAnchor(){const p=this.app.player.position;return !this.active&&Math.hypot(p.x-this.shorePoint.x,p.z-this.shorePoint.z)<2&&Math.abs(p.y-this.shorePoint.y)<.5}
 canReboardFromShore(){return !this.active&&canSeaSimulate(this.game)&&!this.game.action&&!this.game.night.fireworksActive&&nearSeaBoardingPoint(this.app.player)}
 canReturnToBoat(){const p=this.app.player;return this.shoreBoatAvailable&&!this.active&&canSeaSimulate(this.game)&&!this.game.action&&!this.game.night.fireworksActive&&!p.busy&&p.mode==='walk'&&p.position.toArray().every(Number.isFinite)}
 migrateSavedPosition(position){if(!position)return null;const[x,y,z]=position;if(x>28.6&&x<31.4&&z>-61&&z<-15.6&&Math.abs(y-1.41)<.1){this.migratedCheckpoint=true;return this.shorePoint.toArray()}return position}
 makeUI(){
  const g=this.game,r=document.createElement('aside');r.id='sea-trip';r.hidden=true;r.setAttribute('aria-label','航海与潜水');
  r.innerHTML='<div id="sea-help" hidden><h2 id="sea-title"></h2><p id="sea-instructions"></p></div><p id="sea-encounter" hidden role="status"></p><p id="sea-location"></p><div class="sea-actions" role="group" aria-label="海上操作">'+seaAction('whale','看鲸鱼','看向鲸鱼')+seaAction('helm','掌舵','掌舵驾驶')+seaAction('dive','下水','停船下水')+seaAction('board','回船','回到船上')+seaAction('light','潜水灯','潜水灯','L')+seaAction('return','返岸','返回别墅','R')+seaAction('help','帮助','海上操作帮助')+'</div>';
  g.root.append(r);this.ui=r;this.helpOpen=false;
  r.onclick=e=>{const action=e.target.closest('[data-sea]')?.dataset.sea;if(!action||!canSeaSimulate(g)||this.transfer)return;if(action==='help'){this.setHelp(!this.helpOpen);return}this.action(action);this.app.engine.domElement.focus({preventScroll:true})};
  this.button=document.createElement('button');this.button.id='sea-menu';this.button.textContent='出海';this.button.title='出海与珊瑚海潜水';this.button.onclick=()=>this.open();g.root.querySelector('#pause').before(this.button);
  const f=document.createElement('div');f.id='private-transfer';f.hidden=true;f.setAttribute('role','status');f.innerHTML='<div><p id="private-transfer-label"></p><small>正在接驳 · Esc 可暂停</small></div>';g.root.append(f);this.fadeUI=f;
  g.root.querySelector('#paused').style.zIndex='100';
 }
 setHelp(open){this.helpOpen=open;this.ui.querySelector('#sea-help').hidden=!open;this.ui.querySelector('[data-sea="help"]').setAttribute('aria-expanded',String(open))}
 open(){
  const g=this.game;if(!canSeaSimulate(g)||this.active||g.night.fireworksActive||g.action)return;
  g.panel(`<small>海上旅程 / 从别墅接驳点出发</small><h2>把海风留给自己</h2><p>亲自掌舵，潜入珊瑚海，或让船停一会儿，等鲸鱼浮出水面。</p><div class="sea-destinations">${this.shoreBoatAvailable?`<button data-action="sea-resume">${seaIcon('board')}<strong>回到刚才的船</strong><small>保留停船位置 · 接回甲板，继续这段旅程</small></button>`:''}<button data-action="sea-dock">${seaIcon('helm')}<strong>登船，自由驾驶</strong><small>${g.mobileInterface?.enabled?'原码头出发 · 左侧摇杆驾驶':'原码头出发 · 第一人称 · WASD 驾驶'}</small></button><button data-action="sea-reef">${seaIcon('dive')}<strong>去珊瑚海潜水</strong><small>${g.mobileInterface?.enabled?'接驳到珊瑚海泊位 · 按住按钮下潜 / 上浮':'接驳到珊瑚海泊位 · C 下潜，空格上浮'}</small></button><button data-action="sea-whale">${seaIcon('whale')}<strong>陪你去看鲸鱼</strong><small>接驳到观鲸泊位 · 白天观鲸；下水与回船保持天色，返岸后恢复</small></button></div><p id="sea-load-status" role="status"></p><p>${g.mobileInterface?.enabled?'海上轻点「返岸」回到别墅。自由航行时，从「菜单」调整时间。':'海上随时按 R 返回别墅。自由航行时，T 可以调整时间。'}</p><button data-action="close">再在岸边走走</button>`,'sea');
 }
 async choose(destination){
  const g=this.game;if(g.owner!=='sea')return;
  if(destination==='resume'){
   if(!this.shoreBoatAvailable||this.active||g.orientationSuspended||document.hidden)return;
   ++this.menuRequest;this.whalePlan=null;this.whaleEncounter.stop();
   this.menuDeparting=true;g.closePanel();this.menuDeparting=false;
   this.beginTransfer('reboard',{shoreReturn:true});return;
  }
  const request=++this.menuRequest;
  if(destination==='whale'){
   if(g.night.transition){g.toast('天色正在变化，稍等一会儿再出发。');return}
   const status=g.root.querySelector('#sea-load-status'),button=g.root.querySelector('[data-action="sea-whale"]');
   status.textContent='正在准备观鲸旅程…你可以随时离开。';button.disabled=true;
   const plan=await this.whaleEncounter.prepare();
   if(request!==this.menuRequest)return;
   // Loading may finish during pause; let the visitor explicitly depart on return.
   if(g.owner!=='sea'||g.orientationSuspended||document.hidden){this.whaleEncounter.stop();button.disabled=false;status.textContent='回来后，可以再次选择观鲸。';return}
   button.disabled=false;if(!plan){status.textContent=this.whaleEncounter.error;return}
   this.whalePlan=plan;
  }else this.whaleEncounter.stop();
  this.menuDeparting=true;g.closePanel();this.menuDeparting=false;
  if(!this.beginTransfer(destination))this.whaleEncounter.stop();
 }
 cancelMenu(){if(this.menuDeparting)return;++this.menuRequest;this.whalePlan=null;this.whaleEncounter.stop()}
 beginTransfer(direction,{shoreReturn=false}={}){
  const g=this.game;if(!canSeaSimulate(g)||this.transfer)return false;
  if(direction==='reboard'){if(!this.aboard&&!this.canReboardFromShore()&&!(shoreReturn&&this.canReturnToBoat()))return false}
  else if(direction==='shore'?!this.aboard:this.aboard)return false;
  if(direction==='reboard'&&!['swim','walk'].includes(this.app.player.mode))return false;
  let point=WORLD.boatDock.position;
  if(direction==='whale'){if(this.whaleEncounter.state!=='ready'||!this.whalePlan)return false;point=this.whalePlan.point}
  if(direction==='reef'){point=reefMooring(this.app.reef,this.app.terrainData,WORLD.reef.center);if(!point){g.toast('珊瑚海泊位暂时不可用，可以先从码头自由出发。');return false}}
  if(!this.aboard)this.flashlightBefore=!!this.app.localLights.flashlight?.on;
  this.setHelp(false);this.transfer={direction,point:point.clone(),heading:direction==='whale'?this.whalePlan.heading:0,elapsed:0,committed:false};g.owner='transfer';g.resetInput();g.save();g.journeyCamera?.abandon('sea-transfer');g.walkbook.dismiss();g.journey.dismiss();
  this.fadeUI.hidden=false;this.fadeUI.style.opacity='0';this.fadeUI.querySelector('p').textContent=direction==='shore'?'沿着海风，回到别墅':direction==='whale'?'XXX，陪你去看鲸鱼':direction==='reef'?'乘船前往珊瑚海泊位':direction==='reboard'?'沿着船边，回到甲板':'前往码头，登上驾驶船';return true;
 }
 advanceTransfer(dt){
  const t=this.transfer,g=this.game,p=this.app.player;t.elapsed=Math.min(1.3,t.elapsed+dt);
  const smooth=v=>v*v*(3-2*v);this.fadeUI.style.opacity=String(t.elapsed<.45?smooth(t.elapsed/.45):t.elapsed<.85?1:1-smooth((t.elapsed-.85)/.45));
  if(t.elapsed>=.45&&!t.committed){
   if(t.direction==='shore'){
    this.whaleEncounter.stop();
    this.aboard=false;resetSeaBoat(this.ctl,WORLD.boatDock.position);p.mode='walk';p.position.copy(this.shorePoint);p.yaw=g.yaw=0;p.pitch=-.05;g.pitch=.1;g.heading=Math.PI;p._camY=null;p.waterMean=null;p.floating=true;this.app.audio?.engineStop();this.app.localLights.toggleFlashlight(this.flashlightBefore);g.model.group.visible=true;this.returned=true;
   }else{
    if(t.direction!=='reboard')resetSeaBoat(this.ctl,t.point,t.heading);this.aboard=true;this.returned=false;p.yaw=this.ctl.getYaw()+Math.PI;p.pitch=-.08;p.camMode='first';p.camInit=false;p.waterMean=null;p.boardBoat();p.helmYaw=0;p.helmPitch=-.08;p.leaveHelm();p.deckYaw=0;p.updateDeck(0);g.model.group.visible=false;
    if(t.direction==='whale'){if(this.whaleEncounter.onArrive())this.whaleEncounter.focusCamera({arrival:true});else g.toast('观鲸暂时没准备好，仍可以自由出海或按 R 返岸。')}
   }
   this.shoreBoatAvailable=false;g.resetInput();g.cameraPos=null;t.committed=true;this.queuedInteract=false;g.save();this.events.push({type:'transfer',direction:t.direction,position:p.position.toArray()});
  }
  if(t.elapsed>=1.3){this.transfer=null;this.fadeUI.hidden=true;g.owner='play';g.resetInput();this.app.engine.domElement.focus({preventScroll:true});if(this.aboard)g.toast(g.mobileInterface?.enabled?(t.direction==='whale'?'已到观鲸泊位。右侧拖动看海，轻点「下水」探索海底。':t.direction==='reef'?'已到珊瑚海。轻点「下水」，按住「下潜 / 上浮」探索。':'已登船。轻点「掌舵」，左侧摇杆驾驶，松手减速。'):t.direction==='whale'?'已到观鲸泊位。船头按 E 下水，也可朝船头移动时按空格；R 返岸。':t.direction==='reef'?'已到珊瑚海。点击「下水」，C 下潜，空格上浮。':'已登船。点击「掌舵」，W 前进，A / D 转舵。')}
 }
 action(action){
  const p=this.app.player,b=this.ctl,g=this.game;if(!this.aboard||!canSeaSimulate(g)||this.transfer)return;
  if(action==='whale'){this.whaleEncounter.focusCamera();return}
  if(action==='return'){this.returnHome();return}
  if(action==='helm'&&p.mode==='deck'){this.whaleEncounter.stop({restoreTime:false});g.resetInput();p.takeHelm();p.camMode='first';return}
  if(['dive','bow-dive'].includes(action)&&['boat','deck'].includes(p.mode)){
   const bowPoint=action==='bow-dive'?bowDivePoint(p):null;if(action==='bow-dive'&&!bowPoint)return;
   this.whaleEncounter.stop({restoreTime:false});
   // Stop and moor before entering the water so the boat cannot drift away.
   b.velocity.set(0,0,0);b.angular.set(0,0,0);b.throttle=b.throttleTarget=0;p.exitBoat(null,-1);if(bowPoint){p.position.copy(bowPoint);p.mode='swim';p.waterH=p.waterMean=b.position.y;p._camY=null;p.query.setPoint(p.slot,p.position.x,p.position.z)}b.moored=true;b.mooring.anchor.set(b.position.x,0,b.position.z);b.mooring.heading=b.getYaw();p.floating=true;p.pitch=-.18;g.resetInput();g.toast(g.mobileInterface?.enabled?'已下水 · 左摇杆游动；按住「下潜 / 上浮」，轻点「回船」回到甲板。':'已下水 · C 下潜，空格上浮；点击「回船」回到甲板。');return;
  }
  if(action==='board'&&['swim','walk'].includes(p.mode)){this.beginTransfer('reboard');return}
  if(action==='light')this.toggleLight();
 }
 toggleLight(){if(!this.aboard||!canSeaSimulate(this.game)||this.transfer)return;const on=this.app.localLights.toggleFlashlight();this.game.toast(on?'潜水灯已开启 · L 可关闭':'潜水灯已关闭')}
 interact(){if(!canSeaSimulate(this.game)||this.transfer)return false;if(this.aboard){this.queuedInteract=true;return true}if(this.canReboardFromShore())return this.beginTransfer('reboard');if(this.nearAnchor()){this.open();return true}return false}
 returnHome(){return this.beginTransfer('shore')}
 constrain(){return false}
 orientActor(){}
 hint(){return this.canReboardFromShore()?'E · 回到船上':this.nearAnchor()?'E · 出海与潜水':null}
 safeSavePosition(){return this.active?this.shorePoint.clone():null}
 interactionActions(){
  const p=this.app.player,label=bowDivePoint(p)?'从船头下水':seaPrompt(p),actions=[];
  if(label)actions.push({key:'E',label,command:'interact'});
  return actions.length?{id:'native-sea-'+p.mode+'-'+(label||''),name:p.mode==='swim'?'海中漫游':p.mode==='boat'?'驾驶舱':p.mode==='walk'?'岸边浅滩':'船上甲板',icon:'boat',actions}:null;
 }
 update(dt,paused){
  if(this.transfer&&!paused)this.advanceTransfer(dt);
  if(this.aboard&&!this.transfer&&canSeaSimulate(this.game)){
   if(this.app.input.hit('KeyR'))this.returnHome();
   else{
    if(this.queuedInteract){this.app.input.pressed.add('KeyE');this.queuedInteract=false}
    const bowPoint=bowDivePoint(this.app.player);
    if(bowPoint&&(this.app.input.hit('KeyE')||bowDiveIntent(this.app.player,this.app.input)))this.action('bow-dive');
    const viewing=this.whaleEncounter.active,viewYaw=this.app.player.deckYaw,viewPoint=viewing?this.app.player.deckPos.clone():null;
    Player.prototype.update.call(this.app.player,Math.min(dt,.05));
    if(viewing)this.whaleEncounter.observeNativeInput(viewYaw,viewPoint);
    if(this.whaleEncounter.active&&this.app.player.mode!=='deck')this.whaleEncounter.stop({restoreTime:false});
    this.whaleEncounter.update(dt);
    if(canResumeShoreWalk(this.app.player)){this.whaleEncounter.releaseTime({restore:false});this.aboard=false;this.shoreBoatAvailable=true;this.app.localLights.toggleFlashlight(this.flashlightBefore);this.game.model.group.visible=true;this.game.yaw=this.app.player.yaw;this.game.heading=this.app.player.yaw+Math.PI;this.game.cameraPos=null;this.game.resetInput();this.game.save();this.game.toast('已上岸。靠近船边按 E 回船；也可从「出海」回到刚才的船。')}
   }
  }
  this.paint();
 }
 paint(){
  const g=this.game,p=this.app.player,mode=p.mode,active=canSeaSimulate(g)&&!this.transfer,mobile=!!g.mobileInterface?.enabled;
  this.ui.hidden=!this.aboard||!active;this.button.disabled=g.owner!=='play'||this.active||g.night.fireworksActive;
  if(!this.aboard)return;
  if(this.hudMode!==mode){this.hudMode=mode;this.setHelp(false)}
  this.ui.querySelector('#sea-title').textContent=mode==='boat'?'你来掌舵':mode==='swim'?'海面之下，也有风景':mode==='walk'?'沿着岸边走走':'在甲板上，看一会儿海';
  this.ui.querySelector('#sea-instructions').textContent=this.whaleEncounter.active?'镜头轻缓跟随鲸鱼 · 拖动或行走可自由看海 · 点击「看鲸鱼」恢复跟随 · R 返岸':mode==='boat'?'W 前进 · S 倒车 · A / D 转舵 · 松开 W 减速 · V 切换视角 · E 离舵':mode==='swim'?'WASD 游动 · 鼠标拖动看四周 · C 下潜 · 空格上浮 · L 潜水灯':mode==='walk'?'WASD 沿浅滩行走 · 走上岸后继续散步 · 也可回船或按 R 返回别墅':'WASD 在甲板行走 · 拖动看四周 · 点击「掌舵」开始出海';
  if(mobile)this.ui.querySelector('#sea-instructions').textContent=this.whaleEncounter.active?'右侧拖动看海 · 轻点「看鲸鱼」跟随 · 轻点「下水」探索海底':mode==='boat'?'左侧摇杆前后驾驶、左右转舵 · 松手减速 · 右侧拖动看四周 · 轻点「离开船舵」走上甲板':mode==='swim'?'左侧摇杆游动 · 右侧拖动看四周 · 按住「下潜 / 上浮」调整深度 · 轻点「回船」回到甲板':mode==='walk'?'左侧摇杆沿浅滩行走 · 轻点「返岸」返回别墅': '左侧摇杆在甲板行走 · 右侧拖动看四周 · 轻点「掌舵」或「下水」';
  const dx=WORLD.reef.center.x-p.position.x,dz=WORLD.reef.center.z-p.position.z,distance=Math.hypot(dx,dz),depth=Math.max(0,-this.app.camera.position.y);
  const bearing=['北','东北','东','东南','南','西南','西','西北'][(Math.round(Math.atan2(dx,-dz)/(Math.PI/4))+8)%8];
  this.ui.querySelector('#sea-location').textContent=(mode==='swim'?`水深 ${depth.toFixed(1)} m`:mode==='walk'?'岸边浅滩':`船速 ${(this.ctl.velocity.length()*1.94).toFixed(1)} 节`)+` · 珊瑚海${distance<65?'就在附近':` · ${bearing} ${Math.round(distance)} m`}`;
  const lightOn=!!this.app.localLights.flashlight?.on,light=this.ui.querySelector('[data-sea="light"]');
  light.setAttribute('aria-pressed',String(lightOn));light.title=`潜水灯${lightOn?'已开启':'已关闭'} · L`;
  const encounter=this.whaleEncounter.guidance(),note=this.ui.querySelector('#sea-encounter'),bow=bowDivePoint(p);
  const noteText=[encounter?.text,bow?(mobile?'想看看海底，轻点「下水」或「从船头下水」。':'船头可下水 · 按 E，或朝船头移动时按空格'):''].filter(Boolean).join(' ');
  note.hidden=!noteText;if(note.textContent!==noteText)note.textContent=noteText;
  this.ui.querySelector('[data-sea="whale"]').hidden=!this.whaleEncounter.active;
  this.ui.querySelector('[data-sea="whale"]').setAttribute('aria-pressed',String(!!this.whaleEncounter.tracking));
  for(const [key,visible]of [['helm',mode==='deck'],['dive',['boat','deck'].includes(mode)],['board',['swim','walk'].includes(mode)],['light',mode==='swim']])this.ui.querySelector(`[data-sea="${key}"]`).hidden=!visible;
 }
 diagnostics(){return{whale:this.whaleEncounter.diagnostics(),native:true,aboard:this.aboard,state:this.state,mode:this.app.player.mode,camera:this.app.player.camMode,position:this.ctl.position.toArray(),speed:this.ctl.velocity.length(),transfer:this.transfer?.direction||null,events:this.events.slice(-20)}}
 dispose(){this.whaleEncounter.stop();this.ctl.update=this.originalPhysics;this.lighting.dispose();this.ui.remove();this.button.remove();this.fadeUI.remove();this.anchorGroup.removeFromParent()}
}

