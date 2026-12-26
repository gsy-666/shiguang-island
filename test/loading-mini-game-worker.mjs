import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createLoadingMiniGameRuntime} from '../src/manor-v1/LoadingMiniGameRuntime.js';
import {createLoadingSky} from '../src/manor-v1/LoadingMiniGameModel.js';

const context = () => new Proxy({}, {get: (_, name) => name === 'createLinearGradient' || name === 'createRadialGradient' ? () => ({addColorStop() {}}) : () => {}});
const checks = [];
for (const hz of [60, 90, 120, 144]) {
	let at = 0, id = 0; const frames = new Map(), reports = [];
	const runtime = createLoadingMiniGameRuntime({canvas: {getContext: context}, now: () => at,
		requestFrame: fn => { frames.set(++id, fn); return id; }, cancelFrame: id => frames.delete(id), emit: data => reports.push(structuredClone(data))});
	assert.equal(reports[0].type, 'ready'); assert.equal(frames.size, 0);
	runtime.receive({type: 'control', running: true, hidden: false, direction: 1});
	function frame(time) { at = time; const queued = [...frames.values()]; frames.clear(); for (const fn of queued) fn(at); }
	for (let n = 0; n <= hz * 10; n++) frame(n * 1000 / hz);
	assert.equal(runtime.snapshot().ticks, 600); assert.equal(runtime.snapshot().sky.target, 580);
	assert(reports.length < 60, 'State reporting is sparse, rather than one round trip per animation frame');
	const before = runtime.snapshot().ticks;
	runtime.receive({type: 'control', running: true, hidden: true, direction: 1}); assert.equal(frames.size, 0);
	frame(20000); assert.equal(runtime.snapshot().ticks, before);
	runtime.receive({type: 'control', running: true, hidden: false, direction: 0}); frame(20000);
	assert.equal(runtime.snapshot().ticks, before, 'Resuming excludes the hidden interval');
	runtime.receive({type: 'control', running: false, hidden: false, direction: 0});
	runtime.receive({type: 'aim', x: 200}); frame(20100); assert.equal(runtime.snapshot().sky.moon, 200);
	runtime.receive({type: 'nudge', dx: -24}); frame(20120); assert.equal(runtime.snapshot().sky.moon, 176);
	const lights = runtime.snapshot().sky.lights; runtime.receive({type: 'collect'});
	assert.equal(runtime.snapshot().sky.lights, Math.min(8, lights + 1)); assert(reports.at(-1).light);
	runtime.dispose(); runtime.dispose(); assert.equal(frames.size, 0); runtime.receive({type: 'paint'}); assert.equal(frames.size, 0);
}
checks.push('Worker loop retains 60 Hz physics at 60/90/120/144 Hz, handles hidden/resume, quiet aiming/nudging, sparse feedback and idempotent cleanup');
{
	let lost = null, cancelled = 0; const messages = [];
	const canvas = {getContext: context, addEventListener(type, fn) { assert.equal(type, 'contextlost'); lost = fn; }, removeEventListener(type, fn) { assert.equal(fn, lost); lost = null; }};
	const runtime = createLoadingMiniGameRuntime({canvas, requestFrame: () => 1, cancelFrame: () => cancelled++, now: () => 0, emit: message => messages.push(message)});
	runtime.receive({type: 'control', running: true, hidden: false, direction: 1}); const before = cancelled; lost();
	assert.equal(messages.at(-1).type, 'failed'); assert.equal(lost, null); assert.equal(cancelled, before + 1);
	runtime.receive({type: 'paint'}); runtime.dispose(); assert.equal(cancelled, before + 1);
}
checks.push('Offscreen context loss stops the loop and requests page fallback once, without waiting for a Worker exception');

class Surface {
	constructor(tag = 'DIV') { this.tagName = tag; this.listeners = new Map(); this.children = new Map(); this.classList = {add() {}, remove() {}, toggle() {}}; this.contexts = 0; }
	addEventListener(type, fn) { if (!this.listeners.has(type)) this.listeners.set(type, new Set()); this.listeners.get(type).add(fn); }
	removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
	emit(type, overrides = {}) { const event = {target: this, stopPropagation() {}, stopImmediatePropagation() {}, preventDefault() {}, ...overrides}; for (const fn of this.listeners.get(type) || []) fn(event); }
	setAttribute() {}
	querySelector(selector) { if (!this.children.has(selector)) { const child = new Surface(selector === 'canvas' ? 'CANVAS' : 'BUTTON'); child.parent = this; child.selector = selector; this.children.set(selector, child); } return this.children.get(selector); }
	insertBefore(child) { this.child = child; }
	getContext() { assert(!this.transferred, 'A transferred canvas cannot acquire a main-thread context'); this.contexts++; return context(); }
	transferControlToOffscreen() { assert.equal(this.contexts, 0); this.transferred = true; return {getContext: context}; }
	cloneNode() { return new Surface(this.tagName); }
	replaceWith(next) { this.parent.children.set(this.selector, next); next.parent = this.parent; next.selector = this.selector; }
	getBoundingClientRect() { return {left: 20, width: 320}; }
	focus() { document.activeElement = this; }
	setPointerCapture() {}
	remove() {}
}
globalThis.document = new Surface(); document.createElement = () => new Surface(); document.hidden = false;
globalThis.window = new Surface(); const preference = new Surface(); preference.matches = false; globalThis.matchMedia = () => preference;
const frames = new Map(), timers = new Map(); let sequence = 0;
globalThis.requestAnimationFrame = fn => { frames.set(++sequence, fn); return sequence; }; globalThis.cancelAnimationFrame = id => frames.delete(id);
const originalSetTimeout = globalThis.setTimeout, originalClearTimeout = globalThis.clearTimeout;
globalThis.setTimeout = fn => { timers.set(++sequence, fn); return sequence; }; globalThis.clearTimeout = id => timers.delete(id);
const workers = []; let constructorFailure = false, transferFailure = false;
globalThis.Worker = class {
	constructor() { if (constructorFailure) throw Error('blocked worker'); workers.push(this); this.messages = []; this.terminations = 0; }
	postMessage(message) { if (transferFailure && message.type === 'init') throw Error('transfer failed'); this.messages.push(message); }
	terminate() { this.terminations++; }
	reply(data) { this.onmessage?.({data}); }
};
const moduleURL = new URL('../src/manor-v1/LoadingMiniGame.js', import.meta.url);
const source = fs.readFileSync(moduleURL, 'utf8').replace("import './loading-mini-game.css';", '')
	.replace(/'\.\/(Loading[^']+\.js)'/g, (_, name) => JSON.stringify(new URL(name, moduleURL).href));
const {mountLoadingMiniGame} = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
function fixture() { const root = new Surface(), game = mountLoadingMiniGame(root); return {game, section: root.querySelector('.loader-inner').child, worker: workers.at(-1)}; }
function state(worker, sky = createLoadingSky()) {
	worker.reply({type: 'ready', sky, ticks: 42, timeOrigin: performance.timeOrigin, at: performance.now(), scheduling: {measurement: 'Worker test'}, paint: {count: 43}});
}
try {
	{
		const {game, section, worker} = fixture(), canvas = section.querySelector('canvas');
		assert.equal(worker.messages[0].type, 'init'); assert.equal(canvas.contexts, 0); assert.equal(game.diagnostics().renderer.mode, 'worker-starting');
		let entered = false; const ready = game.ready().then(() => { entered = true; }); await Promise.resolve(); assert(!entered);
		section.querySelector('.loading-sky-play').emit('click'); state(worker);
		assert.equal(game.diagnostics().ticks, 42); assert.equal(game.diagnostics().renderer.mode, 'worker'); assert.equal(frames.size, 0);
		window.emit('keydown', {code: 'KeyD'}); assert.equal(worker.messages.at(-1).direction, 1);
		window.emit('blur'); assert.equal(worker.messages.at(-1).direction, 0);
		canvas.emit('pointermove', {pointerType: 'mouse', clientX: 180}); assert.deepEqual(worker.messages.at(-1), {type: 'aim', x: 320});
		document.hidden = true; document.emit('visibilitychange'); assert.equal(worker.messages.at(-1).hidden, true);
		document.hidden = false; document.emit('visibilitychange'); assert.equal(worker.messages.at(-1).hidden, false);
		preference.matches = true; preference.emit('change'); assert.equal(worker.messages.at(-1).running, false); preference.matches = false;
		game.error(); section.querySelector('.loading-sky-enter').emit('click'); await Promise.resolve(); assert(!entered);
		game.ready(); section.querySelector('.loading-sky-enter').emit('click'); await ready; assert(entered);
		game.dispose(); game.dispose(); assert.equal(worker.terminations, 1); assert.equal(worker.onmessage, null); assert.equal(timers.size, 0);
	}
	checks.push('Main bridge delegates pointer/keys/visibility/reduced-motion without a page animation loop, preserves ready/error/entry gates and terminates its worker once');
	{
		const {game, section, worker} = fixture(), old = section.querySelector('canvas'); old.focus();
		const sky = createLoadingSky(); sky.lights = 5; sky.moon = 420; state(worker, sky);
		worker.reply({type: 'failed', message: 'device/context failure'});
		const replacement = section.querySelector('canvas'); assert.notEqual(replacement, old); assert.equal(document.activeElement, replacement);
		assert.equal(game.diagnostics().lights, 5); assert.equal(game.diagnostics().simulation.moon, 420); assert.equal(game.diagnostics().renderer.mode, 'main-fallback');
		assert(replacement.contexts); section.querySelector('.loading-sky-collect').emit('click'); assert.equal(game.diagnostics().lights, 6);
		section.querySelector('.loading-sky-play').emit('click'); assert.equal(frames.size, 1);
		game.dispose(); assert.equal(worker.terminations, 1); assert.equal(frames.size, 0);
	}
	for (const failure of ['constructor', 'transfer', 'timeout']) {
		constructorFailure = failure === 'constructor'; transferFailure = failure === 'transfer';
		const {game, section} = fixture();
		if (failure === 'timeout') { const callbacks = [...timers.values()]; timers.clear(); for (const callback of callbacks) callback(); }
		assert.equal(game.diagnostics().renderer.mode, 'main-fallback'); assert(section.querySelector('canvas').contexts);
		const ready = game.ready(); section.querySelector('.loading-sky-enter').emit('click'); await ready;
		game.dispose(); assert.equal(timers.size, 0);
	}
	checks.push('Initialization/runtime/timeout failures recover a playable canvas and latest state, preserve focus, and never prevent entry; transferred canvases are replaced correctly');
} finally { globalThis.setTimeout = originalSetTimeout; globalThis.clearTimeout = originalClearTimeout; }
console.log(JSON.stringify({status: 'PASS', method: 'Production worker loop and UI bridge with deterministic clocks and simulated Worker transport; not browser performance evidence.', checks}, null, 2));
