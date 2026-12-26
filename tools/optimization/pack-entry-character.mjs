import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { parseGLB } from '../../src/engine/loaders/GLTF.js';

export const ENTRY_CHARACTER_CLIPS = Object.freeze( [ 'idle_neutral_01', 'gestic_talk_relaxed_01', 'wave_01' ] );
export const ENTRY_CHARACTER_SOURCE = 'models/characters/joe.glb';
export const ENTRY_CHARACTER_PATH = 'models/characters/joe-entry-v1.glb';
const sha256 = bytes => createHash( 'sha256' ).update( bytes ).digest( 'hex' );
const arrayBuffer = bytes => bytes.buffer.slice( bytes.byteOffset, bytes.byteOffset + bytes.byteLength );
const bufferOf = bytes => bytes instanceof ArrayBuffer ? Buffer.from( bytes ) : Buffer.from( bytes.buffer, bytes.byteOffset, bytes.byteLength );

function readContainer( bytes ) {

	const source = bufferOf( bytes );
	assert( source.length >= 20 && source.readUInt32LE( 0 ) === 0x46546c67, 'Expected a GLB container' );
	assert.equal( source.readUInt32LE( 4 ), 2, 'Expected GLB version 2' );
	assert.equal( source.readUInt32LE( 8 ), source.length, 'GLB length mismatch' );
	let json, bin;
	for ( let offset = 12; offset < source.length; ) {

		assert( offset + 8 <= source.length, 'Truncated GLB chunk header' );
		const size = source.readUInt32LE( offset ), type = source.readUInt32LE( offset + 4 );
		assert( size % 4 === 0 && offset + 8 + size <= source.length, 'Invalid GLB chunk length' );
		const chunk = source.subarray( offset + 8, offset + 8 + size );
		if ( type === 0x4e4f534a ) { assert( ! json && offset === 12, 'Expected one initial JSON chunk' ); json = JSON.parse( chunk.toString( 'utf8' ) ); }
		else if ( type === 0x004e4942 ) { assert( json && ! bin, 'Expected one BIN chunk after JSON' ); bin = chunk; }
		else throw Error( 'Unknown GLB chunk cannot be discarded' );
		offset += size + 8;

	}
	assert( json && bin, 'Expected embedded JSON and BIN chunks' );
	assert( json.buffers?.length === 1 && ! json.buffers[ 0 ].uri, 'Only one embedded buffer is supported' );
	assert( Number.isSafeInteger( json.buffers[ 0 ].byteLength ) && json.buffers[ 0 ].byteLength <= bin.length && bin.length - json.buffers[ 0 ].byteLength < 4, 'Invalid BIN length' );
	const inspectExtensions = object => {

		if ( ! object || typeof object !== 'object' ) return;
		assert( ! object.extensions || Object.keys( object.extensions ).length === 0, 'Extension references require an explicit packing implementation' );
		for ( const value of Object.values( object ) ) inspectExtensions( value );

	};
	assert( ! json.extensionsRequired?.length && ! json.extensionsUsed?.length, 'Extensions require an explicit packing implementation' );
	inspectExtensions( json );
	return { json, bin };

}

function accessorReferences( json ) {

	const refs = [];
	for ( const mesh of json.meshes || [] ) for ( const primitive of mesh.primitives ) {

		for ( const key of Object.keys( primitive.attributes ) ) refs.push( [ primitive.attributes, key ] );
		if ( primitive.indices !== undefined ) refs.push( [ primitive, 'indices' ] );
		for ( const target of primitive.targets || [] ) for ( const key of Object.keys( target ) ) refs.push( [ target, key ] );

	}
	for ( const skin of json.skins || [] ) if ( skin.inverseBindMatrices !== undefined ) refs.push( [ skin, 'inverseBindMatrices' ] );
	for ( const animation of json.animations || [] ) for ( const sampler of animation.samplers ) refs.push( [ sampler, 'input' ], [ sampler, 'output' ] );
	return refs;

}

function viewReferences( json ) {

	const refs = [];
	for ( const accessor of json.accessors ) {

		if ( accessor.bufferView !== undefined ) refs.push( [ accessor, 'bufferView' ] );
		if ( accessor.sparse ) refs.push( [ accessor.sparse.indices, 'bufferView' ], [ accessor.sparse.values, 'bufferView' ] );

	}
	for ( const image of json.images || [] ) {

		assert( image.bufferView !== undefined && image.uri === undefined, 'Only embedded images are supported' );
		refs.push( [ image, 'bufferView' ] );

	}
	return refs;

}

function retainReferenced( items, refs ) {

	const indices = [ ...new Set( refs.map( ( [ object, key ] ) => object[ key ] ) ) ].sort( ( a, b ) => a - b );
	assert( indices.every( index => Number.isSafeInteger( index ) && index >= 0 && index < items.length ), 'Reference outside source array' );
	const remap = new Map( indices.map( ( index, i ) => [ index, i ] ) );
	for ( const [ object, key ] of refs ) object[ key ] = remap.get( object[ key ] );
	return indices.map( index => items[ index ] );

}

// Retained clips, geometry, images and skinning remain byte-for-byte data copies.
// Only unreachable accessors/views are removed, with their remaining references
// remapped. No decoding, keyframe reduction, resampling or quantization occurs.
export function packEntryCharacter( bytes, clipNames = ENTRY_CHARACTER_CLIPS ) {

	assert( Array.isArray( clipNames ) && clipNames.length > 0 && clipNames.every( name => typeof name === 'string' && name.length ), 'Expected explicit clip names' );
	assert.equal( new Set( clipNames ).size, clipNames.length, 'Duplicate requested clip' );
	const { json, bin } = readContainer( bytes );
	const wanted = new Set( clipNames );
	for ( const name of wanted ) assert.equal( json.animations?.filter( animation => animation.name === name ).length, 1, 'Expected exactly one source clip: ' + name );
	json.animations = json.animations.filter( animation => wanted.has( animation.name ) );
	json.accessors = retainReferenced( json.accessors, accessorReferences( json ) );
	json.bufferViews = retainReferenced( json.bufferViews, viewReferences( json ) );
	const parts = [];
	let length = 0;
	for ( const view of json.bufferViews ) {

		assert.equal( view.buffer, 0, 'External buffer view' );
		const offset = view.byteOffset || 0;
		assert( Number.isSafeInteger( offset ) && offset >= 0 && Number.isSafeInteger( view.byteLength ) && view.byteLength >= 0 && offset + view.byteLength <= json.buffers[ 0 ].byteLength, 'Buffer view outside BIN' );
		const padding = ( 4 - length % 4 ) % 4;
		if ( padding ) { parts.push( Buffer.alloc( padding ) ); length += padding; }
		parts.push( bin.subarray( offset, offset + view.byteLength ) );
		view.byteOffset = length;
		length += view.byteLength;

	}
	json.buffers[ 0 ].byteLength = length;
	const binPadding = ( 4 - length % 4 ) % 4;
	if ( binPadding ) { parts.push( Buffer.alloc( binPadding ) ); length += binPadding; }
	const jsonBytes = Buffer.from( JSON.stringify( json ) );
	const jsonPadding = ( 4 - jsonBytes.length % 4 ) % 4;
	const header = Buffer.alloc( 20 ), binHeader = Buffer.alloc( 8 );
	header.writeUInt32LE( 0x46546c67, 0 ); header.writeUInt32LE( 2, 4 ); header.writeUInt32LE( 28 + jsonBytes.length + jsonPadding + length, 8 );
	header.writeUInt32LE( jsonBytes.length + jsonPadding, 12 ); header.writeUInt32LE( 0x4e4f534a, 16 );
	binHeader.writeUInt32LE( length, 0 ); binHeader.writeUInt32LE( 0x004e4942, 4 );
	return Buffer.concat( [ header, jsonBytes, Buffer.alloc( jsonPadding, 0x20 ), binHeader, ...parts ] );

}

// Compare through the same parser used by Vendor/SkinnedModel, including every
// retained animation channel's interpolation, times, values and duration.
export function verifyEntryCharacter( source, packed, clipNames = ENTRY_CHARACTER_CLIPS ) {

	const before = parseGLB( arrayBuffer( bufferOf( source ) ) ), after = parseGLB( arrayBuffer( bufferOf( packed ) ) );
	for ( const key of [ 'nodes', 'roots', 'meshes', 'skins', 'materials', 'textures', 'images' ] ) assert.deepEqual( after[ key ], before[ key ], 'Changed runtime ' + key );
	const wanted = new Set( clipNames ), expected = before.animations.filter( animation => wanted.has( animation.name ) );
	assert.equal( expected.length, wanted.size, 'Missing requested source clip' );
	assert.deepEqual( after.animations, expected, 'Changed retained animation data' );
	for ( const key of [ 'asset', 'scene', 'scenes', 'nodes', 'materials', 'textures', 'samplers' ] ) assert.deepEqual( after.json[ key ], before.json[ key ], 'Changed scene metadata ' + key );
	return { clips: after.animations.map( animation => animation.name ), channels: after.animations.reduce( ( count, animation ) => count + animation.channels.length, 0 ), images: after.images.length, skins: after.skins.length, meshes: after.meshes.length };

}

async function main() {

	assert( process.argv.slice( 2 ).every( argument => argument === '--check' ), 'Usage: node tools/optimization/pack-entry-character.mjs [--check]' );
	const sourceURL = new URL( '../../public/' + ENTRY_CHARACTER_SOURCE, import.meta.url ), outputURL = new URL( '../../public/' + ENTRY_CHARACTER_PATH, import.meta.url );
	const source = await readFile( sourceURL ), packed = packEntryCharacter( source );
	const verified = verifyEntryCharacter( source, packed );
	if ( process.argv.includes( '--check' ) ) assert.deepEqual( await readFile( outputURL ), packed, 'Versioned entry character is stale' );
	else await writeFile( outputURL, packed );
	console.log( JSON.stringify( { status: process.argv.includes( '--check' ) ? 'PASS_ENTRY_CHARACTER_PACKING' : 'WROTE_ENTRY_CHARACTER', source: fileURLToPath( sourceURL ), output: fileURLToPath( outputURL ), sourceBytes: source.length, sourceSha256: sha256( source ), rawBytes: packed.length, rawSha256: sha256( packed ), sourceGzip9Bytes: gzipSync( source, { level: 9 } ).length, gzip9Bytes: gzipSync( packed, { level: 9 } ).length, verified }, null, 2 ) );

}

if ( process.argv[ 1 ] && import.meta.url === pathToFileURL( process.argv[ 1 ] ).href ) await main();
