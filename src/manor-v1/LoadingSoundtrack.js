// Original D-major miniature for the celestial invitation. Rendered once, on
// demand, then looped by the audio thread so scene compilation cannot skip beats.
const BEAT = 60 / 64;
export const MUSIC_SECONDS = 16 * 4 * BEAT;
const TAIL_SECONDS = 4;
const hz = midi => 440 * 2 ** ((midi - 69) / 12);

export function loadingScore() {
	const notes = [];
	const chords = [[50,57,61,66],[47,54,57,62],[43,50,57,59],[45,52,57,61],
		[50,57,61,66],[47,54,57,62],[43,50,54,59],[45,52,57,64]];
	const melody = [[78,76,73],[74,73,69],[71,69,66],[69,73,76],
		[78,81,78],[76,74,73],[71,74,73],[69,73,76],
		[78,76,73],[74,78,76],[74,71,69],[73,76,78],
		[81,78,76],[74,73,69],[71,69,66],[73,69,66]];
	for (let bar = 0; bar < 16; bar++) {
		const start = bar * 4 * BEAT, chord = chords[bar % 8];
		// Open voicing and deliberate spaces keep the small room warm and quiet.
		notes.push({at:start,midi:chord[0],length:3.7*BEAT,level:.075,voice:'piano',pan:-.2});
		[chord[1],chord[2],chord[3],chord[2]].forEach((midi, i) => notes.push({
			at:start + (i * .75 + .48) * BEAT,midi,length:2.4,level:i % 2 ? .041 : .049,voice:'piano',pan:-.12+i*.08,
		}));
		melody[bar].forEach((midi, i) => notes.push({at:start + [0,1.5,2.75][i]*BEAT + .035,midi,
			length:i===2?2.6:3.1,level:bar%4===3?.055:.065,voice:'celeste',pan:.12}));
		if (bar % 2 === 0) for (const midi of [chord[1],chord[2]]) notes.push({at:start+.08,midi,
			length:6.5,level:.009,voice:'velvet',pan:midi===chord[1]?-.35:.35});
	}
	return notes;
}

function hold(param, time) {
	if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(time);
	else { const value=param.value; param.cancelScheduledValues(time); param.setValueAtTime(value,time); }
}

// Felt-like fundamental, short upper partials and an almost inaudible unison.
// The bell's quiet upper partial decays quickly instead of piercing the mix.
function instrument(ctx, destination, {at,midi,length,level,voice='piano',pan=0}, active) {
	const group = {nodes:[], sources:[]};
	const panner = ctx.createStereoPanner(); panner.pan.value=pan; panner.connect(destination); group.nodes.push(panner);
	const partials = voice==='celeste' ? [[1,1,1],[2.002,.17,.32],[3.99,.035,.16]] :
		voice==='velvet' ? [[1,1,1],[2,.16,.9]] : [[1,1,1],[2.001,.28,.48],[3.003,.09,.25],[1.0008,.09,.8]];
	const frequency = hz(midi), attack = voice==='velvet' ? .65 : voice==='celeste' ? .012 : .018;
	const release = () => {
		for (const node of group.nodes) { try { node.disconnect(); } catch {} }
		active?.delete(group);
	};
	group.cancel=()=>{for(const source of group.sources){source.onended=null;try{source.stop()}catch{}}release()};
	active?.add(group);
	try {
		partials.forEach(([ratio, weight, decay], index) => {
			const oscillator=ctx.createOscillator(), gain=ctx.createGain();
			group.nodes.push(oscillator,gain);group.sources.push(oscillator);
			oscillator.type='sine';oscillator.frequency.value=frequency*ratio;
			const duration=length*decay;
			gain.gain.setValueAtTime(0,at);
			gain.gain.linearRampToValueAtTime(level*weight,at+Math.min(attack,duration/4));
			if(voice==='velvet')gain.gain.setValueAtTime(level*weight,at+duration*.55);
			gain.gain.exponentialRampToValueAtTime(.00001,at+duration);
			gain.gain.linearRampToValueAtTime(0,at+duration+.03);
			oscillator.connect(gain);gain.connect(panner);
			if(index===0)oscillator.onended=release;
			oscillator.start(at);oscillator.stop(at+duration+.04);
		});
	} catch(error) { group.cancel();throw error; }
	return group;
}

function chamber(ctx, destination) {
	const input=ctx.createGain(), filter=ctx.createBiquadFilter(), wet=ctx.createGain(), convolver=ctx.createConvolver();
	filter.type='lowpass';filter.frequency.value=4800;filter.Q.value=.4;
	input.connect(filter);filter.connect(destination);filter.connect(convolver);convolver.connect(wet);wet.connect(destination);
	const impulse=ctx.createBuffer(2,Math.floor(ctx.sampleRate*2.8),ctx.sampleRate);
	let seed=7321;
	for(let c=0;c<2;c++) {
		const data=impulse.getChannelData(c); let smooth=0;
		for(let i=0;i<data.length;i++) {
			seed=(Math.imul(seed,1664525)+1013904223)>>>0;
			smooth=.58*smooth+.42*(seed/4294967296*2-1);
			const t=i/ctx.sampleRate;
			data[i]=t<.026?0:smooth*Math.exp(-t*3.1)*Math.min(1,(t-.026)*50);
		}
	}
	convolver.buffer=impulse;wet.gain.value=.19;
	return {input,nodes:[input,filter,wet,convolver]};
}

/** Also used by the local audio audition page; no external samples or requests. */
export async function renderLoadingMusic(Offline = globalThis.OfflineAudioContext) {
	const rate=24000, loopFrames=Math.round(MUSIC_SECONDS*rate);
	const offline=new Offline(2,loopFrames+TAIL_SECONDS*rate,rate);
	const room=chamber(offline,offline.destination);
	for(const note of loadingScore())instrument(offline,room.input,note);
	const rendered=await offline.startRendering();
	// Fold the reverb tail into the beginning for a continuous loop boundary.
	for(let c=0;c<2;c++) {
		const data=rendered.getChannelData(c);
		for(let i=loopFrames;i<data.length;i++) data[i-loopFrames]+=data[i];
	}
	return {buffer:rendered,loopEnd:loopFrames/rate};
}

export class LoadingSoundtrack {
	constructor({Audio=globalThis.AudioContext||globalThis.webkitAudioContext,Offline=globalThis.OfflineAudioContext,isHidden=()=>globalThis.document?.hidden,render=renderLoadingMusic}={}) {
		this.Audio=Audio;this.Offline=Offline;this.isHidden=isHidden;this.render=render;
		this.enabled=false;this.disposed=false;this.leaving=false;this.intent=0;this.voices=new Set();this.lastCue=-Infinity;
	}
	async enable() {
		if(this.disposed||this.leaving||!this.Audio)return false;
		const intent=++this.intent;
		clearTimeout(this.muteTimer);
		try {
			if(!this.ctx) {
				this.ctx=new this.Audio();this.master=this.ctx.createGain();this.master.gain.value=0;
				this.limiter=this.ctx.createDynamicsCompressor();
				this.limiter.threshold.value=-10;this.limiter.knee.value=12;this.limiter.ratio.value=4;
				this.limiter.attack.value=.006;this.limiter.release.value=.22;
				this.master.connect(this.limiter);this.limiter.connect(this.ctx.destination);
				this.musicGain=this.ctx.createGain();this.musicGain.gain.value=3.2;this.musicGain.connect(this.master);
				this.fx=chamber(this.ctx,this.master);
			}
			await this.ctx.resume();
			if(this.disposed||this.leaving||intent!==this.intent)return false;
			this.enabled=true;
			// Rendering is optional and asynchronous; a failure still leaves usable SFX.
			if(!this.rendering&&this.Offline) this.rendering=this.render(this.Offline).then(result=>{
				if(this.disposed||this.leaving)return;
				this.music=result;this.startMusic();
			}).catch(()=>{this.musicFailed=true;});
			if(this.isHidden()){await this.ctx.suspend();return true;}
			this.fadeTo(.68,.8);
			this.startMusic();return true;
		} catch { this.disable();return false; }
	}
	startMusic() {
		if(!this.music||this.source||!this.enabled||this.disposed||this.leaving||this.isHidden())return;
		const source=this.ctx.createBufferSource();source.buffer=this.music.buffer;source.loop=true;
		source.loopStart=0;source.loopEnd=this.music.loopEnd;source.connect(this.musicGain);
		this.musicGain.gain.setValueAtTime(0,this.ctx.currentTime);
		this.musicGain.gain.linearRampToValueAtTime(3.2,this.ctx.currentTime+1.8);
		this.source=source;source.start();
	}
	fadeTo(value, seconds) {
		if(!this.ctx||!this.master)return;
		const at=this.ctx.currentTime;hold(this.master.gain,at);this.master.gain.linearRampToValueAtTime(value,at+seconds);
	}
	disable() {
		this.enabled=false;this.intent++;
		if(this.ctx&&this.master){hold(this.master.gain,this.ctx.currentTime);this.master.gain.setTargetAtTime(0,this.ctx.currentTime,.035);}
		for(const voice of [...this.voices])voice.cancel();
		clearTimeout(this.muteTimer);
		if(this.ctx&&!this.disposed)this.muteTimer=setTimeout(()=>{if(!this.enabled&&!this.disposed)this.ctx.suspend().catch(()=>{});},160);
	}
	visibilityChanged() {
		if(!this.ctx||this.disposed)return;
		if(this.isHidden()) { this.fadeTo(0,0);for(const voice of [...this.voices])voice.cancel();this.ctx.suspend().catch(()=>{}); }
		else if(this.enabled&&!this.leaving) this.ctx.resume().then(()=>{
			if(this.disposed||!this.enabled||this.leaving||this.isHidden())return;
			this.fadeTo(.68,.6);this.startMusic();
		}).catch(()=>{});
	}
	chime(kind='light',count=1) {
		const ctx=this.ctx;
		if(!this.enabled||this.disposed||this.leaving||this.isHidden()||ctx?.state!=='running')return false;
		const now=ctx.currentTime;
		const notes=kind==='ready'?[62,69,73,78]:kind==='welcome'?[66,73]:[[74,81],[76,83],[78,85],[81,86]][Math.max(0,count-1)%4];
		if(now-this.lastCue<.18||this.voices.size+notes.length>12)return false;
		this.lastCue=now;
		for(let i=0;i<notes.length;i++)instrument(ctx,this.fx.input,{at:now+.008+i*(kind==='ready'?.14:.065),midi:notes[i],length:kind==='ready'?2.2:1.6,
			level:kind==='ready'?.1:.13,voice:'celeste',pan:(i-(notes.length-1)/2)*.12},this.voices);
		return true;
	}
	leave() { if(this.leaving)return;this.leaving=true;this.intent++;this.fadeTo(0,.65); }
	dispose() {
		if(this.disposed)return;this.disposed=true;this.enabled=false;this.intent++;clearTimeout(this.muteTimer);
		if(this.master){this.master.gain.cancelScheduledValues(this.ctx.currentTime);this.master.gain.value=0;}
		for(const voice of [...this.voices])voice.cancel();
		if(this.source){try{this.source.stop()}catch{}this.source.disconnect();this.source.buffer=null;this.source=null;}
		for(const node of [this.musicGain,...(this.fx?.nodes||[]),this.master,this.limiter]){try{node?.disconnect()}catch{}}
		this.music=null;this.ctx?.close().catch(()=>{});
	}
	diagnostics(){return{enabled:this.enabled,context:this.ctx?.state||'not-created',musicReady:!!this.music,musicPlaying:!!this.source&&this.ctx?.state==='running'&&this.enabled&&!this.isHidden()&&!this.leaving,musicFailed:!!this.musicFailed,voices:this.voices.size,leaving:this.leaving,disposed:this.disposed};}
}
