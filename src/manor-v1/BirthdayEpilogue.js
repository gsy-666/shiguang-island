import {journeyEchoes,flowerEchoSVG,sunEchoSVG} from './JourneyEchoes.js';
import {letterDocument,letterParagraphs} from './LetterStationery.js';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function epilogueCopy(config,story){
 const personal=String(config.epilogueLetter||'').trim();
 const letter=personal&&!personal.startsWith('【待作者填写')?personal:config.futureNote;
 return [
  {number:'01',title:'热闹之后，海风还在',text:story.fireworksCompleted?'最后一束烟花已经落下。可以在这里停一会儿，慢慢把今天收好。':'愿望已经留在这里。接下来的时间，可以慢慢过。'},
  {number:'02',title:'留给新一岁的你',text:letter||config.wish},
  {number:'03',title:'这一页，属于你',text:config.wish},
 ];
}
export class BirthdayEpilogue{
 constructor(game){this.game=game;this.page=0}
 open({skipFilm=false}={}){const g=this.game;if(!g.birthdayCompleted||g.cruise.active||!['play','sky','memories','epilogue'].includes(g.owner))return false;if(!skipFilm&&g.openEpilogueFilm?.())return true;g.welcome.dismiss();g.walkbook.dismiss();this.page=0;this.draw();return true}
 draw(){
  const g=this.game,copy=epilogueCopy(g.config,g.story)[this.page],last=this.page===2,echoes=journeyEchoes(g);
  if(this.page!==1&&g.voice?.current?.moment==='epilogue')g.voice.stop();
  const keepsakes=last?`<div class="epilogue-echoes">${echoes.flower?`<figure data-echo="flower">${flowerEchoSVG(echoes.flower)}<figcaption><strong>${esc(echoes.flower.label)}</strong><span>你选的颜色，也留在海边的桌上。</span></figcaption></figure>`:''}${echoes.constellation?`<figure data-echo="constellation">${sunEchoSVG()}<figcaption><strong>你亲手连起的小太阳</strong><span>六颗星，又在这里相遇。</span></figcaption></figure>`:''}</div>`:'';
  g.panel(letterDocument({eyebrow:`生日之后 / ${copy.number} · 03`,title:copy.title,body:`${letterParagraphs(copy.text)}${this.page===1?g.voice?.controls('epilogue')||'':''}${keepsakes}`,actions:`${this.page>0?'<button data-action="epilogue-back">上一页</button>':''}${last?'<button data-action="sunrise-open">陪你等一场日出</button><button data-action="epilogue-postcard">把今天收进明信片</button>':'<button data-action="epilogue-next">慢慢翻到下一页 →</button>'}<button data-action="close">${last?'继续自由散步':'先看一会儿海'}</button>`,footnote:'随时可以从「珍藏」回来，重读这一页。'}),'epilogue');
  g.root.querySelector('#panel').classList.add('birthday-epilogue');
  if(last){g.story.birthdayEpilogueRead=true;g.story.afterPartyMessageSeen=true;g.save()}
 }
 action(action){
  const g=this.game;if(action==='epilogue-open'){this.open();return true}
  if(!action.startsWith('epilogue-'))return false;if(g.owner!=='epilogue')return true;
  if(action==='epilogue-next'&&this.page<2){this.page++;this.draw()}
  else if(action==='epilogue-back'&&this.page>0){this.page--;this.draw()}
  else if(action==='epilogue-postcard'&&this.page===2){g.closePanel();g.memorial.postcard.open()}
  return true;
 }
}
