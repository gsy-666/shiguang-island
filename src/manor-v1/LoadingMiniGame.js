import {aimMoon, collectLoadingLight, createLoadingSky, PLAYFIELD, stepLoadingSky} from './LoadingMiniGameModel.js';
import {LoadingSoundtrack} from './LoadingSoundtrack.js';
import {drawLoadingSky} from './LoadingMiniGameDrawing.js';
import {FRAME_MS, FRAME_EPSILON, timingSamples} from './LoadingMiniGameTiming.js';
import './loading-mini-game.css';

const ICON = {
	sound: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 8c2 2 2 6 0 8m3-11c4 4 4 10 0 14"/>',
	mute: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="m17 9 5 6m0-6-5 6"/>',
	star: '<path d="m12 2 2.7 7.3L22 12l-7.3 2.7L12 22l-2.7-7.3L2 12l7.3-2.7z"/>',
	arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
	play: '<path d="m9 5 10 7-10 7z"/>',
	moon: '<path d="M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10Z"/>',
};
const svg = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`;
// Small vector engravings share the page's ink; they never intercept play input.
const corner = '<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width=".8" aria-hidden="true"><path d="M2 91V2h89M9 65V9h56M2 34C19 34 34 19 34 2M9 46C31 46 46 31 46 9M15 25Q34 13 25 15Q13 34 15 25M20 20l8 8M28 28l9 9M34 41l7-7 7 7-7 7z"/><path d="M9 62c18-2 22-12 20-21-9 3-14 9-12 17M62 9c-2 18-12 22-21 20 3-9 9-14 17-12"/><circle cx="2" cy="91" r="1.5" fill="currentColor"/><circle cx="91" cy="2" r="1.5" fill="currentColor"/></svg>';
const crest = '<svg class="loading-sky-crest" viewBox="0 0 72 72" fill="none" stroke="currentColor" stroke-width=".8" aria-hidden="true"><path d="M36 2 42 11 53 9 55 20 65 24 61 35 67 44 57 50 55 61 44 60 36 70 28 60 17 61 15 50 5 44 11 35 7 24 17 20 19 9 30 11Z" opacity=".5"/><circle cx="36" cy="36" r="23"/><circle cx="36" cy="36" r="27" stroke-dasharray="1 5"/><path d="M19 38C22 58 50 58 53 38 43 47 29 47 19 38Z" fill="#e8effb" stroke="#fff1cb"/><circle cx="36" cy="29" r="7" fill="#efd49a"/><path d="M36 17v-3m0 30v-3M24 29h-3m30 0h-3M27 20l-2-2m20 2 2-2"/></svg>';
const NOOP = Object.freeze({ready: () => Promise.resolve(), error() {}, focus() {}, dispose() {}, diagnostics: () => ({mounted: false})});
/** An optional waiting game. Only the loader may declare the island ready. */
export function mountLoadingMiniGame(root = document.getElementById('loader')) {
	if (!root) return NOOP;
	if (root.loadingMiniGame) return root.loadingMiniGame;
	const inner = root.querySelector('.loader-inner');
	if (!inner) return NOOP;
	const section = document.createElement('section');
	section.className = 'loading-sky is-learning';
	section.setAttribute('aria-label', '等小岛准备时，月亮托住小太阳');
	section.setAttribute('aria-live', 'off');
	section.innerHTML = `
		<div class="loading-sky-frame" aria-hidden="true"><i>${corner}</i><i>${corner}</i><i>${corner}</i><i>${corner}</i><span class="loading-sky-frame-jewel">✧</span></div>
		<div class="loading-sky-heading"><div class="loading-sky-title">${crest}<span class="loading-sky-dedication">给XXX的小小序章</span><h2 class="loading-sky-kicker">月亮托住小太阳</h2></div>
			<button type="button" class="loading-sky-motion" aria-pressed="false">${svg('play')}<span>开始玩</span></button>
			<button type="button" class="loading-sky-sound" aria-pressed="false" aria-label="开启背景音乐与音效">${svg('sound')}<span>开启音乐</span></button></div>
		<div class="loading-sky-field"><canvas width="1280" height="640" tabindex="0" role="img" aria-label="按 A、D 或轻点画面开始玩，左右移动月亮接住小太阳。也可以使用下方的点亮一盏灯按钮。"></canvas>
			<div class="loading-sky-tutorial">
				<button type="button" class="loading-sky-play" aria-label="接住小太阳"><svg class="loading-sky-pencil" viewBox="0 0 56 36" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M53 5C37 3 41 29 8 25m7-6-8 6 7 6"/></svg><span>点一下，接住小太阳</span></button>
				<p class="loading-sky-tutorial-hint"><span class="loading-sky-gesture" aria-hidden="true">↔</span><span class="loading-sky-tutorial-keys"></span></p></div></div>
		<div class="loading-sky-instructions"><span class="loading-sky-controls">移动鼠标或按 A / D，接住小太阳</span>
			<p class="loading-sky-light-count"></p>
			<button type="button" class="loading-sky-collect">${svg('star')}<span>点亮一盏灯</span></button></div>
		<div class="loading-sky-letter"><p class="loading-sky-message">海风慢慢吹，<br>月亮在这里。<span>——关山月</span></p>
		<div class="loading-sky-departure"><p class="loading-sky-wait">小岛还在准备，先玩一会儿。</p>
			<p class="loading-sky-ready-note" role="status" aria-live="polite" aria-atomic="true"></p>
			<button type="button" class="loading-sky-enter" hidden><span>XXX，我们登岛吧</span>${svg('arrow')}</button></div></div>`;
	inner.insertBefore(section, root.querySelector('.loader-panel'));
	root.classList.add('has-loading-game');
	let canvas = section.querySelector('canvas'), ctx = null;
	let worker = null, workerTimer = 0, workerState = null, workerMode = 'main', workerTerminated = false, workerFallback = null, transferred = false;
	const soundButton = section.querySelector('.loading-sky-sound');
	const motionButton = section.querySelector('.loading-sky-motion');
	const playButton = section.querySelector('.loading-sky-play');
	const tutorial = section.querySelector('.loading-sky-tutorial');
	const tutorialHint = section.querySelector('.loading-sky-tutorial-keys');
	const collectButton = section.querySelector('.loading-sky-collect');
	const enterButton = section.querySelector('.loading-sky-enter');
	const lightCount = section.querySelector('.loading-sky-light-count');
	const controls = section.querySelector('.loading-sky-controls');
	const waitLabel = section.querySelector('.loading-sky-wait');
	const readyNote = section.querySelector('.loading-sky-ready-note');
	const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
	let motionOverride = null, started = false, guidanceDismissed = false;
	const isStill = () => !started || (motionOverride ?? reducedMotion.matches);
	tutorialHint.textContent = matchMedia('(pointer: coarse)').matches ? '拖动月亮左右移动' : '左右移动鼠标 / A D';
	const sky = createLoadingSky();
	const listenerStops = [];
	const held = new Set();
	let disposed = false, muted = true, soundBusy = false;
	const soundtrack = new LoadingSoundtrack();
	let raf = 0, previousFrame = null, previousStep = null, previousAnimationFrame = null, ticks = 0, readyAt = 0, enteredAt = 0, readyNotifications = 0;
	let dirty = false, pendingPointerX = null, pointerBounds = null, clampedSteps = 0;
	const rafIntervals = timingSamples(), stepIntervals = timingSamples(), stepWork = timingSamples();
	let resolveReady, readyPromise, readyAllowed = false, announcedLights = -1, touchActive = false;
	const paintSamples = [];
	let paintTotal = 0, paintCount = 0, paintMaximum = 0, disposeCount = 0;
	const mountedAt = performance.now();
	function listen(target, event, callback, options) {
		target.addEventListener(event, callback, options);
		listenerStops.push(() => target.removeEventListener(event, callback, options));
	}
	function playChime(kind = 'light') { soundtrack.chime(kind, sky.lights); }
	function updateLightLabel() {
		if (announcedLights === sky.lights) return;
		announcedLights = sky.lights;
		lightCount.textContent = sky.lights === 8 ? '八盏灯，都为你亮了。' : sky.lights ? `海岸亮起了 ${sky.lights} 盏灯` : '';
	}
	function draw() {
		updateLightLabel();
		if (worker) { sendWorker({type: 'paint'}); return; }
		if (!ctx || disposed) return;
		const paintStarted = performance.now();
		drawLoadingSky(ctx, sky, isStill());
		const duration = performance.now() - paintStarted;
		paintCount += 1; paintTotal += duration; paintMaximum = Math.max(paintMaximum, duration);
		paintSamples.push(duration); if (paintSamples.length > 180) paintSamples.shift();
	}
	function animate(now) {
		raf = 0;
		if (disposed || document.hidden) return;
		const running = !isStill();
		if (running && previousAnimationFrame !== null) rafIntervals.add(now - previousAnimationFrame);
		previousAnimationFrame = running ? now : null;
		const first = previousFrame === null;
		if (first) { previousFrame = now; previousStep = now; }
		const elapsed = now - previousFrame, due = elapsed + FRAME_EPSILON >= FRAME_MS;
		if (due || first && dirty) {
			// Retain fractional refresh intervals. Resetting this clock to `now`
			// makes a nominal 30/60 Hz budget alternate between missed frames.
			if (due) previousFrame += Math.floor((elapsed + FRAME_EPSILON) / FRAME_MS) * FRAME_MS;
			flushPointer();
			const stepMs = now - previousStep; previousStep = now;
			if (running && stepMs > 0) {
				stepIntervals.add(stepMs); if (stepMs > 50) clampedSteps += 1;
				const startedStep = performance.now();
				const events = stepLoadingSky(sky, stepMs / 1000, Number(held.has('right')) - Number(held.has('left')));
				stepWork.add(performance.now() - startedStep); ticks += 1;
				if (events.includes('light')) playChime();
			}
			draw(); dirty = false;
		}
		if (running || dirty) raf = requestAnimationFrame(animate);
	}
	function resumeAnimation() {
		cancelAnimationFrame(raf); raf = 0; previousFrame = previousStep = previousAnimationFrame = null;
		if (worker) { syncWorkerControl(); return; }
		if (!disposed && !document.hidden && !isStill() && ctx) raf = requestAnimationFrame(animate);
	}
	function requestPaint() {
		if (worker) { sendWorker({type: 'paint'}); return; }
		dirty = true;
		if (!raf && !disposed && !document.hidden && ctx) raf = requestAnimationFrame(animate);
	}
	function flushPointer() {
		if (pendingPointerX === null) return;
		const x = pendingPointerX; pendingPointerX = null;
		const rect = pointerBounds ??= canvas.getBoundingClientRect();
		if (!rect.width) { pointerBounds = null; return; }
		const target = (x - rect.left) / rect.width * PLAYFIELD.width;
		if (worker) { sendWorker({type: 'aim', x: target}); return; }
		aimMoon(sky, target);
		if (isStill()) sky.moon = sky.target;
	}
	function pointerAim(event) {
		if (!Number.isFinite(event.clientX)) return;
		if (worker) { pendingPointerX = event.clientX; flushPointer(); return; }
		pendingPointerX = event.clientX; requestPaint();
	}
	const invalidateBounds = () => { pointerBounds = null; };
	listen(window, 'resize', invalidateBounds);
	listen(window, 'scroll', invalidateBounds, true);
	let canvasObserver = null;
	if (typeof ResizeObserver !== 'undefined') {
		canvasObserver = new ResizeObserver(invalidateBounds); canvasObserver.observe(canvas);
		listenerStops.push(() => canvasObserver.disconnect());
	}
	function bindCanvas() {
		listen(canvas, 'pointermove', event => { if (started && (event.pointerType === 'mouse' || touchActive)) pointerAim(event); });
		listen(canvas, 'pointerdown', event => {
			event.stopPropagation(); if (!started) beginPlay(false); touchActive = true; pointerAim(event);
			canvas.setPointerCapture?.(event.pointerId); canvas.focus({preventScroll: true});
		});
		listen(canvas, 'pointerup', () => { touchActive = false; });
		listen(canvas, 'pointercancel', () => { touchActive = false; });
	}
	bindCanvas();
	function stopWorker() {
		clearTimeout(workerTimer); workerTimer = 0;
		if (!worker) return;
		worker.onmessage = worker.onerror = worker.onmessageerror = null;
		worker.terminate(); worker = null; workerTerminated = true;
	}
	function fallbackWorker(reason) {
		if (disposed) return;
		workerFallback = reason; stopWorker(); workerMode = 'main-fallback';
		// A transferred HTML canvas cannot acquire a page context again. Keep its
		// attributes, focus and interaction listeners on a fresh replacement.
		if (transferred) {
			const old = canvas, focused = document.activeElement === old;
			canvas = old.cloneNode(false); old.replaceWith(canvas); transferred = false;
			canvasObserver?.disconnect(); canvasObserver?.observe(canvas); bindCanvas(); invalidateBounds();
			if (focused) canvas.focus({preventScroll: true});
		}
		ctx = canvas.getContext('2d', {alpha: true}); held.clear(); touchActive = false; pendingPointerX = null;
		draw(); resumeAnimation();
	}
	function sendWorker(message) {
		if (!worker || disposed) return;
		try { worker.postMessage(message); } catch (error) { fallbackWorker(error?.message || 'Worker message failed'); }
	}
	function syncWorkerControl() {
		sendWorker({type: 'control', running: !isStill(), hidden: document.hidden, direction: Number(held.has('right')) - Number(held.has('left'))});
	}
	function startRenderer() {
		if (typeof Worker === 'undefined' || typeof canvas.transferControlToOffscreen !== 'function') {
			ctx = canvas.getContext('2d', {alpha: true}); return;
		}
		try {
			worker = new Worker(new URL('./LoadingMiniGameWorker.js', import.meta.url), {type: 'module', name: 'island-loading-sky'});
			workerMode = 'worker-starting';
			worker.onmessage = ({data}) => {
				if (disposed || !worker) return;
				if (data.type === 'failed') { fallbackWorker(data.message); return; }
				if (!['ready', 'state'].includes(data.type)) return;
				clearTimeout(workerTimer); workerTimer = 0; workerMode = 'worker';
				workerState = data; Object.assign(sky, data.sky); updateLightLabel();
				// Do not replay a burst of old catches when the page finishes a long
				// scene-building task. The independent illustration already showed it.
				if (data.light && performance.timeOrigin + performance.now() - (data.timeOrigin + data.at) < 300) playChime();
			};
			worker.onerror = event => { event.preventDefault?.(); fallbackWorker(event.message || 'Loading worker failed'); };
			worker.onmessageerror = () => fallbackWorker('Loading worker message could not be decoded');
			const offscreen = canvas.transferControlToOffscreen(); transferred = true;
			worker.postMessage({type: 'init', canvas: offscreen, state: sky}, [offscreen]);
			workerTimer = setTimeout(() => fallbackWorker('Loading worker startup timed out'), 8000);
		} catch (error) { fallbackWorker(error?.message || 'Loading worker unavailable'); }
	}
	const keyDirection = code => code === 'KeyA' || code === 'ArrowLeft' ? 'left' : code === 'KeyD' || code === 'ArrowRight' ? 'right' : null;
	const gameKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyR', 'KeyF', 'KeyT', 'KeyL', 'KeyM', 'KeyQ', 'KeyC', 'KeyV', 'KeyB', 'KeyP', 'KeyH', 'KeyN', 'KeyG', 'KeyZ', 'KeyX', 'KeyI', 'KeyO', 'KeyU', 'KeyJ', 'KeyK', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'ShiftLeft', 'ShiftRight', 'Space', 'Escape', 'Enter', 'NumpadEnter', 'Tab']);
	// Mount before the engine: its window capture handlers must not collect keys
	// while the invitation and the preparation screen are still in front of it.
	listen(window, 'pointerdown', () => section.classList.remove('using-keyboard'), true);
	listen(window, 'keydown', event => {
		if (event.code === 'Tab') section.classList.add('using-keyboard');
		if (disposed || event.ctrlKey || event.metaKey || event.altKey || !gameKeys.has(event.code)) return;
		event.stopImmediatePropagation();
		const direction = keyDirection(event.code);
		if (!direction || /INPUT|TEXTAREA|SELECT/.test(event.target.tagName)) return;
		event.preventDefault(); if (!started) beginPlay(); held.add(direction);
		if (worker) { syncWorkerControl(); if (isStill()) sendWorker({type: 'nudge', dx: direction === 'left' ? -24 : 24}); return; }
		if (isStill()) { aimMoon(sky, sky.target + (direction === 'left' ? -24 : 24)); sky.moon = sky.target; draw(); }
	}, true);
	listen(window, 'keyup', event => {
		if (disposed || event.ctrlKey || event.metaKey || event.altKey || !gameKeys.has(event.code)) return;
		event.stopImmediatePropagation();
		const direction = keyDirection(event.code); if (direction) { held.delete(direction); if (worker) syncWorkerControl(); }
	}, true);
	listen(window, 'blur', () => { held.clear(); touchActive = false; pendingPointerX = null; if (worker) syncWorkerControl(); });
	listen(section, 'click', event => event.stopPropagation());
	listen(section, 'pointerdown', event => event.stopPropagation());
	listen(collectButton, 'click', () => { dismissGuidance(); if (worker) sendWorker({type: 'collect'}); else { sky.events.length = 0; collectLoadingLight(sky); playChime(); } motionPreferenceChanged(); });
	listen(soundButton, 'click', async () => {
		if (disposed || enteredAt || soundBusy) return;
		if (muted) {
			try {
				soundBusy = true;
				const enabled = await soundtrack.enable();
				if (disposed || enteredAt) return;
				if (!enabled) { soundButton.querySelector('span').textContent = '轻点再试音乐'; return; }
			} catch { soundButton.querySelector('span').textContent = '轻点再试音乐'; return; }
			finally { soundBusy = false; }
		} else soundtrack.disable();
		muted = !muted;
		soundButton.setAttribute('aria-pressed', String(!muted));
		soundButton.setAttribute('aria-label', muted ? '开启背景音乐与音效' : '关闭背景音乐与音效');
		soundButton.innerHTML = `${svg(muted ? 'mute' : 'sound')}<span>${muted ? '音乐已关' : '音乐已开'}</span>`;
		if (!muted) playChime('welcome');
	});
	listen(enterButton, 'click', () => {
		if (!readyAllowed || disposed || enteredAt) return;
		enteredAt = performance.now(); enterButton.disabled = true; soundtrack.leave(); resolveReady?.();
	});
	listen(document, 'visibilitychange', () => {
		held.clear(); touchActive = false; pendingPointerX = null; dirty = false;
		soundtrack.visibilityChanged();
		resumeAnimation();
	});
	function motionPreferenceChanged() {
		held.clear();
		const still = isStill();
		controls.textContent = !guidanceDismissed ? '接住太阳，就能为海岸点亮一盏灯' : still ? '想继续接太阳，点右上角「开始玩」' : matchMedia('(pointer: coarse)').matches ? '拖动月亮，接住小太阳' : '鼠标左右移动 / A D · 接住小太阳';
		motionButton.innerHTML = `${svg(still ? 'play' : 'moon')}<span>${still ? '开始玩' : '歇一会儿'}</span>`;
		motionButton.setAttribute('aria-pressed', String(!still));
		motionButton.setAttribute('aria-label', still ? '让小太阳跳起来，开启接太阳小游戏' : '安静点灯，暂停小游戏动画');
		motionButton.hidden = !guidanceDismissed;
		section.classList.toggle('is-still', still); flushPointer(); draw(); dirty = false; resumeAnimation();
	}
	function dismissGuidance() {
		guidanceDismissed = true; tutorial.hidden = true; section.classList.remove('is-learning');
	}
	function beginPlay(focusCanvas = true) {
		started = true; motionOverride = reducedMotion.matches ? false : null; dismissGuidance(); motionPreferenceChanged();
		if (focusCanvas) canvas.focus({preventScroll: true});
	}
	listen(playButton, 'click', () => beginPlay());
	listen(motionButton, 'click', () => { if (!started) beginPlay(); else { motionOverride = !isStill(); motionPreferenceChanged(); } });
	listen(reducedMotion, 'change', motionPreferenceChanged);
	startRenderer();
	motionPreferenceChanged();
	const api = {
		focus() {
			if (disposed) return;
			const active = document.activeElement;
			if (section.contains(active) || (root.contains(active) && active?.matches('button,a,input,select,textarea'))) return;
			canvas.focus({preventScroll: true});
		},
		ready() {
			if (disposed) return Promise.resolve();
			if (!readyPromise) readyPromise = new Promise(resolve => { resolveReady = resolve; });
			readyAllowed = true; readyAt ||= performance.now();
			enterButton.hidden = false; enterButton.disabled = false; waitLabel.hidden = true;
			readyNote.textContent = '小岛已准备好';
			section.classList.add('is-ready');
			requestPaint();
			if (!readyNotifications) { readyNotifications += 1; playChime('ready'); }
			return readyPromise;
		},
		error() {
			readyAllowed = false; enterButton.hidden = true; enterButton.disabled = true;
			waitLabel.hidden = false; waitLabel.textContent = '小岛还需要一点时间，请看下方的加载提示。';
			readyNote.textContent = '';
			section.classList.remove('is-ready');
			requestPaint();
		},
		dispose() {
			if (disposed) return;
			disposed = true; disposeCount += 1; cancelAnimationFrame(raf); raf = 0; held.clear(); dirty = false; pendingPointerX = null;
			stopWorker();
			for (const stop of listenerStops) stop();
			soundtrack.dispose();
			section.remove(); root.classList.remove('has-loading-game');
			if (root.loadingMiniGame === api) delete root.loadingMiniGame;
		},
		diagnostics() {
			const sorted = [...paintSamples].sort((a, b) => a - b);
			return {mounted: true, disposed, disposeCount, ticks: workerMode.startsWith('worker') ? workerState?.ticks || 0 : ticks, lights: sky.lights, catches: sky.catches, returns: sky.returns, muted, soundtrack: soundtrack.diagnostics(), reducedMotion: reducedMotion.matches, motionOverride, started, guidanceDismissed, animationEnabled: !isStill(), mountedAt, readyAt, enteredAt, readyNotifications,
				renderer: {mode: workerMode, terminated: workerTerminated, fallbackReason: workerFallback, stateAt: workerState ? workerState.timeOrigin + workerState.at - performance.timeOrigin : null},
				simulation: {moon: sky.moon, target: sky.target, sun: {...sky.sun}},
				scheduling: workerMode.startsWith('worker') && workerState ? workerState.scheduling : {targetHz: 60, measurement: 'Visible animation RAF/step intervals and main-thread work; not display FPS or GPU time. Resume baselines are excluded.', rafIntervals: rafIntervals.read(), stepIntervals: stepIntervals.read(), stepWork: stepWork.read(), clampedSteps},
				paint: workerMode.startsWith('worker') && workerState ? workerState.paint : {measurement: 'Main-thread Canvas commands only; excludes asynchronous raster and GPU completion.', count: paintCount, meanMs: paintCount ? paintTotal / paintCount : 0, maximumMs: paintMaximum, retained: sorted.length, p95Ms: sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)] : 0}};
		},
	};
	root.loadingMiniGame = api;
	return api;
}
