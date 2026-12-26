import assert from 'node:assert/strict';
import {ConstellationGlow} from '../src/manor-v1/ConstellationGlow.js';

class Element{
 constructor(){this.style={};this.attributes={};this.nodes=new Map();this.classes=new Set();this.classList={toggle:(name,on)=>on?this.classes.add(name):this.classes.delete(name)}}
 querySelector(key){if(!this.nodes.has(key))this.nodes.set(key,new Element());return this.nodes.get(key)}
 setAttribute(name,value){this.attributes[name]=value}
}
const stars=Array.from({length:6},(_,i)=>({id:String(i),x:50+25*Math.sin(i*Math.PI/3),y:50-25*Math.cos(i*Math.PI/3)}));
const make=(reducedMotion=false)=>new ConstellationGlow(new Element(),stars,{reducedMotion});
const checks=[],glow=make(),selected=new Set();
const select=id=>{selected.add(id);glow.connect(id,selected)};
assert.equal(glow.finished.style.opacity,'0');assert(glow.paths.every(p=>p.style.opacity==='0'));
select('1');glow.update(.2);assert.equal(glow.linkAt.size,0);assert(Number(glow.buttons[1].sparks.style.opacity)>0);assert(Number(glow.buttons[1].flare.style.opacity)>0);
select('0');assert.equal(glow.linkAt.get(0).forward,false);assert.equal(glow.paths[0].style.strokeDashoffset,'-1');
glow.update(.35);assert(Math.abs(Number(glow.paths[0].style.strokeDashoffset)+.5)<1e-9);assert(Number(glow.heads[0].style.opacity)>.99);
assert.equal(Number(glow.heads[0].attributes.cx),(stars[0].x+stars[1].x)/2);
glow.update(.4);assert.equal(Number(glow.paths[0].style.strokeDashoffset),0);select('2');assert.equal(glow.linkAt.get(1).forward,true);
checks.push('Any-order selection blooms once per star and draws each new link from the lit neighbor toward the new star');

const time=glow.time,offset=glow.paths[1].style.strokeDashoffset;
glow.setPaused(true);glow.update(300);assert.equal(glow.time,time);assert.equal(glow.paths[1].style.strokeDashoffset,offset);assert(glow.panel.classes.has('sun-constellation-paused'));
glow.setPaused(false);glow.update(.35);assert.equal(glow.time,time+.35);assert.notEqual(glow.paths[1].style.strokeDashoffset,offset);
checks.push('Pausing preserves the exact position of line growth and particles; resuming consumes only active elapsed time');

select('4');select('5');select('3');assert.equal(glow.linkAt.size,6);assert.equal(glow.litAt.size,6);assert.equal(glow.finished.style.opacity,'0');
glow.update(.7);assert(Number(glow.finished.style.opacity)>0);assert(glow.rays.every(p=>p.style.strokeDashoffset==='1'));
glow.update(.7);assert(Number(glow.rays[0].style.strokeDashoffset)<Number(glow.rays[11].style.strokeDashoffset));assert(Number(glow.wave.style.opacity)>0);
glow.update(10);assert.equal(glow.finished.style.opacity,'0.9');assert.equal(glow.orbit.style.strokeDashoffset,'0');assert(glow.rays.every(p=>p.style.strokeDashoffset==='0'));
const settled=glow.time;glow.update(100);assert.equal(glow.time,settled);
checks.push('Fast final clicks join both neighboring edges, then draw the sun circle and stagger its rays; animation settles within a bounded time');

glow.reset();assert.equal(glow.linkAt.size,0);assert.equal(glow.litAt.size,0);assert.equal(glow.finishedAt,null);assert.equal(glow.finished.style.opacity,'0');assert(glow.paths.every(p=>p.style.opacity==='0'));assert(glow.buttons.every(b=>b.sparks.style.opacity==='0'));
glow.connect('0',new Set(['0']));const original=glow.litAt.get('0');glow.update(.1);glow.connect('0',new Set(['0']));assert.equal(glow.litAt.get('0'),original);glow.dispose();const end=glow.time;glow.update(10);assert.equal(glow.time,end);
checks.push('Replay clears every previous effect, duplicate input cannot restart a burst, and disposal stops updates');

const reduced=make(true),all=new Set();for(const s of stars){all.add(s.id);reduced.connect(s.id,all)}reduced.update(.25);
assert(reduced.buttons.every(b=>b.svg.style.transform==='scale(1)'&&b.sparks.style.opacity==='0'));assert(reduced.heads.every(h=>h.style.opacity==='0'));assert.equal(reduced.wave.style.opacity,'0');assert(reduced.paths.every(p=>Number(p.style.strokeDashoffset)===0));assert(Number(reduced.finished.style.opacity)>0);reduced.update(1);assert.equal(reduced.finished.style.opacity,'0.9');
checks.push('Reduced-motion preference retains gentle brightness feedback and a visible finished sun without traveling lights, scaling or particles');
console.log(JSON.stringify({status:'pass',checks:checks.length,names:checks},null,2));
