import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createInvitationSession} from '../src/manor-v1/InvitationSession.js';
import {cinematicProgress} from '../src/manor-v1/CinematicTriggers.js';

// Run the production start handler: audio is the controlled async boundary,
// rather than a duplicated implementation of invitation/start decisions.
const gameSource=fs.readFileSync(new URL('../src/manor-v1/Game.js',import.meta.url),'utf8');
const match=gameSource.match(/r\.querySelector\('#begin'\)\.onclick=(async)?\(\)=>\{([\s\S]*?)\n  \};r\.querySelector/);
assert(match,'Review source extraction after changing the actual start handler');
const Handler=match[1]?Object.getPrototypeOf(async function(){}).constructor:Function;
const begin=new Handler('r','document',match[2]);
const checks=[];
async function check(name,fn){await fn();checks.push(name)}
function fixture(){
 let resolveAudio,rejectAudio;
 const audio=new Promise((resolve,reject)=>{resolveAudio=resolve;rejectAudio=reject}),document={hidden:false},start={hidden:false};
 const films=[],voices=[],writes=[],calls={audio:0,reset:0,focus:0,whale:0};
 const session=createInvitationSession('?invite=xxx-2026');
 const game={ready:true,owner:'start',orientationSuspended:false,saved:{raw:{}},events:[],invitationSession:session,
  welcome:{canBegin:()=>true,wantsInvitationFilm:()=>true},
  app:{audio:{resume:()=>audio},whaleLoader:{begin(){calls.whale++}},engine:{domElement:{focus(){calls.focus++}}}},
  music:{start(){calls.audio++;return audio}},save(){writes.push(JSON.parse(JSON.stringify(this.saved.raw)));return true},resetInput(){calls.reset++},
  cinematic:{active:false,paused:false,play(key,options){films.push({key,options});this.active=true;game.owner='cinematic';return true},pause(){this.paused=true}},
  voice:{play(key){voices.push(key)}}};
 return{game,start,document,films,voices,writes,calls,resolveAudio,rejectAudio,click:()=>begin.call(game,{querySelector:()=>start},document)};
}
await check('the actual first-start handler begins the film in the click even while audio is pending',async()=>{
 const f=fixture(),returned=f.click();
 assert.equal(f.films.length,1);assert.equal(f.game.owner,'cinematic');assert(f.start.hidden);assert.equal(f.calls.audio,1);assert.equal(f.voices.length,0);
 assert.equal(f.films[0].key,'invitation');assert.deepEqual(f.films[0].options,{after:'invitation'});assert(f.game.invitationSession.hasEntered(f.writes[0]));
 f.document.hidden=true;f.game.cinematic.pause();f.resolveAudio();await returned;await Promise.resolve();
 assert(f.game.cinematic.active);assert(f.game.cinematic.paused);assert.equal(f.game.owner,'cinematic');assert.equal(f.films.length,1);assert.equal(f.voices.length,0);assert.equal(f.calls.focus,0);
 f.document.hidden=false;assert(f.game.cinematic.paused,'Foregrounding alone must not undo the pause');
});
await check('sealed, hidden, portrait, not-ready and non-start pages cannot consume the invitation or start audio',async()=>{
 for(const change of[f=>f.game.welcome.canBegin=()=>false,f=>f.document.hidden=true,f=>f.game.orientationSuspended=true,f=>f.game.ready=false,f=>f.game.owner='pause']){
  const f=fixture();change(f);await f.click();f.resolveAudio();assert.equal(f.writes.length,0);assert.equal(f.films.length,0);assert.equal(f.voices.length,0);assert.equal(f.calls.audio,0);assert.equal(f.calls.whale,0);assert(!f.start.hidden);assert(!f.game.invitationSession.hasEntered(f.game.saved.raw));
 }
});
await check('repeated clicks and late audio rejection never replay or cancel the opening',async()=>{
 const f=fixture();f.click();f.click();assert.equal(f.films.length,1);assert.equal(f.writes.length,1);f.rejectAudio(Error('permission denied'));await Promise.resolve();await Promise.resolve();assert(f.game.cinematic.active);assert.equal(f.game.owner,'cinematic');assert.equal(f.voices.length,0);
});
await check('audio exceptions and an unavailable film still hand back to the playable island',async()=>{
 for(const synchronous of[false,true]){
  const f=fixture();f.game.cinematic.play=()=>false;if(synchronous)f.game.music.start=()=>{throw Error('audio unavailable')};
  await f.click();assert.equal(f.game.owner,'play');assert.deepEqual(f.voices,['arrival']);assert.equal(f.calls.focus,1);assert(f.start.hidden);f.resolveAudio();
 }
});
// Minimal document plumbing lets the actual welcome constructor run. It does
// not approximate browser rendering or mark visual/accessibility acceptance.
class Element{
 constructor(){this.nodes=new Map();this.children=[];this.hidden=false;this.style={};this.classList={add(){},remove(){},toggle(){}}}
 get firstChild(){return this.children[0]||null}
 append(...nodes){for(const node of nodes){if(node.parent){const i=node.parent.children.indexOf(node);if(i>=0)node.parent.children.splice(i,1)}node.parent=this;this.children.push(node)}}
 prepend(node){this.append(node);this.children.unshift(this.children.pop())}
 after(node){this.parent?.append(node)}before(node){this.parent?.append(node)}
 querySelector(key){if(!this.nodes.has(key)){const node=new Element();this.nodes.set(key,node);this.append(node)}return this.nodes.get(key)}
 querySelectorAll(){return[]}setAttribute(){}addEventListener(){}focus(){globalThis.document.activeElement=this}
}
globalThis.document={hidden:false,createElement:()=>new Element(),createTextNode:()=>new Element(),addEventListener(){}};
const welcomeSource=fs.readFileSync(new URL('../src/manor-v1/WelcomeExperience.js',import.meta.url),'utf8').replace("import './welcome.css';",'').replace(/from '(.+?)'/g,(_,path)=>'from '+JSON.stringify(new URL(path,new URL('../src/manor-v1/WelcomeExperience.js',import.meta.url)).href));
const {WelcomeExperience}=await import('data:text/javascript;base64,'+Buffer.from(welcomeSource).toString('base64'));
function welcomeGame(raw,search='?invite=xxx-2026'){
 return{owner:'start',orientationSuspended:false,invitationSession:createInvitationSession(search),config:{recipient:'XXX',sender:'关山月'},story:raw.story||{},saved:{raw,position:raw.position||null},cinematic:{seen:new Set(cinematicProgress(raw.cinematics).seen)},root:new Element(),journey:{detail:new Element()},app:{engine:{domElement:new Element()}}};
}
function actualWelcomeFixture(raw){
 const f=fixture(),g=f.game;
 g.saved={raw,position:raw.position||null};g.story=raw.story||{};g.config={recipient:'XXX',sender:'关山月'};
 g.root=new Element();g.journey={detail:new Element()};g.cinematic.seen=new Set(cinematicProgress(raw.cinematics).seen);
 g.voice.controls=()=>'';
 g.welcome=new WelcomeExperience(g);return f;
}
await check('saving only initial settings does not consume the envelope, opening film or first-walk guide',()=>{
 const raw={version:4,position:[55,2.8,-55],cinematics:{auto:false,seen:[]}},g=welcomeGame(raw),welcome=new WelcomeExperience(g);g.welcome=welcome;
 assert(welcome.sealed);assert.equal(welcome.canBegin(),false);assert(welcome.primer.enabled);assert.equal(welcome.wantsInvitationFilm(),false);
 welcome.openInvitation();assert.equal(welcome.canBegin(),true);assert(welcome.primer.enabled);assert(welcome.wantsInvitationFilm());assert.equal(g.saved.raw.invitation,undefined);
});
await check('dedicated returning progress disables initial coaching while the ordinary-position policy remains compatible',()=>{
 const session=createInvitationSession('?invite=xxx-2026'),g=welcomeGame({position:[55,2.8,-55],invitation:session.enteredProgress()}),welcome=new WelcomeExperience(g);
 assert(!welcome.sealed);assert(!welcome.primer.enabled);assert(welcome.wantsInvitationFilm());assert(welcome.canBegin());
 assert(!new WelcomeExperience(welcomeGame({position:[55,2.8,-55]},'')).primer.enabled);
 assert(new WelcomeExperience(welcomeGame({},'')).primer.enabled);
});
await check('an entered invitation with an old auto:false preference still starts its unseen opening once',async()=>{
 const session=createInvitationSession('?invite=xxx-2026');
 const f=actualWelcomeFixture({position:[55,2.8,-55],invitation:session.enteredProgress(),cinematics:{auto:false,seen:[]}});
 assert(!f.game.welcome.sealed);assert(f.game.welcome.wantsInvitationFilm());
 await f.click();await f.click();f.resolveAudio();
 assert.equal(f.films.length,1);assert.equal(f.films[0].key,'invitation');assert.equal(f.game.owner,'cinematic');assert.equal(f.voices.length,0);
});
await check('a seen invitation is not forced again on return even with an old auto:false preference',async()=>{
 const session=createInvitationSession('?invite=xxx-2026');
 const f=actualWelcomeFixture({position:[55,2.8,-55],invitation:session.enteredProgress(),cinematics:{auto:false,seen:['invitation']}});
 assert(!f.game.welcome.sealed);assert(!f.game.welcome.wantsInvitationFilm());
 await f.click();f.resolveAudio();assert.equal(f.films.length,0);assert.deepEqual(f.voices,['arrival']);assert.equal(f.game.owner,'play');
});
await check('an actual sealed invitation cannot start the film until the letter is opened and entry is chosen',async()=>{
 const f=actualWelcomeFixture({cinematics:{auto:false,seen:[]}});
 assert(f.game.welcome.sealed);assert(!f.game.welcome.wantsInvitationFilm());
 await f.click();assert.equal(f.films.length,0);assert.equal(f.writes.length,0);assert.equal(f.calls.audio,0);assert.equal(f.game.owner,'start');
 f.game.welcome.openInvitation();assert(f.game.welcome.wantsInvitationFilm());assert.equal(f.films.length,0);
 await f.click();f.resolveAudio();assert.equal(f.films.length,1);assert.equal(f.films[0].key,'invitation');assert.equal(f.game.owner,'cinematic');
});
console.log(JSON.stringify({status:'PASS',checks:checks.length,names:checks,method:'Actual Game start handler and WelcomeExperience constructor, with controlled audio and minimal DOM'},null,2));
