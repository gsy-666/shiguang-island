// A small, deterministic playfield; it never controls the island's loading state.
export const PLAYFIELD = Object.freeze({width: 640, height: 320, moonY: 264, moonHalf: 51, sunRadius: 11});
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const LIGHTS = [
	[104, 114], [198, 82], [320, 65], [442, 82], [536, 114],
];

export function createLoadingSky() {
	return {
		moon: 320, target: 320, sun: {x: 320, y: 112, vx: 82, vy: 30},
		lights: 0, catches: 0, returns: 0, cloud: 0, time: 0, glow: 0,
		stars: LIGHTS.map(([x, y]) => ({x, y, taken: false})),
		events: [], trail: [],
	};
}

export function aimMoon(state, x) {
	state.target = clamp(Number.isFinite(x) ? x : 320, 60, 580);
}

export function collectLoadingLight(state) {
	state.lights = Math.min(8, state.lights + 1);
	state.glow = 1;
	state.events.push('light');
}

export function stepLoadingSky(state, seconds, direction = 0) {
	// A blocked compilation frame must never turn into a lost sun or a large jump.
	const dt = clamp(Number.isFinite(seconds) ? seconds : 0, 0, 0.05);
	state.events.length = 0;
	state.time += dt;
	state.glow = Math.max(0, state.glow - dt * 1.8);
	if (direction) aimMoon(state, state.target + direction * dt * 450);
	state.moon += (state.target - state.moon) * Math.min(1, dt * 18);
	const sun = state.sun;
	if (state.cloud > 0) {
		state.cloud = Math.max(0, state.cloud - dt);
		sun.x += (state.moon - sun.x) * Math.min(1, dt * 4);
		sun.y = 281 - (0.95 - state.cloud) * 30;
		if (!state.cloud) {
			sun.y = 224;
			sun.vy = -215;
			sun.vx = state.returns % 2 ? -80 : 80;
			state.trail.length = 0;
		}
		return state.events;
	}
	const previousY = sun.y;
	sun.vy += 145 * dt;
	sun.x += sun.vx * dt;
	sun.y += sun.vy * dt;
	if (sun.x < 20 || sun.x > 620) {
		sun.x = clamp(sun.x, 20, 620);
		sun.vx *= -1;
	}
	if (sun.vy > 0 && previousY + PLAYFIELD.sunRadius <= PLAYFIELD.moonY &&
		sun.y + PLAYFIELD.sunRadius >= PLAYFIELD.moonY &&
		Math.abs(sun.x - state.moon) <= PLAYFIELD.moonHalf + PLAYFIELD.sunRadius) {
		sun.y = PLAYFIELD.moonY - PLAYFIELD.sunRadius;
		sun.vy = -237;
		const offset = (sun.x - state.moon) / PLAYFIELD.moonHalf;
		sun.vx = clamp(sun.vx * 0.35 + offset * 150, -170, 170);
		if (Math.abs(sun.vx) < 28) sun.vx = state.catches % 2 ? -48 : 48;
		state.catches += 1;
		collectLoadingLight(state);
		state.events.push('catch');
	}
	for (const star of state.stars) {
		if (!star.taken && Math.hypot(sun.x - star.x, sun.y - star.y) < 27) {
			star.taken = true;
			collectLoadingLight(state);
		}
	}
	if (sun.y > PLAYFIELD.height + 15) {
		state.cloud = 0.95;
		state.returns += 1;
		state.events.push('return');
		state.trail.length = 0;
	} else {
		state.trail.push({x: sun.x, y: sun.y});
		if (state.trail.length > 10) state.trail.shift();
	}
	return state.events;
}
