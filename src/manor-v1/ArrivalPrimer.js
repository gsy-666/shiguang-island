// Session-only assistance. Never write tutorial progress into the birthday save.
export class ArrivalPrimer {
 constructor(enabled=true){this.enabled=enabled;this.walked=0;this.turned=0;this.interacted=false;this.previous=null;this.previousYaw=null}
 update(position,yaw,active){
  if(!active||!this.enabled){this.previous=null;this.previousYaw=null;return}
  const p=[position.x,position.z];
  if(this.previous){const distance=Math.hypot(p[0]-this.previous[0],p[1]-this.previous[1]);if(distance<1)this.walked+=distance}
  if(this.previousYaw!==null)this.turned+=Math.abs(Math.atan2(Math.sin(yaw-this.previousYaw),Math.cos(yaw-this.previousYaw)));
  this.previous=p;this.previousYaw=yaw;
 }
 get step(){return this.walked<1.6?'walk':this.turned<.28?'look':!this.interacted?'interact':'done'}
 dismiss(){this.enabled=false;this.previous=null;this.previousYaw=null}
}
