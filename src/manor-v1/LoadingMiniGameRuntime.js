import {aimMoon, collectLoadingLight, createLoadingSky, stepLoadingSky} from './LoadingMiniGameModel.js';
import {drawLoadingSky} from './LoadingMiniGameDrawing.js';
import {FRAME_MS, FRAME_EPSILON, timingSamples} from './LoadingMiniGameTiming.js';

// This loop owns only the illustration. DOM, audio, input events and permission
// to enter the island stay on the page. Injected clocks also permit real loop
// tests without confusing deterministic scheduling with GPU measurements.
export function createLoadingMiniGameRuntime({canvas, state = createLoadingSky(), requestFrame, cancelFrame, now, emit}) {
	const ctx = canvas.getContext('2d', {alpha: true});
	if (!ctx) throw Error('Loading illustration context unavailable');
	let running = false, hidden = false, disposed = false, direction = 0, raf = 0;
	let previousFrame = null, previousStep = null, previousAnimationFrame = null, lastReport = -Infinity;
	let ticks = 0, clampedSteps = 0, dirty = true;
	const rafIntervals = timingSamples(), stepIntervals = timingSamples(), stepWork = timingSamples(), paint = timingSamples();
	function snapshot() {
		return {sky: state, ticks, running, hidden,
			scheduling: {targetHz: 60, measurement: 'Worker animation RAF/step intervals and CPU work; not display FPS or GPU time. Resume baselines are excluded.', rafIntervals: rafIntervals.read(), stepIntervals: stepIntervals.read(), stepWork: stepWork.read(), clampedSteps},
			paint: {measurement: 'Worker Canvas commands only; excludes asynchronous raster and GPU completion.', ...paint.read()}};
	}
	function report(type = 'state', light = false) {
		lastReport = now(); emit({type, at: lastReport, light, ...snapshot()});
	}
	function draw() {
		const at = now(); drawLoadingSky(ctx, state, !running); paint.add(now() - at); dirty = false;
	}
	function schedule() { if (!disposed && !hidden && !raf && (running || dirty)) raf = requestFrame(frame); }
	function reset() {
		cancelFrame(raf); raf = 0; previousFrame = previousStep = previousAnimationFrame = null;
		schedule();
	}
	function frame(at) {
		raf = 0; if (disposed || hidden) return;
		if (running && previousAnimationFrame !== null) rafIntervals.add(at - previousAnimationFrame);
		previousAnimationFrame = running ? at : null;
		const first = previousFrame === null;
		if (first) previousFrame = previousStep = at;
		const elapsed = at - previousFrame, due = elapsed + FRAME_EPSILON >= FRAME_MS;
		let light = false;
		if (due || first && dirty) {
			if (due) previousFrame += Math.floor((elapsed + FRAME_EPSILON) / FRAME_MS) * FRAME_MS;
			const ms = at - previousStep; previousStep = at;
			if (running && ms > 0) {
				stepIntervals.add(ms); if (ms > 50) clampedSteps += 1;
				const started = now(); light = stepLoadingSky(state, ms / 1000, direction).includes('light');
				stepWork.add(now() - started); ticks += 1;
			}
			draw();
		}
		// Four small snapshots per second suffice for counters and failure recovery.
		// The canvas itself is presented directly, never copied through page messages.
		if (light || now() - lastReport >= 250) report('state', light);
		schedule();
	}
	function receive(message) {
		if (disposed) return;
		switch (message.type) {
			case 'control': {
				const changed = running !== message.running || hidden !== message.hidden;
				running = !!message.running; hidden = !!message.hidden; direction = Number(message.direction) || 0;
				if (hidden) direction = 0;
				if (changed) { dirty = true; reset(); report(); }
				break;
			}
			case 'aim': aimMoon(state, message.x); if (!running) state.moon = state.target; dirty = true; schedule(); break;
			case 'nudge': aimMoon(state, state.target + message.dx); state.moon = state.target; dirty = true; schedule(); break;
			case 'collect': state.events.length = 0; collectLoadingLight(state); dirty = true; schedule(); report('state', true); break;
			case 'paint': dirty = true; schedule(); break;
			case 'snapshot': report(); break;
			case 'dispose': dispose(); break;
		}
	}
	function contextLost() {
		if (disposed) return;
		dispose(); emit({type: 'failed', message: 'Loading illustration context lost'});
	}
	function dispose() {
		if (disposed) return;
		disposed = true; cancelFrame(raf); raf = 0; direction = 0;
		canvas.removeEventListener?.('contextlost', contextLost);
	}
	canvas.addEventListener?.('contextlost', contextLost);
	draw(); report('ready');
	return {receive, dispose, snapshot};
}
