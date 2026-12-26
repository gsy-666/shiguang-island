import {App,yieldToBrowser} from '../App.js';
import {EntryLoading} from './EntryLoading.js';
import './entry-loading.css';
import {ManorGame} from './Game.js';
import {LandscapeGate} from './LandscapeGate.js';
import {DeferredWhale} from './DeferredWhale.js';
import {EntryPreparation} from './EntryPreparation.js';
import {PerformanceReport} from './PerformanceReport.js';
import {enablePackedAssets,enableAssetRoutes,fetchAssetBytes,packingDiagnostics} from '../engine/loaders/AssetBytes.js';
import {prefetchMandatoryShoreAssets} from '../engine/loaders/ShoreAssets.js';
import {prefetchAssetBytes} from '../engine/loaders/AssetPrefetch.js';
import packedAssets from './startup-packed.json';
import packedOriginals from './startup-integrity.json';
import shoreTransport from './shore-transport.json';

const app=new App(),ui=new EntryLoading(app);app.strictPreparation=true;app.loadPreparation=phase=>ui.preparation(phase);app.villaMobilePerformance=matchMedia('(pointer: coarse)').matches||innerWidth<760;app.villaVillageExclusions=['A','B','S3'];app.extensionFootprints=[{x:28,z:-95.5,r:15,kind:'villa'},...[ [30,-84],[30.5,-78],[29.8,-72],[30.3,-66],[30,-60] ].map(([x,z])=>({x,z,r:2.2,kind:'shore-path'})),{x:30,z:-57,r:2.6,kind:'private-pier'}];window.__manorLoad={started:performance.now(),events:ui.events};
// Explicit diagnostic reference uses the original all-assets/two-pass entry.
// It changes no save data, model, texture, render scale or visual setting.
app.progressiveEntry=!(app.qs.has('diagnostics')&&app.qs.has('fullPreparation'));
app.performanceReport=new PerformanceReport(app,null,ui);
if(app.qs.has('diagnostics')&&app.qs.has('freshAssets')){
 const fetchOriginal=globalThis.fetch.bind(globalThis);
 globalThis.fetch=(input,options)=>{
  const url=new URL(typeof input==='string'||input instanceof URL?input:input.url,location.href);
  return fetchOriginal(input,url.origin===location.origin?{...options,cache:'reload'}:options);
 };
}
if(import.meta.env.PROD){enablePackedAssets(packedAssets,packedOriginals);enableAssetRoutes(shoreTransport)}
const characterRequest=new AbortController();
// Reserve the shore requests now so their normal consumers share this gate.
// Cloud noise is required before final scene compilation and needs the line first.
let releaseShoreDownloads,rejectShoreDownloads;
const shoreDownloadGate=new Promise((resolve,reject)=>{releaseShoreDownloads=resolve;rejectShoreDownloads=reject});
app.onCloudsStarted=ready=>Promise.resolve(ready).then(releaseShoreDownloads,rejectShoreDownloads);
// Fetch only bytes while WebGPU and the island are being prepared. Parsing and
// model creation retain their original place after the device is ready.
app.characterBuffer=fetchAssetBytes('birthday/traveler.glb',{signal:characterRequest.signal});
app.characterBuffer.catch(()=>{});
// Fetch mandatory bytes early; existing loaders own decoding and readiness.
const notePrefetchError=error=>(window.__manorLoad.prefetchErrors??=[]).push(String(error?.message||error));
prefetchAssetBytes('models/characters/joe-entry-v1.glb',{signal:characterRequest.signal}).then(()=>undefined).catch(notePrefetchError);
prefetchMandatoryShoreAssets({signal:characterRequest.signal,waitFor:shoreDownloadGate}).catch(notePrefetchError);
Object.defineProperty(window.__manorLoad,'packing',{enumerable:true,get:packingDiagnostics});
try{
 app.loadCharacterPhase=phase=>ui.characterStep(phase);
 document.querySelector('#fps').hidden=!app.qs.has('diagnostics');
 document.body.classList.toggle('manor-diagnostics',app.qs.has('diagnostics'));
 app.deferWhale=true;
 await app.init((p,text,until)=>ui.setLoading(p,text,until));
 delete app.onCloudsStarted;
 // Keep mobile output sharp on high-density screens; the scene renders at full
 // internal resolution. Cap output at 2x CSS pixels to bound GPU target memory.
 if(app.villaMobilePerformance)app.engine.setRenderScale(Math.min(2,Math.max(1,devicePixelRatio||1)));
 ui.setPhase('character','正在准备散步的角色','正在下载角色，并解析模型与动作。');
 const game=new ManorGame(app);window.__manor=game;app.entryGame=game;await game.init();delete app.characterBuffer;
 game.ready=false;game.root.inert=true;app.engine.domElement.inert=true;
 ui.miniGame?.focus?.();
 ui.setPhase('shore-assets','正在准备身边的海岸','正在准备脚下的路、附近景物与人物。');
 ui.scenePass=true;
 if(app.progressiveEntry){
  // These atlases used to compile and bake synchronously inside the first
  // render. Finish them in separate tasks before any player frame can use them.
  ui.setPhase('scene-textures','正在准备岛上的光与色','树叶、海岸与屋舍的纹理正在准备。');
  const textures=[app.vegetation?.leafAtlas,app.vegetation?.atlas,app.village.textures].filter(Boolean);
  for(const texture of textures)await texture.bakeAsync({yieldTask:yieldToBrowser});
 }
 if(app.progressiveEntry){app.entryPreparation=new EntryPreparation(app,game);await app.entryPreparation.entry()}
 else{
  await Promise.all([app.game.stand.ready,app.game.chandlery.ready,app.debris.scanned.promise,...app.game.vendors.map(v=>v.characterReady)]);
  if(!app.debris.scanned.ready||app.game.vendors.some(v=>!v.character)||!app.game.stand.group.getObjectByName('FishStandStall')||!app.game.chandlery.group.getObjectByName('ChandleryStall'))throw Error('Required shore assets did not finish');
  await app.precompile();
 }
 window.__manorLoad.shoreReady=performance.now();app.whaleLoader=new DeferredWhale(app,game);
 // Prime the complete scene before releasing the start overlay.
 ui.preparation('submit');
 for(let i=0;i<2;i++){await yieldToBrowser();app.frame(1/60);await app.gpu.pipelinesReady(null,{throwOnError:true});await app.gpu.queue.onSubmittedWorkDone()}
 window.__manorLoad.sceneReady=performance.now();app.performanceReport.markSceneReady();
 await ui.hideLoader();game.resetInput();game.ready=true;game.root.inert=false;app.engine.domElement.inert=false;
 game.landscapeGate=new LandscapeGate(game);game.welcome.focusEntry();
 window.__manorLoad.ready=performance.now();app.performanceReport.markReady();app.entryPreparation?.begin();app.start();
}catch(e){rejectShoreDownloads(e);characterRequest.abort();delete app.onCloudsStarted;delete app.characterBuffer;app.engine?.stop();console.error(e);ui.error(e);window.__manorLoad.failure=ui.diagnostics()}
