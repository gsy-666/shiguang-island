import assert from 'node:assert/strict';
import { ConstellationSound } from '../src/manor-v1/ConstellationSound.js';

class Param {
 constructor() { this.calls = []; }
 setValueAtTime(value, time) { this.calls.push({ kind: 'set', value, time }); }
 linearRampToValueAtTime(value, time) { this.calls.push({ kind: 'linear', value, time }); }
 exponentialRampToValueAtTime(value, time) { this.calls.push({ kind: 'exponential', value, time }); }
}
class Node {
 constructor() { this.connections = []; this.disconnects = 0; }
 connect(node) { this.connections.push(node); }
 disconnect() { this.disconnects++; }
}
class Oscillator extends Node {
 constructor() { super(); this.frequency = new Param(); this.starts = []; this.stops = []; }
 start(time) { this.starts.push(time); }
 stop(time) { this.stops.push(time); }
 end() { this.onended?.(); }
}
function fixture() {
 const ctx = {
  currentTime: 10, state: 'running', destination: {}, oscillators: [], gains: [],
  createOscillator() { const node = new Oscillator(); this.oscillators.push(node); return node; },
  createGain() { const node = new Node(); node.gain = new Param(); this.gains.push(node); return node; },
 };
 const game = { app: { audio: { ctx, limiter: {} } }, music: { volume: .55 }, owner: 'constellation' };
 return { game, ctx, sound: new ConstellationSound(game) };
}
globalThis.document = { hidden: false };
const checks = [];

{
 const { sound, ctx, game } = fixture();
 assert(sound.play(1)); assert.equal(sound.voices.size, 2);
 assert.equal(ctx.oscillators[0].frequency.calls[0].value, 587.33);
 assert.equal(ctx.oscillators[0].type, 'sine');
 assert.equal(ctx.oscillators[0].starts[0], 10.006);
 assert(ctx.oscillators[0].stops[0] > 10.92);
 assert.equal(ctx.gains[0].gain.calls[1].value, .024 * .55);
 assert.equal(ctx.gains[1].gain.calls[1].value, .006 * .55);
 for (const gain of ctx.gains) assert.equal(gain.connections[0], game.app.audio.limiter);
 ctx.oscillators[0].end(); assert.equal(sound.voices.size, 1);
 assert.equal(ctx.oscillators[0].disconnects, 1); assert.equal(ctx.gains[0].disconnects, 1);
 ctx.oscillators[1].end(); assert.equal(sound.voices.size, 0);
 checks.push('A gentle two-part sine bell uses the running shared context, limiter and user volume; ended nodes disconnect');
}

{
 const { sound, ctx } = fixture();
 for (const count of [0, 7, -1, NaN, 1.5, '2', null, undefined]) assert.equal(sound.play(count), false);
 assert.equal(ctx.oscillators.length, 0);
 const pitches = [];
 for (let count = 1; count <= 6; count++) { assert(sound.play(count)); pitches.push(ctx.oscillators.at(-2).frequency.calls[0].value); sound.stop(); }
 assert.deepEqual(pitches, [587.33, 659.25, 739.99, 880, 987.77, 1174.66]);
 assert(sound.play(2, true)); assert.equal(sound.voices.size, 2); sound.stop();
 checks.push('Six valid clicks ascend a pentatonic octave; invalid counts stay silent and early completion flags cannot play the ending');
}

{
 for (const mutation of [
  ({ game }) => { game.app.audio.ctx = null; },
  ({ ctx }) => { ctx.state = 'suspended'; },
  ({ ctx }) => { ctx.state = 'closed'; },
  ({ game }) => { game.app.audio.muted = true; },
  ({ game }) => { game.music.muted = true; },
  ({ game }) => { game.music.paused = true; },
  ({ game }) => { game.music.gamePaused = true; },
  ({ game }) => { game.music.volume = 0; },
  ({ game }) => { game.music.volume = -1; },
  ({ game }) => { game.music.volume = NaN; },
  ({ game }) => { game.music.volume = Infinity; },
  ({ game }) => { game.owner = 'pause'; },
  ({ game }) => { game.owner = 'play'; },
  ({ game }) => { game.orientationSuspended = true; },
  () => { document.hidden = true; },
 ]) {
  const f = fixture(); mutation(f); assert.equal(f.sound.play(6, true), false); assert.equal(f.ctx.oscillators.length, 0); document.hidden = false;
 }
 checks.push('Mute, zero or invalid volume, paused music/game, wrong owner, hidden page, orientation and unavailable audio never emit sounds');
}

{
 const { sound, ctx } = fixture();
 for (let count = 1; count <= 6; count++) assert(sound.play(count, count === 6));
 assert.equal(sound.voices.size, 16); assert.equal(ctx.oscillators.length, 16);
 assert.equal(sound.play(1), false); assert.equal(ctx.oscillators.length, 16);
 const ending = ctx.oscillators.slice(-4);
 assert.deepEqual(ending.map(node => node.frequency.calls[0].value), [587.33, 739.99, 880, 1174.66]);
 assert(ending[0].starts[0] > ctx.oscillators[10].starts[0]);
 for (let i = 1; i < ending.length; i++) assert(ending[i].starts[0] > ending[i - 1].starts[0]);
 for (const gain of ctx.gains) assert(gain.gain.calls[1].value <= .024 * .55);
 assert.equal(sound.diagnostics().events.at(-1).completed, true);
 sound.stop(); assert.equal(sound.voices.size, 0);
 for (const node of ctx.oscillators) { assert.equal(node.stops.at(-1), undefined); assert.equal(node.onended, null); assert.equal(node.disconnects, 1); }
 for (const node of ctx.gains) assert.equal(node.disconnects, 1);
 sound.stop(); assert.equal(sound.voices.size, 0); assert(sound.play(1));
 checks.push('Six rapid taps retain all six bells plus the ending arpeggio within 16 voices; stop cancels every future note immediately and is replay-safe');
}

{
 const { sound, ctx, game } = fixture(); delete game.app.audio.limiter;
 game.music.volume = 100; assert(sound.play(1)); assert.equal(ctx.gains[0].connections[0], ctx.destination); assert.equal(ctx.gains[0].gain.calls[1].value, .024); sound.stop();
 game.music.volume = .001; assert(sound.play(1)); assert.equal(ctx.gains.at(-2).gain.calls[1].value, .024 * .001); assert.equal(ctx.gains.at(-2).gain.calls[2].value, .0001 * .001); sound.stop();
 for (let i = 0; i < 20; i++) { sound.play(1); sound.stop(); }
 assert.equal(sound.events.length, 12); assert.equal(sound.diagnostics().events.length, 8);
 checks.push('Destination fallback and clamped volume work, very quiet preferences scale the whole envelope, and diagnostic history stays bounded');
}

{
 for (const brokenStage of ['createOscillator', 'createGain', 'connect', 'start', 'stop']) {
  const { sound, ctx } = fixture();
  if (brokenStage === 'createOscillator' || brokenStage === 'createGain') ctx[brokenStage] = () => { throw new Error('unsupported audio'); };
  else {
   const make = ctx.createOscillator.bind(ctx);
   ctx.createOscillator = () => { const oscillator = make(); oscillator[brokenStage] = () => { throw new Error('unsupported audio'); }; return oscillator; };
  }
  assert.doesNotThrow(() => assert.equal(sound.play(1), false)); assert.equal(sound.voices.size, 0); assert.equal(sound.events.length, 0);
  for (const oscillator of ctx.oscillators) assert.equal(oscillator.disconnects, 1);
  for (const gain of ctx.gains) assert.equal(gain.disconnects, 1);
 }
 checks.push('Partial Web Audio failures clean up created nodes and never interrupt the star interaction');
}

console.log(JSON.stringify({ status: 'pass', checks: checks.length, names: checks }, null, 2));
