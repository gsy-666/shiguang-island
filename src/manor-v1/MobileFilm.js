import './mobile-film.css';
import film from './mobile-film-manifest.json';
import {mobileFilmDesktopUrl, filmProgressKey, readFilmProgress, formatFilmTime} from './MobileFilmRoute.js';
import {filmSources, chooseFilmSource, clampFilmTime, filmSwitchState} from './FilmPlaybackSources.js';

let mounted;
const icons = {
	play: '<path d="m9 5 11 7-11 7Z"/>',
	pause: '<path d="M8 5v14M16 5v14"/>',
	full: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
	replay: '<path d="M5 8a8 8 0 1 1-1 7M5 3v6h6"/>',
	copy: '<rect x="8" y="8" width="12" height="13" rx="1"/><path d="M5 16H3V3h12v2"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;

export function mountMobileFilm() {
	if (mounted?.isConnected) return mounted;
	document.documentElement.classList.add('mobile-film-page');
	document.body.classList.add('mobile-film-page');
	for (const selector of ['#loader', '#app', '#fps']) document.querySelector(selector)?.remove();
	const root = document.createElement('main');
	root.id = 'mobile-film';
	root.innerHTML = `
		<header class="film-header"><span class="film-brand">拾光岛</span><span class="film-edition">留给你的生日</span></header>
		<section class="film-intro" aria-labelledby="film-title">
			<svg class="film-emblem" viewBox="0 0 80 64" fill="none" aria-hidden="true"><path d="M39 6a25 25 0 1 0 25 37A24 24 0 0 1 39 6Z" stroke="currentColor"/><circle cx="54" cy="20" r="8" stroke="currentColor"/><path d="M54 5V1m0 38v-4M39 20h-4m38 0h-4M44 10l-3-3m26 26-3-3m0-20 3-3" stroke="currentColor"/></svg>
			<p class="film-eyebrow">一段小岛上的时光</p>
			<h1 id="film-title">XXX，沿着海风，<br>慢慢看。</h1>
			<p class="film-description">从黄昏走到星夜，再等一场日出。<br>把声音打开，找个舒服的地方坐一会儿。</p>
		</section>
		<section class="film-screen" aria-label="小岛全程影片">
			<div class="film-player-frame"><video id="island-film" playsinline webkit-playsinline preload="metadata" aria-label="拾光岛全程影片"></video><button class="film-cover" type="button" aria-label="播放小岛全程影片"><span class="film-cover-symbol">${icon('play')}</span><span class="film-cover-label">轻点，沿着海风出发</span></button><div class="film-frame-corner film-frame-corner-a" aria-hidden="true"></div><div class="film-frame-corner film-frame-corner-b" aria-hidden="true"></div></div>
			<div class="film-caption"><span>小岛全程实录</span><span class="film-duration"></span></div>
			<div class="film-quality" role="group" aria-label="影片画质" hidden><span class="film-quality-label">画质</span><div class="film-quality-options"></div></div>
			<div class="film-primary-actions"><button class="film-play" type="button">${icon('play')}<span>开始看小岛</span></button><button class="film-resume" type="button" hidden></button></div>
			<p class="film-status" role="status" aria-live="polite">轻点播放，横过手机看风景更舒展。</p>
			<div class="film-network-hint" hidden><span>网络有些慢，可以换个更轻的版本。</span><button class="film-smooth-switch" type="button">切换流畅 · 720p</button></div>
			<div class="film-secondary-actions"><button class="film-fullscreen" type="button" disabled>${icon('full')}<span>全屏观看</span></button><button class="film-restart" type="button" hidden>${icon('replay')}<span>从头再看</span></button><button class="film-retry" type="button" hidden>重新连接影片</button></div>
			<details class="film-chapters" hidden><summary>挑一段风景 <span aria-hidden="true">＋</span></summary><nav aria-label="影片章节"></nav></details>
		</section>
		<section class="film-letter" aria-label="留给XXX的话"><p>海风慢慢吹，月亮在这里。</p><p class="film-signature">——关山月</p></section>
		<section class="film-desktop"><p>手机上，先陪你看完这段旅程。<br>换到电脑，还可以亲自走进小岛，自由散步。</p><button class="film-copy" type="button">${icon('copy')}<span>留一份电脑游玩链接</span></button><p class="film-copy-status" role="status" aria-live="polite"></p><label class="film-manual-copy" hidden>长按链接，选择复制<textarea readonly rows="3" spellcheck="false" aria-label="电脑游玩链接"></textarea></label></section>
		<footer class="film-footer"></footer>`;
	document.body.append(root);
	mounted = root;
	const find = selector => root.querySelector(selector);
	const video = find('video'), playButton = find('.film-play'), resumeButton = find('.film-resume'), cover = find('.film-cover');
	const retry = find('.film-retry'), restart = find('.film-restart'), full = find('.film-fullscreen');
	const status = find('.film-status'), duration = find('.film-duration');
	const key = filmProgressKey(film);
	const sources = filmSources(film), qualityKey = `island:film:${film.id}:quality`;
	const networkHint = find('.film-network-hint'), smoothButton = find('.film-smooth-switch');
	let preference = null;
	try { preference = localStorage.getItem(qualityKey); } catch { /* A quality choice is optional. */ }
	let selected = chooseFilmSource(sources, preference);
	const filing = document.querySelector('#site-filing-template');
	if (filing) {
		const copy = filing.cloneNode(true);
		copy.removeAttribute('id'); copy.hidden = false;
		find('.film-footer').append(copy);
	}
	const copy = find('.film-copy'), copyStatus = find('.film-copy-status'), manual = find('.film-manual-copy'), input = find('textarea');
	input.value = mobileFilmDesktopUrl(location.href);
	copy.onclick = async () => {
		if (copy.disabled) return;
		copy.disabled = true; manual.hidden = false;
		copyStatus.textContent = '也可以长按下方链接，选择复制。';
		let timer;
		try {
			if (!navigator.clipboard?.writeText) throw new Error('Manual copy');
			await Promise.race([
				navigator.clipboard.writeText(input.value),
				new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Copy timeout')), 2000); }),
			]);
			copyStatus.textContent = '链接已复制。换到电脑时打开，就可以亲自散步了。';
			manual.hidden = true;
		} catch { copyStatus.textContent = '长按下方链接，选择复制，留到电脑上打开。'; }
		finally { clearTimeout(timer); copy.disabled = false; }
	};
	if (!selected) {
		const directUrl = new URL(mobileFilmDesktopUrl(location.href));
		directUrl.searchParams.set('view', '3d');
		const posterSrc = typeof film.poster === 'string' && film.poster.startsWith('/') ? import.meta.env.BASE_URL + film.poster.slice(1) : (film.poster || '');
		const screen = find('.film-screen');
		screen.innerHTML = `<div class="film-player-frame"><img src="${posterSrc}" alt="拾光岛海景预览" style="width:100%;height:100%;object-fit:cover;display:block"></div><div class="film-caption"><span>实时 3D 交互版</span><span>未打包预渲染录屏</span></div><p class="film-status" role="status" aria-live="polite">当前开源版默认只保留纯实时 3D 体验（不含预渲染 .mp4 影片）。建议在支持 WebGPU 的电脑浏览器打开，也可直接尝试在此设备进入实时 3D。</p><div class="film-primary-actions"><button class="film-play" type="button">${icon('play')}<span>直接尝试进入 3D 小岛</span></button></div>`;
		screen.querySelector('.film-play').onclick = () => { location.href = directUrl.href; };
		return root;
	}
	let saved = null, pendingSeek = null, attempted = false, lastSavedAt = 0, playbackAttempt = 0;
	let sourceVersion = 0, wantsPlayback = false, completed = false, waitingTimer = null;
	try { saved = readFilmProgress(localStorage.getItem(key), film); } catch { /* Private browsing can disable storage. */ }
	video.poster = film.poster;
	video.dataset.src = selected.src;
	if (Number.isFinite(film.duration)) duration.textContent = formatFilmTime(film.duration);
	if (saved) {
		resumeButton.hidden = false;
		resumeButton.textContent = `接着上次看 · ${formatFilmTime(saved.time)}`;
	}
	const sourceIsCurrent = () => !!video.currentSrc && new URL(video.currentSrc, location.href).href === new URL(selected.src, location.href).href;
	const clearWaiting = () => {
		clearTimeout(waitingTimer); waitingTimer = null; networkHint.hidden = true;
	};
	const showPlayLabel = () => {
		playButton.innerHTML = wantsPlayback ? `${icon('pause')}<span>暂停一会儿</span>` : `${icon(completed ? 'replay' : 'play')}<span>${completed ? '再看一遍' : attempted ? '继续看小岛' : '开始看小岛'}</span>`;
	};
	const save = () => {
		if (!attempted || pendingSeek || !sourceIsCurrent() || !Number.isFinite(video.duration) || !Number.isFinite(video.currentTime)) return;
		try {
			if (completed || video.ended || video.currentTime >= video.duration - 3) localStorage.removeItem(key);
			else localStorage.setItem(key, JSON.stringify({id: film.id, version: film.version, time: video.currentTime, duration: video.duration}));
		} catch { /* Playback continues if saving is unavailable. */ }
	};
	const applySeek = () => {
		if (!pendingSeek || pendingSeek.version !== sourceVersion || !sourceIsCurrent() || video.readyState < 1 || !Number.isFinite(video.duration)) return;
		try {
			video.currentTime = clampFilmTime(pendingSeek.time, video.duration);
			pendingSeek = null;
		} catch { /* Some media engines need canplay before accepting a seek. */ }
	};
	const loadSource = (time = null) => {
		++sourceVersion;
		pendingSeek = time === null ? null : {time, version:sourceVersion};
		video.dataset.src = selected.src; video.dataset.quality = selected.id;
		video.preload = 'metadata'; video.src = selected.src; video.load();
	};
	const play = attempt => {
		// Keep this call in the original tap/change handler for iOS user activation.
		const failed = error => {
			if (attempt !== playbackAttempt || error?.name === 'AbortError') return;
			wantsPlayback = false; clearWaiting(); showPlayLabel();
			if (error?.name === 'NotAllowedError') status.textContent = '轻点画面中的播放键，即可继续观看。';
			else { status.textContent = '影片暂时没有连上，请点「重新连接影片」。'; retry.hidden = false; }
		};
		try { video.play()?.catch(failed); } catch (error) { failed(error); }
	};
	const begin = (time = null, reload = false) => {
		const attempt = ++playbackAttempt;
		attempted = true; completed = false; wantsPlayback = !document.hidden;
		clearWaiting();
		video.controls = true; cover.hidden = true;
		resumeButton.hidden = true; restart.hidden = false; retry.hidden = true;
		if (reload || video.error || !video.hasAttribute('src')) loadSource(time ?? pendingSeek?.time ?? video.currentTime);
		else if (time !== null) pendingSeek = {time, version:sourceVersion};
		applySeek(); showPlayLabel();
		status.textContent = '正在打开影片，稍等一下。';
		if (wantsPlayback) play(attempt);
	};
	const pause = () => {
		++playbackAttempt; wantsPlayback = false; clearWaiting(); video.pause(); showPlayLabel(); save();
	};
	const qualityButtons = [];
	const chooseQuality = id => {
		const next = sources.find(source => source.id === id);
		if (!next || next.id === selected.id) return;
		const keep = filmSwitchState(video, {pendingTime:pendingSeek?.time, attempted, hidden:document.hidden});
		save(); clearWaiting();
		const attempt = ++playbackAttempt;
		selected = next; wantsPlayback = keep.play;
		try { localStorage.setItem(qualityKey, selected.id); } catch { /* The current selection still works. */ }
		for (const button of qualityButtons) button.setAttribute('aria-pressed', String(button.dataset.quality === selected.id));
		retry.hidden = true;
		loadSource(attempted ? keep.time : null); showPlayLabel();
		status.textContent = attempted ? `正在切换到${selected.label}，保留刚才的位置。` : `已选择${selected.label}，轻点播放即可出发。`;
		if (keep.play) play(attempt);
	};
	if (sources.length > 1) {
		find('.film-quality').hidden = false;
		for (const source of sources) {
			const button = document.createElement('button'); button.type = 'button';
			button.textContent = source.label; button.dataset.quality = source.id;
			button.setAttribute('aria-pressed', String(source.id === selected.id));
			button.onclick = () => chooseQuality(source.id);
			qualityButtons.push(button); find('.film-quality-options').append(button);
		}
	}
	smoothButton.onclick = () => chooseQuality('smooth');
	const scheduleSlowHint = () => {
		if (!attempted || !wantsPlayback || document.hidden || waitingTimer !== null) return;
		const version = sourceVersion;
		waitingTimer = setTimeout(() => {
			waitingTimer = null;
			if (version !== sourceVersion || !wantsPlayback || document.hidden || video.paused || video.readyState >= 3) return;
			status.textContent = '网络有些慢，正在准备这一段。';
			networkHint.hidden = selected.id === 'smooth' || !sources.some(source => source.id === 'smooth');
		}, 2400);
	};
	cover.onclick = () => begin();
	playButton.onclick = () => video.paused || video.ended || video.error ? begin(video.ended || completed ? 0 : null, !!video.error) : pause();
	resumeButton.onclick = () => begin(saved.time);
	restart.onclick = () => begin(0);
	retry.onclick = () => begin(pendingSeek?.time ?? (Number.isFinite(video.currentTime) ? video.currentTime : 0), true);
	video.addEventListener('loadedmetadata', () => {
		if (!sourceIsCurrent() || video.readyState < 1) return;
		duration.textContent = formatFilmTime(video.duration);
		full.disabled = false;
		applySeek();
	});
	const prepared = () => {
		applySeek();
		if (sourceIsCurrent() && attempted && !completed && !wantsPlayback && !pendingSeek && !video.seeking && video.paused) status.textContent = '这一段已准备好，轻点继续观看。';
	};
	video.addEventListener('canplay', prepared);
	video.addEventListener('seeked', prepared);
	video.addEventListener('play', () => {
		if (video.paused) return;
		if (document.hidden) { pause(); return; }
		attempted = true; wantsPlayback = true; completed = false; showPlayLabel();
		resumeButton.hidden = true; restart.hidden = false;
	});
	video.addEventListener('playing', () => {
		if (!sourceIsCurrent()) return;
		clearWaiting(); retry.hidden = true;
		status.textContent = '可以随时暂停，慢慢看。';
	});
	video.addEventListener('pause', () => {
		// load() queues a pause event before a same-gesture play() request. Ignore
		// that stale event if the current source has already been asked to play.
		if (!video.paused) return;
		++playbackAttempt; wantsPlayback = false; clearWaiting(); showPlayLabel();
		if (attempted && !pendingSeek && !video.error && !video.ended) status.textContent = '影片已暂停，想看时再继续。';
		save();
	});
	video.addEventListener('waiting', () => {
		if (attempted && !video.paused) { status.textContent = '正在缓冲，请稍等片刻。'; scheduleSlowHint(); }
	});
	video.addEventListener('stalled', () => {
		if (attempted && !video.paused) scheduleSlowHint();
	});
	video.addEventListener('error', () => {
		if (!video.error || (video.currentSrc && !sourceIsCurrent())) return;
		wantsPlayback = false; clearWaiting(); showPlayLabel(); retry.hidden = false;
		status.textContent = '影片暂时没有连上，请点「重新连接影片」。';
	});
	video.addEventListener('timeupdate', () => {
		if (Date.now() - lastSavedAt < 3000) return;
		lastSavedAt = Date.now(); save();
	});
	video.addEventListener('ended', () => {
		completed = true; wantsPlayback = false; clearWaiting(); showPlayLabel();
		status.textContent = '这一程看完了。哪天想看海，再回来坐坐。';
		save();
	});
	const pauseForBackground = () => {
		pause();
	};
	document.addEventListener('visibilitychange', () => { if (document.hidden) pauseForBackground(); });
	window.addEventListener('pagehide', pauseForBackground);
	// Prepare only the native metadata while the invitation is being read. There
	// is still no play() call or sound until a deliberate tap.
	loadSource();
	full.onclick = () => {
		try {
			if (typeof video.webkitEnterFullscreen === 'function') video.webkitEnterFullscreen();
			else if (typeof video.requestFullscreen === 'function') video.requestFullscreen().catch(() => { status.textContent = '可以用画面里的全屏按钮，或横过手机观看。'; });
			else status.textContent = '可以用画面里的全屏按钮，或横过手机观看。';
		} catch { status.textContent = '先播放影片，再轻点画面里的全屏按钮。'; }
	};
	const chapters = Array.isArray(film.chapters) ? film.chapters.filter(c => typeof c.title === 'string' && Number.isFinite(c.time) && c.time >= 0 && (!Number.isFinite(film.duration) || c.time < film.duration)) : [];
	if (chapters.length) {
		find('.film-chapters').hidden = false;
		for (const chapter of chapters) {
			const button = document.createElement('button'); button.type = 'button';
			const time = document.createElement('span'); time.textContent = formatFilmTime(chapter.time);
			const label = document.createElement('span'); label.textContent = chapter.title;
			button.append(time, label); button.onclick = () => begin(chapter.time);
			find('.film-chapters nav').append(button);
		}
	}
	return root;
}
