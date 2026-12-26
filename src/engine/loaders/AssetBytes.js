// Optional lossless transport for the formal build. Other entries keep their URLs.
const packed = new Map(), routes = new Map(), integrity = new Map(), events = [];
const absolute = url => new URL(url, document.baseURI).href;

export function enablePackedAssets(paths, originals = {}) {
    for (const path of paths) packed.set(absolute(path), absolute(path + '.gz'));
    for (const path of paths) if (originals[path]) integrity.set(absolute(path), originals[path]);
}

export function enableAssetRoutes(urls) {
    for (const [original, versioned] of Object.entries(urls)) routes.set(absolute(original), absolute(versioned));
}

export function packingDiagnostics() { return events.map(event => ({...event})); }

export async function fetchAssetBytes(url, {signal} = {}) {
    if (globalThis.__assetFile) return globalThis.__assetFile(url);
    const variant = typeof DecompressionStream === 'function' && packed.get(absolute(url));
    const route = !variant && routes.get(absolute(url));
    let res = await fetch(variant || route || url, {signal});
    // A missing sidecar or route can fall back to the original. Other failures
    // stay failures: do not silently double a slow download or bypass an abort.
    const fallback = (variant || route) && [404, 410].includes(res.status);
    if (fallback) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        res = await fetch(url, {signal});
    }
    if (!res.ok) throw new Error('Asset: ' + url + ' ' + res.status);
    let buffer = await res.arrayBuffer();
    const responseBufferBytes = buffer.byteLength;
    if (variant && !fallback) {
        const magic = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
        if (magic[0] === 0x1f && magic[1] === 0x8b) {
            buffer = await new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'), {signal})).arrayBuffer();
        } else if (!res.headers.get('Content-Encoding')?.toLowerCase().includes('gzip')) {
            // Some browser caches return decoded bytes without Content-Encoding.
            // Accept those only when they exactly match the original build asset.
            const original = integrity.get(absolute(url));
            if (!original || buffer.byteLength !== original.rawBytes || !globalThis.crypto?.subtle) throw new Error('Asset: invalid gzip sidecar ' + url);
            const digest = await crypto.subtle.digest('SHA-256', buffer);
            const sha = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
            if (sha !== original.rawSha256) throw new Error('Asset: invalid gzip sidecar ' + url);
        }
        // HTTP Content-Encoding may have already been decoded by the browser.
    }
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (variant) events.push({url: String(url), packed: !fallback, fallback: !!fallback, responseBufferBytes, restoredBytes: buffer.byteLength, at: performance.now()});
    return buffer;
}
