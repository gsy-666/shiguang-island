import assert from 'node:assert/strict';
import {filmSources, chooseFilmSource, clampFilmTime, filmSwitchState} from '../src/manor-v1/FilmPlaybackSources.js';

const sources = filmSources({src:'/old.mp4', sources:[
	{id:'hd',src:'/hd.mp4',label:'高清 · 1080p'},
	{id:'smooth',src:'/smooth.mp4',label:'流畅 · 720p'},
	{id:'original',src:'/old.mp4',label:'原版 · 1080p'},
]});
assert.equal(chooseFilmSource(sources).id, 'hd');
assert.equal(chooseFilmSource(sources, 'smooth').id, 'smooth');
assert.equal(chooseFilmSource(sources, 'removed').id, 'hd');
assert.deepEqual(filmSources({src:'/legacy.mp4'}), [{id:'hd',src:'/legacy.mp4',label:'高清 · 1080p'}]);
assert.equal(filmSources({src:'/fallback.mp4',sources:[null,{id:'empty',src:''}]}).length, 1);
assert.equal(filmSources({sources:[{id:'hd',src:'/a.mp4'},{id:'hd',src:'/b.mp4'}]}).length, 1);

const playing = {currentTime:123.456, duration:490.346, paused:false, ended:false, error:null};
assert.deepEqual(filmSwitchState(playing,{attempted:true}), {time:123.456,play:true});
assert.deepEqual(filmSwitchState({...playing,paused:true},{attempted:true}), {time:123.456,play:false});
assert.deepEqual(filmSwitchState(playing,{attempted:true,hidden:true}), {time:123.456,play:false});
assert.equal(filmSwitchState(playing,{attempted:false}).play, false);
assert.equal(filmSwitchState({...playing,ended:true},{attempted:true}).play, false);
assert.equal(filmSwitchState({...playing,error:{}},{attempted:true}).play, false);
// A second switch while metadata is still loading must keep the requested
// timeline, never read the reset media element's currentTime=0.
assert.deepEqual(filmSwitchState({...playing,currentTime:0,duration:NaN},{attempted:true,pendingTime:234.567}), {time:234.567,play:true});
assert.equal(clampFilmTime(-3,490), 0);
assert.equal(clampFilmTime(500,490), 489.9);
assert.equal(clampFilmTime(125,NaN), 125);
console.log('PASS film sources, quality selection, exact timeline, paused/background state, rapid-switch pending time');
