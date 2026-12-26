// Small local cues, using the existing audio context and the player's preferences.
export class InteractionFeedback {
 constructor(game){this.game=game;this.voices=new Set();this.events=[];this.lastEvent='';}
 play(kind='touch'){
  const g=this.game,ctx=g.app.audio?.ctx;
  if(!ctx||ctx.state!=='running'||g.orientationSuspended||g.owner==='pause'||g.app.audio.muted||g.music?.muted||g.music?.paused||!g.music?.volume)return false;
  if(this.voices.size>=4)return false;
  const duration=kind==='shutter'?.10:kind==='light'?.16:kind==='settle'?.18:.055;
  const oscillator=ctx.createOscillator(),gain=ctx.createGain(),now=ctx.currentTime;
  oscillator.type=kind==='paper'?'triangle':'sine';
  const frequency={touch:420,paper:230,light:680,settle:150,shutter:1150}[kind]||420;
  oscillator.frequency.setValueAtTime(frequency,now);oscillator.frequency.exponentialRampToValueAtTime(frequency*.58,now+duration);
  gain.gain.setValueAtTime(0,now);gain.gain.linearRampToValueAtTime(.035*g.music.volume,now+.008);gain.gain.exponentialRampToValueAtTime(.0001,now+duration);
  oscillator.connect(gain);gain.connect(g.app.audio.limiter||ctx.destination);
  const voice={oscillator,gain};this.voices.add(voice);oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();this.voices.delete(voice)};
  oscillator.start(now);oscillator.stop(now+duration+.01);
  this.events.push({kind,time:now,duration});if(this.events.length>40)this.events.shift();return true;
 }
 suspend(){for(const {oscillator} of this.voices){try{oscillator.stop()}catch{}}}
 observe(){const g=this.game,event=[...g.events.slice(-3),...(g.cruise?.events||[]).slice(-3)].filter(e=>['sit-hold','rise-finish','berthed','transfer-finish'].includes(e.type)).sort((a,b)=>(a.t??a.time)-(b.t??b.time)).at(-1);if(!event)return;const key=event.type+':'+(event.t??event.time);if(key!==this.lastEvent){this.lastEvent=key;this.play('settle')}}
 diagnostics(){return{activeVoices:this.voices.size,events:this.events.slice(-8)}}
}
