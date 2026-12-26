import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { enableAssetRoutes, enablePackedAssets, fetchAssetBytes, packingDiagnostics } from '../src/engine/loaders/AssetBytes.js';
import { prefetchAssetBytes, consumeAssetBytes } from '../src/engine/loaders/AssetPrefetch.js';

const saved = { fetch: globalThis.fetch, document: globalThis.document, hook: globalThis.__assetFile, decompressor: globalThis.DecompressionStream };
globalThis.document = { baseURI: 'https://routes.test/island/manor.html' };
const bytes = Uint8Array.from([255, 216, 255, 225, 0, 10, 69, 120, 105, 102, 0, 0, 7, 9, 255, 226, 0, 16, 73, 67, 67, 95, 80, 82, 79, 70, 73, 76, 69, 0, 255, 217]);
const raw = new TextEncoder().encode('{"kind":"original metadata","layers":["shell","wood"],"revision":7}');
const sha = value => createHash('sha256').update(Buffer.from(value)).digest('hex');
const originals = { rawBytes: raw.byteLength, rawSha256: sha(raw) };
const calls = [], checks = [];
function mock(run) { calls.length = 0; globalThis.fetch = async (url, options) => { calls.push({ url: String(url), originalArgument: url, options }); return run(String(url), options); }; }
async function check(name, run) { await run(); checks.push(name); }
const sameBytes = buffer => assert.deepEqual(new Uint8Array(buffer), bytes);
const route = (original, versioned = 'textures/shore-lossless-v1/' + original.replaceAll('/', '_')) => enableAssetRoutes({ [original]: versioned });
try {
  await check('Optional routes preserve unregistered caller URLs and exact response bytes', async () => {
    mock(() => new Response(bytes)); sameBytes(await fetchAssetBytes('unchanged.jpg'));
    assert.equal(calls[0].url, 'unchanged.jpg'); assert.deepEqual(packingDiagnostics(), []);
  });
  await check('Relative and absolute original URLs resolve to the same versioned path without changing metadata bytes', async () => {
    enableAssetRoutes({ 'models/../models/shell.jpg': '../textures/shore-lossless-v1/shell-123456789abc.jpg' });
    const expected = 'https://routes.test/textures/shore-lossless-v1/shell-123456789abc.jpg';
    for (const original of ['models/shell.jpg', 'https://routes.test/island/models/shell.jpg', new URL('models/shell.jpg', document.baseURI)]) {
      mock(() => new Response(bytes)); const buffer = await fetchAssetBytes(original); sameBytes(buffer); assert.equal(sha(buffer), sha(bytes)); assert.equal(calls[0].url, expected); assert.equal(calls.length, 1);
    }
    mock(() => new Response(bytes)); sameBytes(await fetchAssetBytes('models/shell.jpg?revision=other')); assert.equal(calls[0].url, 'models/shell.jpg?revision=other');
    assert.deepEqual(packingDiagnostics(), [], 'Routes do not appear as gzip events');
  });
  await check('Prefetch and simultaneous consumers retain canonical original URL cache identity', async () => {
    route('shared.jpg'); let finish;
    mock(() => new Promise(resolve => { finish = () => resolve(new Response(bytes)); }));
    const relative = 'shared.jpg', absolute = new URL(relative, document.baseURI).href;
    const early = prefetchAssetBytes(relative), alias = prefetchAssetBytes(absolute);
    assert.equal(early, alias); const one = consumeAssetBytes(relative), two = consumeAssetBytes(absolute);
    assert.equal(calls.length, 1); assert.equal(calls[0].url, 'https://routes.test/island/textures/shore-lossless-v1/shared.jpg'); finish();
    const [prefetched, first, second] = await Promise.all([early, one, two]); assert.equal(first, prefetched); assert.equal(second, prefetched); sameBytes(first);
    const next = consumeAssetBytes(relative); assert.equal(calls.length, 2); finish(); sameBytes(await next);
  });
  for (const status of [404, 410]) await check(status + ' route response falls back once to the original URL with the same signal', async () => {
    const original = 'missing-' + status + '.jpg', controller = new AbortController(); route(original);
    mock(url => url.includes('shore-lossless-v1') ? new Response('', { status }) : new Response(bytes));
    sameBytes(await fetchAssetBytes(original, { signal: controller.signal })); assert.equal(calls.length, 2); assert.equal(calls[1].url, original); assert(calls.every(call => call.options.signal === controller.signal));
  });
  await check('A missing original does not loop or follow its own route again', async () => {
    route('twice-missing.jpg'); mock(() => new Response('', { status: 404 })); await assert.rejects(fetchAssetBytes('twice-missing.jpg'), /twice-missing\.jpg 404/); assert.equal(calls.length, 2); assert.equal(calls[1].url, 'twice-missing.jpg');
  });
  await check('HTTP errors, network failures and response-body failures do not download the original', async () => {
    route('failure.jpg');
    for (const status of [403, 500, 503]) { mock(() => new Response('', { status })); await assert.rejects(fetchAssetBytes('failure.jpg'), new RegExp('failure\\.jpg ' + status)); assert.equal(calls.length, 1); }
    const network = new TypeError('controlled network failure'); mock(() => { throw network; }); await assert.rejects(fetchAssetBytes('failure.jpg'), error => error === network); assert.equal(calls.length, 1);
    const body = new Error('controlled body failure'); mock(() => ({ ok: true, status: 200, arrayBuffer: async () => { throw body; } })); await assert.rejects(fetchAssetBytes('failure.jpg'), error => error === body); assert.equal(calls.length, 1);
  });
  await check('Aborts before fetch, during fetch, after a missing response and during body reading never trigger a retry', async () => {
    route('abort.jpg');
    for (const phase of ['before', 'fetch', 'missing', 'body']) {
      const controller = new AbortController(); if (phase === 'before') controller.abort();
      mock((url, options) => {
        assert.equal(options.signal, controller.signal);
        if (phase === 'before' || phase === 'fetch') { controller.abort(); throw new DOMException('Aborted', 'AbortError'); }
        if (phase === 'missing') { controller.abort(); return new Response('', { status: 404 }); }
        return { ok: true, status: 200, arrayBuffer: async () => { controller.abort(); return bytes.slice().buffer; } };
      });
      await assert.rejects(fetchAssetBytes('abort.jpg', { signal: controller.signal }), { name: 'AbortError' }); assert.equal(calls.length, 1, phase);
    }
  });
  await check('Headless file hook receives the original caller argument before URL or transport processing', async () => {
    route('hook.jpg'); const original = new URL('hook.jpg', document.baseURI); let received;
    globalThis.__assetFile = url => { received = url; return bytes.slice().buffer; }; delete globalThis.document;
    mock(() => { throw Error('Unexpected fetch'); }); sameBytes(await fetchAssetBytes(original)); assert.equal(received, original); assert.equal(calls.length, 0);
    delete globalThis.__assetFile; globalThis.document = { baseURI: 'https://routes.test/island/manor.html' };
  });
  await check('Packed gzip takes precedence and preserves integrity metadata and diagnostic URLs', async () => {
    route('packed.json'); enablePackedAssets(['packed.json'], { 'packed.json': originals });
    mock(() => new Response(gzipSync(raw))); assert.deepEqual(new Uint8Array(await fetchAssetBytes('packed.json')), raw); assert.equal(calls[0].url, 'https://routes.test/island/packed.json.gz');
    const event = packingDiagnostics().at(-1); assert.equal(event.url, 'packed.json'); assert.equal(event.packed, true); assert.equal(event.fallback, false); assert.equal(event.restoredBytes, raw.byteLength); assert.equal(event.responseBufferBytes, gzipSync(raw).byteLength);
    const eventCount = packingDiagnostics().length; mock(() => new Response(raw)); assert.deepEqual(new Uint8Array(await fetchAssetBytes('packed.json')), raw); assert.equal(packingDiagnostics().length, eventCount + 1);
    const corrupt = raw.slice(); corrupt[3] ^= 1; mock(() => new Response(corrupt)); await assert.rejects(fetchAssetBytes('packed.json'), /invalid gzip sidecar packed\.json/); assert.equal(calls.length, 1); assert.equal(packingDiagnostics().length, eventCount + 1);
  });
  await check('Missing gzip falls back directly to original even when a route also exists', async () => {
    route('packed-missing.json'); enablePackedAssets(['packed-missing.json'], { 'packed-missing.json': originals });
    mock(url => url.endsWith('.gz') ? new Response('', { status: 410 }) : new Response(raw)); assert.deepEqual(new Uint8Array(await fetchAssetBytes('packed-missing.json')), raw);
    assert.deepEqual(calls.map(call => call.url), ['https://routes.test/island/packed-missing.json.gz', 'packed-missing.json']); const event = packingDiagnostics().at(-1); assert.equal(event.packed, false); assert.equal(event.fallback, true); assert.equal(event.url, 'packed-missing.json');
    const controller = new AbortController(); mock(() => { controller.abort(); return new Response('', { status: 404 }); }); await assert.rejects(fetchAssetBytes('packed-missing.json', { signal: controller.signal }), { name: 'AbortError' }); assert.equal(calls.length, 1);
  });
  await check('Without a decompressor the route is used, and routed payloads are never gzip-decoded or logged', async () => {
    globalThis.DecompressionStream = undefined; const before = packingDiagnostics().length;
    mock(() => new Response(bytes)); sameBytes(await fetchAssetBytes('packed.json')); assert.equal(calls[0].url, 'https://routes.test/island/textures/shore-lossless-v1/packed.json'); assert.equal(packingDiagnostics().length, before);
    globalThis.DecompressionStream = saved.decompressor; route('opaque.bin'); const opaque = gzipSync(raw); mock(() => new Response(opaque)); assert.deepEqual(Buffer.from(await fetchAssetBytes('opaque.bin')), opaque); assert.equal(packingDiagnostics().length, before);
  });
  console.log(JSON.stringify({ status: 'pass', checks: checks.length, names: checks, scope: 'Actual transport and prefetch modules, mock network, native gzip; no browser or GPU' }, null, 2));
} finally {
  globalThis.fetch = saved.fetch; globalThis.DecompressionStream = saved.decompressor;
  if (saved.document === undefined) delete globalThis.document; else globalThis.document = saved.document;
  if (saved.hook === undefined) delete globalThis.__assetFile; else globalThis.__assetFile = saved.hook;
}
