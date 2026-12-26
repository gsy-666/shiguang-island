// Browser audio primitives only; the score, lifecycle, routing and envelopes
// remain the production implementation in the soundtrack tests.
export const flushAudio = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
export function deferredAudio() {
	let resolve, reject;
	const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
	return {promise, resolve, reject};
}

export function createAudioHarness() {
	const instances = [], offlineInstances = [];
	class Param {
		constructor(value = 0) { this.value = value; this.calls = []; }
		setValueAtTime(value, at) { this.value = value; this.calls.push(['set', value, at]); }
		linearRampToValueAtTime(value, at) { this.value = value; this.calls.push(['linear', value, at]); }
		exponentialRampToValueAtTime(value, at) { this.value = value; this.calls.push(['exponential', value, at]); }
		setTargetAtTime(value, at, constant) { this.value = value; this.calls.push(['target', value, at, constant]); }
		cancelScheduledValues(at) { this.calls.push(['cancel', at]); }
		cancelAndHoldAtTime(at) { this.calls.push(['hold', at]); }
	}
	class Node {
		constructor(context, kind) { this.context = context; this.kind = kind; this.connections = new Set(); this.disconnected = false; context.nodes.push(this); }
		connect(other) { this.connections.add(other); return other; }
		disconnect() { this.disconnected = true; this.connections.clear(); }
		start(at = 0) { this.started = true; this.startedAt = at; }
		stop(at) { if (at === undefined || at <= this.context.currentTime) this.stopped = true; else this.stopAt = at; }
		finish() { this.stopped = true; this.onended?.(); }
	}
	class Buffer {
		constructor(channels, length, sampleRate) { this.numberOfChannels = channels; this.length = length; this.sampleRate = sampleRate; this.duration = length / sampleRate; this.channels = Array.from({length: channels}, () => new Float32Array(length)); }
		getChannelData(channel) { return this.channels[channel]; }
	}
	class Audio {
		constructor() { this.state = 'suspended'; this.currentTime = 0; this.sampleRate = 24000; this.nodes = []; this.resumeCalls = 0; this.suspendCalls = 0; this.closeCalls = 0; this.destination = new Node(this, 'destination'); instances.push(this); }
		createGain() { const node = new Node(this, 'gain'); node.gain = new Param(1); return node; }
		createStereoPanner() { const node = new Node(this, 'panner'); node.pan = new Param(); return node; }
		createBiquadFilter() { const node = new Node(this, 'filter'); node.frequency = new Param(); node.Q = new Param(); return node; }
		createConvolver() { return new Node(this, 'convolver'); }
		createOscillator() { const node = new Node(this, 'oscillator'); node.frequency = new Param(); return node; }
		createBufferSource() { return new Node(this, 'buffer-source'); }
		createBuffer(...args) { return new Buffer(...args); }
		createDynamicsCompressor() { const node = new Node(this, 'compressor'); for (const key of ['threshold', 'knee', 'ratio', 'attack', 'release']) node[key] = new Param(); return node; }
		async resume() { this.resumeCalls++; const pending = this.nextResume; this.nextResume = null; if (pending) await pending; if (this.state !== 'closed') this.state = 'running'; }
		async suspend() { this.suspendCalls++; if (this.state !== 'closed') this.state = 'suspended'; }
		async close() { this.closeCalls++; this.state = 'closed'; }
		get bufferSources() { return this.nodes.filter(node => node.kind === 'buffer-source'); }
	}
	class Offline extends Audio {
		constructor(channels, length, sampleRate) { super(); instances.pop(); this.sampleRate = sampleRate; this.output = new Buffer(channels, length, sampleRate); offlineInstances.push(this); }
		async startRendering() { this.rendered = true; return this.output; }
	}
	return {Audio, Offline, instances, offlineInstances, Buffer};
}
