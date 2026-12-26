export const FRAME_MS = 1000 / 60, FRAME_EPSILON = 0.0001, SAMPLE_LIMIT = 180;
export function timingSamples() {
	let count = 0, total = 0, maximum = 0, over50 = 0;
	const recent = [];
	return {
		add(ms) { if (!Number.isFinite(ms) || ms < 0) return; count += 1; total += ms; maximum = Math.max(maximum, ms); if (ms > 50) over50 += 1; recent.push(ms); if (recent.length > SAMPLE_LIMIT) recent.shift(); },
		read() { const sorted = [...recent].sort((a, b) => a - b); return {count, meanMs: count ? total / count : 0, maximumMs: maximum, over50Ms: over50, retained: sorted.length, p95Ms: sorted.length ? sorted[Math.ceil(sorted.length * .95) - 1] : 0}; },
	};
}

