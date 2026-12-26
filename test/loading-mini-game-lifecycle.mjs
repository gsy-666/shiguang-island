import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createAudioHarness} from './loading-audio-fixture.mjs';

// Only the DOM and scheduling APIs are faked. Load the real module, leaving its
// model intact; CSS is checked by the normal Vite build and visual acceptance.
class Surface {
	constructor(tagName = 'DIV') {
		this.tagName = tagName; this.listeners = new Map(); this.attrs = new Map();
		this.children = new Map(); this.classList = {add() {}, remove() {}, toggle() {}};
	}
	addEventListener(type, fn, capture = false) { if (!this.listeners.has(type)) this.listeners.set(type, []); this.listeners.get(type).push({fn, capture}); }
	removeEventListener(type, fn) { this.listeners.set(type, (this.listeners.get(type) || []).filter(item => item.fn !== fn)); }
	emit(type, overrides = {}) {
		const event = {target: this, stopPropagation() { this.stopped = true; }, stopImmediatePropagation() { this.stopped = true; }, preventDefault() { this.prevented = true; }, ...overrides};
		for (const {fn} of this.listeners.get(type) || []) fn(event);
		return event;
	}
	setAttribute(name, value) { this.attrs.set(name, value); }
	querySelector(selector) {
		if (!this.children.has(selector)) this.children.set(selector, new Surface(selector === 'canvas' ? 'CANVAS' : selector.includes('sky') ? 'BUTTON' : 'DIV'));
		return this.children.get(selector);
	}
	insertBefore(child) { this.child = child; }
	contains(child) { return child === this || [...this.children.values()].some(item => item.contains(child)) || this.child?.contains(child); }
	matches(selector) { return selector.toUpperCase().includes(this.tagName); }
	focus() { document.activeElement = this; }
	getBoundingClientRect() { return {left: 0, width: 640}; }
	getContext() { return new Proxy({}, {get: (_, name) => name === 'createLinearGradient' || name === 'createRadialGradient' ? () => ({addColorStop() {}}) : () => {}}); }
	setPointerCapture() {}
	remove() { this.removed = true; }
	get listenerCount() { return [...this.listeners.values()].reduce((sum, list) => sum + list.length, 0); }
}
const root = new Surface(), windowSurface = new Surface(), documentSurface = new Surface(), preference = new Surface();
documentSurface.createElement = () => new Surface(); documentSurface.hidden = false; preference.matches = false;
documentSurface.activeElement = new Surface('BODY');
globalThis.document = documentSurface; globalThis.window = windowSurface; globalThis.matchMedia = () => preference;
const rafs = new Map(); let rafSequence = 0;
globalThis.requestAnimationFrame = fn => { const id = ++rafSequence; rafs.set(id, fn); return id; };
globalThis.cancelAnimationFrame = id => rafs.delete(id);
function frame(at) { const queued = [...rafs]; rafs.clear(); for (const [, callback] of queued) callback(at); }
const audio = createAudioHarness();
windowSurface.AudioContext = globalThis.AudioContext = audio.Audio;
const moduleUrl = new URL('../src/manor-v1/LoadingMiniGame.js', import.meta.url);
const source = (await readFile(moduleUrl, 'utf8'))
	.replace("import './loading-mini-game.css';", '')
	.replace("'./LoadingSoundtrack.js'", JSON.stringify(new URL('./LoadingSoundtrack.js', moduleUrl).href))
	.replace("'./LoadingMiniGameModel.js'", JSON.stringify(new URL('./LoadingMiniGameModel.js', moduleUrl).href)).replace("'./LoadingMiniGameDrawing.js'", JSON.stringify(new URL("./LoadingMiniGameDrawing.js", moduleUrl).href)).replace("'./LoadingMiniGameTiming.js'", JSON.stringify(new URL("./LoadingMiniGameTiming.js", moduleUrl).href));
const {mountLoadingMiniGame} = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const game = mountLoadingMiniGame(root), section = root.querySelector('.loader-inner').child;
assert.equal(mountLoadingMiniGame(root), game, 'Early and loader-side setup reuse one game.');
assert.equal(audio.instances.length, 0, 'No audio context or sound is created without an explicit gesture.');
assert.equal(rafs.size, 0, 'The lesson does not start or lose the sun before a deliberate play gesture.');
assert.equal(game.diagnostics().started, false);
assert.equal(game.diagnostics().guidanceDismissed, false);
game.focus(); assert.equal(document.activeElement, section.querySelector('canvas'));
const sound = section.querySelector('.loading-sky-sound'); sound.focus(); game.focus();
assert.equal(document.activeElement, sound, 'Game initialization must not steal focus from an active loader control.');
let entered = false;
section.querySelector('.loading-sky-enter').emit('click');
const readiness = game.ready().then(() => { entered = true; });
await Promise.resolve(); assert.equal(entered, false, 'GPU readiness does not automatically leave the mini-game.');
assert.match(section.querySelector('.loading-sky-ready-note').textContent, /小岛已准备好/);
assert.equal(game.diagnostics().readyNotifications, 1, 'Readiness receives one clear announcement/chime opportunity.');
game.error(); section.querySelector('.loading-sky-enter').emit('click');
await Promise.resolve(); assert.equal(entered, false, 'Loading errors cannot be bypassed with the entry control.');
assert.equal(section.querySelector('.loading-sky-ready-note').textContent, '');
game.ready();
assert.equal(game.diagnostics().readyNotifications, 1, 'Repeated ready calls do not repeat the readiness notification.');
const blocked = windowSurface.emit('keydown', {code: 'KeyF', target: section});
assert.ok(blocked.stopped, 'World interaction keys cannot reach later window handlers.');
const tab = windowSurface.emit('keydown', {code: 'Tab', target: sound});
assert.ok(tab.stopped && !tab.prevented, 'Tab keeps native focus navigation without reaching the engine handler that cancels it.');
const backTab = windowSurface.emit('keydown', {code: 'Tab', shiftKey: true, target: sound});
assert.ok(backTab.stopped && !backTab.prevented, 'Shift-Tab also keeps native backward focus navigation.');
const enter = windowSurface.emit('keydown', {code: 'Enter', target: sound});
assert.ok(enter.stopped && !enter.prevented, 'Native button activation remains available while game listeners are isolated.');
assert.equal(game.diagnostics().started, false, 'Unrelated keys and readiness do not consume the invitation to play.');
section.querySelector('.loading-sky-play').emit('click');
assert.equal(game.diagnostics().started, true);
assert.equal(section.querySelector('.loading-sky-tutorial').hidden, true);
assert.equal(document.activeElement, section.querySelector('canvas'), 'Starting moves focus out of the now-hidden play prompt.');
frame(100); frame(110); assert.equal(game.diagnostics().ticks, 0);
frame(134); assert.equal(game.diagnostics().ticks, 1, 'An irregular frame advances the real elapsed step once, without a catch-up loop.');
documentSurface.hidden = true; documentSurface.emit('visibilitychange');
assert.equal(rafs.size, 0, 'Background tabs do not keep the mini-game animation running.');
documentSurface.hidden = false; documentSurface.emit('visibilitychange');
preference.matches = true; preference.emit('change');
assert.equal(rafs.size, 0, 'Reduced-motion mode uses explicit interactions without continuous animation.');
assert.equal(game.diagnostics().animationEnabled, false);
const motion = section.querySelector('.loading-sky-motion');
motion.emit('click');
assert.equal(game.diagnostics().animationEnabled, true, 'A deliberate toggle may enable animation while the OS preference remains reduced.');
assert.equal(game.diagnostics().reducedMotion, true);
assert.equal(rafs.size, 1);
documentSurface.hidden = true; documentSurface.emit('visibilitychange');
assert.equal(rafs.size, 0, 'Manual animation still pauses when the page is hidden.');
documentSurface.hidden = false; documentSurface.emit('visibilitychange');
assert.equal(rafs.size, 1);
motion.emit('click');
assert.equal(game.diagnostics().animationEnabled, false); assert.equal(rafs.size, 0);
preference.matches = false; preference.emit('change');
assert.equal(game.diagnostics().animationEnabled, false, 'An explicit choice to play quietly survives an OS preference change.');
section.querySelector('.loading-sky-collect').emit('click');
assert.equal(game.diagnostics().lights, 1);
sound.emit('click'); await Promise.resolve(); await Promise.resolve();
assert.equal(audio.instances.length, 1); assert.equal(game.diagnostics().muted, false);
section.querySelector('.loading-sky-enter').emit('click'); await readiness;
assert.equal(entered, true);
game.dispose(); game.dispose();
assert.equal(game.diagnostics().disposeCount, 1);
assert.equal(audio.instances.reduce((count, context) => count + context.closeCalls, 0), 1); assert.equal(rafs.size, 0);
for (const surface of [root, windowSurface, documentSurface, preference, section, ...section.children.values()]) assert.equal(surface.listenerCount, 0);
assert.equal(root.loadingMiniGame, undefined); assert.ok(section.removed);

const skipRoot = new Surface(), skipGame = mountLoadingMiniGame(skipRoot), skipSection = skipRoot.querySelector('.loader-inner').child;
const skipReady = skipGame.ready();
skipSection.querySelector('.loading-sky-enter').emit('click'); await skipReady;
assert.equal(skipGame.diagnostics().started, false, 'The island remains available without starting or finishing the optional mini-game.');
skipGame.dispose();

preference.matches = true;
const quietRoot = new Surface(), quietGame = mountLoadingMiniGame(quietRoot), quietSection = quietRoot.querySelector('.loader-inner').child;
quietSection.querySelector('canvas').emit('pointermove', {pointerType:'mouse',clientX:420});
assert.equal(quietGame.diagnostics().started,false,'Mouse hover does not start motion or dismiss the instructions.');
quietSection.querySelector('.loading-sky-collect').emit('click');
assert.equal(quietGame.diagnostics().lights,1); assert.equal(quietGame.diagnostics().animationEnabled,false);
assert.equal(quietSection.querySelector('.loading-sky-tutorial').hidden,true,'Explicit quiet collection also dismisses the first-use prompt.');
quietSection.querySelector('.loading-sky-motion').emit('click');
assert.equal(quietGame.diagnostics().animationEnabled,true,'Explicit play opts into motion even when the OS prefers reduced motion.');
quietGame.dispose(); preference.matches=false;

for(const input of ['pointerdown','keydown']) {
 const directRoot=new Surface(), directGame=mountLoadingMiniGame(directRoot), directSection=directRoot.querySelector('.loader-inner').child;
 const target=directSection.querySelector('canvas');
 if(input==='pointerdown')target.emit(input,{clientX:320,pointerId:1});
 else { const play=directSection.querySelector('.loading-sky-play'); play.focus(); windowSurface.emit(input,{code:'KeyA',target:play}); }
 assert.equal(directGame.diagnostics().started,true, input+' can start play directly');
 assert.equal(directSection.querySelector('.loading-sky-tutorial').hidden,true);
 assert.equal(document.activeElement,target, input+' transfers focus to the canvas');
 directGame.dispose();
}
assert.equal(rafs.size,0);assert.equal(windowSurface.listenerCount,0);
console.log('loading-mini-game-lifecycle: onboarding, direct/quiet play, optional skip, entry/error gates, focus, visibility, reduced motion, audio consent and cleanup passed');
