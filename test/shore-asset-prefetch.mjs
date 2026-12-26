import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { prefetchAssetBytes, consumeAssetBytes } from '../src/engine/loaders/AssetPrefetch.js';
import { prefetchMandatoryShoreAssets, SCAN_ASSETS, STALL_SURF, DEBRIS_BASE, STALL_BASE } from '../src/engine/loaders/ShoreAssets.js';
import { ScannedDebris } from '../src/world/debris/ScannedDebris.js';
import { GPU } from '../src/engine/gpu/GPU.js';
import { Group, BufferGeometry } from '../src/engine/index.js';

const checks = [], unhandled = [];
process.on( 'unhandledRejection', error => unhandled.push( error ) );
const tick = () => new Promise( resolve => setImmediate( resolve ) );
const gate = () => { let resolve, reject; const promise = new Promise( ( a, b ) => { resolve = a; reject = b; } ); return { promise, resolve, reject }; };
const arrayBuffer = value => value.buffer.slice( value.byteOffset, value.byteOffset + value.byteLength );
const jsonBytes = value => new TextEncoder().encode( JSON.stringify( value ) ).buffer;
globalThis.document = { baseURI: 'https://prefetch.test/entry/' };

// Use actual public debris geometry and the actual prop-layer names. Only images
// and the small stall vertex payload are fixtures; all loaders run unmodified.
const glbs = new Map();
for ( const id of SCAN_ASSETS ) glbs.set( DEBRIS_BASE + id + '.glb', arrayBuffer( await readFile( new URL( '../public/models/debris/' + id + '.glb', import.meta.url ) ) ) );
const sourceInfo = JSON.parse( await readFile( new URL( '../public/models/props/props.json', import.meta.url ), 'utf8' ) );
const info = { ...sourceInfo, vertexCount: 1, vertexFloats: 3, indexByteOffset: 12, indexCount: 1 };
const bin = new ArrayBuffer( 16 ); new Float32Array( bin, 0, 3 ).set( [ 1, 2, 3 ] );
let scenario = 0;
function network() {

	document.baseURI = 'https://prefetch-' + ++ scenario + '.test/';
	const records = [];
	globalThis.fetch = ( url, options ) => {
		const wait = gate(), path = new URL( url, document.baseURI ).pathname;
		const marker = records.length + 1;
		const body = path === STALL_BASE + 'props.json' ? jsonBytes( info ) : path === STALL_BASE + 'props.bin' ? bin : glbs.get( path ) || Uint8Array.of( marker ).buffer;
		const record = { path, url, options, marker, body, wait, done: false };
		record.finish = ( status = 200, result = body ) => { if ( record.done ) return; record.done = true; wait.resolve( { ok: status >= 200 && status < 300, status, headers: new Headers(), arrayBuffer: async () => result } ); };
		record.fail = error => { record.done = true; wait.reject( error ); };
		records.push( record ); return wait.promise;
	};
	return { records, find: path => records.findLast( record => record.path === path ), finishExcept( paths = [] ) { for ( const record of records ) if ( ! paths.includes( record.path ) ) record.finish(); } };

}

{
	const n = network(), url = '/shared.bin';
	const first = prefetchAssetBytes( url ), second = prefetchAssetBytes( new URL( url, document.baseURI ).href );
	assert.equal( first, second );
	const a = consumeAssetBytes( url ), b = consumeAssetBytes( url );
	assert.equal( n.records.length, 1 ); n.records[ 0 ].finish();
	const [ original, one, two ] = await Promise.all( [ first, a, b ] );
	assert.equal( one, original ); assert.equal( two, original );
	const next = consumeAssetBytes( url ); assert.equal( n.records.length, 2 ); n.records[ 1 ].finish(); await next;
	checks.push( 'Canonical URLs share one pending request; simultaneous consumers receive identical bytes; settled consumption removes the raw cache entry' );
}
{
	const n = network();
	const first = prefetchAssetBytes( '/settled.bin' ); n.records[ 0 ].finish(); await first;
	const a = consumeAssetBytes( '/settled.bin' ), b = consumeAssetBytes( '/settled.bin' );
	assert.equal( n.records.length, 1 ); assert.equal( await a, await b );
	const failed = prefetchAssetBytes( '/retry.bin' ); n.find( '/retry.bin' ).finish( 503 );
	// A speculative request may fail before the owning loader starts observing it.
	await tick(); assert.equal( unhandled.length, 0 ); await assert.rejects( failed, /503/ );
	const retry = consumeAssetBytes( '/retry.bin' ); assert.equal( n.records.filter( r => r.path === '/retry.bin' ).length, 2 );
	n.find( '/retry.bin' ).finish(); await retry;
	checks.push( 'Already-completed prefetches also share concurrent consumers; HTTP failures are observed, reject consumers and allow a fresh request' );
}

// Tiny in-memory GPU objects exercise the actual texture/atlas code without a
// native GPU, shader compiler, browser, or downsampling production assets.
globalThis.GPUTextureUsage = { TEXTURE_BINDING: 1, RENDER_ATTACHMENT: 2, COPY_DST: 4, COPY_SRC: 8, STORAGE_BINDING: 16 };
const uploads = [], closed = [], bitmaps = [], textures = [];
let failUploadLabel = null, failMipLabel = null;
GPU.device = {
	createTexture( descriptor ) {
		const texture = { descriptor, destroyed: 0, createView: options => ( { options } ), destroy() { this.destroyed ++; } };
		textures.push( texture ); return texture;
	},
	createShaderModule: descriptor => descriptor,
	createBindGroup: descriptor => { if ( descriptor.label === 'mipmap ' + failMipLabel ) throw Error( 'controlled mip build failure' ); return descriptor; },
};
GPU.queue = { writeTexture( destination, bytes, layout, size ) {
	if ( destination.texture.descriptor.label === failUploadLabel ) throw Error( 'controlled atlas upload failure' );
	uploads.push( { label: destination.texture.descriptor.label, bytes: new Uint8Array( bytes, layout.offset || 0, size.width * size.height * size.depthOrArrayLayers * 4 ).slice(), size } );
} };
const pipeline = { getBindGroupLayout: () => ( {} ) };
GPU.renderPipeline = () => pipeline;
GPU.ready = () => pipeline;
GPU.samplers = { linearClamp: {} };
GPU.getEncoder = () => ( { beginRenderPass: () => ( { setPipeline() {}, setBindGroup() {}, draw() {}, end() {} } ) } );
globalThis.createImageBitmap = async blob => {
	const value = new Uint8Array( await blob.arrayBuffer() )[ 0 ];
	const bitmap = { width: 1, height: 1, value, close() { closed.push( this ); this.width = this.height = 0; } };
	bitmaps.push( bitmap ); return bitmap;
};
let failCanvas = false;
globalThis.OffscreenCanvas = class {
	getContext() { let bitmap; return { drawImage( image ) { bitmap = image; }, getImageData() { if ( failCanvas ) throw Error( 'controlled decode failure' ); return { data: Uint8ClampedArray.of( bitmap.value, bitmap.value + 1, bitmap.value + 2, 255 ) }; } }; }
};
const fixture = () => new ScannedDebris( { gpu: { module: {}, sunModulationModule: {} }, instances: [], parent: new Group() } );
let importID = 0;
const stallModule = () => import( '../src/game/StallKit.js?prefetch-test=' + ++ importID );

{
	const n = network(), early = prefetchMandatoryShoreAssets();
	assert.equal( n.records.length, 31, 'All four models, all twelve debris images, manifest/bin/signs and twelve surface images start before a response' );
	assert.equal( n.records.filter( r => r.path.endsWith( '.glb' ) ).length, 4 );
	assert.equal( n.records.filter( r => r.path.startsWith( DEBRIS_BASE ) && r.path.endsWith( '.jpg' ) ).length, 12 );
	const debris = fixture(), { loadStallAssets } = await stallModule();
	const stall = loadStallAssets(); assert.equal( loadStallAssets(), stall );
	assert.equal( n.records.length, 31, 'Normal loaders reuse the already-issued early requests' );
	const lastModel = DEBRIS_BASE + SCAN_ASSETS[ 3 ] + '.glb', lastImage = STALL_BASE + 'p_' + info.layers.at( -1 ) + '_r.jpg';
	n.finishExcept( [ lastModel, lastImage ] ); await tick();
	assert.equal( n.records.length, 76, 'Only the 16 debris and 60 shared stall files are requested' );
	n.finishExcept( [ lastModel, lastImage ] ); await tick();
	let stallDone = false, earlyDone = false;
	stall.then( () => { stallDone = true; } ); early.then( () => { earlyDone = true; } );
	assert.equal( debris.ready, false ); assert.equal( debris.parent.children.length, 0 );
	assert.equal( stallDone, false ); assert.equal( earlyDone, false );
	assert.equal( uploads.filter( u => u.label.startsWith( 'debrisScan_' ) ).length, 3, 'Debris tiles decode and build atlases while a GLB is still downloading' );
	n.find( lastModel ).finish(); await debris.promise;
	assert.equal( debris.ready, true ); assert.equal( debris.levels.length, 3 ); assert.equal( debris.parent.children.length, 3 );
	assert.equal( stallDone, false ); assert.equal( earlyDone, false );
	n.find( lastImage ).finish(); const assets = await stall; assert.equal( await early, undefined );
	assert.deepEqual( [ ...assets.verts ], [ 1, 2, 3 ] ); assert.deepEqual( [ ...assets.index ], [ 0 ] );
	assert.equal( new Set( n.records.map( r => r.path ) ).size, n.records.length );
	assert.equal( bitmaps.length, 70 ); assert.equal( closed.length, bitmaps.length );
	for ( const map of [ 'albedo', 'normal', 'arm' ] ) {
		const uploaded = uploads.find( u => u.label === 'debrisScan_' + map );
		const expected = SCAN_ASSETS.flatMap( id => { const marker = n.find( DEBRIS_BASE + id + '_' + map + '.jpg' ).marker; return [ marker, marker + 1, marker + 2, 255 ]; } );
		assert.deepEqual( [ ...uploaded.bytes ], expected );
	}
	assert.equal( assets.surf.a.depth, STALL_SURF.length ); assert.equal( assets.prop.a.depth, info.layers.length );
	assert.equal( assets.preparation.yields, 7 );
	checks.push( 'Actual ScannedDebris and StallKit reuse all 76 early requests exactly once, fetch models and tiles concurrently, preserve atlas pixels/layer order and close every bitmap' );
	checks.push( 'A delayed final model blocks debris readiness and mesh attachment; a delayed final tile blocks stall readiness; both stalls share the same complete result and prefetch resolves without byte payloads' );
}

{
	const n = network(), { loadStallAssets } = await stallModule();
	const failed = loadStallAssets(), rejected = assert.rejects( failed, /503/ );
	assert.equal( loadStallAssets(), failed );
	n.find( STALL_BASE + 'props.json' ).finish( 503 ); n.finishExcept(); await rejected; await tick();
	const retry = loadStallAssets(); assert.notEqual( retry, failed );
	n.finishExcept(); await tick(); n.finishExcept();
	const assets = await retry; assert( assets.material ); assert.equal( loadStallAssets(), retry );
	checks.push( 'A failed shared stall load rejects both callers; its singleton resets and a later complete retry succeeds' );
}

{
	const n = network(), { loadStallAssets } = await stallModule(), waits = [], before = uploads.length;
	let complete = false;
	const loading = loadStallAssets( { yieldTask: phase => { const wait = gate(); waits.push( { phase, wait } ); return wait.promise; } } );
	loading.then( () => { complete = true; } );
	n.finishExcept(); await tick(); n.finishExcept(); await tick();
	const expected = [ 'stallSurfA', 'stallSurfN', 'stallSurfR', 'stallPropA', 'stallPropN', 'stallPropR', 'stallSigns' ];
	for ( let i = 0; i < expected.length; i ++ ) {

		assert.equal( waits.length, i + 1 ); assert.equal( waits[ i ].phase, expected[ i ] );
		assert.equal( uploads.length - before, i + 1, 'Exactly one complete texture array is uploaded before each yield' );
		assert.equal( complete, false ); assert.equal( loadStallAssets(), loading );
		waits[ i ].wait.resolve(); await tick();

	}
	const assets = await loading; assert( assets.material ); assert.equal( complete, true );
	for ( const [ i, label ] of expected.entries() ) {

		const names = i < 3 ? STALL_SURF.map( surface => 's_' + surface.name + '_' + [ 'a', 'n', 'r' ][ i ] + '.jpg' ) : i < 6 ? info.layers.map( name => 'p_' + name + '_' + [ 'a', 'n', 'r' ][ i - 3 ] + '.jpg' ) : [ 'signs.png' ];
		const pixels = names.flatMap( name => { const marker = n.find( STALL_BASE + name ).marker; return [ marker, marker + 1, marker + 2, 255 ]; } );
		assert.equal( uploads[ before + i ].label, label ); assert.deepEqual( [ ...uploads[ before + i ].bytes ], pixels );

	}
	assert.equal( assets.preparation.maxChunkMs, Math.max( ...assets.preparation.chunks.map( chunk => chunk.durationMs ) ) );
	checks.push( 'All seven production stall arrays preserve every pixel/layer byte in original order, yield separately, and keep the shared readiness promise pending through the final yield' );
}

{
	const n = network(), { loadStallAssets } = await stallModule();
	const failed = loadStallAssets( { yieldTask: () => { throw Error( 'controlled texture scheduling failure' ); } } );
	const rejected = assert.rejects( failed, /controlled texture scheduling failure/ );
	n.finishExcept(); await tick(); n.finishExcept(); await rejected;
	const retry = loadStallAssets(); assert.notEqual( retry, failed );
	n.finishExcept(); await tick(); n.finishExcept(); assert( ( await retry ).material );
	checks.push( 'A texture scheduling error rejects the shared stall promise and allows a complete later retry' );
}

{
	const n = network(), errors = [], originalError = console.error;
	console.error = ( ...args ) => errors.push( args );
	try {
		const before = closed.length; failCanvas = true;
		const debris = fixture(); assert.equal( n.records.length, 16, 'Direct loading also starts tiles before models resolve' );
		n.finishExcept(); await debris.promise; await tick();
		assert.equal( debris.ready, false ); assert.equal( debris.parent.children.length, 0 );
		assert.equal( closed.length - before, 12, 'Every created debris bitmap closes even when canvas readback throws' );
		assert.equal( errors.length, 1 );
	} finally { failCanvas = false; console.error = originalError; }
	checks.push( 'A debris decode failure closes bitmap resources and leaves the existing readiness gate closed' );
}

{
	const originalError = console.error, errors = [];
	console.error = ( ...args ) => errors.push( args );
	const sharedTextures = textures.map( texture => [ texture, texture.destroyed ] );
	const assertDiscarded = ( debris, firstTexture ) => {

		assert.equal( debris.ready, false ); assert.equal( debris.parent.children.length, 0 );
		assert.equal( debris.meshes.length, 0 ); assert.equal( debris.levels.length, 0 );
		assert.deepEqual( Object.keys( debris.textures ), [] );
		for ( const texture of textures.slice( firstTexture ) ) assert.equal( texture.destroyed, 1, texture.descriptor.label + ' must be destroyed exactly once' );
		debris.dispose();
		for ( const texture of textures.slice( firstTexture ) ) assert.equal( texture.destroyed, 1, 'Repeated dispose must not destroy owned textures twice' );

	};
	try {

		// A failed mandatory request must prevent every late branch from allocating.
		{
			const n = network(), firstTexture = textures.length, errorCount = errors.length, debris = fixture();
			n.find( DEBRIS_BASE + SCAN_ASSETS[ 0 ] + '.glb' ).finish( 503 ); await debris.promise;
			assertDiscarded( debris, firstTexture ); assert.equal( errors.length, errorCount + 1 );
			n.find( DEBRIS_BASE + SCAN_ASSETS[ 1 ] + '.glb' ).fail( Error( 'late sibling network failure' ) );
			n.finishExcept(); await tick();
			assert.equal( textures.length, firstTexture ); assertDiscarded( debris, firstTexture );
			assert.equal( errors.length, errorCount + 1, 'Late sibling rejection stays observed' );
		}
		// Two completed atlases must be released if the remaining model/image
		// fails; a delayed third atlas must never allocate afterward.
		for ( const failure of [ 'parse', 'image', 'dispose' ] ) {

			const n = network(), firstTexture = textures.length, errorCount = errors.length, debris = fixture();
			const model = DEBRIS_BASE + SCAN_ASSETS[ 3 ] + '.glb', image = DEBRIS_BASE + SCAN_ASSETS[ 3 ] + '_arm.jpg';
			n.finishExcept( [ model, image ] ); await tick();
			assert.equal( textures.length - firstTexture, 2 ); assert.equal( debris.ready, false );
			if ( failure === 'parse' ) n.find( model ).finish( 200, new ArrayBuffer( 12 ) );
			else if ( failure === 'image' ) n.find( image ).finish( 503 );
			else debris.dispose();
			if ( failure !== 'dispose' ) await debris.promise;
			assertDiscarded( debris, firstTexture );
			// Invalid late bytes also prove disposed loaders skip model parsing.
			n.find( model ).finish( 200, new ArrayBuffer( 12 ) ); n.find( image ).finish();
			await debris.promise; await tick();
			assert.equal( textures.length - firstTexture, 2 ); assertDiscarded( debris, firstTexture );
			assert.equal( errors.length, errorCount + ( failure === 'dispose' ? 0 : 1 ) );

		}
		for ( const failure of [ 'upload', 'mips' ] ) {

			const n = network(), firstTexture = textures.length, errorCount = errors.length;
			if ( failure === 'upload' ) failUploadLabel = 'debrisScan_albedo'; else failMipLabel = 'debrisScan_albedo';
			const debris = fixture(), delayed = [ 'normal', 'arm' ].map( map => DEBRIS_BASE + SCAN_ASSETS[ 3 ] + '_' + map + '.jpg' );
			n.finishExcept( delayed ); await debris.promise;
			assert.equal( textures.length - firstTexture, 1 ); assertDiscarded( debris, firstTexture );
			failUploadLabel = failMipLabel = null;
			n.finishExcept(); await tick();
			assert.equal( textures.length - firstTexture, 1 ); assertDiscarded( debris, firstTexture );
			assert.equal( errors.length, errorCount + 1 );

		}
		{
			const n = network(), firstTexture = textures.length, errorCount = errors.length, debris = fixture();
			const model = DEBRIS_BASE + SCAN_ASSETS[ 3 ] + '.glb';
			n.finishExcept( [ model ] ); await tick();
			assert.equal( textures.length - firstTexture, 3 );
			const originalEncoder = GPU.encoder, originalSubmit = GPU.queue.submit, originalHooks = GPU._submitHooks;
			let submitted = false;
			GPU._submitHooks = [];
			GPU.encoder = { finish() { for ( const texture of textures.slice( firstTexture ) ) assert.equal( texture.destroyed, 0 ); return {}; } };
			GPU.queue.submit = () => { for ( const texture of textures.slice( firstTexture ) ) assert.equal( texture.destroyed, 0 ); submitted = true; };
			try {

				debris.dispose(); debris.dispose();
				assert.equal( debris.ready, false ); assert.deepEqual( Object.keys( debris.textures ), [] );
				assert.equal( GPU._submitHooks.length, 3, 'Pending mip commands retain each owned atlas until submission' );
				for ( const texture of textures.slice( firstTexture ) ) assert.equal( texture.destroyed, 0 );
				GPU.submit(); assert.equal( submitted, true ); assertDiscarded( debris, firstTexture );

			} finally { GPU.encoder = originalEncoder; GPU.queue.submit = originalSubmit; GPU._submitHooks = originalHooks; }
			n.find( model ).finish(); await debris.promise;
			assertDiscarded( debris, firstTexture ); assert.equal( errors.length, errorCount );
		}
		{
			const n = network(), firstTexture = textures.length, errorCount = errors.length, latePixels = gate();
			globalThis.__debrisImage = url => url.endsWith( '_albedo.jpg' )
				? { width: 1, height: 1, data: { subarray() { throw Error( 'controlled atlas packing failure' ); } } }
				: latePixels.promise;
			try {

				const debris = fixture(); n.finishExcept(); await debris.promise;
				assertDiscarded( debris, firstTexture );
				latePixels.resolve( { width: 1, height: 1, data: Uint8Array.of( 1, 2, 3, 255 ) } ); await tick();
				assert.equal( textures.length, firstTexture ); assertDiscarded( debris, firstTexture );
				assert.equal( errors.length, errorCount + 1 );

			} finally { delete globalThis.__debrisImage; }
		}
		// Fail halfway through merged geometry construction, in material creation,
		// and after the parent has already attached two meshes. No partial result
		// may retain an atlas, geometry, material or scene child.
		for ( const failure of [ 'geometry', 'material', 'publish' ] ) {

			const n = network(), firstTexture = textures.length, errorCount = errors.length;
			const originalAttribute = BufferGeometry.prototype.setAttribute, originalDispose = BufferGeometry.prototype.dispose;
			const originalMaterial = ScannedDebris.prototype._createMaterial;
			const merged = [], disposed = []; let materialDisposes = 0, added = 0;
			BufferGeometry.prototype.setAttribute = function ( name, attribute ) {

				if ( name === 'aAsset' ) { merged.push( this ); if ( failure === 'geometry' && merged.length === 2 ) throw Error( 'controlled merged geometry failure' ); }
				return originalAttribute.call( this, name, attribute );

			};
			BufferGeometry.prototype.dispose = function () { disposed.push( this ); return originalDispose.call( this ); };
			ScannedDebris.prototype._createMaterial = function () {

				if ( failure === 'material' ) throw Error( 'controlled material failure' );
				const material = originalMaterial.call( this ), dispose = material.dispose.bind( material );
				material.dispose = () => { materialDisposes ++; dispose(); };
				return material;

			};
			try {

				const debris = fixture();
				if ( failure === 'publish' ) debris.parent.add = function ( mesh ) {

					Group.prototype.add.call( this, mesh ); if ( ++ added === 2 ) throw Error( 'controlled mesh publication failure' );

				};
				n.finishExcept(); await debris.promise; await tick();
				assert.equal( textures.length - firstTexture, 3 ); assertDiscarded( debris, firstTexture );
				assert.equal( merged.length, failure === 'geometry' ? 2 : 3 );
				assert.deepEqual( disposed, merged, 'Every partially or fully built merged geometry is disposed exactly once' );
				assert.equal( materialDisposes, failure === 'publish' ? 1 : 0 );
				assert.equal( added, failure === 'publish' ? 2 : 0 ); assert.equal( errors.length, errorCount + 1 );

			} finally {

				BufferGeometry.prototype.setAttribute = originalAttribute; BufferGeometry.prototype.dispose = originalDispose;
				ScannedDebris.prototype._createMaterial = originalMaterial;

			}

		}
		for ( const [ texture, destroyed ] of sharedTextures ) assert.equal( texture.destroyed, destroyed, 'Failure cleanup must not touch earlier/shared textures' );
		assert.equal( closed.length, bitmaps.length, 'Every decoder bitmap still closes on failures and late results' );
		checks.push( 'Scanned-debris request, parse, atlas-pack/upload/mipmap, geometry, material and publication failures destroy every owned resource exactly once, remove partial scene children and keep readiness false; late branches and disposal cannot resurrect resources or leak rejections, and shared textures remain untouched' );

	} finally { console.error = originalError; failUploadLabel = failMipLabel = null; }
}

{
	const n = network(); let files = 0, images = 0;
	globalThis.__debrisFile = url => { files ++; return glbs.get( url ); };
	globalThis.__debrisImage = () => { images ++; return { width: 1, height: 1, data: Uint8Array.of( 1, 2, 3, 255 ) }; };
	try { const debris = fixture(); await debris.promise; assert.equal( debris.ready, true ); assert.equal( files, 4 ); assert.equal( images, 12 ); assert.equal( n.records.length, 0 ); }
	finally { delete globalThis.__debrisFile; delete globalThis.__debrisImage; }
	let reads = 0, decoded = 0;
	globalThis.__assetFile = url => { reads ++; return url.endsWith( 'props.json' ) ? jsonBytes( info ) : url.endsWith( 'props.bin' ) ? bin : Uint8Array.of( 1 ).buffer; };
	globalThis.__assetImage = () => { decoded ++; return { width: 1, height: 1, data: Uint8Array.of( 1, 2, 3, 255 ) }; };
	try { const { loadStallAssets } = await stallModule(); await loadStallAssets(); assert.equal( reads, 60 ); assert.equal( decoded, 58 ); assert.equal( n.records.length, 0 ); }
	finally { delete globalThis.__assetFile; delete globalThis.__assetImage; }
	checks.push( 'Existing debris file/image hooks and shared stall file/image hooks still work without any fetch or native decoder' );
}

{
	// Exercise the actual two stall constructors through their new completion
	// yields. Geometry uses the unchanged public kit; image/GPU boundaries remain
	// tiny mocks, and vendor characters stay deferred.
	const actualBin = arrayBuffer( await readFile( new URL( '../public/models/props/props.bin', import.meta.url ) ) );
	globalThis.__assetFile = url => url.endsWith( 'props.json' ) ? jsonBytes( sourceInfo ) : url.endsWith( 'props.bin' ) ? actualBin : Uint8Array.of( 1 ).buffer;
	globalThis.__assetImage = () => ( { width: 1, height: 1, data: Uint8Array.of( 1, 2, 3, 255 ) } );
	const previousScheduler = globalThis.scheduler, waits = [], errors = [], originalError = console.error;
	globalThis.scheduler = { yield() { const wait = gate(); waits.push( wait ); return wait.promise; } };
	console.error = ( ...args ) => errors.push( args );
	try {

		const { FishStand } = await import( '../src/game/FishStand.js' );
		const { Chandlery } = await import( '../src/game/Chandlery.js' );
		const options = { scene: new Group(), terrain: { heightAt: () => 0 }, colliders: null, deferCharacters: true };
		const fish = new FishStand( options ), shop = new Chandlery( options );
		let fishReady = false, shopReady = false;
		fish.ready.then( () => { fishReady = true; } ); shop.ready.then( () => { shopReady = true; } );
		const until = async condition => { for ( let i = 0; i < 200 && ! condition(); i ++ ) await tick(); assert( condition(), 'Expected cooperative stall boundary' ); };
		for ( let i = 0; i < 7; i ++ ) { await until( () => waits.length === i + 1 ); assert( ! fishReady && ! shopReady ); waits[ i ].resolve(); }
		await until( () => waits.length === 9 );
		assert( ! fishReady && ! shopReady );
		assert.equal( fish.group.getObjectByName( 'FishStandStall' ), undefined ); assert.equal( shop.group.getObjectByName( 'ChandleryStall' ), undefined );
		waits[ 7 ].resolve(); await fish.ready;
		assert.equal( fishReady, true ); assert.equal( shopReady, false ); assert( fish.group.getObjectByName( 'FishStandStall' ) );
		waits[ 8 ].resolve(); await shop.ready; assert.equal( shopReady, true ); assert( shop.group.getObjectByName( 'ChandleryStall' ) );
		assert.deepEqual( errors, [] );
		// The existing fallback remains inside .ready's catch. It cannot acquire
		// the physical-ready mesh name checked by the formal entry gate.
		globalThis.scheduler = { yield: async () => { throw Error( 'controlled stall completion failure' ); } };
		const failedFish = new FishStand( options ), failedShop = new Chandlery( options );
		await Promise.all( [ failedFish.ready, failedShop.ready ] );
		assert.equal( errors.length, 2 );
		assert.equal( failedFish.group.getObjectByName( 'FishStandStall' ), undefined ); assert.equal( failedShop.group.getObjectByName( 'ChandleryStall' ), undefined );
		checks.push( 'Actual FishStand and Chandlery attach their unchanged kits in separate tasks; each ready promise waits for its own mesh, and scheduling failures retain existing fallback/error gates without the physical-ready mesh name' );

	} finally {

		console.error = originalError;
		if ( previousScheduler === undefined ) delete globalThis.scheduler; else globalThis.scheduler = previousScheduler;
		delete globalThis.__assetFile; delete globalThis.__assetImage;

	}
}
await tick(); assert.deepEqual( unhandled, [] );
console.log( JSON.stringify( { status: 'PASS_SHORE_ASSET_PREFETCH', checks, method: 'Actual production loaders, real debris GLBs and prop-layer manifest, controlled network/image/GPU boundaries; no browser or native GPU timing claim' }, null, 2 ) );
