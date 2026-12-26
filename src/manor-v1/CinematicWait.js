// Waiting is measured independently of the 3D frame rate. Only observable media
// progress renews the inactivity window; even a trickling response has a cap.
export const CINEMATIC_WAIT_LIMITS=Object.freeze({
 startup:Object.freeze({idleMs:20000,maxMs:60000,slowMs:8000}),
 stall:Object.freeze({idleMs:12000,maxMs:30000,slowMs:5000}),
});
const finite=(value,fallback=0)=>Number.isFinite(value)?value:fallback;

export function cinematicMediaState(video){
 let bufferedEnd=0;
 try{for(let i=0;i<(video.buffered?.length||0);i++)bufferedEnd=Math.max(bufferedEnd,finite(video.buffered.end(i)))}catch{}
 return{readyState:finite(video.readyState),mediaTime:finite(video.currentTime),bufferedEnd};
}

export class CinematicWait{
 constructor(){this.reset()}
 reset(){this.active=false;this.pausedAt=null}
 start(kind,media,now){
  this.active=true;this.kind=kind==='stall'?'stall':'startup';this.startedAt=this.lastProgressAt=now;this.pausedAt=null;
  this.readyState=media.readyState;this.mediaTime=media.mediaTime;this.bufferedEnd=media.bufferedEnd;
 }
 pause(now){if(this.active&&this.pausedAt===null)this.pausedAt=now}
 resume(now){
  if(!this.active||this.pausedAt===null)return;
  const pausedFor=Math.max(0,now-this.pausedAt);this.startedAt+=pausedFor;this.lastProgressAt+=pausedFor;this.pausedAt=null;
 }
 observe(media,now){
  if(!this.active||this.pausedAt!==null)return this.snapshot(now);
  const mediaAdvanced=media.mediaTime>this.mediaTime+.01;
  const progressed=mediaAdvanced||media.readyState>this.readyState||media.bufferedEnd>this.bufferedEnd+.05;
  if(progressed)this.lastProgressAt=now;
  if(mediaAdvanced)this.mediaTime=media.mediaTime;
  this.readyState=Math.max(this.readyState,media.readyState);this.bufferedEnd=Math.max(this.bufferedEnd,media.bufferedEnd);
  return{...this.snapshot(now),progressed,mediaAdvanced,recovered:mediaAdvanced&&media.readyState>=3};
 }
 snapshot(now){
  if(!this.active)return{active:false};
  const at=this.pausedAt??now,elapsedMs=Math.max(0,at-this.startedAt),idleMs=Math.max(0,at-this.lastProgressAt),limits=CINEMATIC_WAIT_LIMITS[this.kind];
  return{active:true,kind:this.kind,paused:this.pausedAt!==null,elapsedMs,idleMs,slow:elapsedMs>=limits.slowMs,expired:elapsedMs>=limits.maxMs||idleMs>=limits.idleMs,limit:elapsedMs>=limits.maxMs?'maximum':idleMs>=limits.idleMs?'inactivity':null,readyState:this.readyState,mediaTime:this.mediaTime,bufferedEnd:this.bufferedEnd,limits};
 }
}
