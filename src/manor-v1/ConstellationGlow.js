const clamp=t=>Math.max(0,Math.min(1,t));
const ease=t=>{t=clamp(t);return t*t*(3-2*t)};

export const constellationStarIcon=`<svg viewBox="0 0 44 44" aria-hidden="true"><circle class="sun-star-halo" cx="22" cy="22" r="18"/><circle class="sun-star-flare" cx="22" cy="22" r="12"/><g class="sun-star-sparks">${Array.from({length:6},(_,i)=>{const a=i*Math.PI/3,x=22+15*Math.cos(a),y=22+15*Math.sin(a);return`<path d="M${x} ${y-1.6}l.6 1 1 .6-1 .6-.6 1-.6-1-1-.6 1-.6Z"/>`}).join('')}</g><path class="sun-star-shape" d="m22 12 2.3 7.7L32 22l-7.7 2.3L22 32l-2.3-7.7L12 22l7.7-2.3Z"/><circle class="sun-star-core" cx="22" cy="22" r="2"/></svg>`;

export const constellationDrawing=stars=>`<svg class="sun-constellation-lines" viewBox="0 0 100 100" fill="none" aria-hidden="true"><g class="sun-constellation-links">${stars.map((p,i)=>{const n=stars[(i+1)%stars.length];return`<path id="sun-link-${i}" pathLength="1" d="M${p.x} ${p.y}L${n.x} ${n.y}"/><circle class="sun-link-glow" id="sun-link-glow-${i}" r=".85"/>`}).join('')}</g><g class="sun-constellation-finished"><circle class="sun-constellation-orbit" cx="50" cy="50" r="25" pathLength="1"/>${Array.from({length:12},(_,i)=>{const a=i*Math.PI/6;return`<path id="sun-ray-${i}" pathLength="1" d="M${50+32*Math.cos(a)} ${50+32*Math.sin(a)}L${50+40*Math.cos(a)} ${50+40*Math.sin(a)}"/>`}).join('')}<circle class="sun-constellation-heart" cx="50" cy="50" r="1.2"/></g><circle class="sun-constellation-wave" cx="50" cy="50" r="25"/></svg>`;

/** Active-time animation: no timers or delayed effects survive replay or exit. */
export class ConstellationGlow{
 constructor(panel,stars,{reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false}={}){
  this.panel=panel;this.stars=stars;this.reducedMotion=reducedMotion;
  this.buttons=stars.map(s=>{const b=panel.querySelector(`#sun-star-${s.id}`);return{button:b,svg:b.querySelector('svg'),flare:b.querySelector('.sun-star-flare'),sparks:b.querySelector('.sun-star-sparks')}});
  this.paths=stars.map((s,i)=>panel.querySelector(`#sun-link-${i}`));this.heads=stars.map((s,i)=>panel.querySelector(`#sun-link-glow-${i}`));
  this.links=panel.querySelector('.sun-constellation-links');this.finished=panel.querySelector('.sun-constellation-finished');this.orbit=panel.querySelector('.sun-constellation-orbit');this.wave=panel.querySelector('.sun-constellation-wave');this.heart=panel.querySelector('.sun-constellation-heart');this.rays=Array.from({length:12},(_,i)=>panel.querySelector(`#sun-ray-${i}`));
  this.reset();
 }
 reset(){this.time=0;this.litAt=new Map();this.linkAt=new Map();this.finishedAt=null;this.until=0;this.setPaused(false);this.render()}
 setPaused(paused){this.paused=paused;this.panel.classList.toggle('sun-constellation-paused',paused)}
 connect(id,selected){
  id=String(id);if(this.litAt.has(id))return;
  this.litAt.set(id,this.time);
  this.stars.forEach((s,i)=>{const n=this.stars[(i+1)%this.stars.length];if(!this.linkAt.has(i)&&selected.has(s.id)&&selected.has(n.id))this.linkAt.set(i,{time:this.time,forward:id===n.id})});
  if(selected.size===this.stars.length)this.finishedAt=this.time;
  this.until=this.time+(this.finishedAt===null?1.2:3.2);this.render();
 }
 update(seconds){if(this.paused||this.time>=this.until)return;this.time=Math.min(this.until,this.time+Math.max(0,seconds));this.render()}
 render(){
  this.buttons.forEach(({svg,flare,sparks},i)=>{
   const at=this.litAt.get(this.stars[i].id),t=at===undefined?1:clamp((this.time-at)/1.1),wave=Math.sin(Math.PI*t);
   svg.style.transform=`scale(${this.reducedMotion?1:1+.22*wave})`;
   flare.style.opacity=String(at===undefined?0:.65*(1-t));flare.style.transform=`scale(${this.reducedMotion?1:.7+t*1.55})`;
   sparks.style.opacity=String(this.reducedMotion||at===undefined?0:wave*.9);sparks.style.transform=`scale(${.6+t*1.3})`;
  });
  const finish=this.finishedAt===null?null:this.time-this.finishedAt;
  this.links.style.opacity=String(finish===null?1:1-.88*ease((finish-1)/1.2));
  this.paths.forEach((p,i)=>{
   const link=this.linkAt.get(i),t=link?clamp((this.time-link.time)/.7):0,progress=this.reducedMotion?(link?1:0):ease(t);
   p.style.opacity=String(link?(this.reducedMotion ? .65*ease(t) : .65):0);p.style.strokeDashoffset=String((link?.forward===false?-1:1)*(1-progress));
   const head=this.heads[i],a=this.stars[i],b=this.stars[(i+1)%this.stars.length],f=link?.forward===false?1-progress:progress;
   head.setAttribute('cx',String(a.x+(b.x-a.x)*f));head.setAttribute('cy',String(a.y+(b.y-a.y)*f));head.style.opacity=String(this.reducedMotion?0:Math.sin(Math.PI*t));
  });
  const reveal=finish===null?0:ease((finish-(this.reducedMotion?0:.6))/(this.reducedMotion ? .4 : 1.2));
  this.finished.style.opacity=String(.9*reveal);this.orbit.style.strokeDashoffset=String(this.reducedMotion?0:1-reveal);
  this.rays.forEach((ray,i)=>{const t=finish===null?0:ease((finish-.95-i*.045)/.65);ray.style.strokeDashoffset=String(this.reducedMotion?0:1-t)});
  const pulse=finish===null?0:clamp((finish-.7)/2.2);
  this.wave.style.opacity=String(this.reducedMotion?0:Math.sin(Math.PI*pulse)*.28);this.wave.style.transform=`scale(${1+.65*pulse})`;
  this.heart.style.transform=`scale(${this.reducedMotion?1:1+.5*Math.sin(Math.PI*pulse)})`;
 }
 dispose(){this.setPaused(true);this.until=this.time}
}
