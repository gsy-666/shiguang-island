import assert from 'node:assert/strict';
import { GPU } from '../src/engine/gpu/GPU.js';
import { MeshRenderer } from '../src/engine/render/MeshRenderer.js';
import { BufferGeometry } from '../src/engine/geometry/BufferGeometry.js';
import { BufferAttribute, InterleavedBuffer, InterleavedBufferAttribute } from '../src/engine/geometry/BufferAttribute.js';

// Exercise the production upload/cache path with byte-addressable GPU buffers.
// No native GPU or shader execution is needed to verify the transferred data.
const saved = { device: GPU.device, queue: GPU.queue, usage: globalThis.GPUBufferUsage };
const writes = [], allocations = [], checks = [];
let attempts = 0, failAt = 0;
globalThis.GPUBufferUsage = { VERTEX: 32, INDEX: 16, COPY_DST: 8 };
GPU.device = { createBuffer(descriptor) {
 const buffer = { descriptor, bytes: new Uint8Array(descriptor.size), destroyed: false, destroy() { this.destroyed = true; } };
 allocations.push(buffer);
 return buffer;
} };
GPU.queue = { writeBuffer(buffer, offset, data, dataOffset = 0, size) {
 attempts++;
 if (attempts === failAt) throw new Error('injected upload failure');
 const view = ArrayBuffer.isView(data), elementBytes = view ? (data.BYTES_PER_ELEMENT || 1) : 1;
 const sourceOffset = dataOffset * elementBytes, byteLength = size === undefined ? data.byteLength - sourceOffset : size * elementBytes;
 assert(!buffer.destroyed, 'cannot write a destroyed GPU buffer');
 assert.equal(offset % 4, 0, 'destination offset must align to four bytes');
 assert.equal(byteLength % 4, 0, 'write size must align to four bytes');
 assert(sourceOffset >= 0 && byteLength >= 0 && sourceOffset + byteLength <= data.byteLength, 'source view bounds');
 assert(offset >= 0 && offset + byteLength <= buffer.bytes.byteLength, 'destination bounds');
 const source = new Uint8Array(view ? data.buffer : data, (view ? data.byteOffset : 0) + sourceOffset, byteLength);
 buffer.bytes.set(source, offset);
 writes.push({ buffer, offset, bytes: byteLength, sourceOffset: (view ? data.byteOffset : 0) + sourceOffset });
} };

const bytes = array => new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
const expectBytes = (buffer, array) => assert.deepEqual(buffer.bytes.slice(0, array.byteLength), bytes(array));
const resetWrites = () => { writes.length = 0; attempts = 0; failAt = 0; };
function fixture(array = new Float32Array([1, 2, 3, 4, 5, 6, 7, 8]), itemSize = 1, normalized = false) {
 const renderer = new MeshRenderer(), geometry = new BufferGeometry(), attribute = new BufferAttribute(array, itemSize, normalized);
 geometry.setAttribute('position', attribute);
 return { renderer, geometry, attribute, upload: () => renderer._attributeBuffer(geometry, attribute) };
}
function changed(attribute, ranges) {
 attribute.clearUpdateRanges();
 for (const [start, count] of ranges) attribute.addUpdateRange(start, count);
 attribute.needsUpdate = true;
}
function check(name, fn) {
 resetWrites(); fn(); checks.push(name);
}

try {
 check('Initial upload fills the complete typed-array view despite pending ranges; unchanged data makes no writes', () => {
  const source = new Float32Array([99, 1, 2, 3, 4, 5, 6, 88]), f = fixture(source.subarray(1, 7), 3);
  f.attribute.addUpdateRange(0, 3);
  const buffer = f.upload();
  expectBytes(buffer, f.attribute.array);
  assert.deepEqual(writes.map(w => [w.offset, w.bytes, w.sourceOffset]), [[0, 24, 4]]);
  resetWrites(); assert.equal(f.upload(), buffer); assert.equal(writes.length, 0);
 });

 check('An aligned changed prefix uploads only that prefix and preserves every untouched GPU byte', () => {
  const f = fixture(), buffer = f.upload(), untouched = buffer.bytes.slice(12);
  f.attribute.array.set([21, 22, 23]); changed(f.attribute, [[0, 3]]); resetWrites();
  assert.equal(f.upload(), buffer);
  assert.deepEqual(writes.map(w => [w.offset, w.bytes]), [[0, 12]]);
  expectBytes(buffer, f.attribute.array); assert.deepEqual(buffer.bytes.slice(12), untouched);
  assert.equal(f.attribute.updateRanges.length, 0);
 });

 check('A complete upload consumes pending ranges before a later unrestricted update', () => {
  const f = fixture(); f.attribute.addUpdateRange(0, 1); const buffer = f.upload();
  assert.equal(f.attribute.updateRanges.length, 0);
  f.attribute.array[6] = 606; f.attribute.needsUpdate = true; resetWrites(); f.upload();
  assert.deepEqual(writes.map(w => [w.offset, w.bytes]), [[0, 32]]); expectBytes(buffer, f.attribute.array);
  changed(f.attribute, [[0, 1]]); f.attribute.needsUpdate = true; resetWrites(); f.upload();
  assert.deepEqual(writes.map(w => [w.offset, w.bytes]), [[0, 32]]); assert.equal(f.attribute.updateRanges.length, 0);
  f.attribute.array[7] = 707; f.attribute.needsUpdate = true; resetWrites(); f.upload();
  assert.deepEqual(writes.map(w => [w.offset, w.bytes]), [[0, 32]]); expectBytes(buffer, f.attribute.array);
 });

 check('Disjoint aligned ranges use the original typed view offset and omit zero-length ranges', () => {
  const source = Float32Array.from({length: 14}, (_, i) => i), f = fixture(source.subarray(1, 13)), buffer = f.upload();
  f.attribute.array[2] = 102; f.attribute.array[9] = 109;
  changed(f.attribute, [[2, 1], [NaN, 0], [9, 1]]); resetWrites(); f.upload();
  assert.deepEqual(writes.map(w => [w.offset, w.bytes, w.sourceOffset]), [[8, 4, 12], [36, 4, 40]]);
  expectBytes(buffer, f.attribute.array);
  changed(f.attribute, [[0, 0]]); resetWrites(); f.upload(); assert.equal(writes.length, 0);
  assert.equal(f.renderer._geometryGPU(f.geometry).buffers.get(f.attribute).version, f.attribute.version);
 });

 check('Invalid or unaligned nonzero ranges fall back to a complete upload before issuing any partial write', () => {
  const cases = [[-1, 2], [0, -1], [.5, 2], [0, 1.5], [NaN, 2], [0, Infinity], [7, 2], [Number.MAX_SAFE_INTEGER, 1]];
  for (const range of cases) {
   const f = fixture(), buffer = f.upload(); f.attribute.array.fill(41);
   changed(f.attribute, [[0, 1], range]); resetWrites(); f.upload();
   assert.deepEqual(writes.map(w => [w.offset, w.bytes]), [[0, 32]], String(range)); expectBytes(buffer, f.attribute.array);
  }
  for (const range of [[1, 2], [0, 1], [3, 1]]) {
   const source = new Uint16Array([99, 1, 2, 3, 4, 88]), f = fixture(source.subarray(1, 5), 2), buffer = f.upload();
   f.attribute.array.fill(321); changed(f.attribute, [range]); resetWrites(); f.upload();
   assert.deepEqual(writes.map(w => [w.offset, w.bytes]), [[0, 8]]); expectBytes(buffer, f.attribute.array);
  }
 });

 check('Native Uint16 attributes support aligned subranges without altering their neighbors', () => {
  const f = fixture(new Uint16Array([1, 2, 3, 4, 5, 6, 7, 8]), 2), buffer = f.upload();
  f.attribute.array.set([300, 400], 2); changed(f.attribute, [[2, 2]]); resetWrites(); f.upload();
  assert.deepEqual(writes.map(w => [w.offset, w.bytes]), [[4, 4]]); expectBytes(buffer, f.attribute.array);
 });

 check('Odd Uint16 index data is padded safely and unchanged indices reuse the existing upload', () => {
  const renderer = new MeshRenderer(), geometry = new BufferGeometry(), index = new BufferAttribute(new Uint16Array([0, 1, 2]), 1);
  geometry.setIndex(index); const ref = renderer._indexBuffer(geometry);
  assert.equal(ref.format, 'uint16'); expectBytes(ref.buffer, index.array);
  assert.deepEqual([...ref.buffer.bytes.slice(6, 8)], [0, 0]); assert.equal(writes.at(-1).bytes, 8);
  resetWrites(); assert.equal(renderer._indexBuffer(geometry), ref); assert.equal(writes.length, 0);
  index.array[2] = 9; index.needsUpdate = true; renderer._indexBuffer(geometry); expectBytes(ref.buffer, index.array);
 });

 check('Converted normalized Uint8 attributes refresh the whole float buffer and invalidate replaced-array conversions', () => {
  const f = fixture(new Uint8Array([0, 127, 255, 64, 128, 192]), 3, true), buffer = f.upload();
  const expected = () => Float32Array.from(f.attribute.array, value => value / 255);
  expectBytes(buffer, expected()); f.attribute.array[0] = 255; changed(f.attribute, [[0, 4]]); resetWrites(); f.upload();
  assert.deepEqual(writes.map(w => [w.offset, w.bytes]), [[0, 24]]); expectBytes(buffer, expected());
  f.attribute.array = new Uint8Array([255, 0, 255, 0, 255, 0]); resetWrites(); f.upload();
  assert.equal(writes.length, 1); expectBytes(buffer, expected());
  f.attribute.array = new Uint8Array([64, 32, 16, 8, 4, 2]);
  const other = new BufferGeometry(); other.setAttribute('position', f.attribute); resetWrites();
  const otherBuffer = f.renderer._attributeBuffer(other, f.attribute); expectBytes(otherBuffer, expected());
  f.upload(); expectBytes(buffer, expected());
 });

 check('Interleaved attributes share one buffer and update precisely the changed interleaved byte range', () => {
  const renderer = new MeshRenderer(), geometry = new BufferGeometry(), data = new InterleavedBuffer(Float32Array.from({length: 16}, (_, i) => i), 8);
  const position = new InterleavedBufferAttribute(data, 4, 0), details = new InterleavedBufferAttribute(data, 4, 4);
  geometry.setAttribute('position', position); geometry.setAttribute('details', details);
  const buffer = renderer._attributeBuffer(geometry, position); assert.equal(renderer._attributeBuffer(geometry, details), buffer); assert.equal(writes.length, 1);
  data.array.set([31, 32, 33, 34], 4); changed(data, [[4, 4]]); resetWrites();
  renderer._attributeBuffer(geometry, details); renderer._attributeBuffer(geometry, position);
  assert.deepEqual(writes.map(w => [w.offset, w.bytes]), [[16, 16]]); expectBytes(buffer, data.array);
 });

 check('Shared sources refresh separate geometry copies after consumed ranges or skipped revisions', () => {
  const f = fixture(), other = new BufferGeometry(); other.setAttribute('position', f.attribute);
  const first = f.upload(), second = f.renderer._attributeBuffer(other, f.attribute);
  assert.notEqual(first, second);
  f.attribute.array[0] = 100; changed(f.attribute, [[0, 1]]); f.upload();
  assert.equal(f.attribute.updateRanges.length, 0);
  f.attribute.array[5] = 500; changed(f.attribute, [[5, 1]]); resetWrites();
  f.renderer._attributeBuffer(other, f.attribute);
  assert.deepEqual(writes.map(w => [w.offset, w.bytes]), [[0, 32]]); expectBytes(second, f.attribute.array);
  resetWrites(); f.upload(); assert.deepEqual(writes.map(w => [w.offset, w.bytes]), [[0, 32]]); expectBytes(first, f.attribute.array);
  f.attribute.array[1] = 200; changed(f.attribute, [[1, 1]]); f.upload(); resetWrites();
  f.renderer._attributeBuffer(other, f.attribute);
  assert.deepEqual(writes.map(w => [w.offset, w.bytes]), [[0, 32]]); expectBytes(second, f.attribute.array);
 });

 check('Growth and array replacement require complete uploads even when the source version is unchanged', () => {
  const f = fixture(new Float32Array([1, 2, 3, 4])), original = f.upload();
  f.attribute.array = new Float32Array([10, 20, 30, 40, 50, 60, 70, 80]); f.attribute.count = 8;
  f.attribute.addUpdateRange(0, 1); resetWrites(); const grown = f.upload();
  assert.notEqual(grown, original); assert(original.destroyed); assert.deepEqual(writes.map(w => [w.offset, w.bytes]), [[0, 32]]); expectBytes(grown, f.attribute.array);
  f.attribute.array = new Float32Array([11, 22, 33, 44, 55, 66, 77, 88]); resetWrites();
  assert.equal(f.upload(), grown); assert.deepEqual(writes.map(w => [w.offset, w.bytes]), [[0, 32]]); expectBytes(grown, f.attribute.array);
  f.attribute.array = new Float32Array([111, 222, 333]); f.attribute.count = 3; resetWrites();
  assert.equal(f.upload(), grown); assert.deepEqual(writes.map(w => [w.offset, w.bytes]), [[0, 12]]); expectBytes(grown, f.attribute.array);
 });

 check('A failed second partial write preserves all pending ranges and the old revision until a successful retry', () => {
  const f = fixture(), buffer = f.upload(), previous = f.attribute.version;
  f.attribute.array[0] = 101; f.attribute.array[5] = 505; changed(f.attribute, [[0, 1], [5, 1]]);
  const ranges = structuredClone(f.attribute.updateRanges); resetWrites(); failAt = 2;
  assert.throws(f.upload, /injected upload failure/); assert.equal(writes.length, 1);
  assert.deepEqual(f.attribute.updateRanges, ranges); assert.equal(f.renderer._geometryGPU(f.geometry).buffers.get(f.attribute).version, previous);
  resetWrites(); f.upload(); expectBytes(buffer, f.attribute.array); assert.equal(writes.length, 2); assert.equal(f.attribute.updateRanges.length, 0);
 });

 check('A failed initial full write retries the whole buffer and geometry disposal frees its uploads', () => {
  const f = fixture(); f.attribute.addUpdateRange(0, 1); failAt = 1;
  assert.throws(f.upload, /injected upload failure/);
  const state = f.renderer._geometryGPU(f.geometry).buffers.get(f.attribute);
  assert.equal(state.version, -1); assert.equal(state.array, undefined); assert.equal(f.attribute.updateRanges.length, 1);
  resetWrites(); const buffer = f.upload(); assert.deepEqual(writes.map(w => [w.offset, w.bytes]), [[0, 32]]); expectBytes(buffer, f.attribute.array);
  f.geometry.dispose(); assert(buffer.destroyed); assert(!f.renderer.geometries.has(f.geometry));
 });
} finally {
 GPU.device = saved.device; GPU.queue = saved.queue;
 if (saved.usage === undefined) delete globalThis.GPUBufferUsage; else globalThis.GPUBufferUsage = saved.usage;
}

console.log(JSON.stringify({passed: checks.length, checks}, null, 2));
