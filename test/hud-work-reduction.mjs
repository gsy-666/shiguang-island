import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as E from '../src/engine/index.js';
import {QUESTS,CHAPTERS,CHAPTER_NUMBERS,immersiveReason,stageMilestone} from '../src/manor-v1/QuestState.js';
import {interactionActions} from '../src/manor-v1/InteractionState.js';
import {renderHudHint} from '../src/manor-v1/HudHint.js';

// Execute the production classes with counted DOM nodes and isolated world
// guides. CSS imports and constructors for unrelated game systems are excluded.
function productionClass(file,name,deps={}){
 const source=fs.readFileSync(new URL('../src/manor-v1/'+file,import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
 return new Function(...Object.keys(deps),source+'\nreturn '+name)(...Object.values(deps));
}
const mutations={text:0,attribute:0,boolean:0,html:0,children:0,class:0,selector:0};
const resetCounts=()=>{for(const key of Object.keys(mutations))mutations[key]=0};
class Element{
 constructor(){
  this.children=[];this.nodes=new Map();this.attributes=new Map();this.listeners=new Map();this.dataset={};this.style={};
  this.values={textContent:'',hidden:false,disabled:false,innerHTML:''};this.classes=new Set();
  this.classList={contains:name=>this.classes.has(name),toggle:(name,force)=>{const next=force===undefined?!this.classes.has(name):!!force;if(next!==this.classes.has(name)){mutations.class++;if(next)this.classes.add(name);else this.classes.delete(name)}return next}};
 }
 get textContent(){return this.values.textContent}set textContent(value){mutations.text++;this.values.textContent=String(value)}
 get hidden(){return this.values.hidden}set hidden(value){mutations.boolean++;this.values.hidden=!!value}
 get disabled(){return this.values.disabled}set disabled(value){mutations.boolean++;this.values.disabled=!!value}
 get innerHTML(){return this.values.innerHTML}set innerHTML(value){mutations.html++;this.values.innerHTML=String(value)}
 getAttribute(name){return this.attributes.get(name)??null}
 setAttribute(name,value){mutations.attribute++;this.attributes.set(name,String(value))}
 querySelector(selector){mutations.selector++;if(!this.nodes.has(selector))this.nodes.set(selector,new Element());return this.nodes.get(selector)}
 append(...nodes){mutations.children++;this.children.push(...nodes)}
 prepend(...nodes){mutations.children++;this.children.unshift(...nodes)}
 insertBefore(node){mutations.children++;this.children.unshift(node)}
 replaceChildren(...nodes){mutations.children++;this.children=nodes}
 addEventListener(name,handler){this.listeners.set(name,handler)}
 remove(){}
}
let now=1000;
Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
globalThis.document={hidden:false,createElement:()=>new Element()};
globalThis.window={addEventListener(){},removeEventListener(){}};
class Beacon{constructor(){this.updates=0;this.group={visible:false};this.target=null}update(){this.updates++}}
class Moonlight extends Beacon{}
const JourneyGuide=productionClass('JourneyGuide.js','JourneyGuide',{QUESTS});
const QuestPresentation=productionClass('QuestPresentation.js','QuestPresentation',{QUESTS,CHAPTERS,CHAPTER_NUMBERS,immersiveReason,stageMilestone,QuestBeacon:Beacon,MoonlightGuide:Moonlight});
const InteractionPrompt=productionClass('InteractionPrompt.js','InteractionPrompt',{interactionActions});
const ManorGame=productionClass('Game.js','ManorGame',{E,BirthdayPrototype:class{},renderHudHint});
const checks=[];function check(name,run){run();checks.push(name);console.log('PASS '+name)}
function hudFixture(){
 const g={root:new Element(),owner:'play',orientationSuspended:false,birthdayCompleted:false,manor:{zone:'outdoor',level:0},story:{},memorial:{progress:{}},night:{isNight:false},cinematic:{active:false},cruise:{aboard:false,nearAnchor:()=>false},welcome:{invite:{hidden:true},primer:{enabled:true,step:'done'}},mobileInterface:{enabled:false},near:{id:'cake',label:'许一个愿望'},app:{engine:{domElement:{focus(){}}}},resetInput(){},interact(){this.interactions=(this.interactions||0)+1}};
 g.journey=new JourneyGuide(g);
 g.walkbook={button:new Element(),selected:null,currentKey:()=>g.walkbook.selected||QUESTS[g.journey.stage]?.target,update(){}};
 g.quest=new QuestPresentation(g);g.prompt=new InteractionPrompt(g);g.refreshHud=ManorGame.prototype.refreshHud;
 const tick=()=>{now+=1000/60;g.prompt.update();g.refreshHud()};tick();return{g,tick};
}
try{
 check('600 stable frames keep all tracked DOM values and action nodes intact while guides animate',()=>{
  const {g,tick}=hudFixture(),button=g.prompt.actions.children[0],beacons=g.quest.beacon.updates,moonlights=g.quest.moonlight.updates;
  resetCounts();for(let frame=0;frame<600;frame++)tick();
  assert.deepEqual(mutations,{text:0,attribute:0,boolean:0,html:0,children:0,class:0,selector:0});
  assert.equal(g.prompt.actions.children[0],button);assert.equal(g.quest.beacon.updates-beacons,600);assert.equal(g.quest.moonlight.updates-moonlights,600);
 });
 check('chapter, floor, tutorial and shared route labels update immediately from actual state',()=>{
  const {g,tick}=hudFixture();g.birthdayCompleted=true;g.story.birthdayNight=true;g.manor.zone='indoor';g.manor.level=1;g.welcome.primer.step='move';tick();
  assert.equal(g.journey.stage,'sky');assert.equal(g.quest.heading.textContent,CHAPTERS[1]);assert.equal(g.floorLabel.textContent,'别墅 2 层');assert.match(g.quest.footer.textContent,/WASD/);assert.match(g.journey.stageLabel.textContent,/等一片星空/);
  g.night.isNight=true;tick();assert.equal(g.journey.stageLabel.textContent,QUESTS.sky.title);
  g.walkbook.selected='letter';tick();assert.match(g.quest.label.textContent,/^探索/);
  // Simulate the walkbook's shared-label override, then clearing exploration.
  g.journey.stageLabel.textContent='书信角';g.journey.directionLabel.textContent='打开信';g.walkbook.selected=null;tick();
  assert.equal(g.journey.stageLabel.textContent,QUESTS.sky.title);assert.equal(g.journey.directionLabel.textContent,QUESTS.sky.note);assert.match(g.quest.label.textContent,/^主线/);
  g.quest.heading.textContent='external overwrite';g.quest.reveal.setAttribute('aria-pressed','true');tick();assert.equal(g.quest.heading.textContent,CHAPTERS[1]);assert.equal(g.quest.reveal.getAttribute('aria-pressed'),'false');
 });
 check('pause, orientation, cinematic and cruise transitions update controls and visibility without stale flags',()=>{
  const {g,tick}=hudFixture();g.journey.invitation=true;tick();assert.equal(g.journey.invite.hidden,false);
  for(const flag of['pause','orientation','cinematic']){
   if(flag==='pause')g.owner='pause';if(flag==='orientation')g.orientationSuspended=true;if(flag==='cinematic')g.cinematic.active=true;tick();
   assert.equal(g.prompt.el.hidden,true);assert.equal(g.prompt.touch.disabled,true);assert.equal(g.quest.help.disabled,true);assert.equal(g.quest.reveal.hidden,true);
   g.owner='play';g.orientationSuspended=false;g.cinematic.active=false;tick();assert.equal(g.prompt.el.hidden,false);assert.equal(g.prompt.touch.disabled,false);assert.equal(g.quest.help.disabled,false);
  }
  g.cruise.nearAnchor=()=>true;tick();assert.equal(g.journey.stageLabel.textContent,'私人登船接驳点');assert.equal(g.prompt.current.id,'pier');
  Object.assign(g.cruise,{aboard:true,state:'docked',returned:false});tick();assert.equal(g.journey.stageLabel.textContent,'私人海上散步');assert.equal(g.journey.invite.hidden,true);assert.equal(g.quest.help.disabled,true);assert.equal(g.quest.reveal.hidden,false);
  g.quest.peek=true;tick();assert.equal(g.quest.reveal.getAttribute('aria-pressed'),'true');assert.equal(g.quest.reveal.textContent,'收起界面');
  g.cruise.aboard=false;g.cruise.nearAnchor=()=>false;tick();assert.equal(g.quest.peek,false);assert.equal(g.quest.reveal.hidden,true);assert.equal(g.journey.stageLabel.textContent,QUESTS.arrival.title);
 });
 check('interaction labels, mobile accessibility and action availability update even for an unchanged target id',()=>{
  const {g,tick}=hudFixture();assert.equal(g.prompt.touch.textContent,'许一个愿望');
  g.mobileInterface.enabled=true;tick();assert.equal(g.prompt.touch.textContent,'互动');assert.equal(g.prompt.touch.getAttribute('aria-label'),'许一个愿望');
  g.near.label='重温生日';tick();assert.equal(g.prompt.touch.textContent,'互动');assert.equal(g.prompt.touch.getAttribute('aria-label'),'重温生日');assert.equal(g.prompt.actions.children[0].children[1].textContent,'重温生日');
  const click=g.prompt.el.listeners.get('click'),stale=g.prompt.actions.children[0];g.owner='pause';click({target:{closest:()=>stale}});assert.equal(g.interactions,undefined);
  g.owner='play';g.near={id:'sky',label:'看看星空'};tick();assert.equal(g.prompt.touch.getAttribute('aria-label'),'等到夜晚，开始观星');g.night.isNight=true;tick();assert.equal(g.prompt.touch.getAttribute('aria-label'),'看看星空');
  g.near=null;tick();assert.equal(g.prompt.el.hidden,true);assert.equal(g.prompt.touch.disabled,true);assert.equal(g.prompt.touch.getAttribute('aria-label'),'互动');
  g.near={id:'cake',label:'许一个愿望'};tick();assert.equal(g.prompt.el.hidden,false);assert.equal(g.prompt.touch.disabled,false);assert.equal(g.prompt.current.id,'cake');
 });
 check('milestone notices retain visible-play timing across pause and hidden intervals',()=>{
  const {g,tick}=hudFixture();g.birthdayCompleted=true;g.story.birthdayNight=true;g.night.isNight=true;tick();assert.equal(g.quest.noticeEl.hidden,false);assert.equal(g.quest.noticeText.textContent,'愿望已留在小岛');
  const elapsed=g.quest.elapsed;g.owner='pause';tick();now+=100000;tick();assert.equal(g.quest.elapsed,elapsed);assert.equal(g.quest.noticeEl.hidden,true);
  g.owner='play';tick();assert.equal(g.quest.elapsed,elapsed);document.hidden=true;tick();now+=100000;tick();assert.equal(g.quest.elapsed,elapsed);document.hidden=false;tick();assert.equal(g.quest.elapsed,elapsed);
  for(let frame=0;frame<230;frame++)tick();assert.equal(g.quest.notice,null);assert.equal(g.quest.noticeEl.hidden,true);
 });

 const noop=()=>{};
 function frameFixture(){
  const order=[],root=new Element(),position=new E.Vector3(0,3,0),target={id:'cake'},g=Object.create(ManorGame.prototype);
  Object.assign(g,{root,owner:'play',orientationSuspended:false,elapsed:0,intervals:[],lastFrame:now,toastUntil:Infinity,joy:{x:0,y:0},yaw:0,pitch:.2,distance:4,heading:0,near:null,speed:0,story:{},model:{group:{}},welcome:{update(){order.push('welcome')}},resetInput:noop,camera:noop,
   app:{player:{position,velocity:new E.Vector3(),surfaceType:()=> 'sand',query:{setPoint:noop}},input:{hit:()=>false,consumeLook:()=>({x:0,y:0}),consumeWheel:()=>0,down:()=>false},colliders:{resolveCapsule:noop},camera:new E.PerspectiveCamera()},
   ritual:{update:noop},feedback:{observe:noop},music:{update:noop,status:()=>({playing:false})},night:{update:noop,resetClock:noop,festival:{completed:0}},
   cruise:{active:false,aboard:false,update(){order.push('cruise')},constrain:()=>true,orientActor:noop},cinematic:{active:false,updateAutomatic:noop,update(){order.push('film')}},
   manor:{zone:'outdoor',level:0,update(){order.push('world');return false},updateMusicBox:noop,local:()=>({x:0,z:0}),nearest(){order.push('nearest');return target}},actor:{update:noop,setCameraClearance:noop,model:{jointData:[0]}},
   journeyCamera:{resetClock:noop,prepareFollow:noop,followFrame:noop,returnFrame:noop},memorial:{studio:{active:false}},
   journey:{update(){order.push('journey')}},walkbook:{update(){order.push('walkbook')},resetClock:noop},timeControl:{update(){order.push('time')}},
   quest:{seen:[],update(){order.push('quest');this.seen.push({near:g.near,owner:g.owner,cinematic:g.cinematic.active})}},interactionPrompt:{update(){order.push('interaction')}}});
  return{g,order,target};
 }
 check('normal and cruise frames present quest once after current gameplay state',()=>{
  for(const cruise of[false,true]){const {g,order,target}=frameFixture();g.cruise.active=cruise;g.near={id:'old'};g.update(1/60);assert.equal(g.quest.seen.length,1);assert.equal(g.quest.seen[0].near,cruise?null:target);assert(order.indexOf('quest')>order.indexOf('cruise'));assert(order.indexOf('quest')>order.indexOf('walkbook'));if(!cruise)assert(order.indexOf('quest')>order.indexOf('nearest'));}
 });
 check('orientation and all cinematic early-return paths still update quest exactly once',()=>{
  for(const mode of['orientation','film','automatic-film','cruise-film']){
   const {g,order}=frameFixture();if(mode==='orientation')g.orientationSuspended=true;if(mode==='film')g.cinematic.active=true;if(mode==='automatic-film')g.cinematic.updateAutomatic=()=>{g.cinematic.active=true};if(mode==='cruise-film')g.cruise.update=()=>{g.cinematic.active=true};
   g.update(1/60);assert.equal(g.quest.seen.length,1,mode);assert(!order.includes('world'));if(mode==='orientation'){assert(!order.includes('film'));assert(order.indexOf('quest')>order.indexOf('journey'))}else{assert.equal(g.quest.seen[0].cinematic,true);assert(order.includes('film'))}
  }
 });
 console.log(JSON.stringify({status:'pass',checks:checks.length,stableFrames:600,stableHudMutations:0,guideUpdatesPerFrame:1,scope:'production HUD and game-update methods in counted DOM/world fixtures; not browser timing or visual proof'},null,2));
}finally{delete performance.now;delete globalThis.document;delete globalThis.window}
