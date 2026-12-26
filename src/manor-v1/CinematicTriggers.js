export const CINEMATIC_KEYS=['invitation','arrival','night','voyage','epilogue'];

export function cinematicProgress(raw,reducedMotion=false,birthdayCompleted=false){
 const seen=Array.isArray(raw?.seen)?raw.seen.filter(key=>CINEMATIC_KEYS.includes(key)):[];
 // Old completed journeys should not receive an arrival scene on the way out.
 if(!raw&&birthdayCompleted)seen.push('arrival');
 // First visits always include the chapter films. Ignore an old opt-out, but
 // keep consumed chapters so returning visitors are never forced to replay.
 // Reduced motion still removes the transition animation.
 return{auto:true,seen:[...new Set(seen)]};
}

export function automaticChapter({local,night,birthdayCompleted,aboard,docked,returned,seen}){
 if(aboard)return night&&docked&&!returned&&!seen.has('voyage')?'voyage':null;
 if(!local||![local.x,local.y,local.z].every(Number.isFinite))return null;
 if(night&&birthdayCompleted&&!seen.has('night')&&local.x>=.85&&local.x<=11.9&&local.z>=-4&&local.z<=4.6&&Math.abs(local.y-.5)<.15)return 'night';
 if(!birthdayCompleted&&!seen.has('arrival')&&Math.abs(local.x)<3.8&&local.z>=-20.5&&local.z<=-12.8&&local.y>-.4&&local.y<1)return 'arrival';
 return null;
}

// A short, interruptible dwell prevents a boundary brush from taking control.
// A restored visitor must take a few steps first; loading a save never starts a film.
export class CinematicTriggers{
 constructor(){this.anchor=null;this.moved=false;this.reset()}
 reset(){this.candidate=null;this.elapsed=0}
 update(dt,state){
  if(!state.ready){this.reset();return null}
  const p=state.position;
  if(!this.anchor)this.anchor={x:p.x,z:p.z};
  if(Math.hypot(p.x-this.anchor.x,p.z-this.anchor.z)>=.45)this.moved=true;
  if(!this.moved&&!state.aboard){this.reset();return null}
  const key=automaticChapter(state);
  if(key!==this.candidate){this.candidate=key;this.elapsed=0;return null}
  if(!key)return null;
  this.elapsed+=Math.min(.1,Math.max(0,dt));
  if(this.elapsed<.8)return null;
  this.reset();return key;
 }
}
