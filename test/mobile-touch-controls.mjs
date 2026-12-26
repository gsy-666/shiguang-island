import assert from 'node:assert/strict';
import {attachTouchControls} from '../src/manor-v1/TouchControls.js';

// Run the production handlers with deterministic pointer capture. In particular,
// releasePointerCapture emits lostpointercapture synchronously to expose reentry.
class Target{
 constructor(){this.listeners=new Map()}
 addEventListener(name,fn){if(!this.listeners.has(name))this.listeners.set(name,new Set());this.listeners.get(name).add(fn)}
 removeEventListener(name,fn){this.listeners.get(name)?.delete(fn)}
 emit(name,data={}){const e={button:0,pointerType:'touch',preventDefault(){this.prevented=true},...data};this['on'+name]?.(e);for(const fn of [...this.listeners.get(name)||[]])fn(e);return e}
}
class Element extends Target{
 constructor(){super();this.nodes=new Map();this.captured=new Set();this.attributes=new Map();this.style={};this.classes=new Set();this.classList={toggle:(name,on)=>on?this.classes.add(name):this.classes.delete(name)}}
 querySelector(name){if(!this.nodes.has(name))this.nodes.set(name,new Element());return this.nodes.get(name)}
 setAttribute(name,value){this.attributes.set(name,value)}
 setPointerCapture(id){if(this.rejectCapture)throw Error('Pointer no longer active');this.captured.add(id)}
 hasPointerCapture(id){return this.captured.has(id)}
 releasePointerCapture(id){this.captured.delete(id);this.emit('lostpointercapture',{pointerId:id})}
 getBoundingClientRect(){return{x:0,y:0,width:100,height:100}}
}
const checks=[];
function fixture(){
 const win=globalThis.window=new Target();win.screen={orientation:new Target()};
 const doc=globalThis.document=new Target();doc.hidden=false;
 const root=new Element(),input={enabled:true,keys:new Set(['KeyW']),pressed:new Set(['KeyE']),look:{x:0,y:0}};
 const game={root,owner:'play',joy:{x:0,y:0},touchFast:false,orientationSuspended:false,cinematic:{active:false},app:{input,player:{mode:'swim'}},interactions:0,stops:0,interact(){this.interactions++},stopFireworks(){this.stops++}};
 const touch=attachTouchControls(game),stick=root.querySelector('#stick'),look=root.querySelector('#touch-look'),fast=root.querySelector('#fast'),up=new Element(),down=new Element();
 const unbindUp=touch.bindHold(up,'Space',{enabled:()=>game.app.player.mode==='swim'}),unbindDown=touch.bindHold(down,'KeyC',{enabled:()=>game.app.player.mode==='swim'});
 const press=(element,id,x=50,y=50)=>element.emit('pointerdown',{pointerId:id,clientX:x,clientY:y});
 const move=(element,id,x,y)=>element.emit('pointermove',{pointerId:id,clientX:x,clientY:y});
 return{win,doc,root,input,game,touch,stick,look,fast,up,down,unbindUp,unbindDown,press,move};
}

{
 const f=fixture(),{game,input,touch,stick,look,press,move}=f;
 press(stick,1,86,14);press(look,2,150,100);assert.deepEqual(game.joy,{x:1,y:1});
 move(look,2,162,108);assert.deepEqual(input.look,{x:12,y:8});
 stick.emit('pointerup',{pointerId:1});assert.deepEqual(game.joy,{x:0,y:0});assert(look.hasPointerCapture(2));assert.deepEqual(game.lookPoint,[162,108]);
 move(look,2,167,105);assert.deepEqual(input.look,{x:17,y:5},'Releasing movement must not cancel or jump the view');
 press(stick,3,14,50);look.emit('pointerup',{pointerId:2});assert.equal(game.lookPoint,null);assert(stick.hasPointerCapture(3));assert.deepEqual(game.joy,{x:-1,y:0});assert.deepEqual(input.look,{x:17,y:5},'A normal look release retains its final unconsumed movement');
 stick.emit('pointerup',{pointerId:1});assert(stick.hasPointerCapture(3),'Late release from an old finger cannot cancel a new one');
 press(stick,4,86,50);move(stick,4,86,50);assert(!stick.hasPointerCapture(4));assert.equal(game.joy.x,-1,'Second finger cannot replace the current stick owner');
 press(look,3);assert(!look.hasPointerCapture(3),'One pointer cannot own stick and look simultaneously');
 press(look,5,210,110);move(look,8,999,999);assert.deepEqual(game.lookPoint,[210,110],'Unclaimed moves cannot overwrite the camera anchor');
 look.emit('pointercancel',{pointerId:5});assert.equal(game.lookPoint,null);assert(stick.hasPointerCapture(3));
 f.win.emit('pointerup',{pointerId:3});assert.deepEqual(game.joy,{x:0,y:0});assert(!stick.hasPointerCapture(3));touch.dispose();
 checks.push('Movement and looking have independent pointer ownership; lifting either thumb preserves the other, stale releases and replacement fingers are ignored, cancellation and window-level release work');
}

{
 const {input,game,touch,stick,look,up,down,press,move}=fixture();
 press(stick,1,50,14);press(look,2,100,100);press(down,3);press(up,4);
 assert(touch.held('KeyC'));assert(touch.held('Space'));assert(touch.hit('KeyC'));assert(touch.hit('Space'));
 touch.endFrame();assert(!touch.hit('KeyC'));assert(!touch.hit('Space'));assert(touch.held('KeyC'));
 down.emit('pointerup',{pointerId:3});assert(!touch.held('KeyC'));assert(touch.held('Space'));assert(stick.hasPointerCapture(1));assert(look.hasPointerCapture(2));
 up.emit('lostpointercapture',{pointerId:4});assert(!touch.held('Space'));assert.equal(up.attributes.get('aria-pressed'),'false');
 press(down,5);down.emit('pointerup',{pointerId:5});assert(touch.hit('KeyC'),'A quick tap between simulation frames must remain observable once');assert(!touch.held('KeyC'));touch.endFrame();assert(!touch.hit('KeyC'));
 press(up,6);game.app.player.mode='deck';touch.sync();assert(!touch.held('Space'));assert(!touch.hit('Space'));assert(!up.hasPointerCapture(6));assert(stick.hasPointerCapture(1));move(look,2,103,104);assert.deepEqual(input.look,{x:3,y:4});
 assert.deepEqual([...input.keys],['KeyW']);assert.deepEqual([...input.pressed],['KeyE']);touch.clear();assert.deepEqual([...input.keys],['KeyW']);assert.deepEqual([...input.pressed],['KeyE']);touch.dispose();
 checks.push('Held sea buttons support independent fingers, one-frame presses and quick taps; mode changes release only unavailable buttons; real keyboard keys and pressed events remain untouched');
}

const blockingStates=[
 ['pause',f=>f.game.owner='pause'],['letter panel',f=>f.game.owner='letter'],['transfer',f=>f.game.owner='transfer'],
 ['start page',f=>f.game.owner='start'],['CG',f=>f.game.cinematic.active=true],['portrait',f=>f.game.orientationSuspended=true],
 ['hidden',f=>f.doc.hidden=true],['disabled input',f=>f.input.enabled=false],['mobile menu',f=>f.game.mobileInterface={open:true}],
];
for(const [name,block]of blockingStates){
 const f=fixture(),{game,input,touch,stick,look,fast,down,root,press,move}=f;
 press(stick,1,86,14);press(look,2,100,100);move(look,2,108,110);press(down,3);fast.emit('click');assert(game.touchFast);
 block(f);assert.equal(touch.sync(),false,name);
 assert.deepEqual(game.joy,{x:0,y:0},name);assert.equal(game.lookPoint,null,name);assert.deepEqual(input.look,{x:0,y:0},name);assert(!game.touchFast,name);
 for(const [element,id]of [[stick,1],[look,2],[down,3]])assert(!element.hasPointerCapture(id),name);
 assert(!touch.held('KeyC'));assert(!touch.hit('KeyC'));
 press(stick,4,86,14);press(look,5);press(down,6);fast.emit('click');root.querySelector('#interact').emit('click');root.querySelector('#stop-fireworks').emit('click');
 assert.deepEqual(game.joy,{x:0,y:0});assert.equal(game.lookPoint,null);assert(!touch.held('KeyC'));assert(!game.touchFast);assert.equal(game.interactions,0);assert.equal(game.stops,0);
 assert.deepEqual([...input.keys],['KeyW']);assert.deepEqual([...input.pressed],['KeyE']);touch.dispose();
}
checks.push('Paused, letter, transfer, start, CG, portrait, hidden, disabled-input and mobile-menu states clear active movement/look/holds and refuse fresh pointers or action-button clicks');

for(const kind of ['blur','orientationchange','screen-orientation','visibilitychange']){
 const f=fixture(),{game,touch,stick,look,down,press}=f;press(stick,1,86,50);press(look,2);press(down,3);
 if(kind==='screen-orientation')f.win.screen.orientation.emit('change');else if(kind==='visibilitychange'){f.doc.hidden=true;f.doc.emit(kind)}else f.win.emit(kind);
 assert.deepEqual(game.joy,{x:0,y:0},kind);assert.equal(game.lookPoint,null,kind);assert(!touch.held('KeyC'),kind);assert(!stick.hasPointerCapture(1));assert(!look.hasPointerCapture(2));assert(!down.hasPointerCapture(3));touch.dispose();
}
checks.push('Window blur, both orientation event APIs and backgrounding release all captures immediately without waiting for another finger movement');

{
 const f=fixture(),{game,touch,stick,look,down,press}=f;
 stick.rejectCapture=true;press(stick,1,86,14);assert.deepEqual(game.joy,{x:0,y:0});stick.rejectCapture=false;press(stick,1,86,14);assert(stick.hasPointerCapture(1),'Capture failure must not leave a phantom owner');
 look.emit('pointerdown',{pointerId:2,button:2,clientX:100,clientY:100});assert(!look.hasPointerCapture(2),'Secondary mouse button must not claim a mobile control');
 press(down,3);f.unbindDown();assert(!touch.held('KeyC'));assert(!touch.hit('KeyC'));assert(!down.hasPointerCapture(3));assert.equal(down.onpointerdown,null);
 touch.dispose();assert.equal(stick.onpointerdown,null);assert.equal(look.onpointerdown,null);assert.equal(f.root.querySelector('#interact').onclick,null);
 assert([...f.win.listeners.values()].every(set=>set.size===0));assert([...f.doc.listeners.values()].every(set=>set.size===0));assert([...f.win.screen.orientation.listeners.values()].every(set=>set.size===0));
 assert.equal(touch.sync(),false);checks.push('Failed capture, right-click, dynamic button removal and full disposal cannot retain phantom pointer/key ownership or browser listeners');
}

console.log(JSON.stringify({status:'PASS',checks},null,2));
