import { decodePNG } from './PNGDecoder.js';

const yieldToBrowser = () => globalThis.scheduler?.yield?.() ?? new Promise( resolve => setTimeout( resolve, 0 ) );

function workerResult( worker, buffer, timeoutMs ) {

	return new Promise( ( resolve, reject ) => {

		let settled = false, timer;
		const finish = ( error, result ) => {

			if ( settled ) return;
			settled = true; clearTimeout( timer );
			worker.removeEventListener( 'message', message );
			worker.removeEventListener( 'error', failed );
			worker.removeEventListener( 'messageerror', unreadable );
			if ( error ) reject( error ); else resolve( result );

		};
		const message = event => {

			const result = event.data;
			if ( result?.protocol !== 'whale-png-v1' ) return finish( Error( 'Unexpected PNG worker response' ) );
			if ( result.type === 'error' ) return finish( Error( 'PNG worker: ' + result.message ) );
			const { width, height, data } = result;
			if ( result.type !== 'ready' || ! Number.isInteger( width ) || ! Number.isInteger( height ) || width <= 0 || height <= 0 || width * height > 67108864 || ! ( data instanceof Uint8Array ) || data.length !== width * height * 4 ) return finish( Error( 'Invalid PNG worker pixels' ) );
			const header = new DataView( buffer );
			if ( buffer.byteLength < 24 || header.getUint32( 16 ) !== width || header.getUint32( 20 ) !== height ) return finish( Error( 'Unexpected PNG worker dimensions' ) );
			finish( null, { width, height, data } );

		};
		const failed = event => { event.preventDefault?.(); finish( Error( event.message || 'PNG worker failed' ) ); };
		const unreadable = () => finish( Error( 'PNG worker message could not be decoded' ) );
		worker.addEventListener( 'message', message );
		worker.addEventListener( 'error', failed );
		worker.addEventListener( 'messageerror', unreadable );
		timer = setTimeout( () => finish( Error( 'PNG worker timed out' ) ), timeoutMs );
		try {

			// Keep the original compressed bytes for cooperative recovery if the
			// worker fails. Transfer a private copy and the returned RGBA buffer.
			const copy = buffer.slice( 0 );
			worker.postMessage( { protocol: 'whale-png-v1', type: 'decode', buffer: copy }, [ copy ] );

		} catch ( error ) { finish( error ); }

	} );

}

export async function decodeWhalePNG( buffer, { workerFactory, timeoutMs = 15000, yieldTask = yieldToBrowser, onDiagnostic } = {} ) {

	if ( ! ( buffer instanceof ArrayBuffer ) ) throw new TypeError( 'PNG input must be an ArrayBuffer' );
	if ( ! Number.isFinite( timeoutMs ) || timeoutMs <= 0 ) throw new RangeError( 'PNG worker timeout must be positive' );
	const started = performance.now();
	let worker = null, image = null, failure = null;
	try {

		if ( ! workerFactory && typeof Worker !== 'function' ) throw Error( 'Module Worker is unavailable' );
		worker = workerFactory ? workerFactory() : new Worker( new URL( './PNGDecodeWorker.js', import.meta.url ), { type: 'module', name: 'island-whale-texture' } );
		image = await workerResult( worker, buffer, timeoutMs );

	} catch ( error ) { failure = String( error?.message || error ); }
	finally {

		// No failed, timed-out or completed worker remains alive during fallback.
		if ( worker ) try { await worker.terminate(); } catch {}

	}
	if ( ! image ) image = await decodePNG( buffer, { yieldTask, rowBudget: 8 } );
	image.decodeDiagnostics = { mode: failure ? 'cooperative-fallback' : 'worker', durationMs: performance.now() - started, fallbackReason: failure, workerTerminated: !! worker, bytes: image.data.byteLength };
	try { onDiagnostic?.( image.decodeDiagnostics ); } catch {}
	return image;

}
