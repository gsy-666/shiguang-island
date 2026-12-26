import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setMaxListeners } from 'node:events';
import { prefetchAssetBytes, consumeAssetBytes } from '../src/engine/loaders/AssetPrefetch.js';
import { prefetchMandatoryShoreAssets, STALL_BASE, DEBRIS_BASE, SCAN_ASSETS } from '../src/engine/loaders/ShoreAssets.js';

const checks = [], unhandled = [];
const onUnhandled = error => unhandled.push( error );
process.on( 'unhandledRejection', onUnhandled );
const tick = () => new Promise( resolve => setImmediate( resolve ) );
const gate = () => { let resolve, reject; const promise = new Promise( ( a, b ) => { resolve = a; reject = b; } ); return { promise, resolve, reject }; };
const reason = () => new DOMException( 'Controlled startup cancellation', 'AbortError' );
const exactRejection = ( promise, error ) => assert.rejects( promise, actual => actual === error );
async function bounded( promise ) {

	let timer;
	try { return await Promise.race( [ promise, new Promise( ( _, reject ) => { timer = setTimeout( () => reject( Error( 'Gate failed to settle after abort' ) ), 1000 ); } ) ] ); }
	finally { clearTimeout( timer ); }

}
function controller() {

	const control = new AbortController(), listeners = new Set();
	setMaxListeners( 128, control.signal );
	const add = control.signal.addEventListener.bind( control.signal ), remove = control.signal.removeEventListener.bind( control.signal );
	control.signal.addEventListener = ( type, listener, options ) => { if ( type === 'abort' ) listeners.add( listener ); add( type, listener, options ); };
	control.signal.removeEventListener = ( type, listener, options ) => { if ( type === 'abort' ) listeners.delete( listener ); remove( type, listener, options ); };
	return { control, signal: control.signal, listeners, abort: error => control.abort( error ) };

}
let scenario = 0;
function network( manifest = null ) {

	globalThis.document = { baseURI: 'https://critical-gate-' + ++ scenario + '.test/entry/' };
	const records = [];
	globalThis.fetch = ( url, options = {} ) => {

		const wait = gate(), path = new URL( url, document.baseURI ).pathname, signal = options.signal;
		const bytes = path === STALL_BASE + 'props.json' && manifest ? new TextEncoder().encode( JSON.stringify( manifest ) ).buffer : Uint8Array.of( records.length + 1, 7, 19 ).buffer;
		const cancel = () => wait.reject( signal.reason );
		signal?.addEventListener( 'abort', cancel, { once: true } );
		if ( signal?.aborted ) cancel();
		const record = { path, signal, bytes, finish( status = 200 ) { wait.resolve( { ok: status >= 200 && status < 300, status, headers: new Headers(), arrayBuffer: async () => bytes } ); } };
		records.push( record );
		return wait.promise.finally( () => signal?.removeEventListener( 'abort', cancel ) );

	};
	return { records, find: path => records.findLast( record => record.path === path ), finish() { for ( const record of records ) record.finish(); } };

}

try {

	{
		const n = network(), url = '/ungated.bin';
		const first = prefetchAssetBytes( url ), same = prefetchAssetBytes( url ), consumed = consumeAssetBytes( url );
		assert.equal( n.records.length, 1, 'Ungated requests still begin synchronously' ); assert.equal( first, same );
		n.finish(); assert.equal( await first, await consumed );
		const retry = consumeAssetBytes( url ); assert.equal( n.records.length, 2 ); n.finish(); await retry;
		checks.push( 'Ungated requests retain immediate fetch, shared promise identity and byte release after consumption' );
	}
	{
		const n = network(), wait = gate(), firstSignal = controller(), ignoredSignal = controller(), url = '/gated.bin';
		const first = prefetchAssetBytes( url, { waitFor: wait.promise, signal: firstSignal.signal } );
		assert.equal( prefetchAssetBytes( new URL( url, document.baseURI ).href ), first );
		const a = consumeAssetBytes( url ), b = consumeAssetBytes( url, { waitFor: Promise.reject( Error( 'must not use the consumer gate' ) ).catch( () => {} ), signal: ignoredSignal.signal } );
		ignoredSignal.abort( reason() ); await tick(); assert.equal( n.records.length, 0 );
		assert.equal( firstSignal.listeners.size, 1 ); assert.equal( ignoredSignal.listeners.size, 0 );
		wait.resolve( new Uint8Array( 16 ) ); await tick();
		assert.equal( n.records.length, 1 ); assert.equal( n.records[ 0 ].signal, firstSignal.signal );
		n.finish(); const bytes = await first; assert.equal( await a, bytes ); assert.equal( await b, bytes );
		assert.equal( bytes, n.records[ 0 ].bytes, 'The gate result is never returned as asset bytes' );
		assert.equal( firstSignal.listeners.size, 0 );
		const again = consumeAssetBytes( url ); assert.equal( n.records.length, 2 ); n.finish(); await again;
		checks.push( 'A gated request is registered before transport, canonical and early normal consumers deduplicate, the first signal owns cancellation, and gate output does not replace asset bytes' );
	}
	{
		const n = network(), wait = gate(), firstSignal = controller(), url = '/failed-cloud.bin', failure = Error( 'Cloud dependency failed' );
		const first = prefetchAssetBytes( url, { waitFor: wait.promise, signal: firstSignal.signal } );
		wait.reject( failure ); await tick(); assert.deepEqual( unhandled, [] );
		await exactRejection( first, failure );
		await exactRejection( consumeAssetBytes( url ), failure );
		assert.equal( prefetchAssetBytes( url, { waitFor: wait.promise, signal: firstSignal.signal } ), first );
		assert.equal( n.records.length, 0 ); assert.equal( firstSignal.listeners.size, 0 );
		const stale = exactRejection( consumeAssetBytes( url ), failure ), nextGate = gate();
		const next = prefetchAssetBytes( url, { waitFor: nextGate.promise, signal: firstSignal.signal } );
		assert.notEqual( next, first ); await stale;
		const nextConsumer = consumeAssetBytes( url ); assert.equal( prefetchAssetBytes( url ), next );
		nextGate.resolve(); await tick(); assert.equal( n.records.length, 1 ); n.finish();
		assert.equal( await next, await nextConsumer );
		checks.push( 'Rejected gates stay fail-closed for normal consumers without downloads or unhandled rejections; an explicit different gate starts a new attempt and stale rejection cleanup cannot evict it' );
	}
	for ( const timing of [ 'already-aborted', 'waiting', 'gate-settlement-race' ] ) {

		const n = network(), wait = gate(), owner = controller(), url = '/cancelled.bin', failure = reason();
		if ( timing === 'already-aborted' ) owner.abort( failure );
		const first = prefetchAssetBytes( url, { waitFor: wait.promise, signal: owner.signal } );
		const rejected = exactRejection( first, failure );
		if ( timing === 'waiting' ) owner.abort( failure );
		if ( timing === 'gate-settlement-race' ) { wait.resolve(); queueMicrotask( () => owner.abort( failure ) ); }
		await bounded( rejected );
		assert.equal( n.records.length, 0 ); assert.equal( owner.listeners.size, 0 );
		await exactRejection( consumeAssetBytes( url ), failure );
		assert.equal( prefetchAssetBytes( url ), first );
		wait.reject( Error( 'Late gate rejection after cancellation' ) ); await tick(); assert.deepEqual( unhandled, [] );
		const fresh = controller(), next = prefetchAssetBytes( url, { signal: fresh.signal } );
		assert.notEqual( next, first ); assert.equal( n.records.length, 1, 'An explicit different signal can start a fresh ungated attempt' );
		n.finish(); await next; await consumeAssetBytes( url ); assert.equal( fresh.listeners.size, 0 );

	}
	checks.push( 'Already-aborted, pending and gate-settlement-race cancellations settle promptly without fetches, remove listeners, observe late dependency rejection and permit an explicit fresh-signal attempt' );
	{
		const n = network(), owner = controller(), waitFor = Promise.resolve(), url = '/network-abort.bin', failure = reason();
		const first = prefetchAssetBytes( url, { waitFor, signal: owner.signal } );
		await tick(); assert.equal( n.records.length, 1 ); owner.abort( failure );
		await exactRejection( first, failure ); await exactRejection( consumeAssetBytes( url ), failure );
		assert.equal( n.records.length, 1 ); assert.equal( owner.listeners.size, 0 );
		const fresh = controller(), next = prefetchAssetBytes( url, { waitFor, signal: fresh.signal } );
		await tick(); assert.equal( n.records.length, 2 ); n.finish(); await next; await consumeAssetBytes( url );
		checks.push( 'Abort after gate release still belongs to the first startup attempt; consumers cannot refetch around it, while an explicit new signal with the same resolved gate retries' );
	}
	{
		const n = network(), owner = controller(), url = '/http-retry.bin';
		const first = prefetchAssetBytes( url, { waitFor: Promise.resolve(), signal: owner.signal } );
		await tick(); n.records[ 0 ].finish( 503 ); await assert.rejects( first, /503/ );
		const retry = consumeAssetBytes( url ); assert.equal( n.records.length, 2 ); n.records[ 1 ].finish(); await retry;
		assert.equal( owner.listeners.size, 0 );
		checks.push( 'Ordinary HTTP failures after an opened gate retain the previous automatic retry behavior' );
	}
	{
		const manifest = JSON.parse( await readFile( new URL( '../public/models/props/props.json', import.meta.url ), 'utf8' ) );
		const n = network( manifest ), wait = gate(), owner = controller();
		const early = prefetchMandatoryShoreAssets( { waitFor: wait.promise, signal: owner.signal } );
		const model = consumeAssetBytes( DEBRIS_BASE + SCAN_ASSETS[ 0 ] + '.glb' );
		const info = consumeAssetBytes( STALL_BASE + 'props.json' );
		await tick(); assert.equal( n.records.length, 0, 'Normal loaders cannot bypass registered shore gates' );
		wait.resolve(); await tick(); assert.equal( n.records.length, 31 );
		n.find( STALL_BASE + 'props.json' ).finish(); await info; await tick();
		assert.equal( n.records.length, 76 ); assert.equal( new Set( n.records.map( record => record.path ) ).size, 76 );
		n.finish(); assert.equal( await early, undefined ); assert( ( await model ).byteLength > 0 );
		assert.equal( owner.listeners.size, 0 );
		checks.push( 'Production shore manifests register before release, including early normal consumers; release starts the expected 31 known requests and then 45 manifest-dependent images exactly once' );
	}
	await tick(); assert.deepEqual( unhandled, [] );
	console.log( JSON.stringify( { status: 'PASS_CRITICAL_ASSET_GATE', checks, method: 'Actual prefetch/transport/shore manifest code with controlled network and abort signals; no browser, GPU, build or asset changes' }, null, 2 ) );

} finally { process.removeListener( 'unhandledRejection', onUnhandled ); }
