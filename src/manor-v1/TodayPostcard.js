import {journeyEchoes,drawFlowerEcho,drawSunEcho} from './JourneyEchoes.js';

export function postcardFacts(game){
 const echoes=journeyEchoes(game),star={gold:'暖金色星光',pink:'浅粉色星光',blue:'海蓝色星光'}[game.story.birthdayStarColor];
 const sender=String(game.config.sender||'').trim(),note=String(game.config.futureNote||'').trim(),signature=sender?'——'+sender:'';
 // The signature has its own safe area; a long letter cannot clip it and an
 // already signed source is not signed twice on the same exported card.
 const message=note.startsWith('【待作者填写')?'':signature&&note.endsWith(signature)?note.slice(0,-signature.length).trimEnd():note;
 return{recipient:String(game.config.recipient||'今天的寿星'),sender,signature,message,echoes,star:game.story.birthdayStarDiscovered===true?star||null:null,marks:echoes.records.map(r=>r.label),choices:[echoes.flower?.label,game.story.birthdayStarDiscovered===true&&star].filter(Boolean)};
}
function lines(ctx,text,width,max=5){
 const out=[];let line='';for(const char of text){if(char==='\n'||line&&ctx.measureText(line+char).width>width){out.push(line);line=char==='\n'?'':char}else line+=char}if(line)out.push(line);
 if(out.length>max){out.length=max;while(ctx.measureText(out[max-1]+'…').width>width)out[max-1]=out[max-1].slice(0,-1);out[max-1]+='…'}return out;
}
export async function createTodayPostcard(game){
 const facts=postcardFacts(game),photo=game.memorial.record?.blob;
 const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1640;
 const c=canvas.getContext('2d',{alpha:false});if(!c)throw Error('图片画布不可用');
 c.fillStyle='#f5f0e6';c.fillRect(0,0,1080,1640);c.strokeStyle='#c7b48b';c.lineWidth=1.5;c.strokeRect(32,32,1016,1576);
 c.textBaseline='top';c.fillStyle='#8c7959';c.font='19px "Microsoft YaHei",sans-serif';c.fillText('拾 光 岛    /    一 封 岛 屿 来 信',76,72);
 c.fillStyle='#253847';c.font='500 44px "Microsoft YaHei",sans-serif';lines(c,'生日快乐，'+facts.recipient,928,2).forEach((t,i)=>c.fillText(t,76,120+i*56));
 c.font='22px "Microsoft YaHei",sans-serif';c.fillStyle='#6e7980';c.fillText('把走过的这一刻，留给以后的你。',76,218);
 c.fillStyle='#e9e5dc';c.fillRect(76,274,928,522);
 if(photo){const bitmap=await createImageBitmap(photo);try{const scale=Math.min(928/bitmap.width,522/bitmap.height),w=bitmap.width*scale,h=bitmap.height*scale;c.drawImage(bitmap,76+(928-w)/2,274+(522-h)/2,w,h)}finally{bitmap.close()}}
 else{c.strokeStyle='#8297a5';c.lineWidth=1.5;for(let i=0;i<5;i++){c.beginPath();c.moveTo(110,566+i*25);c.bezierCurveTo(300,516+i*25,640,626+i*25,970,542+i*25);c.stroke()}c.strokeStyle='#b69a62';c.beginPath();c.arc(540,421,42,0,Math.PI*2);c.stroke();c.fillStyle='#405565';c.font='26px "Microsoft YaHei",sans-serif';c.textAlign='center';c.fillText('海风记得，这一天你来过。',540,722);c.textAlign='left'}
 const flower=facts.echoes.flower,hasSun=facts.echoes.constellation;
 if(flower){drawFlowerEcho(c,flower,76,830,126);c.fillStyle='#253847';c.font='23px "Microsoft YaHei",sans-serif';c.fillText(flower.label,213,853,320);c.font='18px "Microsoft YaHei",sans-serif';c.fillStyle='#7b7b76';c.fillText('你留在岛上的颜色',213,890,320)}
 if(hasSun){const x=flower?554:76;drawSunEcho(c,x,830,126);c.fillStyle='#253847';c.font='23px "Microsoft YaHei",sans-serif';c.fillText('亲手连起的小太阳',x+137,853,320);c.font='18px "Microsoft YaHei",sans-serif';c.fillStyle='#7b7b76';c.fillText('六颗星，属于这一夜',x+137,890,320)}
 if(!flower&&!hasSun){c.fillStyle='#7b7b76';c.font='24px "Microsoft YaHei",sans-serif';c.fillText('没有需要赶完的旅程。',76,851);c.font='20px "Microsoft YaHei",sans-serif';c.fillText('这一页，只收好你真正留下的片刻。',76,896)}
 if(facts.star){c.strokeStyle={gold:'#b49b65',pink:'#b47d94',blue:'#7c8eb8'}[game.story.birthdayStarColor];c.beginPath();c.moveTo(86,954);c.lineTo(90,962);c.lineTo(98,966);c.lineTo(90,970);c.lineTo(86,978);c.lineTo(82,970);c.lineTo(74,966);c.lineTo(82,962);c.closePath();c.stroke();c.fillStyle='#7b7b76';c.font='18px "Microsoft YaHei",sans-serif';c.fillText('生日星 · '+facts.star,109,955)}
 c.fillStyle='#253847';c.font='26px "Microsoft YaHei",sans-serif';c.fillText('这一天的足迹',76,1000);
 c.textAlign='right';c.font='18px "Microsoft YaHei",sans-serif';c.fillStyle='#8c7959';c.fillText('已珍藏 '+facts.marks.length+' 个片刻',1004,1007);c.textAlign='left';
 c.font='21px "Microsoft YaHei",sans-serif';facts.marks.forEach((text,i)=>{const x=76+(i%2)*478,y=1055+Math.floor(i/2)*38;c.fillStyle='#b1996c';c.fillText(String(i+1).padStart(2,'0'),x,y);c.fillStyle='#4b5e6b';c.fillText(text,x+42,y,402)});
 c.strokeStyle='#d2c5aa';c.lineWidth=1;c.beginPath();c.moveTo(76,1264);c.lineTo(1004,1264);c.stroke();
 c.font='25px "Microsoft YaHei",sans-serif';c.fillStyle='#405565';lines(c,facts.message||'今天可以慢慢结束，小岛会留在这里。',928,5).forEach((t,i)=>c.fillText(t,76,1301+i*35));
 c.font='23px "Microsoft YaHei",sans-serif';c.fillStyle='#8c7959';c.textAlign='right';c.fillText(facts.signature||'拾光岛',1004,1510,600);
 c.textAlign='left';c.font='18px "Microsoft YaHei",sans-serif';c.fillStyle='#7b858b';c.fillText(facts.recipient+'的小岛之旅',76,1570,600);c.textAlign='right';c.fillText('把这一页，留在身边',1004,1570);
 const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?.size?resolve(b):reject(Error('图片编码失败')),'image/png'));
 return{blob,filename:'拾光岛-今天的明信片.png',marks:facts.marks.length,hasPhoto:!!photo,flower:flower?.id||null,constellation:hasSun};
}

export class TodayPostcard {
 constructor(memorial){this.memorial=memorial;this.pending=null;this.lastResult=null}
 async open(){
  const m=this.memorial,g=m.game;if(!g.birthdayCompleted||!['play','memories'].includes(g.owner)||g.orientationSuspended)return;
  m.studio?.close();m.releaseAlbum();m.releaseExport();m.exportBlob=null;m.view='postcard';
  m.panel('<small>把今天带走</small><h2>正在收好这一页</h2><p>把照片、亲手留下的颜色与星光，画成一封岛屿来信。</p><button data-action="memory-back">返回珍藏</button>');m.busy=true;const token=m.token;
  try{const image=await createTodayPostcard(g);if(token!==m.token)return;this.pending={...image,token};this.flush()}
  catch{if(token!==m.token)return;m.busy=false;const p=g.root.querySelector('#panel');p.innerHTML='<small>今天的明信片</small><h2>这一页还没有生成</h2><p>照片与已有进度仍在，可以重新试一次。</p><button data-action="memory-today">重新生成</button><button data-action="memory-back">返回珍藏</button>';if(g.owner==='memories')p.querySelector('button').focus()}
 }
 flush(){
  const m=this.memorial,g=m.game,p=this.pending;if(!p)return;if(p.token!==m.token){this.pending=null;return}if(g.owner!=='memories'||g.orientationSuspended||document.hidden)return;
  this.pending=null;m.busy=false;this.lastResult={marks:p.marks,hasPhoto:p.hasPhoto,flower:p.flower,constellation:p.constellation,bytes:p.blob.size};m.showExport(p.blob,p.filename,'今天，在小岛留下的一页');
  const panel=g.root.querySelector('#panel');panel.classList.add('today-postcard-panel');panel.querySelector('p').textContent='这一页收好了 '+p.marks+' 个真实片刻。'+(p.flower?'你选的花也画在这里。':'')+(p.constellation?'还有你亲手连起的小太阳。':'')+(p.hasPhoto?'纪念照来自你留在小岛的画面。':'拍好纪念照之后，还可以回来生成新的一张。')+'可以保存到电脑，也可以继续散步。';
 }
 diagnostics(){return{pending:!!this.pending,result:this.lastResult}}
}
