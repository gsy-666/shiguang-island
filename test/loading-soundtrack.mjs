import assert from 'node:assert/strict';
import {LoadingSoundtrack, renderLoadingMusic, MUSIC_SECONDS} from '../src/manor-v1/LoadingSoundtrack.js';
import {createAudioHarness, deferredAudio, flushAudio} from './loading-audio-fixture.mjs';

const results = [], tracks = [], timers = new Map();
const oldTimeout = globalThis.setTimeout, oldClearTimeout = globalThis.clearTimeout;
let timerId = 0;
globalThis.setTimeout = (callback, ms) => { const id = ++timerId; timers.set(id, {callback, ms}); return id; };
globalThis.clearTimeout = id => timers.delete(id);
function runTimers() { for (const [id, timer] of [...timers]) { timers.delete(id); timer.callback(); } }
function fixture({pendingRender = false, renderFails = false} = {}) {
	const audio = createAudioHarness(), pending = deferredAudio(); let hidden = false, renderCalls = 0;
	const rendered = {buffer: new audio.Buffer(2, 2400, 24000), loopEnd: .1};
	const track = new LoadingSoundtrack({Audio: audio.Audio, Offline: audio.Offline, isHidden: () => hidden,
		render: async () => { renderCalls++; if (renderFails) throw Error('controlled render failure'); return pendingRender ? pending.promise : rendered; }});
	tracks.push(track);
	return {audio, track, pending, rendered, renderCalls: () => renderCalls, setHidden: value => { hidden = value; }, get context() { return audio.instances[0]; }};
}
async function check(name, run) {
	try { await run(); results.push({name, pass: true}); }
	catch (error) { results.push({name, pass: false, error: error.message}); }
	finally { for (const track of tracks.splice(0)) track.dispose(); await flushAudio(); assert.equal(timers.size, 0, 'Every scenario disposes its delayed mute timer.'); }
}

try {
	await check('no audio context, rendering, notes or timers before an explicit enable gesture', async () => {
		const f = fixture(); f.track.chime('ready'); f.track.visibilityChanged();
		assert.equal(f.audio.instances.length, 0); assert.equal(f.renderCalls(), 0); assert.equal(timers.size, 0);
		assert.equal(f.track.diagnostics().enabled, false);
	});
	await check('native looping starts once and survives mute/unmute and foreground restoration without layering', async () => {
		const f = fixture(); assert.equal(await f.track.enable(), true); await flushAudio();
		const ctx = f.context, source = ctx.bufferSources[0];
		assert.equal(ctx.bufferSources.length, 1); assert.equal(source.loop, true); assert.equal(source.loopEnd, f.rendered.loopEnd);
		assert.equal(f.track.diagnostics().musicPlaying, true);
		f.track.disable(); assert.equal(f.track.chime(), false); runTimers(); await flushAudio();
		assert.equal(ctx.state, 'suspended'); assert.equal(await f.track.enable(), true); await flushAudio();
		assert.equal(ctx.bufferSources.length, 1); assert.equal(f.renderCalls(), 1);
		f.setHidden(true); f.track.visibilityChanged(); await flushAudio();
		assert.equal(ctx.state, 'suspended'); assert.equal(f.track.diagnostics().musicPlaying, false); assert.equal(f.track.chime(), false);
		f.setHidden(false); f.track.visibilityChanged(); await flushAudio();
		assert.equal(ctx.state, 'running'); assert.equal(ctx.bufferSources.length, 1); assert.equal(f.track.diagnostics().musicPlaying, true);
		f.track.disable(); await f.track.enable(); runTimers(); await flushAudio();
		assert.equal(ctx.state, 'running', 'An obsolete delayed mute must not suspend newly enabled playback.');
	});
	await check('late offline rendering after mute stays silent, then reuses the finished music on re-enable', async () => {
		const f = fixture({pendingRender: true}); await f.track.enable(); f.track.disable();
		f.pending.resolve(f.rendered); await flushAudio();
		assert.equal(f.context.bufferSources.length, 0); assert.equal(f.track.diagnostics().enabled, false);
		await f.track.enable(); await flushAudio(); assert.equal(f.context.bufferSources.length, 1); assert.equal(f.renderCalls(), 1);
	});
	await check('late offline rendering while hidden waits until a deliberate foreground return', async () => {
		const f = fixture({pendingRender: true}); await f.track.enable(); f.setHidden(true); f.track.visibilityChanged();
		f.pending.resolve(f.rendered); await flushAudio(); assert.equal(f.context.bufferSources.length, 0);
		f.setHidden(false); f.track.visibilityChanged(); await flushAudio(); assert.equal(f.context.bufferSources.length, 1);
	});
	await check('leave is immediate and prevents late render or cues from restarting sound', async () => {
		const f = fixture({pendingRender: true}); await f.track.enable();
		assert.equal(f.track.leave(), undefined, 'Entry must not wait for rendering or audio fades.');
		assert.equal(f.track.chime('ready'), false); assert.equal(await f.track.enable(), false);
		f.pending.resolve(f.rendered); await flushAudio(); assert.equal(f.context.bufferSources.length, 0);
		assert.equal(f.track.master.gain.calls.filter(call => call[0] === 'linear').at(-1)[1], 0);
	});
	await check('a pending foreground resume cannot undo the entry fade', async () => {
		const f = fixture(); await f.track.enable(); await flushAudio(); f.setHidden(true); f.track.visibilityChanged();
		const pending = deferredAudio(); f.context.nextResume = pending.promise;
		f.setHidden(false); f.track.visibilityChanged(); f.track.leave(); pending.resolve(); await flushAudio();
		assert.equal(f.track.master.gain.calls.filter(call => call[0] === 'linear').at(-1)[1], 0, 'Returning from a background tab after entry must not fade music back in.');
	});
	await check('a pending enable obeys a newer mute request', async () => {
		const f = fixture(), pending = deferredAudio(), Audio = f.track.Audio;
		f.track.Audio = class extends Audio { constructor() { super(); this.nextResume = pending.promise; } };
		const enabling = f.track.enable(); f.track.disable(); pending.resolve();
		assert.equal(await enabling, false); await flushAudio(); assert.equal(f.track.diagnostics().enabled, false); assert.equal(f.context.bufferSources.length, 0);
	});
	await check('dispose during a pending resume or render closes once and never creates a late source', async () => {
		const f = fixture(), pending = deferredAudio(), Audio = f.track.Audio;
		f.track.Audio = class extends Audio { constructor() { super(); this.nextResume = pending.promise; } };
		const enabling = f.track.enable(); f.track.dispose(); f.track.dispose(); pending.resolve();
		assert.equal(await enabling, false); await flushAudio(); assert.equal(f.context.closeCalls, 1); assert.equal(f.context.bufferSources.length, 0);
		const other = fixture({pendingRender: true}); await other.track.enable(); other.track.dispose(); other.pending.resolve(other.rendered); await flushAudio();
		assert.equal(other.context.closeCalls, 1); assert.equal(other.context.bufferSources.length, 0); assert.equal(other.track.diagnostics().musicReady, false);
	});
	await check('light/ready effects are throttled, stay within the voice cap and cancel on hide', async () => {
		const f = fixture(); await f.track.enable(); await flushAudio();
		assert.equal(f.track.chime('light', 1), true); const initial = f.track.diagnostics().voices;
		assert.equal(f.track.chime('light', 2), false); assert.equal(f.track.diagnostics().voices, initial);
		for (let i = 2; i <= 5; i++) { f.context.currentTime = i * .2; f.track.chime('light', i); }
		assert.equal(f.track.diagnostics().voices, 10);
		f.context.currentTime = 1.4; f.track.chime('ready'); assert.ok(f.track.diagnostics().voices <= 12, 'A four-note ready cue cannot overflow a nearly full effect pool.');
		f.setHidden(true); f.track.visibilityChanged(); assert.equal(f.track.diagnostics().voices, 0); assert.equal(f.track.chime('ready'), false);
	});
	await check('completed effects release their nodes and teardown releases the looping buffer', async () => {
		const f = fixture(); await f.track.enable(); await flushAudio(); f.track.chime('ready');
		assert.equal(f.track.diagnostics().voices, 4);
		for (const node of f.context.nodes.filter(node => node.kind === 'oscillator')) node.finish();
		assert.equal(f.track.diagnostics().voices, 0);
		const source = f.context.bufferSources[0]; f.track.dispose(); f.track.dispose();
		assert.equal(source.stopped, true); assert.equal(source.disconnected, true); assert.equal(source.buffer, null); assert.equal(f.context.closeCalls, 1);
		assert.equal(f.context.nodes.filter(node => node.kind !== 'destination').every(node => node.connections.size === 0), true);
	});
	await check('render failure or absent offline support leaves gentle effects usable without repeated renders', async () => {
		const f = fixture({renderFails: true}); assert.equal(await f.track.enable(), true); await flushAudio();
		assert.equal(f.track.diagnostics().musicFailed, true); assert.equal(f.track.chime(), true);
		f.track.disable(); await f.track.enable(); await flushAudio(); assert.equal(f.renderCalls(), 1);
		const other = fixture(); other.track.Offline = undefined; assert.equal(await other.track.enable(), true); assert.equal(other.renderCalls(), 0); assert.equal(other.track.chime(), true);
		const unavailable = new LoadingSoundtrack({Audio: undefined}); tracks.push(unavailable); assert.equal(await unavailable.enable(), false);
	});
	await check('the score renders once into a finite native loop with its tail folded into the start', async () => {
		const audio = createAudioHarness(); let tailFrame;
		class TailOffline extends audio.Offline {
			async startRendering() { tailFrame = Math.round(MUSIC_SECONDS * this.sampleRate); for (let c = 0; c < 2; c++) { const samples = this.output.getChannelData(c); samples[8] = .125; samples[tailFrame + 8] = .25; } return super.startRendering(); }
		}
		const result = await renderLoadingMusic(TailOffline), offline = audio.offlineInstances[0];
		assert.equal(audio.offlineInstances.length, 1); assert.equal(offline.rendered, true); assert.equal(result.loopEnd, MUSIC_SECONDS);
		assert.ok(result.buffer.length > tailFrame); assert.equal(result.buffer.getChannelData(0)[8], .375); assert.equal(result.buffer.getChannelData(1)[8], .375);
		assert.ok(offline.nodes.filter(node => node.kind === 'oscillator').every(node => Number.isFinite(node.startedAt) && node.startedAt >= 0 && Number.isFinite(node.stopAt)));
	});
} finally {
	for (const track of tracks) track.dispose(); globalThis.setTimeout = oldTimeout; globalThis.clearTimeout = oldClearTimeout;
}
console.log(JSON.stringify({status: results.every(result => result.pass) ? 'pass' : 'fail', checks: results.length, results}, null, 2));
if (results.some(result => !result.pass)) process.exitCode = 1;
