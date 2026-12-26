const root = import.meta.env.BASE_URL + 'manor-v1/';
const hz = midi => 440 * 2 ** ((midi - 69) / 12);

// Self-contained original procedural Web Audio scores (MIT) used when no
// external audio file is configured in author-content.json.
function buildScore(kind) {
	const notes = [];
	if (kind === 'birthday-song') {
		const beat = 60 / 76;
		const chords = [
			[55, 62, 67, 71], [52, 59, 64, 67], [48, 55, 60, 64], [50, 57, 62, 66],
			[55, 62, 67, 71], [52, 59, 64, 67], [48, 55, 60, 64], [50, 57, 62, 69],
		];
		const melody = [
			[79, 81, 83], [79, 76, 74], [72, 74, 76], [74, 76, 78],
			[79, 83, 86], [83, 79, 76], [74, 76, 79], [78, 74, 71],
		];
		for (let bar = 0; bar < 8; bar++) {
			const start = bar * 4 * beat, chord = chords[bar];
			notes.push({at: start, midi: chord[0], length: 3.4 * beat, level: .06, voice: 'piano', pan: -.18});
			[chord[1], chord[2], chord[3], chord[2]].forEach((midi, i) => notes.push({
				at: start + (i * .75 + .4) * beat, midi, length: 2.0, level: .038, voice: 'celeste', pan: -.14 + i * .09,
			}));
			melody[bar].forEach((midi, i) => notes.push({
				at: start + [0, 1.5, 2.75][i] * beat, midi, length: 2.2, level: .058, voice: 'celeste', pan: .14,
			}));
		}
		return {notes, loopSeconds: 8 * 4 * beat};
	}
	const beat = 60 / 64;
	const chords = [
		[50, 57, 61, 66], [47, 54, 57, 62], [43, 50, 57, 59], [45, 52, 57, 61],
		[50, 57, 61, 66], [47, 54, 57, 62], [43, 50, 54, 59], [45, 52, 57, 64],
	];
	const melody = [
		[78, 76, 73], [74, 73, 69], [71, 69, 66], [69, 73, 76],
		[78, 81, 78], [76, 74, 73], [71, 74, 73], [69, 73, 76],
	];
	for (let bar = 0; bar < 8; bar++) {
		const start = bar * 4 * beat, chord = chords[bar];
		notes.push({at: start, midi: chord[0], length: 3.7 * beat, level: .07, voice: 'piano', pan: -.2});
		[chord[1], chord[2], chord[3], chord[2]].forEach((midi, i) => notes.push({
			at: start + (i * .75 + .48) * beat, midi, length: 2.4, level: i % 2 ? .038 : .046, voice: 'piano', pan: -.12 + i * .08,
		}));
		melody[bar].forEach((midi, i) => notes.push({
			at: start + [0, 1.5, 2.75][i] * beat + .03, midi, length: i === 2 ? 2.6 : 3.0, level: .058, voice: 'celeste', pan: .12,
		}));
	}
	return {notes, loopSeconds: 8 * 4 * beat};
}

async function renderProceduralLoop(kind) {
	const Offline = globalThis.OfflineAudioContext;
	if (!Offline) return null;
	const {notes, loopSeconds} = buildScore(kind);
	const rate = 24000, loopFrames = Math.round(loopSeconds * rate), tail = 3 * rate;
	const offline = new Offline(2, loopFrames + tail, rate);
	const filter = offline.createBiquadFilter();
	filter.type = 'lowpass'; filter.frequency.value = 4600; filter.Q.value = .4;
	filter.connect(offline.destination);
	for (const {at, midi, length, level, voice, pan} of notes) {
		const panner = offline.createStereoPanner(); panner.pan.value = pan; panner.connect(filter);
		const partials = voice === 'celeste' ? [[1, 1, 1], [2.002, .16, .34], [3.99, .03, .16]] : [[1, 1, 1], [2.001, .26, .48], [3.003, .08, .24]];
		const freq = hz(midi), attack = voice === 'celeste' ? .012 : .018;
		for (const [ratio, weight, decay] of partials) {
			const osc = offline.createOscillator(), g = offline.createGain();
			osc.type = 'sine'; osc.frequency.value = freq * ratio;
			const dur = length * decay;
			g.gain.setValueAtTime(0, at);
			g.gain.linearRampToValueAtTime(level * weight, at + Math.min(attack, dur / 4));
			g.gain.exponentialRampToValueAtTime(.00001, at + dur);
			g.gain.linearRampToValueAtTime(0, at + dur + .03);
			osc.connect(g); g.connect(panner);
			osc.start(at); osc.stop(at + dur + .04);
		}
	}
	const buffer = await offline.startRendering();
	for (let c = 0; c < 2; c++) {
		const data = buffer.getChannelData(c);
		for (let i = loopFrames; i < data.length; i++) data[i - loopFrames] += data[i];
	}
	return {buffer, loopEnd: loopFrames / rate};
}

function createProceduralAudio(ctx, destination, id) {
	let rendered = null, rendering = null, node = null, startedAt = 0, offset = 0, disposed = false;
	const facade = {
		paused: true,
		volume: 0,
		get duration() { return rendered?.loopEnd ?? NaN; },
		get currentTime() {
			if (!rendered || facade.paused) return offset;
			return (offset + Math.max(0, ctx.currentTime - startedAt)) % rendered.loopEnd;
		},
		set currentTime(value) {
			if (!Number.isFinite(value)) return;
			offset = rendered ? ((value % rendered.loopEnd) + rendered.loopEnd) % rendered.loopEnd : Math.max(0, value);
		},
		play() {
			if (disposed) return Promise.resolve();
			facade.paused = false;
			const startNode = () => {
				if (disposed || facade.paused || !rendered || node) return;
				const src = ctx.createBufferSource();
				src.buffer = rendered.buffer;
				src.loop = true;
				src.loopStart = 0;
				src.loopEnd = rendered.loopEnd;
				src.connect(destination);
				startedAt = ctx.currentTime;
				src.start(0, offset % rendered.loopEnd);
				node = src;
			};
			if (rendered) { startNode(); return Promise.resolve(); }
			if (!rendering) rendering = renderProceduralLoop(id).then(res => { rendered = res; startNode(); });
			return rendering;
		},
		pause() {
			if (!facade.paused && rendered) offset = facade.currentTime;
			facade.paused = true;
			if (node) { try { node.stop(); } catch {} try { node.disconnect(); } catch {} node = null; }
		},
		removeAttribute() {},
		load() { facade.pause(); disposed = true; rendered = null; },
	};
	return facade;
}

export class ManorMusic {
	constructor(app, config, saved = {}) {
		this.app = app;
		this.config = config;
		this.zone = 'outdoor';
		const tracks = config?.music?.tracks || [];
		this.selected = tracks.some(t => t.id === saved.indoor) ? saved.indoor : config?.music?.indoorDefault;
		this.muted = saved.muted === true;
		this.paused = saved.paused === true;
		this.gamePaused = false;
		this.ducked = false;
		this.volume = Number.isFinite(saved.volume) ? Math.max(0, Math.min(1, saved.volume)) : .55;
		this.started = false;
		this.players = new Map();
		this.positions = new Map();
		this.errors = [];
		this.history = [];
	}
	get wanted() { return this.zone === 'indoor' ? this.selected : this.config.music.outdoor; }
	trackInfo(id) { return (this.config?.music?.tracks || []).find(t => t.id === id) || null; }
	trackSource(id) {
		const track = this.trackInfo(id);
		if (!track) return null;
		const src = typeof track.src === 'string' ? track.src.trim() : '';
		if (src) return src;
		const asset = typeof track.asset === 'string' ? track.asset.trim() : '';
		return asset ? root + asset : '';
	}
	async start() { this.started = true; await this.app?.audio?.resume?.(); this.sync(); }
	player(id) {
		if (this.players.has(id)) return this.players.get(id);
		const track = this.trackInfo(id);
		if (!track) return null;
		const src = this.trackSource(id);
		const ctx = this.app?.audio?.ctx;
		if (src) {
			const audio = new Audio(src);
			audio.loop = true; audio.preload = 'metadata';
			let gain = null, source = null;
			if (ctx) {
				source = ctx.createMediaElementSource(audio);
				gain = ctx.createGain(); gain.gain.value = 0;
				source.connect(gain); gain.connect(this.app.audio.limiter || ctx.destination);
			} else audio.volume = 0;
			const player = {id, audio, gain, source, level: 0, target: 0};
			audio.onloadedmetadata = () => {
				const t = this.positions.get(id);
				if (Number.isFinite(t) && t > 0 && Number.isFinite(audio.duration)) audio.currentTime = t % audio.duration;
			};
			audio.onerror = () => this.errors.push({id, error: 'load-failed'});
			this.players.set(id, player);
			return player;
		}
		if (!ctx || typeof globalThis.OfflineAudioContext !== 'function') return null;
		const gain = ctx.createGain();
		gain.gain.value = 0;
		gain.connect(this.app.audio.limiter || ctx.destination);
		const audio = createProceduralAudio(ctx, gain, id);
		const player = {id, audio, gain, source: null, level: 0, target: 0};
		this.players.set(id, player);
		return player;
	}
	sync() {
		if (!this.started) return;
		const wanted = this.wanted, active = !this.paused && !this.muted && !this.gamePaused;
		if (active) {
			const p = this.player(wanted);
			if (p?.audio.paused) p.audio.play().catch(e => this.errors.push({id: wanted, error: e?.name || 'play-failed'}));
		}
		for (const p of this.players.values()) p.target = active && p.id === wanted ? this.volume * (this.ducked ? .25 : 1) : 0;
		this.history.push({at: performance.now(), zone: this.zone, wanted});
		if (this.history.length > 80) this.history.shift();
	}
	setZone(zone) { if (zone === this.zone) return; this.zone = zone; this.sync(); }
	choose(id) { if (!this.trackInfo(id)) return false; this.selected = id; this.sync(); return true; }
	step(n) {
		const ids = (this.config?.music?.tracks || []).map(t => t.id);
		if (!ids.length) return false;
		const i = Math.max(0, ids.indexOf(this.selected));
		return this.choose(ids[(i + n + ids.length) % ids.length]);
	}
	setVolume(x) { this.volume = Math.max(0, Math.min(1, Number(x) || 0)); this.sync(); }
	setMuted(x) { this.muted = !!x; this.sync(); }
	setPaused(x) { this.paused = !!x; this.sync(); }
	setDucked(x) { const next = !!x; if (next === this.ducked) return; this.ducked = next; this.sync(); }
	setGamePaused(x) {
		this.gamePaused = !!x;
		if (this.gamePaused) {
			for (const p of this.players.values()) {
				this.positions.set(p.id, p.audio.currentTime);
				p.target = p.level = 0;
				if (p.gain) p.gain.gain.value = 0; else p.audio.volume = 0;
				p.audio.pause();
			}
		}
		this.sync();
	}
	update(dt) {
		for (const p of this.players.values()) {
			p.level += (p.target - p.level) * (1 - Math.exp(-dt / 0.3));
			if (p.gain) p.gain.gain.value = p.level; else p.audio.volume = Math.min(1, p.level);
			if (p.target === 0 && p.level < .001 && !p.audio.paused) {
				this.positions.set(p.id, p.audio.currentTime);
				p.audio.pause();
			}
		}
	}
	progress() { return {volume: this.volume, muted: this.muted, paused: this.paused, indoor: this.selected}; }
	status() {
		const activePlayer = this.players.get(this.wanted);
		return {
			zone: this.zone, wanted: this.wanted, selected: this.selected,
			playing: !this.paused && !this.muted && !this.gamePaused && !!activePlayer && !activePlayer.audio.paused,
			userPaused: this.paused, gamePaused: this.gamePaused, muted: this.muted,
			players: [...this.players.values()].map(p => ({id: p.id, time: p.audio.currentTime, level: p.level, paused: p.audio.paused})),
			errors: this.errors.slice(-8),
		};
	}
	dispose() {
		for (const p of this.players.values()) {
			p.audio.pause(); p.audio.removeAttribute('src'); p.audio.load();
			p.source?.disconnect(); p.gain?.disconnect();
		}
		this.players.clear();
	}
}
