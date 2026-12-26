import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import { packEntryCharacter, verifyEntryCharacter, ENTRY_CHARACTER_CLIPS, ENTRY_CHARACTER_SOURCE, ENTRY_CHARACTER_PATH } from '../tools/optimization/pack-entry-character.mjs';
import { parseGLB } from '../src/engine/loaders/GLTF.js';
import { Vendor } from '../src/game/Vendor.js';
import { SkinnedModel } from '../src/engine/render/Skinning.js';
import { Group, Vector3 } from '../src/engine/index.js';

const checks = [], root = new URL( '../', import.meta.url );
const sha256 = bytes => createHash( 'sha256' ).update( bytes ).digest( 'hex' );
const arrayBuffer = bytes => bytes.buffer.slice( bytes.byteOffset, bytes.byteOffset + bytes.byteLength );
const source = await readFile( new URL( 'public/' + ENTRY_CHARACTER_SOURCE, root ) );
const artifact = await readFile( new URL( 'public/' + ENTRY_CHARACTER_PATH, root ) );
const originalHash = sha256( source ), packed = packEntryCharacter( source );
assert.deepEqual( packed, artifact ); assert.deepEqual( packEntryCharacter( source ), artifact );
assert.equal( sha256( source ), originalHash, 'Packing must not mutate source bytes' );
assert.equal( originalHash, 'da3efce5a452d3c17f40b8d33bf449f565c0a6bef93602dc3e74364fb64081ca', 'Original full Joe remains unchanged for older clients and authoring' );
const verified = verifyEntryCharacter( source, artifact );
assert.deepEqual( verified, { clips: [ 'gestic_talk_relaxed_01', 'idle_neutral_01', 'wave_01' ], channels: 720, images: 6, skins: 1, meshes: 1 } );
checks.push( 'Committed versioned GLB is deterministic; source Joe is unchanged; the production parser finds identical nodes, scene roots, geometry, materials, textures, skins, images and every retained animation channel' );

const original = parseGLB( arrayBuffer( source ) ), entry = parseGLB( arrayBuffer( artifact ) );
function binOf( bytes ) {

	for ( let offset = 12; offset < bytes.length; offset += 8 + bytes.readUInt32LE( offset ) ) if ( bytes.readUInt32LE( offset + 4 ) === 0x004e4942 ) return bytes.subarray( offset + 8, offset + 8 + bytes.readUInt32LE( offset ) );
	throw Error( 'Missing BIN' );

}
const originalBin = binOf( source ), entryBin = binOf( artifact );
const originalViews = new Set( original.json.bufferViews.map( view => {

	const { byteOffset = 0, ...metadata } = view;
	return JSON.stringify( metadata ) + ':' + sha256( originalBin.subarray( byteOffset, byteOffset + view.byteLength ) );

} ) );
let retainedBytes = 0;
for ( const view of entry.json.bufferViews ) {

	const { byteOffset = 0, ...metadata } = view;
	assert.equal( byteOffset % 4, 0 );
	assert( originalViews.has( JSON.stringify( metadata ) + ':' + sha256( entryBin.subarray( byteOffset, byteOffset + view.byteLength ) ) ), 'Every retained view includes identical stride/target metadata and exact bytes' );
	retainedBytes += view.byteLength;

}
assert.equal( retainedBytes, 3001330 );
checks.push( 'All 3,001,330 retained buffer-view bytes and their stride/target metadata match original views exactly; packed view alignment is preserved' );

// Mutate a small JSON container to exercise fail-closed reference handling.
function rewriteJSON( source, transform ) {

	const json = JSON.parse( source.subarray( 20, 20 + source.readUInt32LE( 12 ) ).toString( 'utf8' ) ); transform( json );
	const text = Buffer.from( JSON.stringify( json ) ), padding = ( 4 - text.length % 4 ) % 4;
	const tail = source.subarray( 20 + source.readUInt32LE( 12 ) ), header = Buffer.from( source.subarray( 0, 20 ) );
	header.writeUInt32LE( 20 + text.length + padding + tail.length, 8 ); header.writeUInt32LE( text.length + padding, 12 );
	return Buffer.concat( [ header, text, Buffer.alloc( padding, 0x20 ), tail ] );

}
assert.throws( () => packEntryCharacter( source, [ 'missing' ] ), /Expected exactly one source clip/ );
assert.throws( () => packEntryCharacter( source, [ 'wave_01', 'wave_01' ] ), /Duplicate requested clip/ );
assert.throws( () => packEntryCharacter( rewriteJSON( source, json => { json.extensionsUsed = [ 'future-extension' ]; } ) ), /Extensions require/ );
assert.throws( () => packEntryCharacter( rewriteJSON( source, json => { json.nodes[ 0 ].extensions = { unknown: {} }; } ) ), /Extension references require/ );
assert.throws( () => packEntryCharacter( rewriteJSON( source, json => { json.buffers[ 0 ].uri = 'external.bin'; } ) ), /embedded buffer/ );
assert.throws( () => packEntryCharacter( rewriteJSON( source, json => { json.meshes[ 0 ].primitives[ 0 ].attributes.POSITION = 999999; } ) ), /Reference outside/ );
assert.throws( () => packEntryCharacter( rewriteJSON( source, json => { json.bufferViews[ 0 ].byteLength = source.length * 2; } ) ), /outside BIN/ );
assert.throws( () => packEntryCharacter( source.subarray( 0, source.length - 4 ) ), /length mismatch/ );
checks.push( 'Missing/duplicate clip requests, unknown extensions, external buffers, invalid references and truncated containers fail before producing a new asset' );

const paths = JSON.parse( await readFile( new URL( 'src/manor-v1/startup-packed.json', root ), 'utf8' ) );
const integrity = JSON.parse( await readFile( new URL( 'src/manor-v1/startup-integrity.json', root ), 'utf8' ) );
for ( const path of [ 'birthday/traveler.glb', ENTRY_CHARACTER_SOURCE, 'models/characters/marta.glb', 'models/props/props.bin', ENTRY_CHARACTER_PATH ] ) assert( paths.includes( path ), 'Existing transport entries must remain: ' + path );
assert.equal( new Set( paths ).size, paths.length );
assert.deepEqual( integrity[ ENTRY_CHARACTER_PATH ], { rawBytes: artifact.length, rawSha256: sha256( artifact ) } );
assert.deepEqual( integrity[ ENTRY_CHARACTER_SOURCE ], { rawBytes: source.length, rawSha256: originalHash } );
const compressed = gzipSync( artifact, { level: 9 } ), originalCompressed = gzipSync( source, { level: 9 } );
assert.deepEqual( gunzipSync( compressed ), artifact );
assert( originalCompressed.length - compressed.length > 1000000 );
const publicFiles = await readdir( new URL( 'public/models/characters/', root ) );
assert( ! publicFiles.includes( 'joe-entry-v1.glb.gz' ), 'The formal build owns gzip sidecars' );
checks.push( 'Both original and versioned URLs remain in the packing manifest with exact integrity; formal-build gzip9 round-trips and saves over one megabyte without adding a public sidecar' );

// Read the real FishStand character expression, replacing only Vite's base-url
// environment. Changes to its clip names or URL must be checked against the file.
const standSource = await readFile( new URL( 'src/game/FishStand.js', root ), 'utf8' );
const expression = standSource.match( /character:\s*(\{[^}]*\})/ )?.[ 1 ];
assert( expression, 'FishStand must declare its character specification' );
const spec = Function( 'return (' + expression.replaceAll( 'import.meta.env', '({ BASE_URL: "/" })' ) + ');' )();
assert.equal( spec.url, '/' + ENTRY_CHARACTER_PATH );
const retainedNames = new Set( entry.animations.map( animation => animation.name ) );
const requiredNames = [ spec.idle, spec.talk, spec.greet, spec.listen ].filter( Boolean );
assert.deepEqual( new Set( requiredNames ), new Set( ENTRY_CHARACTER_CLIPS ) );
assert( requiredNames.every( name => retainedNames.has( name ) ) );

// Use production Vendor entry/update/replay callbacks with only SkinnedModel's
// GPU creation boundary mocked. Its loadGLB call still parses the actual asset.
const originalCreate = SkinnedModel.create, plays = [], reads = [], models = [];
let failOnce = false;
globalThis.document = { baseURI: 'https://entry-character.test/' };
globalThis.__assetFile = async url => {

	reads.push( url ); assert.equal( url, spec.url );
	if ( failOnce ) { failOnce = false; throw Error( 'controlled retry' ); }
	return arrayBuffer( artifact );

};
SkinnedModel.create = async gltf => {

	assert.deepEqual( gltf.animations, entry.animations );
	const model = {
		materials: [ {} ], group: new Group(), current: null, updates: 0, holds: 0,
		clipDuration( name ) { assert( retainedNames.has( name ) ); return gltf.animations.find( animation => animation.name === name ).duration; },
		play( name, options ) { assert( retainedNames.has( name ), 'Runtime requested discarded clip: ' + name ); this.current = name; plays.push( { name, options } ); },
		update() { this.updates ++; }, hold() { this.holds ++; }, dispose() { this.disposed = true; },
	};
	models.push( model ); return model;

};
try {

	const vendor = new Vendor( { name: 'Joe fixture', position: new Vector3(), character: spec, deferCharacter: true } );
	assert.equal( vendor.characterSpec, spec ); assert.equal( vendor.figure.visible, false );
	const first = vendor.startCharacter(); assert.equal( vendor.startCharacter(), first );
	const model = await first; assert.equal( vendor.characterState, 'ready' ); assert.equal( model.current, spec.idle );
	assert.equal( await vendor.startCharacter(), model ); assert.equal( reads.length, 1 );
	vendor.update( .016, new Vector3( 0, 0, 1 ) ); assert.equal( model.current, spec.greet );
	assert.equal( plays.at( -1 ).options.loop, false );
	model.onClipEnd(); assert.equal( model.current, spec.idle );
	vendor.talking = true; vendor.update( .016, new Vector3( 0, 0, 1 ) ); assert.equal( model.current, spec.talk );
	model.onClipEnd(); assert.equal( model.current, spec.talk );
	vendor.talking = false; vendor.update( .016, new Vector3( 0, 0, 1 ) ); assert.equal( model.current, spec.idle );
	vendor.update( .016, new Vector3( 0, 0, 20 ) );
	vendor.update( .016, new Vector3( 0, 0, 1 ) ); assert.equal( model.current, spec.greet, 'Approaching again replays the retained greeting' );
	model.onClipEnd(); assert.equal( model.current, spec.idle );
	vendor.update( .016, new Vector3( 0, 0, 100 ) ); assert.equal( model.holds, 1 );
	assert.deepEqual( new Set( plays.map( play => play.name ) ), new Set( requiredNames ) );
	assert.equal( models.length, 1 );

	failOnce = true;
	const retryVendor = new Vendor( { name: 'Joe retry', position: new Vector3(), character: spec, deferCharacter: true } );
	await assert.rejects( retryVendor.startCharacter(), /controlled retry/ );
	assert.equal( retryVendor.characterState, 'failed' ); assert.equal( retryVendor.characterReady, null );
	await retryVendor.startCharacter(); assert.equal( retryVendor.characterState, 'ready' );
	assert.equal( retryVendor.characterSpec, spec ); assert.equal( retryVendor.character.current, spec.idle );
	assert.equal( reads.length, 3 );
	checks.push( 'The actual FishStand characterSpec and production Vendor cover deferred startup, shared readiness, idle/talk/greeting transitions, clip-end callbacks, repeat greetings, distant holds and failed-load retry using only retained clips' );

} finally { SkinnedModel.create = originalCreate; delete globalThis.__assetFile; }

console.log( JSON.stringify( { status: 'PASS_ENTRY_CHARACTER_PACKING', sourceBytes: source.length, rawBytes: artifact.length, rawSha256: sha256( artifact ), originalGzip9Bytes: originalCompressed.length, gzip9Bytes: compressed.length, savedGzipBytes: originalCompressed.length - compressed.length, verified, checks, method: 'Production GLB parser and Vendor methods with only GPU-model creation mocked; no browser/native GPU or full-story coverage claimed' }, null, 2 ) );
