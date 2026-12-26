import { shouldShowMobileFilm } from './MobileFilmRoute.js';

// Choose the experience before probing the GPU or importing any 3D resources.
async function startEntry() {
	if (shouldShowMobileFilm(location.href, navigator)) {
		const { mountMobileFilm } = await import('./MobileFilm.js');
		mountMobileFilm();
		return;
	}

	const filing = document.querySelector('#site-filing-template')?.cloneNode(true);
	if (filing) {
		filing.removeAttribute('id');
		filing.hidden = false;
		document.querySelector('#loader').append(filing);
	}
	const { ensureBrowserCompatibility } = await import('./BrowserCompatibility.js');
	await ensureBrowserCompatibility();
	const { mountLandscapeHost } = await import('./LandscapeHost.js');
	if (mountLandscapeHost()) return;
	const { mountLoadingMiniGame } = await import('./LoadingMiniGame.js');
	const loader = document.querySelector('#loader');
	loader.loadingMiniGame = mountLoadingMiniGame(loader);
	await import('./main.js');
}

startEntry().catch(error => {
	console.error(error);
	const loader = document.querySelector('#loader');
	loader?.loadingMiniGame?.error();
	if (loader) {
		loader.classList.add('tw-error');
		loader.querySelector('.loader-status').textContent = '连接暂时中断了';
		loader.querySelector('.loader-note').textContent = '请重新打开，已保存的旅程会保留。';
	}
	const retry = document.createElement('button');
	retry.id = 'entry-retry';
	retry.textContent = '重新打开小岛';
	retry.onclick = () => location.reload();
	(loader?.querySelector('.loader-panel') || document.body).append(retry);
});
