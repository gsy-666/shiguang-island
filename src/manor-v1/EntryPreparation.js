import {entryCharacters,approachingPendingCharacter,planarDistance} from './EntryRegions.js';
import {ScenePreparation} from './ScenePreparation.js';

export class EntryPreparation{
 constructor(app,game){this.app=app;this.game=game;this.materials=new ScenePreparation(app);this.vendors=app.game.vendors;this.active=false;this.pending=null;this.events=[];this.waitingFor=null;this.retryAt=0;
  const button=document.createElement('button');button.id='shore-retry';button.hidden=true;button.textContent='重试岸边景物';button.onclick=()=>this.retry();game.root.querySelector('#resume').after(button);this.retryButton=button;
 }
 async entry(){
  const near=entryCharacters(this.vendors,this.app.player.position);
  this.events.push({phase:'entry-selection',at:performance.now(),required:near.map(v=>v.name),deferred:this.vendors.filter(v=>!near.includes(v)).map(v=>v.name)});
  // Collision-bearing scenery remains mandatory. Its visual geometry and collision
  // have shared atlases, so delaying it would create invisible obstacles.
  let shoreReady=false;
  const shore=Promise.all([this.app.game.stand.ready,this.app.game.chandlery.ready,this.app.debris.scanned.promise,...near.map(v=>v.startCharacter())]).then(()=>{
   if(!this.app.debris.scanned.ready||!this.app.game.stand.group.getObjectByName('FishStandStall')||!this.app.game.chandlery.group.getObjectByName('ChandleryStall')||near.some(v=>!v.character))throw Error('Nearby shore assets did not finish');
   shoreReady=true;this.events.push({phase:'shore-assets-complete',at:performance.now()});
  });
  // The island and villa are already available. Compile them while complete
  // shore assets download, without advancing simulation or admitting the player.
  this.game.camera?.(0);
  const early=this.materials.early(this.app.player.position).then(()=>{
   this.events.push({phase:'early-materials-complete',at:performance.now()});
   if(!shoreReady)this.app.loadPreparation?.('shore-assets');
  });
  await Promise.all([shore,early]);
  // Late models add meshes after the early snapshot. Re-select at the final
  // camera and prepare every newly required mesh before the first warm-up frame.
  this.game.update(0);this.game.camera?.(0);await this.materials.entry(this.app.player.position);
 }
 begin(){this.active=true;this.nextAt=performance.now()+400}
 get complete(){return this.vendors.every(v=>v.characterState==='ready')&&this.materials.finished}
 load(v){
  if(this.pending)return this.pending;
  this.events.push({phase:'character-start',name:v.name,at:performance.now()});
  this.pending=v.startCharacter(model=>this.materials.character(v,model)).then(()=>{this.events.push({phase:'character-ready',name:v.name,at:performance.now()});return true},e=>{this.events.push({phase:'character-failed',name:v.name,message:e.message,at:performance.now()});console.error('Deferred shore character:',e);this.retryButton.hidden=false;return false}).finally(()=>{this.pending=null;this.refreshWait()});
  return this.pending;
 }
 update(){
  if(!this.active||document.hidden||this.game.orientationSuspended||performance.now()<this.nextAt)return;
  this.refreshWait();
  if(this.materials.pending)return;
  // Welcome/pause are good preparation windows; movie and interaction playback
  // keep their bandwidth/CPU priority. Fetch one complete character at a time.
  if(this.game.cinematic?.active||!['start','play','pause','region'].includes(this.game.owner))return;
  this.materials.step();this.nextAt=performance.now()+120;
  if(this.materials.error){this.retryButton.hidden=false;this.retryButton.textContent='重新进入，准备画面'}
  if(this.pending)return;
  const next=this.vendors.filter(v=>v.characterState==='waiting').sort((a,b)=>planarDistance(a.position,this.app.player.position)-planarDistance(b.position,this.app.player.position))[0];
  if(next){this.load(next);return}
 }
 guardMovement(old,next){
  const v=approachingPendingCharacter(this.vendors,old,next);if(!v)return false;
  next.copy(old);this.waitingFor=v;
  this.game.panel('<small>沿海岸慢慢走</small><h2>这边的景物正在准备</h2><p id="region-status" role="status">完整的人物和材质准备好后，就可以继续靠近。也可以先回海边散步。</p><div class="manor-actions"><button id="region-continue" disabled>准备中…</button><button id="region-retry" hidden disabled>重新准备</button><button data-action="close">先在海边散步</button></div>','region');
  this.game.root.querySelector('#region-continue').onclick=()=>{if(v.characterState==='ready')this.game.closePanel()};
  this.game.root.querySelector('#region-retry').onclick=()=>this.retry();
  this.refreshWait();return true;
 }
 refreshWait(){
  const g=this.game,v=this.waitingFor;if(g.owner!=='region'||!v)return;
  const ready=v.characterState==='ready',failed=v.characterState==='failed';
  const button=g.root.querySelector('#region-continue');if(!button)return;
  button.disabled=!ready;button.textContent=ready?'准备好了，继续散步':'准备中…';
  const retry=g.root.querySelector('#region-retry');retry.hidden=!failed;retry.disabled=!failed;retry.textContent=this.materials.error?'重新进入，准备画面':'重新准备';
  g.root.querySelector('#region-status').textContent=failed?'这一侧的景物没能加载好。可以重试，也可以先在海边散步。':ready?'这一侧的景物准备好了。':'完整的人物和材质准备好后，就可以继续靠近。也可以先回海边散步。';
 }
 retry(){if(this.pending)return;if(this.materials.error){this.game.save();location.reload();return}for(const v of this.vendors)if(v.characterState==='failed')v.characterState='waiting';this.retryButton.hidden=true;this.nextAt=0;this.update()}
 diagnostics(){return{complete:this.complete,characters:this.vendors.map(v=>({name:v.name,state:v.characterState})),events:this.events,materials:this.materials.diagnostics()}}
}
