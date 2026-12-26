import assert from 'node:assert/strict';
import {shouldShowMobileFilm, mobileFilmDesktopUrl, readFilmProgress, filmProgressKey} from '../src/manor-v1/MobileFilmRoute.js';

const url = 'https://example.com/?invite=xxx-2026';
for (const device of [
	{userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 MicroMessenger/8.0.64'},
	{userAgent: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Mobile Safari/537.36 MicroMessenger/8.0.63', gpu: {}},
	{userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15', platform: 'MacIntel', maxTouchPoints: 5},
	{userAgent: '', userAgentData: {mobile: true}},
]) {
	assert.equal(shouldShowMobileFilm(url, device), true);
	assert.equal(shouldShowMobileFilm(url + '&landscape-content=1', device), true);
}
for (const device of [
	{userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/141.0', maxTouchPoints: 10},
	{userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15', platform: 'MacIntel', maxTouchPoints: 0},
	{userAgent: 'Mozilla/5.0 (Windows NT 10.0) MicroMessenger/4.1', userAgentData: {mobile: false}},
	{},
]) {
	assert.equal(shouldShowMobileFilm(url, device), false);
	assert.equal(shouldShowMobileFilm(url + '&view=film', device), true);
}
assert.equal(mobileFilmDesktopUrl('https://example.com/manor.html?view=film&invite=xxx-2026&diagnostics&invite=a%20b&landscape-content=1#t=30'), 'https://example.com/manor.html?invite=xxx-2026&invite=a+b');

const film = {id: 'island-journey', version: '20261105', duration: 700};
const progress = (time, duration = 700, extra = {}) => JSON.stringify({...film, time, duration, ...extra});
assert.deepEqual(readFilmProgress(progress(120), film), {time: 120, duration: 700});
for (const item of [null, '', '{}', 'broken', progress(-1), progress(0), progress(699), progress(100, 60), progress(100, 700, {version:'old'}), progress(100, 700, {id:'other'}), progress('100'), progress(50, 999999), progress(null)]) assert.equal(readFilmProgress(item, film), null);
assert.notEqual(filmProgressKey(film), filmProgressKey({...film, version: 'later'}));
assert.match(filmProgressKey(film), /^island:film:/);
console.log('PASS: mobile / desktop routing, explicit preview, invite preservation, bounded versioned film-only progress');
