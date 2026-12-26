// All renditions share the same edited timeline and film progress key.
export function filmSources(film) {
	const used = new Set();
	const sources = Array.isArray(film.sources) ? film.sources.filter(source => {
		if (!source || typeof source.id !== 'string' || !source.id || typeof source.src !== 'string' || !source.src.trim() || used.has(source.id)) return false;
		used.add(source.id); return true;
	}).map(source => ({id:source.id, src:source.src, label:typeof source.label === 'string' ? source.label : source.id})) : [];
	return sources.length ? sources : (typeof film?.src === 'string' && film.src.trim() ? [{id:'hd', src:film.src, label:'高清 · 1080p'}] : []);
}

export function chooseFilmSource(sources, savedId) {
	return sources.find(source => source.id === savedId) || sources.find(source => source.id === 'hd') || sources[0];
}

export function clampFilmTime(time, duration) {
	const requested = Number.isFinite(time) ? Math.max(0, time) : 0;
	return Number.isFinite(duration) && duration > 0 ? Math.min(requested, Math.max(0, duration - .1)) : requested;
}

export function filmSwitchState(video, {pendingTime = null, attempted = false, hidden = false} = {}) {
	return {
		time: clampFilmTime(pendingTime ?? video.currentTime, video.duration),
		play: attempted && !hidden && !video.paused && !video.ended && !video.error,
	};
}
