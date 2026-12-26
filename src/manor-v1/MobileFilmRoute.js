// Keep this entry decision independent of the game, CSS and GPU availability.
export function isMobileFilmDevice(device = globalThis.navigator || {}) {
	return device.userAgentData?.mobile === true
		|| /Android|iPhone|iPad|iPod|Mobile/i.test(device.userAgent || '')
		|| (device.platform === 'MacIntel' && Number(device.maxTouchPoints) > 1);
}

export function shouldShowMobileFilm(href = globalThis.location?.href, device = globalThis.navigator || {}) {
	const view = new URL(href).searchParams.get('view');
	if (view === '3d') return false;
	return isMobileFilmDevice(device) || view === 'film';
}

export function mobileFilmDesktopUrl(href) {
	const url = new URL(href), invitations = url.searchParams.getAll('invite');
	url.search = '';
	url.hash = '';
	for (const invitation of invitations) url.searchParams.append('invite', invitation);
	return url.href;
}

// Video progress has its own key and schema. It never reads or writes the
// interactive island's invitation, completion or replay state.
export function filmProgressKey(film) {
	return `island:film:${film.id}:${film.version}`;
}

export function readFilmProgress(serialized, film) {
	try {
		const value = JSON.parse(serialized);
		if (value?.version !== film.version || value.id !== film.id) return null;
		if (!Number.isFinite(value.time) || !Number.isFinite(value.duration)) return null;
		if (value.duration <= 0 || value.duration > 86400 || value.time < 5 || value.time >= value.duration - 3) return null;
		if (Number.isFinite(film.duration) && Math.abs(value.duration - film.duration) > 2) return null;
		return {time: value.time, duration: value.duration};
	} catch { return null; }
}

export function formatFilmTime(time) {
	if (!Number.isFinite(time) || time < 0) return '';
	const total = Math.floor(time);
	return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
