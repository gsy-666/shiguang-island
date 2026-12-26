import assert from 'node:assert/strict';
import {aimMoon, collectLoadingLight, createLoadingSky, PLAYFIELD, stepLoadingSky} from '../src/manor-v1/LoadingMiniGameModel.js';

const catchSky = createLoadingSky();
catchSky.sun = {x: catchSky.moon, y: PLAYFIELD.moonY - PLAYFIELD.sunRadius - 1, vx: 0, vy: 120};
assert.ok(stepLoadingSky(catchSky, 1 / 30).includes('catch'));
assert.equal(catchSky.catches, 1);
assert.equal(catchSky.lights, 1);
assert.ok(catchSky.sun.vy < 0, 'A caught sun bounces upward.');

const missSky = createLoadingSky();
missSky.sun = {x: 50, y: PLAYFIELD.height + 14, vx: 0, vy: 120};
assert.ok(stepLoadingSky(missSky, 1 / 30).includes('return'));
assert.equal(missSky.returns, 1);
for (let i = 0; i < 32; i++) stepLoadingSky(missSky, 1 / 30);
assert.equal(missSky.cloud, 0);
assert.ok(missSky.sun.vy < 0, 'Cloud gently returns a missed sun without a game-over state.');
assert.equal(missSky.lights, 0);

const starSky = createLoadingSky();
starSky.sun = {x: starSky.stars[0].x, y: starSky.stars[0].y, vx: 0, vy: 0};
stepLoadingSky(starSky, 1 / 30);
assert.equal(starSky.lights, 1);
stepLoadingSky(starSky, 1 / 30);
assert.equal(starSky.lights, 1, 'Each star can only be collected once.');

const longFrameSky = createLoadingSky();
const initialY = longFrameSky.sun.y;
stepLoadingSky(longFrameSky, 30);
assert.ok(longFrameSky.sun.y - initialY < 3, 'Compilation delays cannot advance a full missed round.');
assert.equal(longFrameSky.returns, 0);
aimMoon(longFrameSky, -1e9);
assert.equal(longFrameSky.target, 60);
aimMoon(longFrameSky, Infinity);
assert.equal(longFrameSky.target, 320);
for (let i = 0; i < 50; i++) collectLoadingLight(longFrameSky);
assert.equal(longFrameSky.lights, 8, 'Accessible manual light collection has no quota or loading gate.');

for (let i = 0; i < 10_000; i++) {
	stepLoadingSky(longFrameSky, 1 / 30, i % 200 < 100 ? -1 : 1);
	assert.ok(Number.isFinite(longFrameSky.sun.x) && Number.isFinite(longFrameSky.sun.y));
	assert.ok(longFrameSky.trail.length <= 10, 'Trail memory stays bounded.');
}
console.log('loading-mini-game: catch, star, forgiving return, stalled frame, accessible collection and bounded simulation passed');
