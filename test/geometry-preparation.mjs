import assert from 'node:assert/strict';
import { prepareGeometry } from '../src/engine/render/GeometryPreparation.js';
import { MeshRenderer } from '../src/engine/render/MeshRenderer.js';
import { GPU } from '../src/engine/gpu/GPU.js';
import { BufferGeometry } from '../src/engine/geometry/BufferGeometry.js';
import { BufferAttribute, InterleavedBuffer, InterleavedBufferAttribute, InstancedBufferAttribute } from '../src/engine/geometry/BufferAttribute.js';
import { DynamicDrawUsage } from '../src/engine/constants.js';

globalThis.GPUBufferUsage ??= { VERTEX: 32, INDEX: 16, COPY_DST: 8 };
const writes = [], allocations = [], order = [], checks = [];
const device = { createBuffer( descriptor ) {
 const buffer = { ...descriptor, bytes: new Uint8Array( descriptor.size ), destroyed: false, destroy() { this.destroyed = true; } };
 allocations.push( buffer ); return buffer;
} };
const queue = {
 writeBuffer( buffer, offset, data, dataOffset = 0, size ) {
  assert.equal( buffer.destroyed, false );
  const input = ArrayBuffer.isView( data ) ? new Uint8Array( data.buffer, data.byteOffset, data.byteLength ) : new Uint8Array( data );
  const value = input.subarray( dataOffset, dataOffset + ( size ?? input.byteLength ) );
  buffer.bytes.set( value, offset ); writes.push( { buffer, offset, size: value.byteLength } ); order.push( 'write' );
 },
 async onSubmittedWorkDone() { order.push( 'drain' ); },
};
GPU.device = device; GPU.queue = queue;
let materialID = 0;
const material = attributes => ( { id: ++materialID, version: 0, attributes: attributes ?? {}, vertexColors: false } );
const mesh = ( geometry, materials = material() ) => ( { isMesh: true, geometry, material: materials } );
const plain = () => {
 const geometry = new BufferGeometry();
 geometry.setAttribute( 'position', new BufferAttribute( new Float32Array( [ -1, 0, 0, 1, 0, 0, 0, 1, 0 ] ), 3 ) );
 return geometry;
};
const renderer = new MeshRenderer(), geometry = plain();
const backing = new Float32Array( [ 99, 98, 0, 0, 1, 0, 0, 1, 0, 0, 1, 97 ] );
geometry.setAttribute( 'normal', new BufferAttribute( backing.subarray( 2, 11 ), 3 ) );
const interleaved = new InterleavedBuffer( new Float32Array( [ 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5 ] ), 4 );
geometry.setAttribute( 'uv', new InterleavedBufferAttribute( interleaved, 2, 0 ) );
geometry.setAttribute( 'extra', new InterleavedBufferAttribute( interleaved, 2, 2 ) );
geometry.setAttribute( 'skinIndex', new BufferAttribute( new Uint32Array( 12 ), 4 ) );
geometry.setAttribute( 'skinWeight', new BufferAttribute( new Float32Array( 12 ).fill( .25 ), 4 ) );
geometry.setAttribute( 'dynamic', new BufferAttribute( new Float32Array( 12 ), 4 ).setUsage( DynamicDrawUsage ) );
geometry.setAttribute( 'converted', new BufferAttribute( new Uint8Array( 9 ), 3, true ) );
const storage = new BufferAttribute( new Float32Array( 9 ), 3 ); storage.gpuBuffer = { getGPU() { throw Error( 'Storage must remain untouched' ); } };
geometry.setAttribute( 'storage', storage );
geometry.setIndex( new BufferAttribute( new Uint16Array( [ 0, 1, 2 ] ), 1 ) );
const m = material( { extra: 'vec2f', skinIndex: 'vec4u', skinWeight: 'vec4f', dynamic: 'vec4f', converted: 'vec3f', storage: 'vec3f' } );
const object = mesh( geometry, [ m, m ] ); object.isInstancedMesh = true;
object.instanceMatrix = new InstancedBufferAttribute( new Float32Array( 32 ), 16 );
object.instanceColor = new InstancedBufferAttribute( new Float32Array( 6 ).fill( .5 ), 3 );
const sameSourceOtherGeometry = plain(); sameSourceOtherGeometry.setAttribute( 'position', geometry.attributes.position );
const stats = await prepareGeometry( renderer, [ object, object, mesh( sameSourceOtherGeometry ) ], { budgetMs: 1000, maxBatchBytes: 64, yieldTask: async () => { assert.equal( order.at( -1 ), 'drain' ); order.push( 'yield' ); } } );
assert( stats.yields > 0 ); assert.equal( stats.yields, stats.drains ); assert.equal( stats.buffers, 9 ); assert.equal( stats.skipped, 3 );
const cached = renderer.geometries.get( geometry );
for ( const attr of [ geometry.attributes.position, geometry.attributes.normal, geometry.attributes.uv, geometry.attributes.skinIndex, geometry.attributes.skinWeight, object.instanceMatrix, object.instanceColor ] ) {
 const src = attr.isInterleavedBufferAttribute ? attr.data : attr, buffer = cached.buffers.get( src ).buffer;
 assert.deepEqual( buffer.bytes.subarray( 0, src.array.byteLength ), new Uint8Array( src.array.buffer, src.array.byteOffset, src.array.byteLength ) );
}
assert.deepEqual( [ ...cached.index.buffer.bytes.subarray( 0, 8 ) ], [ 0, 0, 1, 0, 2, 0, 0, 0 ] );
assert.notEqual( cached.buffers.get( geometry.attributes.position ).buffer, renderer.geometries.get( sameSourceOtherGeometry ).buffers.get( geometry.attributes.position ).buffer );
assert.equal( stats.uploadedBytes, writes.reduce( ( n, write ) => n + write.size, 0 ) );
const writesBefore = writes.length;
for ( const attr of [ geometry.attributes.position, geometry.attributes.normal, geometry.attributes.uv, geometry.attributes.skinIndex, geometry.attributes.skinWeight, object.instanceMatrix, object.instanceColor ] ) renderer._attributeBuffer( geometry, attr );
renderer._indexBuffer( geometry ); assert.equal( writes.length, writesBefore );
const repeat = await prepareGeometry( renderer, [ object ], { yieldTask: async () => {} } );
assert.equal( repeat.buffers, 0 ); assert.equal( repeat.drains, 0 );
geometry.attributes.normal.array[ 0 ] = 3; geometry.attributes.normal.needsUpdate = true;
renderer._attributeBuffer( geometry, geometry.attributes.normal ); assert.equal( writes.length, writesBefore + 1 );
checks.push( 'Actual MeshRenderer caches preserve every source byte, subarray offsets, odd index padding, interleaved/instanced/skinned layouts and per-geometry ownership; repeated preparation and render hits do not upload again; later versions still upload' );

const changed = plain(), oldNormal = new BufferAttribute( new Float32Array( 9 ), 3 ); changed.setAttribute( 'normal', oldNormal );
const disposed = plain(), replaced = plain(), replacedObject = mesh( replaced ); let once = false;
const mutationRenderer = new MeshRenderer();
await prepareGeometry( mutationRenderer, [ mesh( changed ), mesh( disposed ), replacedObject ], { maxBatchBytes: 1, yieldTask: async () => {
 if ( ! once ) { once = true; changed.setAttribute( 'normal', new BufferAttribute( new Float32Array( 9 ), 3 ) ); disposed.dispose(); replacedObject.geometry = plain(); }
} } );
assert.equal( mutationRenderer.geometries.get( changed ).buffers.has( oldNormal ), false );
assert.equal( mutationRenderer.geometries.has( disposed ), false ); assert.equal( mutationRenderer.geometries.has( replaced ), false );
assert.equal( disposed._listeners.dispose.length, 0 ); assert.equal( replaced._listeners.dispose.length, 0 );
checks.push( 'Attribute replacement and disposal of a later geometry during a yield are skipped; no disposed cache is resurrected and temporary listeners are removed' );

const aborted = new AbortController(), cancelGeometry = plain(), cancelRenderer = new MeshRenderer();
await assert.rejects( prepareGeometry( cancelRenderer, [ mesh( cancelGeometry ) ], { signal: aborted.signal, maxBatchBytes: 1, yieldTask: async () => aborted.abort( Error( 'loading closed' ) ) } ), /loading closed/ );
assert.equal( cancelGeometry._listeners.dispose.length, 1, 'Only existing renderer cache disposal listener remains' );
cancelGeometry.dispose(); assert.equal( cancelRenderer.geometries.has( cancelGeometry ), false );
const closedRenderer = new MeshRenderer(); closedRenderer.preparation = {};
await assert.rejects( prepareGeometry( closedRenderer, [] ), /closed pipeline/ );
await assert.rejects( prepareGeometry( renderer, [], { maxBatchBytes: 0 } ), /budgets/ );
const failedGeometry = plain(), failedRenderer = new MeshRenderer();
const oldDrain = queue.onSubmittedWorkDone; queue.onSubmittedWorkDone = async () => { throw Error( 'queue failed' ); };
try { await assert.rejects( prepareGeometry( failedRenderer, [ mesh( failedGeometry ) ] ), /queue failed/ ); }
finally { queue.onSubmittedWorkDone = oldDrain; }
assert.equal( failedGeometry._listeners.dispose.length, 1 ); failedGeometry.dispose();
const lostGeometry = plain();
await assert.rejects( prepareGeometry( new MeshRenderer(), [ mesh( lostGeometry ) ], { maxBatchBytes: 1, yieldTask: async () => { GPU.device = {}; } } ), /GPU changed/ );
GPU.device = device; lostGeometry.dispose();
checks.push( 'Cancellation, GPU replacement, queue failure and active preparation scopes reject before admission; completed buffers retain normal disposal ownership' );
console.log( JSON.stringify( { status: 'PASS_GEOMETRY_PREPARATION', stats, checks }, null, 2 ) );
