import { fetchAssetBytes } from './AssetBytes.js';

// A short-lived handoff from early network loading to the normal asset loader.
// Keep raw bytes only until a consumer receives them; decoded assets retain their
// existing owners. The first request supplies the shared transport's signal.
const pending = new Map();
const keyOf = url => new URL( url, globalThis.document?.baseURI || import.meta.url ).href;
const aborted = signal => signal.reason ?? new DOMException( 'Aborted', 'AbortError' );

function waitForGate( waitFor, signal ) {

	return new Promise( ( resolve, reject ) => {

		let waiting = true;
		const finish = ( settle, value ) => {

			if ( ! waiting ) return;
			waiting = false;
			signal?.removeEventListener( 'abort', cancel );
			settle( value );

		};
		const cancel = () => finish( reject, aborted( signal ) );
		// Observe the gate even when already aborted: its later rejection must
		// not become unhandled after this request has stopped waiting.
		Promise.resolve( waitFor ).then( () => finish( resolve ), error => finish( reject, error ) );
		signal?.addEventListener( 'abort', cancel, { once: true } );
		if ( signal?.aborted ) cancel();

	} );

}

export function prefetchAssetBytes( url, options = {} ) {

	const key = keyOf( url );
	let entry = pending.get( key );
	const newAttempt = entry?.blocked && (
		options.waitFor !== undefined && options.waitFor !== entry.waitFor ||
		options.signal !== undefined && options.signal !== entry.signal
	);
	if ( ! entry || newAttempt ) {

		const { waitFor, signal, ...transport } = options;
		const gated = waitFor !== undefined;
		entry = { waitFor, signal, blocked: false, promise: null };
		const current = entry;
		const fetch = () => fetchAssetBytes( url, { ...transport, signal } );
		entry.promise = gated ? waitForGate( waitFor, signal ).then( () => {

			// Abort can follow gate settlement before this continuation runs.
			if ( signal?.aborted ) { current.blocked = true; throw aborted( signal ); }
			return fetch();

		}, error => { current.blocked = true; throw error; } ) : fetch();
		// Register before any gated transport starts so ordinary consumers cannot
		// bypass it. Ungated requests retain their immediate-fetch behavior.
		pending.set( key, entry );
		entry.promise.catch( () => {

			if ( gated && signal?.aborted ) current.blocked = true;
			// A failed/cancelled gate belongs to this startup attempt. Retain only
			// its rejection, not asset bytes, until an explicit new gate/signal is
			// supplied. Ordinary transport failures still allow the existing retry.
			if ( ! current.blocked && pending.get( key ) === current ) pending.delete( key );

		} );

	}
	return entry.promise;

}

export function consumeAssetBytes( url, options = {} ) {

	const key = keyOf( url ), promise = prefetchAssetBytes( url, options ), entry = pending.get( key );
	const release = () => { if ( ! entry.blocked && pending.get( key ) === entry ) pending.delete( key ); };
	return promise.then( bytes => { release(); return bytes; }, error => { release(); throw error; } );

}
