import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fetchAssetBytes } from '../src/engine/loaders/AssetBytes.js';
import { prefetchAssetBytes, consumeAssetBytes } from '../src/engine/loaders/AssetPrefetch.js';
import { prefetchMandatoryShoreAssets, DEBRIS_BASE, SCAN_ASSETS } from '../src/engine/loaders/ShoreAssets.js';

const root = new URL( '../', import.meta.url );
const read = path => readFile( new URL( path, root ), 'utf8' );
const sha256 = text => createHash( 'sha256' ).update( text ).digest( 'hex' );
const appSource = await read( 'src/App.js' ), mainSource = await read( 'src/manor-v1/main.js' );
const reference = await read( 'evidence/performance-limit-20261028/build-source/src/App.js' );
assert.equal( sha256( reference ), 'eded429f9e35b79560c17cba593145f136a20485bc0a7526cf884af60529ad19', 'The independent r3 App reference must remain pinned' );
const AsyncFunction = Object.getPrototypeOf( async function () {} ).constructor;
const tick = () => new Promise( resolve => setImmediate( resolve ) );
const deferred = () => { let resolve, reject; const promise = new Promise( ( a, b ) => { resolve = a; reject = b; } ); return { promise, resolve, reject }; };
const checks = [], unhandled = [];
const onUnhandled = error => unhandled.push( error );
process.on( 'unhandledRejection', onUnhandled );

// Execute the production cloud branch, terrain assignment and its adjacent hook,
// then the final readiness gate. Terrain generation alone uses a tiny stub;
// unrelated world construction remains a marker without native GPU or decoding.
function cloudMethod( source ) {

	const start = source.indexOf( "\t\tif ( ! qs.has( 'noClouds' ) ) {" );
	const end = source.indexOf( '\n\t\t// 3 cascades:', start );
	assert( start >= 0 && end > start, 'Find the complete cloud construction branch' );
	const terrainStart = source.indexOf( '\t\tthis.terrainData =', end );
	const terrainEnd = source.indexOf( '\n\t\tthis.colliders = new Colliders();', terrainStart );
	assert( terrainStart > end && terrainEnd > terrainStart, 'Include the actual terrain assignment and post-terrain callback' );
	const finalGates = [ ...source.matchAll( /if \( this\.progressiveEntry && this\.clouds\?\.ready \) await this\.clouds\.ready;/g ) ];
	assert.equal( finalGates.length, 1, 'Keep the original complete-scene readiness gate' );
	assert( finalGates[ 0 ].index > terrainEnd && finalGates[ 0 ].index < source.indexOf( 'this.updateSun();' ) && finalGates[ 0 ].index < source.indexOf( 'window.__app = this;' ), 'The production gate must precede the initial sun update and App publication' );
	return new AsyncFunction( 'Clouds', 'SkyProClouds', `
		if ( this.beforeCloudError ) throw this.beforeCloudError;
		const qs = this.qs, renderer = {};
		const createTerrainData = async () => ( { stubTerrain: true } );
		const TerrainData = class { constructor() { this.stubTerrain = true; } };
		${ source.slice( start, end ) }
		${ source.slice( terrainStart, terrainEnd ) }
		this.independentReady = true;
		if ( this.afterCloudError ) throw this.afterCloudError;
		${ finalGates[ 0 ][ 0 ] }
		this.sceneReady = true;
	` );

}
const runClouds = cloudMethod( appSource ), runReferenceClouds = cloudMethod( reference );

// Read the actual entry setup, init call and cleanup. The omitted portion only
// builds the game after App.init; a controlled later failure tests that catch too.
const prodStart = mainSource.indexOf( 'if(import.meta.env.PROD)' );
const setupStart = mainSource.indexOf( '\n', prodStart ) + 1;
const setupEnd = mainSource.indexOf( 'Object.defineProperty(window.__manorLoad', setupStart );
const tryStart = mainSource.indexOf( 'try{', setupEnd );
const initAt = mainSource.indexOf( 'await app.init(', tryStart );
const initEnd = mainSource.indexOf( '\n', initAt );
const nextStage = mainSource.indexOf( "ui.setPhase('character'", initEnd );
const catchStart = mainSource.lastIndexOf( '}catch(e){' );
assert( prodStart >= 0 && setupEnd > setupStart && initAt > tryStart && nextStage > initEnd && catchStart > nextStage );
// Cleanup is adjacent to init, before the unchanged mobile-output comment.
const cleanupEnd = mainSource.indexOf( '// Keep mobile output', initEnd );
assert( cleanupEnd >= initEnd && cleanupEnd < nextStage );
const runEntry = new AsyncFunction( 'app', 'window', 'ui', 'document', 'fetchAssetBytes', 'prefetchAssetBytes', 'prefetchMandatoryShoreAssets', 'console', 'postInitError', `
	${ mainSource.slice( setupStart, setupEnd ) }
	${ mainSource.slice( tryStart, cleanupEnd ) }
	if ( postInitError ) throw postInitError;
	${ mainSource.slice( catchStart ).trim() }
	return { signal: characterRequest.signal };
` );

let sequence = 0;
function fixture( { query = '', progressive = true, ready, constructorError, beforeCloudError, afterCloudError, postInitError, referenceMethod = false } = {} ) {

	const records = [], errors = [], requested = [], events = [];
	const document = { baseURI: `https://critical-cloud-${ ++ sequence }.test/`, querySelector: () => ( {} ), body: { classList: { toggle() {} } } };
	globalThis.document = document;
	globalThis.fetch = async ( url, { signal } = {} ) => {
		const path = new URL( url, document.baseURI ).pathname;
		records.push( { path, signal } );
		if ( signal?.aborted ) throw signal.reason;
		const bytes = path.endsWith( '/props.json' ) ? new TextEncoder().encode( JSON.stringify( { layers: [] } ) ).buffer : Uint8Array.of( 11, 22, 33 ).buffer;
		return { ok: true, status: 200, headers: new Headers(), arrayBuffer: async () => bytes };
	};
	const makeCloud = kind => class {
		constructor() {
			events.push( kind );
			if ( constructorError ) throw constructorError;
			if ( ready !== undefined ) this.ready = ready;
		}
	};
	const app = {
		qs: new URLSearchParams( query ), progressiveEntry: progressive, atmosphere: {}, sky: {}, beforeCloudError, afterCloudError,
		engine: { stop() { events.push( 'stop' ); } },
		init() { return ( referenceMethod ? runReferenceClouds : runClouds ).call( this, makeCloud( 'legacy' ), makeCloud( 'sky-pro' ) ); },
	};
	const window = { __manorLoad: {} }, ui = {
		characterStep() {}, setLoading() {}, error( error ) { errors.push( error ); }, diagnostics: () => ( { failed: true } ),
	};
	const track = ( name, fn ) => ( ...args ) => {
		const promise = fn( ...args );
		// Do not install a test rejection observer: the production catches must
		// prevent unhandled rejection before later assertions inspect this promise.
		requested.push( { name, options: args.at( -1 ), promise } );
		return promise;
	};
	return { app, window, errors, requested, records, events, start: () => runEntry( app, window, ui, document, fetchAssetBytes, track( 'joe', prefetchAssetBytes ), track( 'shore', prefetchMandatoryShoreAssets ), { error() {} }, postInitError ) };

}

for ( const progressive of [ true, false ] ) {
	const cloud = deferred(), f = fixture( { ready: cloud.promise, progressive } );
	let completed = false;
	const entry = f.start().then( result => { completed = true; return result; } );
	await tick();
	assert.deepEqual( f.records.map( r => r.path ), [ '/birthday/traveler.glb', '/models/characters/joe-entry-v1.glb' ], 'Both character requests start while shore transport is blocked' );
	assert.equal( f.app.independentReady === true, progressive, 'Progressive construction overlaps the download; fullPreparation retains its original early await' );
	assert.equal( f.app.sceneReady, undefined ); assert.equal( completed, false );
	assert.equal( typeof f.app.onCloudsStarted, 'function' );
	const shore = f.requested.find( r => r.name === 'shore' );
	assert( shore.options.waitFor instanceof Promise );
	const consumed = consumeAssetBytes( DEBRIS_BASE + SCAN_ASSETS[ 0 ] + '.glb' );
	await tick(); assert.equal( f.records.length, 2, 'A normal shore loader cannot bypass the blocked prefetch record' );
	cloud.resolve(); const result = await entry; await consumed; await tick();
	assert.equal( result.signal.aborted, false ); assert.equal( f.app.sceneReady, true );
	assert.equal( Object.hasOwn( f.app, 'onCloudsStarted' ), false );
	assert.equal( f.records.length, 33 ); assert.equal( new Set( f.records.map( r => r.path ) ).size, 33 );
	await shore.promise; assert.deepEqual( f.errors, [] );
}
checks.push( 'Default and fullPreparation entries start traveler/Joe immediately, hold all 31 shore requests and an early consumer, then release exactly once after cloud readiness; success deletes the hook' );

for ( const query of [ 'noClouds', 'oldClouds' ] ) {
	const f = fixture( { query } ), result = await f.start(); await tick();
	assert.equal( result.signal.aborted, false ); assert.equal( f.app.sceneReady, true );
	assert.equal( f.records.length, 33 ); assert.equal( Object.hasOwn( f.app, 'onCloudsStarted' ), false );
	assert.deepEqual( f.events, query === 'oldClouds' ? [ 'legacy' ] : [] ); assert.deepEqual( f.errors, [] );
}
checks.push( 'noClouds and legacy Clouds without a ready promise release shore transport and finish without leaving a callback' );

for ( const mode of [ 'cloud-reject', 'constructor', 'before-cloud', 'after-cloud' ] ) {
	const cloud = deferred(), error = Error( 'controlled ' + mode );
	const f = fixture( { ready: cloud.promise, constructorError: mode === 'constructor' ? error : undefined, beforeCloudError: mode === 'before-cloud' ? error : undefined, afterCloudError: mode === 'after-cloud' ? error : undefined } );
	const entry = f.start(); await tick();
	if ( mode === 'cloud-reject' ) cloud.reject( error );
	const result = await entry; await tick();
	assert.equal( result.signal.aborted, true ); assert.deepEqual( f.errors, [ error ] );
	assert.equal( Object.hasOwn( f.app, 'onCloudsStarted' ), false );
	assert.equal( Object.hasOwn( f.app, 'characterBuffer' ), false ); assert.equal( f.app.sceneReady, undefined );
	assert.equal( f.window.__manorLoad.failure.failed, true ); assert( f.events.includes( 'stop' ) );
	assert.equal( f.records.length, 2 );
	await assert.rejects( f.requested.find( r => r.name === 'shore' ).promise, 'The blocked shore promise must reject on entry failure' );
	await assert.rejects( consumeAssetBytes( DEBRIS_BASE + SCAN_ASSETS[ 0 ] + '.glb' ), 'A late normal loader must retain the failed attempt rather than bypass the gate' );
	cloud.resolve(); await tick(); assert.equal( f.records.length, 2, 'Late cloud completion must not restart aborted requests' );
}
checks.push( 'Cloud rejection and construction/init failures on either side of the hook reject blocked shore work, abort requests, delete callback/character bytes and stop entry; late readiness cannot restart transport' );

{
	const error = Error( 'controlled later game failure' ), f = fixture( { ready: Promise.resolve(), postInitError: error } );
	const result = await f.start(); await tick();
	assert.equal( result.signal.aborted, true ); assert.deepEqual( f.errors, [ error ] );
	assert.equal( Object.hasOwn( f.app, 'onCloudsStarted' ), false ); assert.equal( f.window.__manorLoad.failure.failed, true );
	checks.push( 'Failure after successful App.init retains the ordinary abort/loader error path with the callback already removed' );
}

// Other App entry points do not install the optional callback. Compare their
// observable construction/readiness behavior with the immutable r3 branch.
for ( const query of [ '', 'noClouds', 'oldClouds' ] ) {
	const snapshots = [];
	for ( const referenceMethod of [ true, false ] ) {
		const f = fixture( { query, ready: Promise.resolve(), referenceMethod } );
		await f.app.init(); snapshots.push( { events: f.events, independentReady: f.app.independentReady, sceneReady: f.app.sceneReady, skyLinked: f.app.sky.clouds === f.app.clouds } );
	}
	assert.deepEqual( snapshots[ 1 ], snapshots[ 0 ] );
}
checks.push( 'App users without the optional callback preserve the pinned r3 cloud selection, sky attachment and final readiness behavior' );
await tick(); assert.deepEqual( unhandled, [] ); process.off( 'unhandledRejection', onUnhandled );
console.log( JSON.stringify( { checks, sourceSha256: { App: sha256( appSource ), main: sha256( mainSource ), reference: sha256( reference ) }, unhandled: unhandled.length }, null, 2 ) );
