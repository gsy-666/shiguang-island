import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { MobilePresentationFrames, canHoldMobileScene } from '../src/core/MobilePresentationFrames.js';

// Execute the shipped App.frame AND _frame bodies; only browser/GPU/world
// dependencies are counted fakes. The real CG controller owns its lifecycle.
// This checks scheduling and semantic boundaries, not device GPU performance.
const root = fileURLToPath(new URL('../', import.meta.url));
const files = ['src/core/MobilePresentationFrames.js', 'src/App.js',
  'src/manor-v1/CinematicGuide.js', 'test/mobile-presentation-frames.mjs'];
const hashes = () => Object.fromEntries(files.map(file => [file,
  createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex')]));
const testedSourceHashes = hashes();
const appSource = fs.readFileSync(path.join(root, 'src/App.js'), 'utf8');
const extract = (start, end) => {
  const a = appSource.indexOf(start), b = appSource.indexOf(end, a + start.length);
  assert(a >= 0 && b > a, 'App method boundary must be found');
  return appSource.slice(a, b).trim();
};
const frameSource = extract('\n\tframe( dt ) {', '\n\t_frame( dt ) {');
const fullFrameSource = extract('\n\t_frame( dt ) {', '\n\t// Internal render resolution');
assert.match(appSource, /import \{ MobilePresentationFrames \} from '\.\/core\/MobilePresentationFrames\.js'/);
const frame = new Function('MobilePresentationFrames', `return ({${frameSource}}).frame`)(MobilePresentationFrames);

let clock = 1000;
Object.defineProperty(performance, 'now', { configurable: true, value: () => clock });
class Element extends EventTarget {
  constructor() { super(); this.hidden = false; this.inert = false; this.isConnected = true;
    this.style = {}; this.attrs = {}; this.children = []; this.classList = { add() {}, remove() {} }; }
  setAttribute(k, v) { this.attrs[k] = v; } removeAttribute(k) { delete this.attrs[k]; }
  getAttribute(k) { return this.attrs[k] ?? null; } focus() { document.activeElement = this; }
  append(e) { this.children.push(e); } remove() { this.isConnected = false; }
  contains(e) { return Object.values(this.nodes || {}).includes(e); }
  querySelector(s) { return this.nodes?.[s]; }
  querySelectorAll() { return ['#cg-pause', '#cg-skip', '.cg-credit'].map(k => this.nodes?.[k]).filter(Boolean); }
}
class Video extends Element {
  constructor() { super(); this.currentTime = 0; this.readyState = 0; this.buffered = { length: 0 }; this.paused = true; }
  set src(v) { this.attrs.src = v; } play() { this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; } load() {}
}
const documentStub = new EventTarget();
documentStub.hidden = false;
documentStub.createElement = () => {
  const e = new Element(); e.nodes = { video: new Video() };
  for (const key of ['.cg-status', '.cg-hint', '.cg-credit', '#cg-title', '#cg-pause', '#cg-skip']) e.nodes[key] = new Element();
  return e;
};
globalThis.document = documentStub;
globalThis.window = new EventTarget();
globalThis.matchMedia = () => ({ matches: false });
const timers = new Map(); let timerId = 0;
globalThis.setTimeout = fn => { timers.set(++timerId, fn); return timerId; };
globalThis.clearTimeout = id => timers.delete(id);
const cinematicSource = fs.readFileSync(path.join(root, files[2]), 'utf8')
  .replace("import './cinematic.css';", '')
  .replace(/from '\.\/(CinematicTriggers|CinematicWait)\.js'/g,
    (_, name) => 'from ' + JSON.stringify(new URL('../src/manor-v1/' + name + '.js', import.meta.url).href))
  .replaceAll('import.meta.env.BASE_URL', "'/'");
const { CinematicGuide } = await import('data:text/javascript;base64,' + Buffer.from(cinematicSource).toString('base64'));

function fixture({ mobile = true, ready = true, owner = 'start', cg = false } = {}) {
  const counts = {}, trace = [];
  const count = name => { counts[name] = (counts[name] || 0) + 1; trace.push(name); };
  const update = name => ({ update() { count(name); } });
  const gpu = { frame: 0, encoder: null,
    beginFrame() { count('gpu.begin'); this.frame++; this.encoder ||= {}; },
    submit() { assert(this.encoder); count('gpu.submit'); this.encoder = null; } };
  const fields = new Proxy({}, { get(target, name) { return target[name] ||= { value: 0 }; } });
  const fullFrame = new Function('GPU', 'FrameUniforms', 'G', 'LENS_REACH', 'updateCameraVelocity',
    `return ({${fullFrameSource}})._frame`)(gpu, { fields }, fields, .1, () => count('camera.velocity'));
  const app = {
    villaMobilePerformance: mobile, engine: { onResize: [], domElement: new Element(), meshRenderer: {} },
    settings: { timeSpeed: 0, timeOfDay: 18.25, renderScale: 1, exposure: 1 }, gpu,
    frame, _frame: fullFrame, input: { pressed: new Set(), hit(k) { return this.pressed.has(k); },
      endFrame() { count('input.end'); this.pressed.clear(); } },
    freeCam: false, camera: { position: { x: 0, y: 3, z: 0 } }, scene: {},
    updateFPS() { count('fps.render'); }, updateSun() { count('sun'); },
    applyAtmosphereReadback() { count('atmosphere.read'); }, updateAudio() { count('audio'); },
    entryPreparation: update('prepare'), whaleLoader: update('whale.load'),
    performanceReport: { sample(t, active) { count(active ? 'sample.play' : 'sample.modal'); } },
    game: update('vendors'), ui: update('ui'), profiler: update('profiler'),
    query: { setCamera() { count('query.camera'); }, update() { count('query'); }, cpuValid: false },
    post: { _hasPrev: true, motionBlur: { _hasPrev: true }, taau: { _needsRestart: false },
      lens: update('lens'), beginFrame() { count('post.begin'); }, render() { count('post.render'); }, endFrame() { count('post.end'); } },
    shadows: { update() { count('shadows.update'); }, render() { count('shadows.render'); } },
    sceneRenderer: { render() { count('scene.render'); } },
    underwater: { updateCamera() { count('underwater.camera'); } },
    presentationViews: [{ render() { count('presentation.render'); } }],
    _fps: { lastAt: 800, acc: .4, n: 6, worst: .1 },
  };
  for (const name of ['boatCtl', 'boatSpray', 'wake', 'atmosphere', 'fft', 'seaDetail', 'marineSnow',
    'airMotes', 'shoreSim', 'underwaterLighting', 'breakers', 'spray', 'clouds', 'environment',
    'oceanLOD', 'terrain', 'rocks', 'debris', 'reef', 'village', 'vegetation', 'whale', 'boat', 'wildlife', 'localLights']) app[name] = update(name);
  app.boatCtl.queueQueries = () => count('boat.queries');
  const root = new Element(); root.children = [new Element()];
  const game = { ready, owner, app, root, actualSpeed: 0,
    music: { volume: .3, muted: false, paused: false, setGamePaused(v) { this.gamePaused = v; } },
    resetInput() { count('game.reset'); app.input.pressed.clear(); }, save() { count('save'); }, refreshHud() {}, toast() {},
    pause() { this.owner = 'pause'; this.music.setGamePaused(true); },
    night: { elapsed: 0, clock,
      update() { this.elapsed += (clock - this.clock) / 1000; this.clock = clock; count('night.update'); },
      resetClock() { this.clock = clock; count('night.reset'); } },
    ritual: { resetClock() { count('ritual.reset'); } },
    journeyCamera: { abandon() {}, resetClock() { count('journey.reset'); } },
    walkbook: { resetClock() {}, handoff() {} },
    update(dt) { count('game.update'); this.onUpdate?.(dt); if (this.cinematic?.active) this.cinematic.update(dt); },
  };
  app.entryGame = game;
  // Production binding in BirthdayPrototype.init; count this boundary too.
  app.player = { position: {}, update(dt) { count('player.binding'); game.update(dt); } };
  if (cg) game.cinematic = new CinematicGuide(game);
  function tick(dt = 1 / 60) { clock += dt * 1000; app.frame(dt); }
  function snapshot() { return { ...counts }; }
  function delta(before, name) { return (counts[name] || 0) - (before[name] || 0); }
  return { app, game, counts, trace, tick, snapshot, delta, fields, gpu };
}

const checks = [];
const check = (name, fn) => { fn(); checks.push(name); console.log('PASS ' + name); };
let failure;
try {
  check('strict eligibility and active-CG phase priority', () => {
    const f = fixture();
    for (const ready of [undefined, null, false, 1]) { f.game.ready = ready; assert.equal(canHoldMobileScene(f.app), false); }
    f.game.ready = true;
    for (const owner of ['start', 'pause']) { f.game.owner = owner; assert(canHoldMobileScene(f.app)); }
    for (const owner of ['play', 'cake', 'ceremony', 'wish', 'time', 'sunrise', 'together', 'constellation', 'seat', 'transfer', 'photo-compose', 'photo-capture', 'card', 'letter', 'region']) {
      f.game.owner = owner; assert.equal(canHoldMobileScene(f.app), false, owner);
    }
    f.game.owner = 'pause'; f.game.cinematic = { active: true, phase: 'out' };
    assert.equal(canHoldMobileScene(f.app), false);
    f.game.cinematic.phase = 'film'; assert(canHoldMobileScene(f.app));
  });
  check('prewarm always renders; welcome then holds without changing quality', () => {
    const f = fixture({ ready: false }); const quality = structuredClone(f.app.settings);
    f.tick(); f.tick(); assert.equal(f.counts['scene.render'], 2);
    f.game.ready = true; const before = f.snapshot(), worldTime = f.fields.time.value;
    for (let i = 0; i < 60; i++) f.tick();
    for (const name of ['scene.render', 'gpu.begin', 'fft', 'boatCtl', 'vegetation', 'presentation.render', 'fps.render']) assert.equal(f.delta(before, name), 0, name);
    for (const name of ['game.update', 'prepare', 'sample.modal', 'audio', 'ui', 'input.end']) assert.equal(f.delta(before, name), 60, name);
    assert.equal(f.fields.time.value, worldTime); assert.deepEqual(f.app.settings, quality);
    assert.equal(f.app.mobilePresentationFrames.renderedFrames, 2); assert.equal(f.app.mobilePresentationFrames.heldFrames, 60);
  });
  check('pause retains the image, same-size resize repaints exactly once, then resumes once', () => {
    const f = fixture({ owner: 'play' }); f.tick(); f.game.owner = 'pause'; f.tick();
    const before = f.snapshot(); assert.equal(f.app.engine.onResize.length, 1);
    f.app.engine.onResize.forEach(fn => fn(844, 390)); f.tick(); f.tick();
    assert.equal(f.delta(before, 'scene.render'), 1); assert.equal(f.delta(before, 'game.update'), 2);
    f.app.engine.onResize.forEach(fn => fn(844, 390)); f.tick();
    assert.equal(f.delta(before, 'scene.render'), 2, 'same dimensions still clear the canvas');
    f.tick(); f.game.owner = 'play'; const resume = f.snapshot(); f.tick();
    assert.equal(f.delta(resume, 'scene.render'), 1); assert.equal(f.delta(resume, 'game.update'), 1);
    assert.equal(f.app.post._hasPrev, false); assert.equal(f.app.post.motionBlur._hasPrev, false);
    assert.equal(f.app.post.taau._needsRestart, true); assert.equal(f.app._fps.lastAt, null);
  });
  check('queued background GPU commands submit once, empty held frames submit nothing', () => {
    const f = fixture(); f.tick(); const before = f.snapshot(); f.gpu.encoder = { upload: true }; f.tick();
    assert.equal(f.delta(before, 'gpu.submit'), 1); assert.equal(f.delta(before, 'gpu.begin'), 0);
    assert.equal(f.gpu.encoder, null); f.tick(); assert.equal(f.delta(before, 'gpu.submit'), 1);
  });
  check('state change inside held update never double-updates or leaks pressed input', () => {
    const f = fixture(); f.tick(); const before = f.snapshot();
    f.app.input.pressed.add('KeyE'); f.game.onUpdate = () => { f.game.owner = 'play'; };
    f.tick(); assert.equal(f.delta(before, 'game.update'), 1); assert.equal(f.delta(before, 'scene.render'), 0);
    assert.equal(f.app.input.pressed.size, 0); f.game.onUpdate = null; f.tick();
    assert.equal(f.delta(before, 'game.update'), 2); assert.equal(f.delta(before, 'scene.render'), 1);
    assert.equal(f.delta(before, 'input.end'), 2);
  });
  check('real CG welcome → film → out → play keeps video clock and draws the revealed world', () => {
    const f = fixture({ cg: true }); f.tick(); f.tick(); f.game.owner = 'play';
    assert(f.game.cinematic.play('invitation', { after: 'invitation' })); const before = f.snapshot();
    for (let i = 0; i < 20; i++) f.tick();
    assert.equal(f.delta(before, 'scene.render'), 0); assert.equal(f.delta(before, 'game.update'), 20);
    assert.equal(f.delta(before, 'night.reset'), 20);
    f.game.cinematic.video.onended(); assert.equal(f.game.cinematic.phase, 'out');
    f.tick(.1); assert.equal(f.delta(before, 'scene.render'), 1); assert(Number(f.game.cinematic.overlay.style.opacity) < 1);
    for (let i = 0; i < 6; i++) f.tick(.1);
    assert.equal(f.game.owner, 'play'); assert.equal(f.game.cinematic.active, false);
    assert.equal(f.game.cinematic.afterReturn, 'invitation'); assert.equal(f.delta(before, 'scene.render'), 7);
    assert.equal(f.delta(before, 'game.update'), 27); f.game.cinematic.dispose();
  });
  check('real night CG progresses its clock while film holds; manual pause excludes elapsed time', () => {
    const f = fixture({ owner: 'play', cg: true }); f.tick(); assert(f.game.cinematic.play('night'));
    const before = f.snapshot(); f.tick(.1); f.tick(.1); const elapsed = f.game.night.elapsed;
    assert(elapsed >= .2); assert.equal(f.delta(before, 'scene.render'), 0);
    f.game.cinematic.pause(); f.tick(10); assert.equal(f.game.night.elapsed, elapsed);
    f.game.cinematic.resume(); f.tick(.1); assert(Math.abs(f.game.night.elapsed - elapsed - .1) < 1e-8);
    f.game.cinematic.finish('skip'); f.tick(); assert.equal(f.delta(before, 'scene.render'), 1);
    assert.equal(f.game.owner, 'play'); f.game.cinematic.dispose();
  });
  check('real CG errors and replay return-to-pause remain usable without continuous 3D rendering', () => {
    const f = fixture({ owner: 'play', cg: true }); f.tick(); f.game.cinematic.play('arrival'); f.tick();
    f.game.cinematic.video.error = { code: 4 }; f.game.cinematic.video.onerror();
    assert.equal(f.game.owner, 'play'); let before = f.snapshot(); f.tick(); assert.equal(f.delta(before, 'scene.render'), 1);
    f.game.cinematic.play('arrival', { replay: true, returnToPause: true }); f.tick();
    f.game.cinematic.video.onended(); assert.equal(f.game.owner, 'pause'); before = f.snapshot(); f.tick();
    assert.equal(f.delta(before, 'scene.render'), 0); assert.equal(f.delta(before, 'game.update'), 1);
    f.game.cinematic.dispose();
  });
  check('active out overrides owner pause and stays on the rendering path', () => {
    const f = fixture({ owner: 'pause' }); f.tick(); f.game.cinematic = { active: true, phase: 'out', update() {} };
    const before = f.snapshot(); f.tick(); f.tick(); assert.equal(f.delta(before, 'scene.render'), 2);
  });
  check('desktop and non-Manor App always retain the original full-frame path', () => {
    const f = fixture({ mobile: false }); const quality = structuredClone(f.app.settings);
    for (const owner of ['start', 'pause', 'play']) { f.game.owner = owner; f.tick(); }
    delete f.app.entryGame; f.tick(); assert.equal(f.counts['scene.render'], 4);
    assert.equal(f.counts['gpu.begin'], 4); assert.equal(f.counts['game.update'], 4);
    assert.equal(f.app.mobilePresentationFrames.heldFrames, 0); assert.deepEqual(f.app.settings, quality);
  });
  check('fixture has no lingering media watchdog and executed source is unchanged', () => {
    assert.equal(timers.size, 0); assert.deepEqual(hashes(), testedSourceHashes);
  });
} catch (error) { failure = error; }

const report = { state: failure ? 'FAIL_MOBILE_PRESENTATION_FRAMES' : 'PASS_MOBILE_PRESENTATION_FRAMES',
  at: new Date().toISOString(), checks, testedSourceHashes, sourceHashesAfter: hashes(),
  execution: { node: process.execPath, command: 'node test/mobile-presentation-frames.mjs',
    scope: 'Actual App.frame/_frame and CinematicGuide; counted world/GPU and deterministic browser/media fixtures.',
    limitation: 'No real WebGPU presentation, decoding, touch dispatch or device FPS measurement.' },
  ...(failure ? { error: { message: failure.message, stack: failure.stack } } : {}) };
const evidence = path.join(root, 'evidence/mobile-presentation-20261024');
fs.mkdirSync(evidence, { recursive: true });
fs.writeFileSync(path.join(evidence, 'mobile-presentation-frames-check.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ state: report.state, checks: checks.length, report: 'evidence/mobile-presentation-20261024/mobile-presentation-frames-check.json' }));
if (failure) { console.error(failure.stack); process.exitCode = 1; }
