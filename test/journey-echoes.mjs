import assert from 'node:assert/strict';
import * as E from '../src/engine/index.js';
import {TerrainData} from '../src/world/TerrainData.js';
import {villaFixture} from '../tools/manor-v1/scene-audit.mjs';
import {journeyEchoes,selectedJourneyFlower,sunEchoSVG} from '../src/manor-v1/JourneyEchoes.js';
import {postcardFacts,createTodayPostcard} from '../src/manor-v1/TodayPostcard.js';
import {BirthdayEpilogue} from '../src/manor-v1/BirthdayEpilogue.js';

const checks=[];
const game=()=>({birthdayCompleted:true,owner:'play',story:{},config:{recipient:'XXX',sender:'关山月',futureNote:'愿每一天，都有值得期待的小小光亮。\n\n——关山月'},memorial:{progress:{},album:[]}});
{
 const g=game();g.story={selectedFlower:'pink',sunConstellationSeen:false,birthdayWishText:'PRIVATE_WISH',letter:'PRIVATE_LETTER'};const before=JSON.stringify(g);
 assert.equal(selectedJourneyFlower(g.story),null);assert.equal(journeyEchoes(g).constellation,false);assert.equal(journeyEchoes(g).records.length,1);assert.doesNotMatch(JSON.stringify(postcardFacts(g)),/PRIVATE_/);assert.equal(JSON.stringify(g),before);
 for(const flower of['pink','blue','daisy']){g.story.flowerPlanted=true;g.story.selectedFlower=flower;assert.equal(selectedJourneyFlower(g.story).id,flower)}
 g.story.selectedFlower='missing';assert.equal(selectedJourneyFlower(g.story),null);assert(!journeyEchoes(g).records.some(r=>r.id==='flower'));
 g.story.sunConstellationSeen='true';assert.equal(journeyEchoes(g).constellation,false);assert(!journeyEchoes(g).records.some(r=>r.id==='sun-constellation'));
 g.story.sunConstellationSeen=true;assert(journeyEchoes(g).constellation);assert.equal(journeyEchoes(g).records.filter(r=>r.id==='sun-constellation').length,1);
 assert.equal((sunEchoSVG().match(/fill="currentColor"\/>/g)||[]).length,7); // Six earned stars plus their centre.
 checks.push('Only completed, valid choices become keepsakes; absent, invalid and partial saves never acquire a flower or completed sun, and private drafts stay excluded');
}
{
 const {villa}=await villaFixture(new TerrainData()),s=villa.togetherSetting,count=villa.colliders.length;
 assert.equal(s.flowerEcho.visible,false);assert.equal(s.solids.length,5);
 for(const selectedFlower of['pink','blue','daisy']){
  const restored=JSON.parse(JSON.stringify({flowerPlanted:true,selectedFlower}));assert.equal(s.applyStory(restored),selectedFlower);assert(s.flowerEcho.visible);assert.deepEqual([...s.flowerGroups].filter(([,g])=>g.visible).map(([id])=>id),[selectedFlower]);
  const bounds=new E.Box3().setFromObject(s.flowerEcho);assert(bounds.min.y>=s.ground.floor+.6325);assert(bounds.min.x>27.4-.245&&bounds.max.x<27.4+.245);assert(bounds.min.z>-73.82-.29&&bounds.max.z<-73.82+.29);
 }
 assert.equal(s.applyStory({selectedFlower:'blue'}),null);assert(!s.flowerEcho.visible);assert([...s.flowerGroups.values()].every(g=>!g.visible));assert.equal(villa.colliders.length,count);
 checks.push('Actual 3D flower variants restore from saved choice, stay wholly above/inside the existing table, clear on a new journey and add no collider');
}
{
 const g=game();let saves=0,films=0,html='';g.cruise={active:false};g.welcome=g.walkbook={dismiss(){}};g.root={querySelector:()=>({classList:{add(){}}})};g.panel=(value,owner)=>{html=value;g.owner=owner};g.save=()=>{saves++;return true};g.openEpilogueFilm=()=>{films++;return true};
 const ep=new BirthdayEpilogue(g);assert(ep.open());assert.equal(films,1);assert.equal(html,'');assert.equal(saves,0);
 assert(ep.open({skipFilm:true}));assert.equal(films,1);ep.action('epilogue-next');assert.equal(saves,0);ep.action('epilogue-next');assert.equal(saves,1);assert.doesNotMatch(html,/data-echo="(?:flower|constellation)"/);
 g.story.flowerPlanted=true;g.story.selectedFlower='blue';g.story.sunConstellationSeen=true;ep.draw();assert.match(html,/data-echo="flower"/);assert.match(html,/蓝紫色小花/);assert.match(html,/data-echo="constellation"/);assert.match(html,/六颗星/);assert.match(html,/<svg/);
 g.story.sunConstellationSeen=false;ep.draw();assert.doesNotMatch(html,/data-echo="constellation"|六颗星/);
 checks.push('Epilogue waits for the film callback without marking completion; resume skips recursion and final-page illustrations reflect earned facts only');
}
{
 const g=game();g.story={flowerPlanted:true,selectedFlower:'pink',sunConstellationSeen:true,birthdayStarDiscovered:true,birthdayStarColor:'blue',togetherSeatSeen:true,letterRead:true,fireworksCompleted:true,sunriseSeen:true,birthdayWishText:'PRIVATE_WISH'};g.memorial.progress.cardClaimed=true;g.memorial.album=[{}];g.memorial.record={blob:new Blob(['fixture-photo'])};
 const texts=[],images=[];let bitmapClosed=0,canvas;
 const ctx=new Proxy({measureText:s=>({width:s.length*23}),fillText:(...args)=>texts.push(args),drawImage:(...args)=>images.push(args)},{get:(o,key)=>o[key]||(()=>{})});
 globalThis.document={createElement:()=>canvas={getContext:()=>ctx,toBlob:cb=>cb(new Blob(['encoded-card'],{type:'image/png'}))}};
 globalThis.createImageBitmap=async()=>({width:1920,height:1080,close(){bitmapClosed++}});
 const result=await createTodayPostcard(g),facts=postcardFacts(g);assert.equal(result.marks,10);assert.equal(result.flower,'pink');assert.equal(result.constellation,true);assert.equal(result.hasPhoto,true);assert.equal(canvas.width,1080);assert.equal(canvas.height,1640);assert.equal(bitmapClosed,1);assert.equal(images.length,1);
 for(const mark of facts.marks)assert(texts.some(([text])=>text===mark),mark+' missing from exported card');
 assert(texts.some(([text])=>text==='生日星 · 海蓝色星光'));
 assert.equal(texts.filter(([text])=>text==='——关山月').length,1);assert.doesNotMatch(texts.map(t=>t[0]).join('\n'),/PRIVATE_WISH/);assert(texts.every(([,x,y])=>x>=32&&x<=1048&&y>=32&&y<1608));
 const signature=texts.find(([text])=>text==='——关山月');assert(signature[2]>Math.max(...texts.filter(([text])=>facts.marks.includes(text)).map(t=>t[2])));
 delete g.memorial.record;g.memorial.album=[];g.story={};texts.length=0;images.length=0;
 const fresh=await createTodayPostcard(g);assert.equal(fresh.flower,null);assert.equal(fresh.constellation,false);assert.equal(fresh.hasPhoto,false);assert.equal(images.length,0);assert.doesNotMatch(texts.map(t=>t[0]).join('\n'),/六颗星|亲手连起的小太阳|浅粉色小花/);
 checks.push('Real postcard encoder draws all ten completed moments plus the actual photo, releases the bitmap, keeps exactly one unclipped signature and omits unearned souvenirs on a fresh journey');
}
console.log(JSON.stringify({status:'PASS',checks:checks.length,names:checks},null,2));
