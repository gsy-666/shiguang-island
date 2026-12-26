import {createLoadingMiniGameRuntime} from './LoadingMiniGameRuntime.js';

let game = null;
self.onmessage = ({data}) => {
	try {
		if (data.type === 'init') {
			if (game) throw Error('Loading illustration already initialized');
			if (typeof self.requestAnimationFrame !== 'function') throw Error('Worker animation frames unavailable');
			game = createLoadingMiniGameRuntime({canvas: data.canvas, state: data.state,
				requestFrame: callback => self.requestAnimationFrame(callback), cancelFrame: id => self.cancelAnimationFrame(id),
				now: () => performance.now(), emit: message => self.postMessage({...message, timeOrigin: performance.timeOrigin})});
		} else game?.receive(data);
	} catch (error) { game?.dispose(); self.postMessage({type: 'failed', message: error?.message || String(error)}); }
};
