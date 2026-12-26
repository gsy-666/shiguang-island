import assert from 'node:assert/strict';
import {ArrivalPrimer} from '../src/manor-v1/ArrivalPrimer.js';
import {postcardFacts,TodayPostcard} from '../src/manor-v1/TodayPostcard.js';
const checks=[];
function check(name,fn){fn();checks.push(name)}
const pos=(x=0,z=0)=>({x,z});
check('actions advance in order without time or save writes',()=>{const p=new ArrivalPrimer();p.update(pos(),0,true);for(let i=1;i<5;i++)p.update(pos(i*.5),0,true);assert.equal(p.step,'look');p.update(pos(2),.4,true);assert.equal(p.step,'interact');p.interacted=true;assert.equal(p.step,'done')});
check('pause and transfers cannot satisfy walking',()=>{const p=new ArrivalPrimer();p.update(pos(),0,true);p.update(pos(40),2,false);p.update(pos(50),2,true);p.update(pos(100),2,true);assert.equal(p.walked,0);assert.equal(p.turned,0)});
check('yaw wrap uses the short rotation',()=>{const p=new ArrivalPrimer();p.update(pos(),Math.PI-.01,true);p.update(pos(),-Math.PI+.01,true);assert.ok(Math.abs(p.turned-.02)<1e-8)});
check('dismiss and returning saves leave coaching off',()=>{for(const p of [new ArrivalPrimer(false),new ArrivalPrimer()]){p.dismiss();p.update(pos(),0,true);p.update(pos(.5),1,true);assert.equal(p.walked,0);assert.equal(p.enabled,false)}});
function game(){return{birthdayCompleted:true,owner:'play',config:{recipient:'测试寿星',sender:'测试作者',futureNote:'原有的祝福'},story:{selectedFlower:'pink',birthdayStarColor:'blue',birthdayWishText:'PRIVATE_DRAFT',letter:'PRIVATE_LETTER'},memorial:{progress:{},album:[]}}}
check('only completed choices appear and private drafts stay private',()=>{const g=game(),before=JSON.stringify(g);const f=postcardFacts(g);assert.deepEqual(f.choices,[]);assert.equal(f.marks.length,1);assert.equal(f.message,g.config.futureNote);assert.ok(!JSON.stringify(f).includes('PRIVATE_'));assert.equal(JSON.stringify(g),before);g.story.flowerPlanted=true;g.story.birthdayStarDiscovered=true;assert.deepEqual(postcardFacts(g).choices,['浅粉色小花','海蓝色星光']);g.config.futureNote='【待作者填写】';assert.equal(postcardFacts(g).message,'')});
// A controlled encoder exercises the real async export controller without WebGPU.
let encode,failBitmap=false;
const ctx=new Proxy({measureText:s=>({width:s.length*20})},{get:(o,k)=>o[k]||(()=>{})});
globalThis.document={hidden:false,createElement:()=>({getContext:()=>ctx,toBlob:cb=>{encode=cb}})};
globalThis.createImageBitmap=async()=>{if(failBitmap)throw Error('decode failed');return{width:100,height:100,close(){}}};
function fixture(){const g=game(),node={innerHTML:'',classList:{add(){}},querySelector:()=>({focus(){}}),setAttribute(){}};g.root={querySelector:()=>node};let shows=0;const m={game:g,token:0,releaseAlbum(){},releaseExport(){},panel(){this.token++;g.owner='memories'},showExport(blob){shows++;this.token++;assert.ok(blob.size)}};g.memorial=m;m.progress={};m.album=[];const p=new TodayPostcard(m);return{g,m,p,get shows(){return shows}}}
const blob=new Blob(['fixture-png'],{type:'image/png'});
{
 const f=fixture(),promise=f.p.open();f.g.owner='pause';encode(blob);await promise;
 check('async result waits for resume',()=>{assert.equal(f.shows,0);assert.ok(f.p.pending);assert.equal(f.g.owner,'pause');f.g.owner='memories';f.p.flush();assert.equal(f.shows,1);assert.equal(f.m.busy,false)});
}
{
 const f=fixture(),promise=f.p.open();f.m.token++;f.g.owner='play';encode(blob);await promise;
 check('closing invalidates a late result',()=>{f.p.flush();assert.equal(f.shows,0);assert.equal(f.p.pending,null);assert.equal(f.g.owner,'play')});
}
{
 const f=fixture(),promise=f.p.open();document.hidden=true;encode(blob);await promise;
 check('hidden and orientation suspension keep the result pending',()=>{assert.equal(f.shows,0);document.hidden=false;f.g.orientationSuspended=true;f.p.flush();assert.equal(f.shows,0);f.g.orientationSuspended=false;f.p.flush();assert.equal(f.shows,1)});
}
{
 const f=fixture(),promise=f.p.open();encode(null);await promise;
 check('failed encoding offers retry without exporting',()=>{assert.equal(f.shows,0);assert.equal(f.m.busy,false);assert.match(f.g.root.querySelector().innerHTML,/重新生成/)});
}
console.log(JSON.stringify({status:'pass',checks:checks.length,names:checks},null,2));
