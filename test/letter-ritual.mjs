import assert from'node:assert/strict';
import{LetterRitual,letterRitualIdentity,LETTER_OPEN_SECONDS,LETTER_CLOSE_SECONDS}from'../src/manor-v1/LetterRitual.js';

const html='<div class="letter-toolbar"><span>私人藏信</span><button class="letter-dismiss" data-action="close">关闭</button></div><div class="letter-scroll" tabindex="0"><article class="letter-sheet"><h2>留给你的生日祝福</h2><p>作者原文</p></article></div>';
function harness({story={},save=true,reduced=false}={}){
 let now=0;
 const styles=new Map(),classes=new Set(),nodes=new Map(),renders=[];
 const node=selector=>{if(!nodes.has(selector))nodes.set(selector,{disabled:false,focus(){this.focused=true},textContent:''});return nodes.get(selector)};
 const panel={classList:{add(...values){values.forEach(value=>classes.add(value))},remove(...values){values.forEach(value=>classes.delete(value))}},setAttribute(){},querySelector:node,querySelectorAll:()=>[...nodes.values()],style:{setProperty:(key,value)=>styles.set(key,value),removeProperty:key=>styles.delete(key)}};
 const game={story,owner:'play',config:{recipient:'XXX',sender:'关山月'},app:{},music:{volume:.5},root:{querySelector:()=>panel},memorial:{view:'future'},saveCalls:0,save(){this.saveCalls++;return save}};
 const ritual=new LetterRitual(game,{now:()=>now,reduced:()=>reduced});
 const render=owner=>markup=>{game.owner=owner;renders.push(markup)};
 const present=(owner='letter',markup=html)=>ritual.present(markup,owner,render(owner));
 const advance=(seconds,paused=false)=>{now+=seconds*1000;ritual.update(1/60,paused)};
 return{game,ritual,renders,present,advance,styles,classes,nodes};
}

assert.equal(letterRitualIdentity(html,'letter'),'birthday');
assert.equal(letterRitualIdentity(html,'memories','future'),'future');
assert.equal(letterRitualIdentity(html,'memories','voucher'),'voucher');
assert.equal(letterRitualIdentity(html,'epilogue'),null,'epilogue pagination must not be enveloped');
assert.equal(letterRitualIdentity('<h2>相册</h2>','memories','future'),null);

{
 const h=harness();assert.equal(h.present(),true);assert.equal(h.ritual.state,'sealed');assert.equal(h.game.saveCalls,0);assert.equal(h.game.story.letterRead,undefined);
 assert.match(h.renders.at(-1),/XXX<span>亲启/);assert.match(h.renders.at(-1),/letter-ritual-open/);
 h.ritual.action('letter-ritual-open');h.advance(LETTER_OPEN_SECONDS/2);
 assert.equal(h.ritual.state,'opening');assert.equal(h.game.saveCalls,0,'do not mark read before reveal');
 h.advance(LETTER_OPEN_SECONDS/2+.01);assert.equal(h.ritual.state,'reading');assert.equal(h.game.story.letterRead,true);assert.equal(h.game.story.letterRitualRead.birthday,true);assert.match(h.renders.at(-1),/作者原文/);
 const before=h.renders.length;h.advance(10);assert.equal(h.renders.length,before,'no duplicate reveal');assert.equal(h.game.saveCalls,1);
 h.present();assert.equal(h.ritual.state,'reading','read letters go directly to paper');assert.equal(h.game.saveCalls,1);
 h.ritual.action('letter-ritual-replay');assert.equal(h.ritual.state,'sealed');
 h.ritual.action('letter-ritual-skip');assert.equal(h.ritual.state,'reading');
}
{
 const h=harness();h.present();h.ritual.action('letter-ritual-open');h.advance(.25);
 const before=h.styles.get('--letter-emerge');h.game.owner='pause';h.ritual.suspend();h.advance(90,true);assert.equal(h.ritual.state,'opening');assert.equal(h.styles.get('--letter-emerge'),before);
 h.game.owner='letter';h.ritual.resetClock();h.advance(.2);assert.equal(h.ritual.state,'opening');h.advance(.7);assert.equal(h.ritual.state,'reading');
}
{
 const h=harness();h.present();h.ritual.action('letter-ritual-open');h.advance(.2);
 assert.equal(h.present('time','<h2>时间</h2>'),false);const before=h.renders.length;h.advance(60);
 assert.equal(h.renders.length,before,'replaced panel cannot receive an old letter');assert.equal(h.game.saveCalls,0);
}
{
 const h=harness();h.present();h.ritual.action('letter-ritual-open');let closed=0;
 assert.equal(h.ritual.close(()=>closed++),true);assert.equal(closed,1);h.advance(10);assert.equal(h.ritual.state,'idle');assert.equal(h.game.saveCalls,0);
}
{
 const h=harness({story:{letterRitualRead:{birthday:true}}});h.present();let closed=0;
 h.ritual.close(()=>closed++);assert.equal(h.ritual.state,'closing');h.advance(.2);assert.equal(closed,0);
 h.ritual.close(()=>closed+=10);h.advance(LETTER_CLOSE_SECONDS);assert.equal(closed,1,'repeated close keeps one continuation');assert.equal(h.ritual.state,'idle');
}
{
 const h=harness({story:{letterRitualRead:{birthday:true}}});h.present();let closed=0;h.ritual.close(()=>closed++);h.present('time','<h2>时间</h2>');h.advance(3);assert.equal(closed,0,'replacement cancels the close continuation');
}
{
 const h=harness({save:false});h.present();h.ritual.action('letter-ritual-skip');assert.equal(h.ritual.state,'reading');assert.equal(h.game.story.letterRead,undefined);assert.equal(h.game.story.letterRitualRead,undefined);h.present();assert.equal(h.ritual.state,'sealed','failed storage does not suppress future first-open');
}
{
 const h=harness({reduced:true});h.present();h.ritual.action('letter-ritual-open');assert.equal(h.ritual.state,'reading');let closed=false;h.ritual.close(()=>closed=true);assert.equal(closed,true,'reduced motion closes without 3D movement');
}
{
 const h=harness();h.present('memories');h.ritual.action('letter-ritual-skip');assert.equal(h.game.story.letterRitualRead.future,true);assert.equal(h.game.story.letterRead,undefined,'future letter does not mark birthday letter');h.game.memorial.view='messages';h.present('memories');assert.equal(h.ritual.state,'sealed');
}
{
 const h=harness();h.present();h.game.owner='pause';h.ritual.action('letter-ritual-open');assert.equal(h.ritual.state,'sealed','hidden/pause owners cannot open a letter');assert.equal(h.ritual.playPaper(),false,'missing audio never blocks reading');
}
{
 const h=harness({story:{letterRead:true,letterRitualRead:{birthday:true},afterPartyEntered:true}});
 h.game.config.epilogueLetter='热闹之后，海风还在。';h.present();assert.equal(h.ritual.state,'reading');assert.equal(h.game.story.epilogueLetterRead,true,'a revisited birthday letter can reveal newly available after-party text');
}
{
 globalThis.document={hidden:false};
 const h=harness();h.present();h.ritual.action('letter-ritual-open');h.advance(.2);document.hidden=true;h.advance(60);assert.equal(h.ritual.state,'opening');document.hidden=false;h.ritual.resetClock();h.advance(.2);assert.equal(h.ritual.state,'opening');
 delete globalThis.document;
}
{
 const nodes=[],param=()=>({setValueAtTime(){},linearRampToValueAtTime(){}});
 const make=()=>{const node={connect(target){this.target=target},disconnect(){this.disconnected=true},start(){},stop(){this.stopped=true},frequency:{value:0},Q:{value:0},gain:param()};nodes.push(node);return node};
 const ctx={state:'running',currentTime:0,sampleRate:8000,createBuffer:(_,size)=>({getChannelData:()=>new Float32Array(size)}),createBufferSource:make,createBiquadFilter:make,createGain:make};
 const h=harness();h.game.app.audio={ctx,limiter:{}};h.present();
 for(const [object,key,value]of[[h.game.music,'muted',true],[h.game.music,'paused',true],[h.game.music,'gamePaused',true],[h.game.music,'volume',0],[h.game.app.audio,'muted',true],[ctx,'state','suspended'],[h.game,'owner','pause']]){
  const previous=object[key];object[key]=value;assert.equal(h.ritual.playPaper(),false);object[key]=previous;
 }
 assert.equal(nodes.length,0);assert.equal(h.ritual.playPaper(),true);assert.equal(h.ritual.voices.size,1);assert.equal(nodes[2].target,h.game.app.audio.limiter);h.ritual.suspend();assert.equal(h.ritual.voices.size,0);assert(nodes.every(node=>node.disconnected));
}
console.log('letter-ritual: identity, first/repeat/skip, pause/hidden clocks, replacement, close, save failure, reduced motion, epilogue revisit and audio guards passed');
