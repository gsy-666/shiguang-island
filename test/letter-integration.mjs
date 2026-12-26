import assert from 'node:assert/strict';
import fs from 'node:fs';
import {LetterRitual, LETTER_OPEN_SECONDS, LETTER_CLOSE_SECONDS} from '../src/manor-v1/LetterRitual.js';
import {letterDocument, letterParagraphs} from '../src/manor-v1/LetterStationery.js';

// Exercise the current production methods rather than a second implementation of
// their dispatch/order. Browser rendering, audio and accessibility remain separate.
const gameSource=fs.readFileSync(new URL('../src/manor-v1/Game.js',import.meta.url),'utf8').replace(/\r/g,'');
const memorialSource=fs.readFileSync(new URL('../src/manor-v1/MemorialExperience.js',import.meta.url),'utf8').replace(/\r/g,'');
const content=JSON.parse(fs.readFileSync(new URL('../src/manor-v1/author-content.json',import.meta.url),'utf8'));
function extract(source,name){
 const start=source.indexOf('\n '+name+'(');assert(start>=0,'Missing production method '+name);
 const rest=source.slice(start+1),next=rest.slice(1).search(/\n [A-Za-z]\w*\(/);
 assert(next>=0,'Review production method boundary for '+name);
 return rest.slice(0,next+1).trim();
}
const pauseDeclaration=gameSource.match(/^const PAUSE_PANELS=.*;$/m)?.[0];
const pausableDeclaration=gameSource.match(/^const PAUSABLE=.*;$/m)?.[0];
assert(pauseDeclaration&&pausableDeclaration,'Review production pause constants');
const names=['panel','renderPanel','closePanel','actionButton','pause','resume','openLetter'];
const buildGameMethods=new Function('document','performance','content','letterDocument','letterParagraphs',
 `${pauseDeclaration}\n${pausableDeclaration}\nreturn {${names.map(name=>extract(gameSource,name)).join(',\n')}}`);
const memoryAction=new Function('return ({'+extract(memorialSource,'action')+'})')().action;

function classNames(initial=''){
 const values=new Set(initial.split(/\s+/).filter(Boolean));
 return{add(...items){items.forEach(item=>values.add(item))},remove(...items){items.forEach(item=>values.delete(item))},
  contains:item=>values.has(item),toggle(item,force){const enable=force??!values.has(item);enable?values.add(item):values.delete(item);return enable}};
}
function node(doc,{text='',classes='',action='',disabled=false}={}){
 return{textContent:text,disabled,isConnected:true,dataset:{action},classList:classNames(classes),
  focus(){doc.activeElement=this},setAttribute(key,value){this[key]=String(value)}};
}
class Panel{
 constructor(doc){this.doc=doc;this.hidden=true;this.classList=classNames();this.styles=new Map();this.style={
  setProperty:(name,value)=>this.styles.set(name,value),removeProperty:name=>this.styles.delete(name)};
  this.children=[];this.html='';this.attrs={}}
 set innerHTML(value){
  this.children.forEach(child=>child.isConnected=false);this.html=value;this.children=[];
  this.buttons=[...value.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(([,attrs,text])=>{
   const button=node(this.doc,{text:text.replace(/<[^>]*>/g,''),classes:attrs.match(/class="([^"]*)"/)?.[1]||'',
    action:attrs.match(/data-action="([^"]*)"/)?.[1]||'',disabled:/\bdisabled(?:\s|=|$)/.test(attrs)});
   this.children.push(button);return button;
  });
  const heading=value.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/)?.[1];
  this.heading=heading?node(this.doc,{text:heading.replace(/<[^>]*>/g,'')}):null;
  this.sheet=value.includes('class="letter-sheet')?node(this.doc):null;
  this.scroll=value.includes('class="letter-scroll')?node(this.doc):null;
  this.hint=value.includes('class="letter-ritual-hint')?node(this.doc):null;
  for(const child of[this.heading,this.sheet,this.scroll,this.hint])if(child)this.children.push(child);
 }
 get innerHTML(){return this.html}
 querySelector(selector){
  if(selector==='h2')return this.heading;
  if(selector==='.letter-sheet')return this.sheet;
  if(selector==='.letter-scroll')return this.scroll;
  if(selector==='.letter-ritual-hint')return this.hint;
  if(selector==='button:not(:disabled)')return this.buttons.find(button=>!button.disabled)||null;
  const action=selector.match(/^\[data-action="([^"]+)"\]$/)?.[1];
  if(action)return this.buttons.find(button=>button.dataset.action===action)||null;
  return null;
 }
 querySelectorAll(selector){return selector==='button'?this.buttons:[]}
 setAttribute(name,value){this.attrs[name]=String(value)}
 contains(child){return this.children.includes(child)&&child.isConnected}
}
function fixture({story={},reduced=false}={}){
 let now=0;const doc={hidden:false,activeElement:null};globalThis.document=doc;
 const panel=new Panel(doc),paused={hidden:true},resume=node(doc),canvas=node(doc),commits=[];
 const counters={resets:0,memorialCloses:0,ritualCloses:0,bagOpens:0,voiceActions:0,journeyAbandons:[]};
 const g={config:content,story:structuredClone(story),owner:'play',events:[],orientationSuspended:false,
  root:{querySelector:selector=>({'#panel':panel,'#paused':paused,'#resume':resume}[selector]),querySelectorAll:()=>[]},
  app:{engine:{domElement:canvas}},music:{volume:.5,setGamePaused(value){this.gamePaused=value}},
  cinematic:{active:false,seen:new Set()},walkbook:{dismiss(){},resetClock(){},action(){return false}},
  journey:{dismiss(){},update(){}},journeyCamera:{abandon(reason){counters.journeyAbandons.push(reason)},leave(){},resetClock(){}},
  ritual:{close(){counters.ritualCloses++},releaseHold(){},resetClock(){}},
  voice:{suspend(){},action(){counters.voiceActions++;return false},controls(){return''}},
  together:{active:false,action(){return false},resetClock(){}},constellation:{active:false,action(){return false},suspend(){},resetClock(){}},
  sunrise:{active:false,action(){return false},resetClock(){}},epilogue:{action(){return false}},
  resetInput(){counters.resets++},save(){commits.push(structuredClone(this.story));return true}};
 Object.assign(g,buildGameMethods(doc,{now:()=>now},content,letterDocument,letterParagraphs));
 g.memorial={game:g,view:'bag',pausePending(){},close(){counters.memorialCloses++},
  open(){counters.bagOpens++;this.view='bag';g.panel('<h2>把今天留在身边</h2><button data-action="close">收好纪念册</button>','memories')},
  action:memoryAction};
 g.letterRitual=new LetterRitual(g,{now:()=>now,reduced:()=>reduced});
 const advance=seconds=>{now+=seconds*1000;g.letterRitual.update(.016,g.owner==='pause')};
 const elapse=seconds=>{now+=seconds*1000};
 const memoryLetter=(view='future')=>{
  g.memorial.view=view;g.panel(letterDocument({title:'给未来的你',body:letterParagraphs('作者原文。\n\n——关山月'),
   actions:'<button data-action="memory-back">返回珍藏</button>',closeAction:'memory-back'}),'memories');
 };
 return{g,panel,paused,resume,canvas,doc,commits,counters,advance,elapse,memoryLetter};
}
const previousDocument=globalThis.document,checks=[];
function check(name,run){run();checks.push(name)}
try{
 check('production panel wrapper seals once and raw reveal preserves source text without recursive rewrapping',()=>{
  const f=fixture();f.g.openLetter();assert.equal(f.g.owner,'letter');assert.equal(f.g.letterRitual.state,'sealed');
  assert.equal(f.g.events.filter(e=>e.type==='panel').length,1);assert.match(f.panel.innerHTML,/XXX<span>亲启/);
  assert.equal(f.doc.activeElement.dataset.action,'letter-ritual-open');assert.equal(f.commits.length,0);
  f.g.actionButton('letter-ritual-open');assert.equal(f.g.letterRitual.state,'opening');f.advance(LETTER_OPEN_SECONDS+.01);
  assert.equal(f.g.letterRitual.state,'reading');assert.equal(f.g.events.filter(e=>e.type==='panel').length,2);
  assert.match(f.panel.innerHTML,/letter-sheet/);assert.match(f.panel.innerHTML,/——关山月/);
  assert.equal(f.g.story.letterRead,true);assert.equal(f.g.story.letterRitualRead.birthday,true);assert.equal(f.commits.length,1);
  assert.equal(f.doc.activeElement,f.panel.scroll);assert(f.panel.classList.contains('letter-stationery-panel'));
  assert(!f.panel.classList.contains('letter-ritual-panel'));assert.equal(f.panel.attrs['aria-label'],'留给你的生日祝福');
 });
 check('production closePanel folds once, defers cleanup and restores play focus only after the continuation',()=>{
  const f=fixture({story:{letterRitualRead:{birthday:true},flowerPlanted:true}});f.g.openLetter();f.g.closePanel();
  assert.equal(f.g.letterRitual.state,'closing');assert.equal(f.g.owner,'letter');assert.equal(f.panel.hidden,false);
  assert.equal(f.counters.memorialCloses,0);assert(f.panel.buttons.every(button=>button.disabled));
  f.g.closePanel();f.g.actionButton('memory-back');f.g.actionButton('close');f.advance(LETTER_CLOSE_SECONDS-.02);
  assert.equal(f.g.owner,'letter');assert.equal(f.counters.bagOpens,0);f.advance(.03);
  assert.equal(f.g.owner,'play');assert.equal(f.panel.hidden,true);assert.equal(f.g.letterRitual.state,'idle');
  assert.equal(f.counters.memorialCloses,1);assert.equal(f.counters.ritualCloses,1);assert.equal(f.doc.activeElement,f.canvas);
  assert.equal(f.g.story.flowerPlanted,true);f.advance(5);assert.equal(f.counters.memorialCloses,1);
 });
 check('actual memory-back dispatch folds to Keepsakes without falling through to generic close or duplicate actions',()=>{
  const f=fixture({story:{letterRitualRead:{future:true}}});f.memoryLetter();f.g.actionButton('memory-back');
  assert.equal(f.g.letterRitual.state,'closing');assert.equal(f.counters.bagOpens,0);assert.equal(f.counters.voiceActions,0);
  f.g.actionButton('memory-back');f.advance(LETTER_CLOSE_SECONDS+.01);
  assert.equal(f.counters.bagOpens,1);assert.equal(f.g.owner,'memories');assert.equal(f.g.memorial.view,'bag');
  assert.equal(f.panel.hidden,false);assert.equal(f.panel.attrs['aria-label'],'把今天留在身边');
  assert.equal(f.counters.memorialCloses,0);assert.equal(f.g.letterRitual.state,'idle');assert(!f.panel.classList.contains('letter-stationery-panel'));
 });
 check('closing a still-sealed or partially-opening letter cancels immediately without consuming its first-read record',()=>{
  for(const opening of[false,true]){
   const f=fixture();f.g.openLetter();if(opening){f.g.actionButton('letter-ritual-open');f.advance(.3)}
   f.g.closePanel();assert.equal(f.g.owner,'play');assert.equal(f.g.letterRitual.state,'idle');f.advance(5);
   assert.equal(f.commits.length,0);assert.equal(f.g.story.letterRead,undefined);assert.equal(f.g.story.letterRitualRead,undefined);
   f.g.openLetter();assert.equal(f.g.letterRitual.state,'sealed');
  }
 });
 check('replacement panels cancel stale opening and fold continuations even when the new panel has the same owner',()=>{
  for(const phase of['opening','closing'])for(const owner of['time','memories']){
   const f=fixture({story:phase==='closing'?{letterRitualRead:{future:true}}:{}});f.memoryLetter();
   if(phase==='opening'){f.g.actionButton('letter-ritual-open');f.advance(.2)}else f.g.actionButton('memory-back');
   const replacement='<h2>替换后的面板</h2><button data-action="close">返回</button>';f.g.panel(replacement,owner);f.advance(10);
   assert.equal(f.g.owner,owner);assert.equal(f.panel.innerHTML,replacement);assert.equal(f.g.letterRitual.state,'idle');
   assert.equal(f.counters.bagOpens,0);assert.equal(f.counters.memorialCloses,0);assert.equal(f.commits.length,0);
  }
 });
 check('production pause/resume hides the letter, blocks ritual actions and excludes paused wall time from opening',()=>{
  const f=fixture();f.g.openLetter();f.g.pause();assert.equal(f.g.owner,'pause');assert.equal(f.g.pauseReturnOwner,'letter');
  assert(f.panel.hidden);assert(!f.paused.hidden);assert(f.g.music.gamePaused);assert.equal(f.doc.activeElement,f.resume);
  f.g.actionButton('letter-ritual-open');f.g.actionButton('letter-ritual-skip');assert.equal(f.g.letterRitual.state,'sealed');
  f.elapse(120);f.g.resume();assert.equal(f.g.owner,'letter');assert(!f.panel.hidden);assert(f.paused.hidden);
  assert.equal(f.g.music.gamePaused,false);assert.equal(f.doc.activeElement.dataset.action,'letter-ritual-open');
  f.g.actionButton('letter-ritual-open');f.advance(.3);f.g.pause();f.advance(90);f.g.actionButton('letter-ritual-skip');
  assert.equal(f.g.letterRitual.state,'opening');assert.equal(f.commits.length,0);f.g.resume();f.advance(.3);
  assert.equal(f.g.letterRitual.state,'opening');f.advance(.51);assert.equal(f.g.letterRitual.state,'reading');assert.equal(f.commits.length,1);
 });
 check('production pause/resume holds an in-flight memory fold and never dispatches its continuation under the pause overlay',()=>{
  const f=fixture({story:{letterRitualRead:{future:true}}});f.memoryLetter();f.g.actionButton('memory-back');f.advance(.1);
  f.g.pause();f.advance(90);assert.equal(f.g.letterRitual.state,'closing');assert.equal(f.counters.bagOpens,0);
  assert.equal(f.g.owner,'pause');assert(f.panel.hidden);f.g.resume();f.advance(.2);assert.equal(f.counters.bagOpens,0);
  f.advance(.13);assert.equal(f.counters.bagOpens,1);assert.equal(f.g.owner,'memories');assert(!f.panel.hidden);assert(f.paused.hidden);
 });
 check('orientation and background guards preserve a sealed letter and production resume waits for orientation recovery',()=>{
  const f=fixture();f.g.openLetter();f.g.orientationSuspended=true;f.g.actionButton('letter-ritual-open');
  assert.equal(f.g.letterRitual.state,'sealed');f.g.pause();f.g.resume();assert.equal(f.g.owner,'pause');
  f.g.orientationSuspended=false;f.g.resume();f.doc.hidden=true;f.g.actionButton('letter-ritual-skip');
  assert.equal(f.g.letterRitual.state,'sealed');f.doc.hidden=false;f.g.actionButton('letter-ritual-skip');
  assert.equal(f.g.letterRitual.state,'reading');assert.equal(f.commits.length,1);
 });
 check('reduced motion reads and closes immediately, and epilogue pagination bypasses the correspondence envelope',()=>{
  const f=fixture({reduced:true});f.g.openLetter();f.g.actionButton('letter-ritual-open');assert.equal(f.g.letterRitual.state,'reading');
  f.g.actionButton('close');assert.equal(f.g.owner,'play');assert.equal(f.g.letterRitual.state,'idle');
  const page=letterDocument({title:'热闹之后，海风还在',body:'<p>生日尾声。</p>',actions:'<button data-action="epilogue-next">下一页</button>'});
  f.g.panel(page,'epilogue');assert.equal(f.panel.innerHTML,page);assert.equal(f.g.owner,'epilogue');assert.equal(f.g.letterRitual.state,'idle');
  assert(f.panel.classList.contains('letter-stationery-panel'));assert.equal(f.doc.activeElement,f.panel.buttons[0]);
  assert(f.panel.querySelector('[data-action="epilogue-next"]'),'epilogue next-page action stays available');
  f.g.closePanel();assert.equal(f.g.owner,'play');
 });
 console.log(JSON.stringify({status:'PASS',checks:checks.length,names:checks,
  method:'Extracted production Game dispatch/render/close/pause/resume methods, actual LetterRitual and MemorialExperience action dispatch, minimal panel DOM and controlled clock; no browser or save injection'},null,2));
}finally{
 if(previousDocument===undefined)delete globalThis.document;else globalThis.document=previousDocument;
}
