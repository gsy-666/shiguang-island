import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fetchAssetBytes } from '../src/engine/loaders/AssetBytes.js';
import { prefetchAssetBytes, consumeAssetBytes } from '../src/engine/loaders/AssetPrefetch.js';
import { prefetchMandatoryShoreAssets, DEBRIS_BASE, SCAN_ASSETS } from '../src/engine/loaders/ShoreAssets.js';

const root = new URL( '../', import.meta.url );
const read = path => readFile( new URL( path, root ), 'utf8' );
const sha = text => createHash( 'sha256' ).update( text ).digest( 'hex' );
const appSource = await read( 'src/App.js' ), mainSource = await read( 'src/manor-v1/main.js' );
const reference = await read( 'evidence/critical-download-gate-20261028/build-source/src/App.js' );
assert.equal( sha( reference ), '1885ce567b725eef4ed0cced46183c00e034bb556aa0096a466b04a1da013ec7', 'Independent published r4 App must remain pinned' );
for ( const path of [ 'manor-v1/main.js', 'engine/loaders/AssetPrefetch.js' ] ) {
	assert.equal( await read( 'src/' + path ), await read( 'evidence/critical-download-gate-20261028/build-source/src/' + path ), 'This follow-up must not change ' + path );
}
const AsyncFunction = Object.getPrototypeOf( async function () {} ).constructor;
const tick = () => new Promise( resolve => setImmediate( resolve ) );
const gate = () => { let resolve, reject; const promise = new Promise( ( a, b ) => { resolve = a; reject = b; } ); return { promise, resolve, reject }; };
const checks = [], unhandled = [];
const onUnhandled = error => unhandled.push( error );
process.on( 'unhandledRejection', onUnhandled );

// Execute the production cloud-through-terrain region without relocating its
// hook or terrain await. Only GPU constructors and actual terrain work are mocks.
function worldMethod( source, current = false ) {
	const start = source.indexOf( "\t\tif ( ! qs.has( 'noClouds' ) ) {" );
	const end = source.indexOf( '\n\t\tthis.colliders = new Colliders();', start );
	const terrain = source.indexOf( 'this.terrainData =', start );
	assert( start >= 0 && terrain > start && end > terrain );
	const final = [ ...source.matchAll( /if \( this\.progressiveEntry && this\.clouds\?\.ready \) await this\.clouds\.ready;/g ) ];
	assert.equal( final.length, 1 );
	assert( final[ 0 ].index > end && final[ 0 ].index < source.indexOf( 'this.updateSun();' ) && final[ 0 ].index < source.indexOf( 'window.__app = this;' ) );
	if ( current ) {
		const hooks = [ ...source.matchAll( /this\.onCloudsStarted\?\.\(/g ) ];
		assert.equal( hooks.length, 1, 'One common callback for all cloud modes' );
		assert( hooks[ 0 ].index > terrain && hooks[ 0 ].index < end, 'Hook follows the completed terrain assignment' );
	}
	return new AsyncFunction( 'Clouds', 'SkyProClouds', 'SunShadows', 'Environment', 'createTerrainData', 'TerrainData', 'progress', `
		const qs=this.qs, renderer={}, scene={}, LAYERS={OPAQUE:0,TRANSPARENT:1};
		${ source.slice( start, end ) }
		this.independentReady=true;
		${ final[ 0 ][ 0 ] }
		this.sceneReady=true;
	` );
}
const currentMethod = worldMethod( appSource, true ), previousMethod = worldMethod( reference );
const setupStart = mainSource.indexOf( '\n', mainSource.indexOf( 'if(import.meta.env.PROD)' ) ) + 1;
const setupEnd = mainSource.indexOf( 'Object.defineProperty(window.__manorLoad', setupStart );
const tryStart = mainSource.indexOf( 'try{', setupEnd );
const init = mainSource.indexOf( 'await app.init(', tryStart );
const initEnd = mainSource.indexOf( '// Keep mobile output', init );
const catchStart = mainSource.lastIndexOf( '}catch(e){' );
assert( setupStart > 0 && setupEnd > setupStart && tryStart > setupEnd && initEnd > init && catchStart > initEnd );
const entryMethod = new AsyncFunction( 'app', 'window', 'ui', 'document', 'fetchAssetBytes', 'prefetchAssetBytes', 'prefetchMandatoryShoreAssets', 'console', `
	${ mainSource.slice( setupStart, setupEnd ) }
	${ mainSource.slice( tryStart, initEnd ) }
	${ mainSource.slice( catchStart ).trim() }
	return {signal:characterRequest.signal};
` );

let id = 0;
function fixture( { ready, terrainReady, query = '', progressive = true, constructorError, syncTerrainError, progressError, previous = false } = {} ) {
	const records = [], errors = [], events = [], hooks = [], requests = [];
	const terrain = { heights: Float32Array.of( 1, -2, 3 ), rock: Float32Array.of( .1, .2, .3 ), pads: [], seed: 7 };
	const document = { baseURI: `https://critical-world-${ ++ id }.test/`, querySelector: () => ( {} ), body: { classList: { toggle() {} } } };
	globalThis.document = document;
	globalThis.fetch = async ( url, { signal } = {} ) => {
		const path = new URL( url, document.baseURI ).pathname;
		records.push( { path, signal } );
		if ( signal?.aborted ) throw signal.reason;
		const bytes = path.endsWith( '/props.json' ) ? new TextEncoder().encode( JSON.stringify( { layers: [] } ) ).buffer : Uint8Array.of( 1, 2, 3 ).buffer;
		return { ok: true, status: 200, headers: new Headers(), arrayBuffer: async () => bytes };
	};
	const cloudClass = kind => class {
		constructor() { events.push( kind ); if ( constructorError ) throw constructorError; if ( ready !== undefined ) this.ready = ready; }
	};
	const shadows = class { constructor( options ) { this.options = options; events.push( 'shadows' ); } };
	const environment = class { constructor( renderer, scene, sky ) { this.sky = sky; events.push( 'environment' ); } };
	const createTerrain = () => { events.push( 'terrain-worker' ); return terrainReady ?? Promise.resolve( terrain ); };
	const syncTerrain = class { constructor() { events.push( 'terrain-sync' ); if ( syncTerrainError ) throw syncTerrainError; return terrain; } };
	const progress = async value => { events.push( 'progress:' + value ); if ( progressError ) throw progressError; };
	const app = {
		qs: new URLSearchParams( query ), progressiveEntry: progressive, sky: {}, atmosphere: {},
		engine: { stop() { events.push( 'stop' ); } },
		init() { return ( previous ? previousMethod : currentMethod ).call( this, cloudClass( 'legacy' ), cloudClass( 'sky-pro' ), shadows, environment, createTerrain, syncTerrain, progress ); },
	};
	// Observe production callback invocation without observing/replacing promises.
	let callback;
	Object.defineProperty( app, 'onCloudsStarted', { configurable: true, get: () => callback, set( fn ) {
		callback = ( ...args ) => { hooks.push( { args, terrain: app.terrainData } ); return fn( ...args ); };
	} } );
	const window = { __manorLoad: {} }, ui = { characterStep() {}, setLoading() {}, error: error => errors.push( error ), diagnostics: () => ( { failed: true } ) };
	const track = ( name, fn ) => ( ...args ) => { const promise = fn( ...args ); requests.push( { name, promise } ); return promise; };
	return { app, terrain, hooks, records, errors, events, requests, window,
		start: () => entryMethod( app, window, ui, document, fetchAssetBytes, track( 'joe', prefetchAssetBytes ), track( 'shore', prefetchMandatoryShoreAssets ), { error() {} } ),
	};
}
const onlyCharacters = f => assert.deepEqual( f.records.map( r => r.path ), [ '/birthday/traveler.glb', '/models/characters/joe-entry-v1.glb' ] );
const assertSuccess = async ( f, entry ) => {
	const result = await entry; await tick();
	assert.equal( result.signal.aborted, false ); assert.equal( f.app.sceneReady, true ); assert.deepEqual( f.errors, [] );
	assert.equal( f.records.length, 33 ); assert.equal( new Set( f.records.map( r => r.path ) ).size, 33 );
	assert.equal( f.hooks.length, 1 ); assert.equal( f.hooks[ 0 ].terrain, f.app.terrainData );
	assert.equal( Object.hasOwn( f.app, 'onCloudsStarted' ), false );
	await f.requests.find( r => r.name === 'shore' ).promise;
};

for ( const first of [ 'cloud', 'terrain' ] ) {
	const cloud = gate(), terrain = gate(), f = fixture( { ready: cloud.promise, terrainReady: terrain.promise } );
	const entry = f.start(); await tick(); onlyCharacters( f );
	assert( f.events.includes( 'terrain-worker' ) ); assert.equal( f.hooks.length, 0 );
	const consumed = consumeAssetBytes( DEBRIS_BASE + SCAN_ASSETS[ 0 ] + '.glb' );
	if ( first === 'cloud' ) cloud.resolve(); else terrain.resolve( f.terrain );
	await tick(); onlyCharacters( f ); assert.equal( f.app.sceneReady, undefined );
	assert.equal( f.hooks.length, first === 'terrain' ? 1 : 0 );
	if ( first === 'cloud' ) terrain.resolve( f.terrain ); else cloud.resolve();
	await assertSuccess( f, entry ); await consumed;
	assert.equal( f.app.terrainData, f.terrain ); assert.equal( f.hooks[ 0 ].args[ 0 ], cloud.promise );
}
checks.push( 'Cloud-first and terrain-first completions both hold all shore transport and an ordinary consumer until both prerequisites finish; characters start immediately and terrain is published unchanged' );

for ( const query of [ 'noClouds', 'oldClouds' ] ) {
	const terrain = gate(), f = fixture( { query, terrainReady: terrain.promise } );
	const entry = f.start(); await tick(); onlyCharacters( f ); assert.equal( f.hooks.length, 0 );
	terrain.resolve( f.terrain ); await assertSuccess( f, entry );
	assert.equal( f.hooks[ 0 ].args[ 0 ], undefined );
}
checks.push( 'noClouds and legacy undefined-ready clouds still wait for complete terrain before releasing the common gate' );

{
	const cloud = gate(), f = fixture( { progressive: false, ready: cloud.promise } );
	const entry = f.start(); await tick(); onlyCharacters( f );
	assert( ! f.events.includes( 'terrain-sync' ) ); assert.equal( f.hooks.length, 0 );
	cloud.resolve(); await assertSuccess( f, entry );
	assert( f.events.includes( 'terrain-sync' ) && ! f.events.includes( 'terrain-worker' ) );
}
checks.push( 'fullPreparation retains its original early cloud await and synchronous terrain constructor before the callback' );

for ( const mode of [ 'terrain-reject', 'cloud-reject-before-terrain', 'cloud-reject-after-terrain', 'cloud-reject-full', 'constructor', 'progress', 'sync-terrain' ] ) {
	const error = Error( 'controlled ' + mode ), cloud = gate(), terrain = gate();
	const f = fixture( { ready: cloud.promise, terrainReady: terrain.promise,
		constructorError: mode === 'constructor' ? error : undefined, progressError: mode === 'progress' ? error : undefined,
		progressive: ! [ 'sync-terrain', 'cloud-reject-full' ].includes( mode ), syncTerrainError: mode === 'sync-terrain' ? error : undefined } );
	const entry = f.start(); await tick();
	if ( mode === 'terrain-reject' ) terrain.reject( error );
	if ( mode === 'cloud-reject-full' ) cloud.reject( error );
	if ( mode === 'cloud-reject-before-terrain' ) {
		cloud.reject( error ); await tick(); onlyCharacters( f ); assert.equal( f.hooks.length, 0 );
		assert.deepEqual( unhandled, [], 'The early cloud observer handles rejection while terrain is still pending' );
		terrain.resolve( f.terrain );
	}
	if ( mode === 'cloud-reject-after-terrain' ) {
		terrain.resolve( f.terrain ); await tick(); onlyCharacters( f ); assert.equal( f.hooks.length, 1 );
		cloud.reject( error );
	}
	if ( mode === 'sync-terrain' ) cloud.resolve();
	const result = await entry; await tick();
	assert.equal( result.signal.aborted, true ); assert.deepEqual( f.errors, [ error ] ); onlyCharacters( f );
	assert.equal( f.app.sceneReady, undefined ); assert.equal( f.window.__manorLoad.failure.failed, true );
	assert.equal( Object.hasOwn( f.app, 'onCloudsStarted' ), false ); assert.equal( Object.hasOwn( f.app, 'characterBuffer' ), false );
	assert.equal( f.hooks.length, [ 'cloud-reject-before-terrain', 'cloud-reject-after-terrain' ].includes( mode ) ? 1 : 0 );
	await assert.rejects( f.requests.find( r => r.name === 'shore' ).promise );
	await assert.rejects( consumeAssetBytes( DEBRIS_BASE + SCAN_ASSETS[ 0 ] + '.glb' ) );
	// Deferred completions after main's abort must never revive shore downloads.
	cloud.resolve(); terrain.resolve( f.terrain ); await tick(); onlyCharacters( f );
}
checks.push( 'Asynchronous/synchronous terrain failure, cloud rejection before/after terrain, cloud construction and pre-terrain progress failure reach unchanged main cleanup; blocked and late consumers reject without starting requests' );

for ( const progressive of [ true, false ] ) for ( const query of [ '', 'noClouds', 'oldClouds' ] ) {
	const outputs = [];
	for ( const previous of [ true, false ] ) {
		const f = fixture( { progressive, query, ready: Promise.resolve(), previous } );
		delete f.app.onCloudsStarted; await f.app.init();
		outputs.push( { events: f.events, terrain: f.app.terrainData, shadows: { options: f.app.shadows.options, layerMask: f.app.shadows.layerMask, periods: f.app.shadows.periods },
			skyLinked: f.app.sky.clouds === f.app.clouds, environmentLinked: f.app.environment.sky === f.app.sky,
			independentReady: f.app.independentReady, sceneReady: f.app.sceneReady } );
	}
	assert.deepEqual( outputs[ 1 ], outputs[ 0 ] );
}
checks.push( 'Without the optional callback, all cloud modes and both preparation modes retain pinned r4 terrain bytes, shadow settings, construction order, sky/environment links and readiness outputs' );
await tick(); assert.deepEqual( unhandled, [] ); process.off( 'unhandledRejection', onUnhandled );
console.log( JSON.stringify( { checks, sourceSha256: { App: sha( appSource ), main: sha( mainSource ), reference: sha( reference ) }, unhandled: unhandled.length }, null, 2 ) );
