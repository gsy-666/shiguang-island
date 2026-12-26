import {KeepsakeStore} from './KeepsakeStore.js';
import {capture, saveImage} from './MemoryPhoto.js';
import {GPU} from '../engine/gpu/GPU.js';
import {PhotoStudio} from './PhotoStudio.js';
import {TodayPostcard} from './TodayPostcard.js';
import {letterDocument,letterParagraphs} from './LetterStationery.js';

const CARD='birthday-card-001';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function readKeepsakes(raw={}){
 raw=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
 const old=raw.keepsakes&&typeof raw.keepsakes==='object'&&!Array.isArray(raw.keepsakes)?raw.keepsakes:{};
 // Accept the old inventory shape when it is already present in this V4 save.
 // Never read a different game's localStorage namespace or copy private text.
 const cardClaimed=old.cardClaimed===true||Array.isArray(raw.inventory?.ids)&&raw.inventory.ids.includes(CARD);
 return {...old,version:1,cardClaimed,cardViewed:cardClaimed&&(old.cardViewed===true||Array.isArray(raw.inventory?.viewed)&&raw.inventory.viewed.includes(CARD))};
}

export class MemorialExperience{
 constructor(game){
  this.game=game;this.progress=readKeepsakes(game.saved.raw);this.store=new KeepsakeStore(game.invitationSession?.keepsakeKey(game.config.id)??game.config.id);this.record=null;this.photoURL='';this.token=0;this.photoEpoch=0;this.restoreEpoch=0;this.view='';this.busy=false;this.pendingCapture=false;this.claimCount=0;this.status='';this.downloadURLs=new Set();
  this.album=[];this.albumIndex=0;this.photoEphemeral=false;this.studio=new PhotoStudio(this);this.postcard=new TodayPostcard(this);this.restorePhoto();
 }
 async restorePhoto(){
  const epoch=++this.restoreEpoch;
  try{const record=await this.store.get();const album=await this.store.listPhotos();if(epoch!==this.restoreEpoch)return;this.album=album;this.status='';this.photoEphemeral=false;if(record?.blob)this.setPhoto(record);else{if(this.photoURL)URL.revokeObjectURL(this.photoURL);this.photoURL='';this.record=null} }
  catch{if(epoch!==this.restoreEpoch)return;this.status=(this.photoEphemeral?'新照只在本次页面，请先下载。':'')+'浏览器暂时无法读取纪念照。可以重试读取，或重新留影。'}
  if(this.game.owner==='memories'&&this.view==='bag')this.open();
 }
 setPhoto(record){if(this.photoURL)URL.revokeObjectURL(this.photoURL);this.record=record;this.photoURL=URL.createObjectURL(record.blob)}
 panel(html,owner='memories'){
  this.game.ritual?.close();this.card?.dispose();this.card=null;this.token++;this.game.panel(html,owner);this.game.root.querySelector('#panel').classList.toggle('memorial-panel',true);this.game.root.querySelector('#panel').classList.toggle('memorial-card-panel',owner==='card');
 }
 open(){
  const g=this.game,c=g.config;if(['start','pause','transfer','seat','ceremony','photo-capture'].includes(g.owner))return;
  this.studio?.close();this.releaseAlbum();this.releaseExport();this.exportBlob=null;this.busy=false;this.view='bag';
  this.panel(`<small>拾光岛 · 今天的纪念册</small><h2>把今天留在身边</h2><div class="memorial-book"><article class="book-cover"><small>01 / 生日这一页</small><div class="book-seal" aria-hidden="true">✦</div><h3>生日限定收藏卡</h3><p>${this.progress.cardClaimed?'这一张没有重复款，因为本来就是为你准备的。':g.birthdayCompleted?'生日愿望已经收下，礼物等你拆开。':'在生日餐桌许愿后，拆开为你准备的收藏卡。'}</p><button data-action="memory-card" ${!g.birthdayCompleted&&!this.progress.cardClaimed?'disabled':''}>${this.progress.cardClaimed?'回看收藏卡':'拆开生日礼物'}</button><div class="memory-marks"><span>${g.story.flowerPlanted?'✿ 花留在岛上':'✿ 还可以种一盆花'}</span><span>${g.story.birthdayStarDiscovered?'✦ 星光由你选好':'✦ 等一颗生日星'}</span></div></article><article class="book-photo"><small>02 / 海与星空</small><h3>${esc(c.souvenir.title)}</h3>${this.photoURL?`<img class="memorial-thumb" src="${this.photoURL}" alt="小岛实际画面的观星纪念照"><div class="manor-actions"><button data-action="memory-album">翻开相册 · ${this.album.length||1} 张</button><button data-action="memory-photo">回看纪念照</button></div>`:'<p>到泳池海景露台观星时，选一个机位，留下眼前的这一刻。</p>'}<p class="memorial-status">${esc(this.status)}</p>${this.status?'<button data-action="memory-reload">重试读取照片</button>':''}</article></div><div class="book-notes"><small>03 / 留给你的文字</small><div class="manor-actions"><button data-action="memory-voucher">快乐兑换券</button><button data-action="memory-messages">三封来信</button>${String(c.futureNote||'').trim()?'<button data-action="memory-future">给未来的你</button>':''}<button data-action="memory-letter">生日信</button>${g.birthdayCompleted?`<button data-action="epilogue-open">生日之后 · 尾声</button><button data-action="sunrise-open">${g.story.sunriseSeen?'再看一次日出':'陪你等一场日出'}</button>`:''}</div></div><div class="book-notes"><small>海风留的两个约定</small><div class="manor-actions"><button data-action="together-route">指引我去两个人的海</button><button data-action="constellation-open">${g.story.sunConstellationSeen?'再连一次小太阳星座':'为你连起小太阳星座'}</button></div></div><div class="book-today"><small>04 / 把今天带走</small><h3>今天的明信片</h3><p>${g.birthdayCompleted?'把实际纪念照、选好的颜色和祝福，留在同一页。':'在生日餐桌许愿后，把今天收进一张明信片。'}</p><button data-action="memory-today" ${g.birthdayCompleted?'':'disabled'}>生成今天的明信片</button></div><button data-action="close">收好纪念册，继续散步</button>`);
  this.game.root.querySelector('#panel').classList.add('memorial-book-panel');
 }
 async openCard(){
  const g=this.game;if(!g.birthdayCompleted&&!this.progress.cardClaimed)return;this.studio?.close();
  this.resumeCard=false;
  this.busy=true;this.panel('<div id="memory-card-stage"><p>正在打开收藏卡…</p></div><p id="memory-card-status" role="status"></p><div class="manor-actions"><button data-action="memory-claim" disabled>收下收藏卡</button><button data-action="memory-card-export" disabled>生成纪念图片</button><button data-action="memory-back">返回珍藏</button></div>','card');
  const token=this.token;
  try{
   const {BirthdayCard}=await import('./BirthdayCard.js');if(token!==this.token||g.owner!=='card')return;
   const card=new BirthdayCard({}, {game:g,reveal:!this.progress.cardClaimed});this.card=card;
   const stage=g.root.querySelector('#memory-card-stage');stage.replaceChildren();
   await card.mount(stage,{onClose:()=>this.open()});
   if(token!==this.token||g.owner!=='card'){card.dispose();return}
   this.busy=false;
   const claim=g.root.querySelector('[data-action="memory-claim"]'),exportButton=g.root.querySelector('[data-action="memory-card-export"]');
   claim.disabled=false;claim.hidden=this.progress.cardClaimed;exportButton.disabled=!this.progress.cardClaimed;
   g.root.querySelector('#memory-card-status').textContent=this.progress.cardClaimed?'已经放进珍藏，可以翻看或保存图片。':'愿这份小小的祝福，陪你走进新一岁。';
   if(this.progress.cardClaimed){this.progress.cardViewed=true;g.save()}
  }catch(e){
   if(token!==this.token||g.owner!=='card')return;
   this.busy=false;this.card?.dispose();this.card=null;
   g.root.querySelector('#memory-card-stage').textContent='这次没能打开卡图，稍后可以再试。';
   g.root.querySelector('#memory-card-status').textContent='收藏卡还没有因此被领取。';
   g.root.querySelector('[data-action="memory-back"]').insertAdjacentHTML('beforebegin','<button data-action="memory-card">重新打开</button>');
   g.events.push({type:'card-load-failed',message:String(e.message),t:performance.now()});
  }
 }
 claim(){
  const g=this.game;if(g.owner!=='card'||this.busy||!this.card?.ready||this.progress.cardClaimed)return;
  const before={...this.progress};this.progress.cardClaimed=true;this.progress.cardViewed=true;this.progress.cardClaimedAt=Date.now();
  if(!g.save()){this.progress=before;g.root.querySelector('#memory-card-status').textContent='浏览器没有保存领取进度。请重试收下；不会重复增加收藏。';return}
  this.claimCount++;g.events.push({type:'card-claimed',t:performance.now()});
  g.root.querySelector('[data-action="memory-claim"]').hidden=true;g.root.querySelector('[data-action="memory-card-export"]').disabled=false;g.root.querySelector('#memory-card-status').textContent='已收下，随时可以从「珍藏」回来翻看。';
 }
 async exportCard(){
  if(this.busy||!this.progress.cardClaimed||!this.card)return;this.busy=true;const token=this.token,card=this.card;
  const button=this.game.root.querySelector('[data-action="memory-card-export"]');button.disabled=true;button.textContent='正在生成…';
  try{const image=await card.exportImage();if(token!==this.token)return;this.busy=false;this.showExport(image.blob,image.filename,'收藏卡纪念图片')}
  catch{if(token===this.token)this.game.root.querySelector('#memory-card-status').textContent='这次没能生成图片，可以再试一次。'}
  finally{if(token===this.token){this.busy=false;if(button.isConnected){button.disabled=false;button.textContent='生成纪念图片'}}}
 }
 showExport(blob,filename,title){
  this.view='export';
  this.exportBlob=blob;this.exportFilename=filename;this.releaseExport();this.exportURL=URL.createObjectURL(blob);
  this.panel(`<small>保存这一刻</small><h2>${esc(title)}</h2><img class="memorial-export" src="${this.exportURL}" alt="${esc(title)}预览"><p>图片已生成。点击保存图片；也可长按图片，使用浏览器的保存选项。</p><div class="manor-actions"><button data-action="memory-download">保存图片</button><button data-action="memory-back">返回珍藏</button></div>`);
 }
 releaseExport(){if(this.exportURL){URL.revokeObjectURL(this.exportURL);this.exportURL=''}}
 download(){if(!this.exportBlob)return;try{const handle=saveImage(this.exportBlob,this.exportFilename);this.downloadURLs.add(handle);setTimeout(()=>{handle.revoke();this.downloadURLs.delete(handle)},60000);this.game.events.push({type:'memorial-download',bytes:this.exportBlob.size,mime:this.exportBlob.type,t:performance.now()})}catch{this.game.toast('浏览器没有开始下载。可长按上方图片保存，或再试一次。')}}
 openPhoto(){if(!this.record)return;const extension={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[this.record.blob.type.toLowerCase()];if(!extension)return;this.showExport(this.record.blob,`拾光岛-观星纪念.${extension}`,this.game.config.souvenir.title)}
 releaseAlbum(){if(this.albumURL){URL.revokeObjectURL(this.albumURL);this.albumURL=''}}
 openAlbum(index=0){
  if(!this.album.length){this.openPhoto();return}this.studio?.close();this.releaseAlbum();this.albumIndex=Math.max(0,Math.min(this.album.length-1,index));const record=this.album[this.albumIndex];this.albumURL=URL.createObjectURL(record.blob);
  this.view='album';this.exportBlob=record.blob;this.exportFilename='拾光岛-纪念照-'+(this.albumIndex+1)+'.'+({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[record.blob.type]);
  this.panel(`<small>拾光岛 · 可翻阅的纪念照</small><h2>海风翻过这一页</h2><div class="album-page"><img class="memorial-export" src="${this.albumURL}" alt="第${this.albumIndex+1}张实际场景纪念照"><p>保存于 ${esc(new Date(record.created).toLocaleString())}</p></div><div class="album-navigation"><button data-action="album-prev" ${this.albumIndex===0?'disabled':''}>上一页</button><span>${this.albumIndex+1} / ${this.album.length}</span><button data-action="album-next" ${this.albumIndex===this.album.length-1?'disabled':''}>下一页</button></div><div class="manor-actions"><button data-action="memory-download">保存这一页</button><button data-action="memory-back">合上相册</button></div>`);this.game.root.querySelector('#panel').classList.add('memorial-album-panel');
 }
 requestPhoto(confirm=false){
  const g=this.game;if(this.busy||!g.story.birthdayNight||!g.story.stargazingSeen)return;
  if(this.studio.active)return;
  if(this.record&&!confirm){this.view='photo-confirm';this.panel('<small>观星纪念</small><h2>留下新的这一刻？</h2><p>新照保存成功后，原照也会留在相册里。可以随时翻回这一页。</p><button data-action="memory-photo-confirm">留下新照片</button><button data-action="memory-back">保留原照</button>');return}
  this.card?.dispose();this.card=null;this.restoreEpoch++;this.studio.open();
 }
 shootPhoto(){
  const g=this.game;if(this.busy||g.owner!=='photo-compose'||g.orientationSuspended||!this.studio.active)return;
  this.captureOptions=this.studio.options();this.token++;this.photoEpoch++;this.restoreEpoch++;this.busy=true;this.pendingCapture=true;g.owner='photo-capture';g.resetInput();g.root.querySelector('#panel').hidden=true;this.studio.overlay.hidden=true;g.feedback?.play('shutter');
  GPU.onSubmit(null,()=>this.onFrameRendered(g.app.engine.domElement));
  clearTimeout(this.captureTimer);this.captureTimer=setTimeout(()=>{if(this.pendingCapture){this.pendingCapture=false;this.busy=false;g.owner='play';this.open();g.toast('这次没有收到画面，请回到露台再试。')}},5000);
 }
 onFrameRendered(canvas){
  if(!this.pendingCapture||document.hidden||this.game.orientationSuspended)return;this.pendingCapture=false;clearTimeout(this.captureTimer);
  // capture() copies immediately, before its first await; WebGPU has submitted this frame.
  const image=capture(canvas,this.game.config,this.captureOptions);
  this.finishPhoto(image,this.photoEpoch);
 }
 async finishPhoto(image,epoch){
  let record;try{record=await image}catch(e){if(epoch!==this.photoEpoch)return;this.busy=false;this.game.owner='play';this.open();this.game.toast('这次没能留下画面，请再试一次。');return}
  if(epoch!==this.photoEpoch)return;
  let persisted=true,reason='',album;try{await this.store.put(record.blob,record.created,{preserveAlbum:true})}catch(e){persisted=false;reason=e.message}if(persisted){try{album=await this.store.listPhotos()}catch{album=[record,...(this.album||[])]}}
  if(epoch!==this.photoEpoch)return;
  if(album)this.album=album;
  this.studio?.close();this.setPhoto(record);this.photoEphemeral=!persisted;this.status=persisted?'':'新照还没有存入相册，请先保存图片。原相册没有因此覆盖。';this.busy=false;this.game.owner='play';this.openPhoto();
  if(!persisted){this.game.root.querySelector('#panel p').textContent='图片已生成，请现在保存图片。'+(reason.includes('8 张')?reason:'浏览器没有保留新照，原有纪念照仍在存储中。')}
  this.game.events.push({type:'photo-captured',persisted,bytes:record.blob.size,t:performance.now()});
 }
 voucher(){this.view='voucher';const c=this.game.config;this.panel(letterDocument({eyebrow:'一份小小的约定',title:c.giftTitle,variant:'voucher',body:`<div class="letter-coupon">${letterParagraphs(c.giftNote)}<p>持有人：${esc(c.recipient)} · 签发人：${esc(c.sender)}</p></div>`,actions:'<button data-action="memory-back">返回珍藏</button>',closeAction:'memory-back'}))}
 messages(){this.view='messages';const c=this.game.config;this.panel(letterDocument({eyebrow:'留在岛上的来信',title:'三份生日祝福',body:c.messages.map(m=>`<div class="letter-correspondence"><h3>${esc(m.from)}</h3>${letterParagraphs(m.text)}</div>`).join(''),actions:'<button data-action="memory-back">返回珍藏</button>',closeAction:'memory-back'}))}
 future(){const text=String(this.game.config.futureNote||'').trim();if(!text)return;this.view='future';this.panel(letterDocument({eyebrow:'留给往后的日子',title:'给未来的你',body:letterParagraphs(text),actions:'<button data-action="memory-back">返回珍藏</button>',closeAction:'memory-back'}))}
 action(action,id){
  const actions={'memory-today':()=>this.postcard.open(),'memory-open':()=>this.open(),'memory-card':()=>this.openCard(),'memory-claim':()=>this.claim(),'memory-card-export':()=>this.exportCard(),'memory-photo':()=>this.openPhoto(),'memory-photo-take':()=>this.requestPhoto(),'memory-photo-confirm':()=>this.requestPhoto(true),'memory-download':()=>this.download(),'memory-reload':()=>this.restorePhoto(),'memory-voucher':()=>this.voucher(),'memory-messages':()=>this.messages(),'memory-future':()=>this.future(),'memory-letter':()=>this.game.openLetter(),'memory-back':()=>this.open(),'memory-album':()=>this.openAlbum(),'album-prev':()=>this.openAlbum(this.albumIndex-1),'album-next':()=>this.openAlbum(this.albumIndex+1),'photo-scene':()=>this.studio.choose(id),'photo-aspect':()=>{this.studio.aspect=this.studio.aspect==='wide'?'postcard':'wide';this.studio.render()},'photo-frame':()=>{this.studio.frame=['original','paper','night'][(['original','paper','night'].indexOf(this.studio.frame)+1)%3];this.studio.render()},'photo-shoot':()=>this.shootPhoto(),'photo-cancel':()=>{this.studio?.close();this.open()}};
  if(!actions[action])return false;actions[action]();return true;
 }
 close(){this.studio?.close();this.releaseAlbum();this.token++;this.photoEpoch++;this.pendingCapture=false;clearTimeout(this.captureTimer);this.card?.dispose();this.card=null;this.busy=false;this.releaseExport();this.exportBlob=null;this.game.root.querySelector('#panel').classList.remove('memorial-panel','memorial-card-panel')}
 cancelPendingCapture(){if(!this.pendingCapture)return;this.photoEpoch++;this.pendingCapture=false;clearTimeout(this.captureTimer);this.busy=false;if(this.studio.active){this.game.owner='photo-compose';this.game.root.querySelector('#panel').hidden=false;this.studio.resize()}}
 pausePending(){if(this.pendingCapture)this.cancelPendingCapture();if(this.game.owner==='card'&&this.busy){this.token++;this.card?.dispose();this.card=null;this.busy=false;this.resumeCard=true}}
 diagnostics(){return{version:this.progress.version,cardClaimed:this.progress.cardClaimed,cardViewed:this.progress.cardViewed,claimCount:this.claimCount,photoAvailable:!!this.record,photoBytes:this.record?.blob.size||0,busy:this.busy,pendingCapture:this.pendingCapture,albumCount:this.album.length,studio:this.studio.diagnostics(),postcard:this.postcard.diagnostics()}}
}
