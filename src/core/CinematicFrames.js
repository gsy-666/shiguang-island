// Opaque films and stationary mobile welcome/pause panels do not need a freshly
// rendered island underneath. Keep their controller, audio and input alive;
// render normally for gameplay, camera interactions and cinematic transitions.
export class CinematicFrames {
 constructor(app){
  this.app=app;this.dirty=true;this.held=false;this.heldReason=null;
  this.renderedFrames=0;this.heldFrames=0;this.heldFilmFrames=0;this.heldMobileFrames=0;
  app.engine.onResize.push(()=>{this.dirty=true});
 }
 update(dt){
  const app=this.app,g=app.entryGame;
  // A cinematic owns every one of its phases. In/out/wait must not accidentally
  // inherit the mobile pause rule when the underlying owner is still 'pause'.
  const reason=g?.cinematic?.active
   ? g.cinematic.phase==='film'?'film':null
   : app.villaMobilePerformance===true&&(g?.owner==='start'||g?.owner==='pause')?g.owner:null;
  // Skipping a movie can return directly to a pause panel after changing the
  // camera. Refresh once when switching held presentations, then retain it.
  const changedPresentation=this.held&&reason!==this.heldReason;
  if(!this.dirty&&!changedPresentation&&g?.ready===true&&reason){
   this.held=true;this.heldReason=reason;this.heldFrames++;
   if(reason==='film')this.heldFilmFrames++;else this.heldMobileFrames++;
   // ManorGame is normally bound to player.update; call it exactly once here.
   g.update(dt);
   // Pending preparation may have uploaded GPU resources asynchronously.
   if(app.gpu.encoder)app.gpu.submit();
   app.performanceReport?.sample(performance.now(),false);
   app.updateAudio(dt);app.ui?.update(dt);app.input.endFrame();
   return true;
  }
  if(this.held){
   this.held=false;this.heldReason=null;
   app.post._hasPrev=false;
   if(app.post.motionBlur)app.post.motionBlur._hasPrev=false;
   if(app.post.taau)app.post.taau._needsRestart=true;
   if(app._fps){app._fps.lastAt=null;app._fps.acc=app._fps.n=app._fps.worst=0}
  }
  return false;
 }
 didRender(){this.dirty=false;this.renderedFrames++}
}
