import './browser-compatibility.css';

let entryPromise;

// Keep the invitation exactly as supplied, including duplicate values. Debug
// flags and the landscape iframe's private parameter do not belong in a share.
export function compatibilityPlayUrl(href) {
	const url = new URL(href), invitations = url.searchParams.getAll('invite');
	url.search = '';
	url.hash = '';
	for (const invitation of invitations) url.searchParams.append('invite', invitation);
	return url.href;
}

// This is an availability check, not a frame-rate or full renderer acceptance
// test. A browser can expose navigator.gpu yet have no usable adapter.
export async function probeBrowserCompatibility({
	secureContext = globalThis.isSecureContext,
	gpu = globalThis.navigator?.gpu,
	timeoutMs = 8000,
	setTimer = setTimeout,
	clearTimer = clearTimeout,
} = {}) {
	if (!secureContext) return {ok: false, reason: 'secure-context'};
	if (!gpu || typeof gpu.requestAdapter !== 'function') return {ok: false, reason: 'unavailable'};
	let timer;
	const adapter = Promise.resolve().then(() => gpu.requestAdapter({powerPreference: 'high-performance'}))
		.then(value => ({ok: !!value, reason: value ? 'available' : 'no-adapter'}), () => ({ok: false, reason: 'adapter-rejected'}));
	const timeout = new Promise(resolve => { timer = setTimer(() => resolve({ok: false, reason: 'timeout'}), timeoutMs); });
	try { return await Promise.race([adapter, timeout]); }
	finally { clearTimer(timer); }
}

const REASONS = {
	'secure-context': '请用 HTTPS 链接打开小岛。当前页面无法使用所需的图形功能。',
	unavailable: '当前浏览器没有提供小岛需要的图形功能（WebGPU），暂时无法进入 3D 场景。',
	'no-adapter': '当前浏览器无法启用小岛需要的图形功能，暂时无法进入 3D 场景。',
	'adapter-rejected': '当前浏览器未能启用图形功能。可以重新检测，或换一个浏览器打开。',
	timeout: '浏览器的图形检测等待较久，尚未开始加载 3D。可以重新检测，或换一个浏览器打开。',
};

/**
 * Await before importing the 3D entry or mounting the landscape host/minigame.
 * Success resolves true. An unsupported browser stays pending on the guidance
 * page; a successful explicit retry resolves that same promise exactly once.
 * Repeated calls share the gate and cannot start concurrent entry flows.
 */
export function ensureBrowserCompatibility() {
	if (entryPromise) return entryPromise;
	entryPromise = new Promise(resolve => {
		let panel, busy = false, complete = false, restoreBackground = () => {};
		const finish = () => {
			if (complete) return;
			complete = true;
			restoreBackground();
			panel?.remove();
			document.body.classList.remove('browser-compatibility-blocked');
			resolve(true);
		};
		const mount = () => {
			if (panel) return;
			const wechat = /MicroMessenger/i.test(navigator.userAgent || '');
			const appleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
			panel = document.createElement('section');
			panel.id = 'browser-compatibility';
			panel.setAttribute('role', 'region');
			panel.setAttribute('aria-labelledby', 'browser-compatibility-title');
			panel.innerHTML = `
				<div class="compatibility-shell">
					<p class="compatibility-brand">拾光岛 <span>留给你的生日</span></p>
					<div class="compatibility-card">
						<svg class="compatibility-emblem" viewBox="0 0 80 64" fill="none" aria-hidden="true"><path d="M40 5a27 27 0 1 0 27 38A25 25 0 0 1 40 5Z" stroke="currentColor" stroke-width="1.2"/><circle cx="55" cy="20" r="8" fill="currentColor"/><path d="M55 6V2m0 36v-4M41 20h-4m36 0h-4M45 10l-3-3m26 26-3-3m0-20 3-3" stroke="currentColor" stroke-width="1"/></svg>
						<p class="compatibility-eyebrow">赴约之前</p>
						<h1 id="browser-compatibility-title">换一个入口，<br>来见这座岛。</h1>
						<p class="compatibility-reason" role="status" aria-live="polite"></p>
						<p class="compatibility-direction"></p>
						<p class="compatibility-desktop">建议在电脑的最新版 Chrome 或 Edge 中打开。<br>手机换浏览器后能否进入，仍取决于系统和设备。</p>
						<div class="compatibility-actions">
							<button type="button" class="compatibility-copy"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M8 8h12v13H8zM4 16H2V3h12v2"/></svg>复制小岛链接</button>
							<button type="button" class="compatibility-retry">重新检测 <span aria-hidden="true">↗</span></button>
						</div>
						<p class="compatibility-copy-status" role="status" aria-live="polite"></p>
						<label class="compatibility-link" hidden>长按下方链接，选择复制<textarea rows="3" readonly spellcheck="false" aria-label="小岛邀请链接"></textarea></label>
					</div>
					<footer class="compatibility-footer"></footer>
				</div>`;
			panel.querySelector('.compatibility-direction').textContent = wechat
				? appleMobile ? '在微信右上角「···」中，选择在 Safari 中打开；没有这个选项时，可以复制链接到 Safari 地址栏。' : '在微信右上角「···」中，选择用浏览器打开；也可以复制链接，到电脑上赴约。'
				: '复制下面的邀请链接，换一个支持 WebGPU 的浏览器打开，或到电脑上赴约。';
			if (appleMobile) panel.querySelector('.compatibility-desktop').textContent = 'iPhone / iPad 需要 iOS / iPadOS 26 或更新系统的 Safari，才具备所需图形功能的基础支持。仍可能受到设备限制；更推荐在电脑的最新版 Chrome 或 Edge 中游玩。';
			const input = panel.querySelector('textarea');
			input.value = compatibilityPlayUrl(location.href);
			const copy = panel.querySelector('.compatibility-copy'), status = panel.querySelector('.compatibility-copy-status');
			copy.onclick = async () => {
				if (copy.disabled) return;
				copy.disabled = true;
				// The manual link is always available if an embedder denies or never
				// settles the clipboard request. Its button must not trap the visitor.
				panel.querySelector('.compatibility-link').hidden = false;
				status.textContent = '可以直接长按下方链接复制。';
				let timeout;
				try {
					if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
					await Promise.race([
						navigator.clipboard.writeText(input.value),
						new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Clipboard timeout')), 2500); }),
					]);
					if (!panel.isConnected) return;
					status.textContent = '链接已复制。请粘贴到浏览器地址栏打开。';
				} catch {
					if (!panel.isConnected) return;
					input.focus({preventScroll: true});
					input.select();
					input.setSelectionRange(0, input.value.length);
				} finally { clearTimeout(timeout); copy.disabled = false; }
			};
			panel.querySelector('.compatibility-retry').onclick = () => check();
			const filing = document.querySelector('#site-filing-template')?.cloneNode(true);
			if (filing) { filing.removeAttribute('id'); filing.hidden = false; panel.querySelector('footer').append(filing); }
			const background = [...document.body.children], previous = background.map(node => [node.inert, node.getAttribute('aria-hidden')]);
			background.forEach(node => { node.inert = true; node.setAttribute('aria-hidden', 'true'); });
			restoreBackground = () => background.forEach((node, index) => {
				node.inert = previous[index][0];
				if (previous[index][1] === null) node.removeAttribute('aria-hidden'); else node.setAttribute('aria-hidden', previous[index][1]);
			});
			document.body.classList.add('browser-compatibility-blocked');
			document.body.append(panel);
			panel.querySelector('.compatibility-copy').focus({preventScroll: true});
		};
		const check = async () => {
			if (busy || complete) return;
			busy = true;
			const retry = panel?.querySelector('.compatibility-retry');
			if (retry) { retry.disabled = true; retry.textContent = '正在检测…'; }
			if (panel) panel.querySelector('.compatibility-reason').textContent = '正在检查浏览器能否进入小岛…';
			let result;
			try { result = await probeBrowserCompatibility(); }
			catch { result = {ok: false, reason: 'adapter-rejected'}; }
			busy = false;
			if (result.ok) { finish(); return; }
			mount();
			panel.dataset.reason = result.reason;
			panel.querySelector('.compatibility-reason').textContent = REASONS[result.reason];
			const button = panel.querySelector('.compatibility-retry');
			button.disabled = false;
			button.innerHTML = '重新检测 <span aria-hidden="true">↗</span>';
		};
		void check();
	});
	return entryPromise;
}
