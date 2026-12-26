import {walkMarks} from './WalkNavigation.js';
import {SUN_STARS} from './SunConstellation.js';

export const JOURNEY_FLOWERS=Object.freeze({
 daisy:Object.freeze({id:'daisy',label:'白色小雏菊',color:'#f6efdd',ink:'#9a8157',petals:8}),
 pink:Object.freeze({id:'pink',label:'浅粉色小花',color:'#dfabc0',ink:'#b47d94',petals:5}),
 blue:Object.freeze({id:'blue',label:'蓝紫色小花',color:'#a9b8e3',ink:'#7c8eb8',petals:5}),
});

// A selected value alone is not an earned memory. Old saves and unfinished
// interactions must never silently acquire flowers or a completed constellation.
export function selectedJourneyFlower(story={}){
 return story.flowerPlanted===true?JOURNEY_FLOWERS[story.selectedFlower]||null:null;
}
export function journeyEchoes(game){
 const story=game.story||{},flower=selectedJourneyFlower(story),constellation=story.sunConstellationSeen===true;
 const view={...game,story,memorial:{...game.memorial,progress:game.memorial?.progress||{}}};
 const records=walkMarks(view).filter(([id])=>(id!=='flower'||flower)&&(id!=='sun-constellation'||constellation)).map(([id,label])=>({id,label:id==='birthday'?'在小岛度过生日这一刻':label}));
 if(story.sunriseSeen===true)records.push({id:'sunrise',label:'陪海风等到一场日出'});
 return{flower,constellation,records};
}

export function flowerEchoSVG(flower){
 if(!flower)return'';
 return`<svg viewBox="0 0 100 100" fill="none" aria-hidden="true"><path d="M50 79V40M50 66Q32 65 32 54Q46 54 50 66M50 59Q67 58 68 48Q55 48 50 59" stroke="currentColor" stroke-width="1.5"/>${Array.from({length:flower.petals},(_,i)=>`<ellipse cx="50" cy="24" rx="5.5" ry="12" transform="rotate(${i*360/flower.petals} 50 38)" fill="${flower.color}" fill-opacity=".25" stroke="${flower.ink}" stroke-width="1.3"/>`).join('')}<circle cx="50" cy="38" r="6" stroke="currentColor" stroke-width="1.4"/><path d="M37 77h26l-4 13H41Z" stroke="currentColor" stroke-width="1.5"/></svg>`;
}
export function sunEchoSVG(){
 return`<svg viewBox="0 0 100 100" fill="none" aria-hidden="true"><circle cx="50" cy="50" r="25" stroke="currentColor" stroke-width=".8"/><path d="M${SUN_STARS.map(p=>`${p.x} ${p.y}`).join('L')}Z" stroke="currentColor" stroke-width=".6" opacity=".3"/>${Array.from({length:12},(_,i)=>{const a=i*Math.PI/6;return`<path d="M${50+33*Math.cos(a)} ${50+33*Math.sin(a)}L${50+40*Math.cos(a)} ${50+40*Math.sin(a)}" stroke="currentColor" stroke-width="1.1"/>`}).join('')}${SUN_STARS.map(p=>`<path d="M${p.x} ${p.y-3}l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8Z" fill="currentColor"/>`).join('')}<circle cx="50" cy="50" r="1.3" fill="currentColor"/></svg>`;
}

// Canvas uses the same six positions as the playable constellation; exported
// postcards retain the visitor's completed shape instead of a generic sun icon.
export function drawSunEcho(ctx,x,y,size){
 const unit=size/100,point=p=>[x+p.x*unit,y+p.y*unit];
 ctx.save();ctx.strokeStyle='#b69a62';ctx.fillStyle='#b69a62';ctx.lineWidth=1.2;
 ctx.beginPath();ctx.arc(x+50*unit,y+50*unit,25*unit,0,Math.PI*2);ctx.stroke();
 ctx.beginPath();SUN_STARS.forEach((p,i)=>{const[q,r]=point(p);i?ctx.lineTo(q,r):ctx.moveTo(q,r)});ctx.closePath();ctx.globalAlpha=.3;ctx.stroke();ctx.globalAlpha=1;
 for(let i=0;i<12;i++){const a=i*Math.PI/6;ctx.beginPath();ctx.moveTo(x+(50+33*Math.cos(a))*unit,y+(50+33*Math.sin(a))*unit);ctx.lineTo(x+(50+40*Math.cos(a))*unit,y+(50+40*Math.sin(a))*unit);ctx.stroke()}
 for(const p of SUN_STARS){const[q,r]=point(p),radius=3*unit;ctx.beginPath();ctx.moveTo(q,r-radius);ctx.lineTo(q+radius*.3,r-radius*.3);ctx.lineTo(q+radius,r);ctx.lineTo(q+radius*.3,r+radius*.3);ctx.lineTo(q,r+radius);ctx.lineTo(q-radius*.3,r+radius*.3);ctx.lineTo(q-radius,r);ctx.lineTo(q-radius*.3,r-radius*.3);ctx.closePath();ctx.fill()}
 ctx.beginPath();ctx.arc(x+50*unit,y+50*unit,1.3*unit,0,Math.PI*2);ctx.fill();
 ctx.restore();
}
export function drawFlowerEcho(ctx,flower,x,y,size){
 const u=size/100;ctx.save();ctx.translate(x,y);ctx.scale(u,u);ctx.strokeStyle=flower.ink;ctx.lineWidth=1.3;
 ctx.beginPath();ctx.moveTo(50,82);ctx.lineTo(50,41);ctx.moveTo(50,65);ctx.quadraticCurveTo(32,65,32,54);ctx.quadraticCurveTo(45,54,50,65);ctx.moveTo(50,58);ctx.quadraticCurveTo(67,58,68,48);ctx.quadraticCurveTo(55,48,50,58);ctx.stroke();
 for(let i=0;i<flower.petals;i++){ctx.save();ctx.translate(50,38);ctx.rotate(i*Math.PI*2/flower.petals);ctx.beginPath();ctx.ellipse(0,-14,5.5,12,0,0,Math.PI*2);ctx.fillStyle=flower.color;ctx.fill();ctx.stroke();ctx.restore()}
 ctx.beginPath();ctx.arc(50,38,6,0,Math.PI*2);ctx.fillStyle='#dcc18c';ctx.fill();ctx.stroke();ctx.beginPath();ctx.moveTo(37,77);ctx.lineTo(63,77);ctx.lineTo(59,90);ctx.lineTo(41,90);ctx.closePath();ctx.stroke();ctx.restore();
}
