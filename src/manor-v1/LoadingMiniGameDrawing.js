import {PLAYFIELD} from './LoadingMiniGameModel.js';

	// Fixed ink marks keep the illustration quiet; no per-frame noise or textures.
	const skyInk = [[54, 48, 0.7], [91, 176, 0.8], [143, 38, 1.1], [176, 148, 0.55], [227, 23, 0.65], [245, 116, 0.9], [285, 175, 0.65], [357, 28, 0.85], [376, 141, 0.6], [406, 186, 0.75], [477, 33, 0.65], [492, 151, 0.8], [554, 71, 0.65], [584, 179, 0.95]];
	const lanterns = [[66, 301, 27], [139, 294, 19], [217, 306, 30], [293, 297, 22], [374, 302, 27], [450, 291, 20], [524, 302, 30], [582, 295, 23]];
	function drawStar(ctx, x, y, radius, fill) {
		ctx.beginPath(); ctx.moveTo(x - radius * 0.12, y - radius);
		ctx.quadraticCurveTo(x + radius * 0.07, y - radius * 0.12, x + radius * 0.78, y - radius * 0.02);
		ctx.quadraticCurveTo(x + radius * 0.12, y + radius * 0.12, x + radius * 0.06, y + radius * 0.92);
		ctx.quadraticCurveTo(x - radius * 0.12, y + radius * 0.1, x - radius * 0.8, y + radius * 0.07);
		ctx.quadraticCurveTo(x - radius * 0.16, y - radius * 0.1, x - radius * 0.12, y - radius); ctx.closePath();
		ctx.fillStyle = fill; ctx.fill();
	}
export function drawLoadingSky(ctx, sky, still) {
		ctx.setTransform(2, 0, 0, 2, 0, 0);
		ctx.clearRect(0, 0, 640, 320);
		ctx.lineWidth = 0.7; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
		// A fine celestial arch frames the playable sky without covering the sea.
		ctx.strokeStyle = 'rgba(226, 202, 151, 0.27)';
		ctx.beginPath(); ctx.ellipse(320, 270, 278, 241, 0, Math.PI + 0.09, Math.PI * 2 - 0.09); ctx.stroke();
		ctx.strokeStyle = 'rgba(186, 211, 240, 0.13)';
		ctx.beginPath(); ctx.ellipse(320, 270, 271, 234, 0, Math.PI + 0.18, Math.PI * 2 - 0.18); ctx.stroke();
		ctx.strokeStyle = 'rgba(226, 202, 151, 0.4)';
		for (let i = 0; i <= 24; i++) {
			const a = Math.PI + 0.2 + i * (Math.PI - 0.4) / 24, length = i % 4 ? 2 : 5;
			ctx.beginPath(); ctx.moveTo(320 + Math.cos(a) * 278, 270 + Math.sin(a) * 241);
			ctx.lineTo(320 + Math.cos(a) * (278 + length), 270 + Math.sin(a) * (241 + length)); ctx.stroke();
		}
		drawStar(ctx, 320, 21, 5, '#ecd4a2');
		ctx.beginPath(); ctx.moveTo(304, 21); ctx.lineTo(310, 21); ctx.moveTo(330, 21); ctx.lineTo(336, 21); ctx.stroke();
		for (const [x, y, radius] of skyInk) {
			ctx.fillStyle = radius > 0.8 ? 'rgba(234, 222, 189, 0.5)' : 'rgba(206, 219, 223, 0.32)';
			ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
		}
		// A broken shoreline and a few engraved water marks, rather than an orbit.
		ctx.strokeStyle = 'rgba(178, 201, 211, 0.34)';
		ctx.beginPath(); ctx.moveTo(20, 305); ctx.bezierCurveTo(51, 300, 65, 303, 92, 297);
		ctx.bezierCurveTo(127, 287, 151, 298, 182, 300); ctx.moveTo(190, 301);
		ctx.bezierCurveTo(229, 312, 262, 294, 300, 297); ctx.bezierCurveTo(337, 296, 348, 306, 393, 300);
		ctx.moveTo(405, 298); ctx.bezierCurveTo(443, 287, 472, 294, 499, 298);
		ctx.bezierCurveTo(544, 308, 574, 288, 621, 296); ctx.stroke();
		ctx.strokeStyle = 'rgba(180, 203, 213, 0.18)';
		ctx.beginPath(); ctx.moveTo(73, 312); ctx.quadraticCurveTo(94, 308, 111, 310);
		ctx.moveTo(164, 312); ctx.quadraticCurveTo(182, 315, 199, 313);
		ctx.moveTo(336, 311); ctx.quadraticCurveTo(361, 315, 380, 310);
		ctx.moveTo(472, 308); ctx.quadraticCurveTo(495, 313, 511, 310);
		ctx.moveTo(552, 313); ctx.quadraticCurveTo(570, 307, 592, 309); ctx.stroke();
		for (let i = 0; i < lanterns.length; i++) {
			const [x, ground, height] = lanterns[i], y = ground - height, lit = i < sky.lights;
			if (lit) {
				ctx.fillStyle = 'rgba(236, 183, 102, 0.07)'; ctx.beginPath(); ctx.arc(x, y + 4, 13, 0, Math.PI * 2); ctx.fill();
				ctx.fillStyle = 'rgba(255, 214, 143, 0.12)'; ctx.beginPath(); ctx.arc(x, y + 4, 7, 0, Math.PI * 2); ctx.fill();
			}
			ctx.strokeStyle = lit ? 'rgba(223, 194, 141, 0.78)' : 'rgba(179, 200, 211, 0.42)';
			ctx.beginPath(); ctx.moveTo(x - 2, ground); ctx.lineTo(x + 1, y + 11);
			ctx.moveTo(x - 4, y); ctx.quadraticCurveTo(x, y - 4, x + 4, y);
			ctx.moveTo(x - 4.5, y + 1); ctx.lineTo(x + 4.5, y + 1);
			ctx.moveTo(x - 3.5, y + 2); ctx.lineTo(x - 2.5, y + 10); ctx.lineTo(x + 2.5, y + 10); ctx.lineTo(x + 3.5, y + 2);
			ctx.moveTo(x - 4, ground); ctx.lineTo(x + 3, ground + 0.5); ctx.stroke();
			ctx.fillStyle = lit ? '#f8d799' : 'rgba(210, 222, 223, 0.12)'; ctx.fillRect(x - 1, y + 3, 2, 5);
		}
		for (let i = 0; i < sky.stars.length; i++) {
			const star = sky.stars[i]; drawStar(ctx, star.x, star.y, star.taken ? 2.5 : [5.5, 4.5, 6, 4, 5][i], star.taken ? 'rgba(240, 220, 164, 0.2)' : '#f1d48f');
		}
		for (let i = 0; i < sky.trail.length; i++) {
			const point = sky.trail[i]; ctx.fillStyle = `rgba(249, 205, 108, ${i / 100})`;
			ctx.beginPath(); ctx.arc(point.x, point.y, 1 + i * 0.5, 0, Math.PI * 2); ctx.fill();
		}
		if (sky.cloud > 0) {
			const {x, y} = sky.sun;
			ctx.fillStyle = 'rgba(191, 211, 223, 0.22)'; ctx.strokeStyle = 'rgba(214, 229, 234, 0.32)';
			ctx.beginPath(); ctx.moveTo(x - 34, y + 22); ctx.bezierCurveTo(x - 35, y + 9, x - 21, y + 5, x - 13, y + 11);
			ctx.bezierCurveTo(x - 10, y - 5, x + 15, y - 5, x + 18, y + 11); ctx.bezierCurveTo(x + 29, y + 6, x + 39, y + 15, x + 32, y + 24);
			ctx.quadraticCurveTo(x + 1, y + 31, x - 34, y + 22); ctx.fill(); ctx.stroke();
		}
		const sun = sky.sun;
		ctx.save(); ctx.translate(sun.x, sun.y);
		const halo = ctx.createRadialGradient(0, 0, 10, 0, 0, 36);
		halo.addColorStop(0, 'rgba(255, 216, 131, .2)'); halo.addColorStop(1, 'rgba(255, 216, 131, 0)');
		ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(0, 0, 36, 0, Math.PI * 2); ctx.fill();
		ctx.strokeStyle = 'rgba(242, 215, 162, 0.82)'; ctx.lineWidth = 0.65;
		ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.stroke();
		for (let i = 0; i < 16; i++) {
			const a = i * Math.PI / 8 + (still ? 0 : sky.time * 0.09), outer = i % 2 ? 22 : 29;
			ctx.beginPath(); ctx.moveTo(Math.cos(a) * 17, Math.sin(a) * 17);
			ctx.lineTo(Math.cos(a - .035) * (outer - 3), Math.sin(a - .035) * (outer - 3));
			ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
			ctx.lineTo(Math.cos(a + .035) * (outer - 3), Math.sin(a + .035) * (outer - 3)); ctx.closePath(); ctx.stroke();
		}
		const gold = ctx.createRadialGradient(-4, -5, 1, 0, 0, PLAYFIELD.sunRadius + 1);
		gold.addColorStop(0, '#fffbe0'); gold.addColorStop(.5, '#ffe6a2'); gold.addColorStop(1, '#c99a4b');
		ctx.fillStyle = gold; ctx.beginPath(); ctx.arc(0, 0, PLAYFIELD.sunRadius, 0, Math.PI * 2); ctx.fill();
		ctx.strokeStyle = '#fff0c0'; ctx.stroke();
		ctx.strokeStyle = 'rgba(255, 245, 212, .75)'; ctx.beginPath(); ctx.arc(-.6, -.4, 8.5, Math.PI * .95, Math.PI * 1.72); ctx.stroke();
		ctx.restore();
		ctx.save(); ctx.translate(sky.moon, PLAYFIELD.moonY);
		if (sky.glow > 0) {
			ctx.strokeStyle = `rgba(255, 222, 154, ${sky.glow * 0.55})`; ctx.lineWidth = 1;
			ctx.beginPath(); ctx.ellipse(0, 9, 64 + (1 - sky.glow) * 20, 22 + (1 - sky.glow) * 12, 0, 0, Math.PI * 2); ctx.stroke();
		}
		ctx.lineWidth = 0.8;
		ctx.beginPath(); ctx.moveTo(-51, -7); ctx.bezierCurveTo(-39, 37, 39, 37, 51, -7); ctx.bezierCurveTo(29, 12, -29, 12, -51, -7); ctx.closePath();
		const silver = ctx.createLinearGradient(0, -7, 0, 29);
		silver.addColorStop(0, '#fff9df'); silver.addColorStop(.35, '#eef6ff'); silver.addColorStop(.7, '#b9d8f6'); silver.addColorStop(1, '#678db9');
		ctx.fillStyle = silver; ctx.fill(); ctx.strokeStyle = '#fff1cd'; ctx.stroke();
		ctx.beginPath(); ctx.moveTo(-49, -5); ctx.bezierCurveTo(-31, 24, 30, 25, 49, -5); ctx.bezierCurveTo(28, 12, -28, 12, -49, -5); ctx.closePath();
		ctx.fillStyle = 'rgba(248, 251, 255, .65)'; ctx.fill();
		ctx.strokeStyle = 'rgba(66, 108, 135, 0.34)'; ctx.lineWidth = 0.65;
		ctx.beginPath(); ctx.moveTo(-37, 10); ctx.bezierCurveTo(-20, 29, 21, 28, 37, 11);
		ctx.moveTo(-27, 16); ctx.lineTo(-24, 20); ctx.moveTo(-18, 20); ctx.lineTo(-15, 23);
		ctx.moveTo(-7, 23); ctx.lineTo(-5, 25); ctx.moveTo(6, 23); ctx.lineTo(8, 25); ctx.moveTo(20, 20); ctx.lineTo(22, 21); ctx.stroke();
		ctx.strokeStyle = 'rgba(255, 246, 217, 0.72)';
		ctx.beginPath(); ctx.moveTo(-44, 0); ctx.bezierCurveTo(-22, 14, 19, 15, 42, 1); ctx.stroke();
		ctx.strokeStyle = 'rgba(249, 225, 170, .9)';
		ctx.beginPath(); ctx.moveTo(-46, 3); ctx.bezierCurveTo(-28, 33, 28, 33, 46, 3); ctx.stroke();
		for (const x of [-24, -12, 0, 12, 24]) drawStar(ctx, x, 22 - x * x / 90, x === 0 ? 2.6 : 1.6, '#fff3ca');
		ctx.restore();
}
