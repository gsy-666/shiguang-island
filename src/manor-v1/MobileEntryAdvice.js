import './mobile-entry-advice.css';

const ACCEPTED = '__manorMobileEntryAccepted';
let pendingEntry;

export function isMobileEntryDevice(device = navigator) {
	return device.userAgentData?.mobile === true
		|| /Android|iPhone|iPad|iPod|Mobile/i.test(device.userAgent || '')
		|| (device.platform === 'MacIntel' && device.maxTouchPoints > 1);
}

// Only the invitation belongs in a shared play link. Preserve repeated values
// too, so copying cannot turn an invalid invitation into a different session.
export function desktopPlayUrl(href) {
	const url = new URL(href), invitations = url.searchParams.getAll('invite');
	url.search = '';
	url.hash = '';
	for (const invitation of invitations) url.searchParams.append('invite', invitation);
	return url.href;
}

/** Resolve before the landscape host or any 3D module starts loading. */
export function waitForMobileEntryAdvice() {
	if (!isMobileEntryDevice() || window[ACCEPTED]) return Promise.resolve();
	// The landscape host creates a fresh same-origin document after continuing.
	// A window-only flag avoids a second prompt without changing saved progress.
	try {
		if (window.parent !== window && window.parent[ACCEPTED]) return Promise.resolve();
	} catch { /* An unrelated embedding page cannot grant this choice. */ }
	if (pendingEntry) return pendingEntry;

	pendingEntry = new Promise(resolve => {
		const dialog = document.createElement('dialog');
		dialog.id = 'mobile-entry-advice';
		dialog.setAttribute('aria-labelledby', 'mobile-entry-title');
		dialog.setAttribute('aria-describedby', 'mobile-entry-description');
		dialog.innerHTML = `
			<p class="mobile-entry-brand">拾光岛</p>
			<h2 id="mobile-entry-title">入岛之前</h2>
			<p id="mobile-entry-description">电脑游玩效果更好。手机也可以进入，部分设备可能会卡顿。</p>
			<div class="mobile-entry-actions">
				<button type="button" class="mobile-entry-continue" autofocus>继续用手机<span aria-hidden="true"> →</span></button>
				<button type="button" class="mobile-entry-copy">复制电脑游玩链接</button>
			</div>
			<p class="mobile-entry-status" role="status" aria-live="polite"></p>
			<label class="mobile-entry-link" hidden>电脑游玩链接
				<textarea rows="2" readonly spellcheck="false" aria-label="电脑游玩链接"></textarea>
			</label>`;
		const continueButton = dialog.querySelector('.mobile-entry-continue');
		const copyButton = dialog.querySelector('.mobile-entry-copy');
		const status = dialog.querySelector('.mobile-entry-status');
		const link = dialog.querySelector('.mobile-entry-link');
		const input = link.querySelector('textarea');
		input.value = desktopPlayUrl(location.href);
		let restoreBackground = () => {};

		continueButton.addEventListener('click', () => {
			window[ACCEPTED] = true;
			restoreBackground();
			dialog.remove();
			resolve();
		}, {once: true});
		copyButton.addEventListener('click', async () => {
			copyButton.disabled = true;
			try {
				if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
				await navigator.clipboard.writeText(input.value);
				status.textContent = '链接已复制，在电脑浏览器打开即可。';
			} catch {
				if (!dialog.isConnected) return;
				link.hidden = false;
				status.textContent = '长按下方链接，选择复制。';
				input.focus();
				input.select();
				input.setSelectionRange(0, input.value.length);
			} finally {
				copyButton.disabled = false;
			}
		});
		dialog.addEventListener('cancel', event => event.preventDefault());
		document.body.append(dialog);
		if (typeof dialog.showModal === 'function') dialog.showModal();
		else {
			const background = [...document.body.children].filter(node => node !== dialog);
			const previous = background.map(node => node.inert);
			background.forEach(node => { node.inert = true; });
			restoreBackground = () => background.forEach((node, i) => { node.inert = previous[i]; });
			dialog.setAttribute('open', '');
			dialog.setAttribute('role', 'dialog');
			dialog.setAttribute('aria-modal', 'true');
			dialog.classList.add('mobile-entry-fallback');
		}
		continueButton.focus({preventScroll: true});
	});
	return pendingEntry;
}
