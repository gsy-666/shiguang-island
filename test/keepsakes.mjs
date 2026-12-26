import assert from 'node:assert/strict';
import { KeepsakeStore, KEEPSAKE_DB, KEEPSAKE_STORE, MAX_IMAGE_BYTES } from '../src/manor-v1/KeepsakeStore.js';
import { capture, saveImage, PHOTO_MAX_EDGE } from '../src/manor-v1/MemoryPhoto.js';

// Controlled IDB event fixtures verify lifecycle decisions. Actual browser IndexedDB and
// WebGPU pixels are exercised separately through the formal-entry acceptance route.
function database( seed = new Map() ) {

	const state = { records: seed, opens: 0, closed: 0, mode: 'success', transactions: [], lastOpen: null, lastWrite: null };
	const db = {

		objectStoreNames: { contains: name => name === 'photos' },
		close: () => state.closed ++,
		transaction( name, mode ) {

			assert.equal( name, 'photos' );
			const tx = { error: null };
			state.transactions.push( tx );
			tx.objectStore = storeName => {

				assert.equal( storeName, name );
				return {

					get( key ) {

						const request = {};
						queueMicrotask( () => { request.result = state.records.get( key ); request.onsuccess?.(); queueMicrotask( () => tx.oncomplete?.() ); } );
						return request;

					},
					put( record, key ) {

						assert.equal( mode, 'readwrite' );
						const request = {};
						state.lastWrite = { request, tx, record, key };
						queueMicrotask( () => {

							request.onsuccess?.();
							if ( state.mode === 'pending' ) return;
							queueMicrotask( () => {

								if ( state.mode === 'quota' ) { tx.error = new Error( 'QuotaExceededError' ); tx.onerror?.(); tx.onabort?.(); }
								else if ( state.mode === 'abort' ) tx.onabort?.();
								else { state.records.set( key, record ); tx.oncomplete?.(); }

							} );

						} );
						return request;

					},

				};

			};
			return tx;

		},

	};
	state.db = db;
	state.factory = { open( name, version ) {

		assert.equal( name, 'birthday-island-keepsakes-v1' ); assert.equal( version, 1 );
		state.opens ++;
		const request = { result: db };
		state.lastOpen = request;
		queueMicrotask( () => request.onsuccess?.() );
		return request;

	} };
	return state;

}

const id = 'birthday-island-garden-v3';
const legacy = { blob: new Blob( [ 'old-image' ], { type: 'image/jpeg' } ), created: 1700000000000 };
const fixture = database( new Map( [ [ id, legacy ], [ 'different-gift', { ...legacy, created: 1700000000001 } ] ] ) );
const store = new KeepsakeStore( id, { indexedDB: fixture.factory } );
assert.equal( KEEPSAKE_DB, 'birthday-island-keepsakes-v1' ); assert.equal( KEEPSAKE_STORE, 'photos' );
const oldRecords = await Promise.all( [ store.get(), store.get() ] );
assert.equal( fixture.opens, 1, 'concurrent opening shares one database request' );
assert.equal( oldRecords[ 0 ], legacy, 'unchanged V3 record is read using exactly config.id' );
assert.equal( fixture.records.size, 2, 'reading does not rewrite other gifts' );
const nextBlob = new Blob( [ 'new-image' ], { type: 'image/jpeg' } );
fixture.mode = 'pending';
let committed = false;
const write = store.put( nextBlob, 1800000000000 ).then( value => { committed = true; return value; } );
await new Promise( resolve => setImmediate( resolve ) );
assert.equal( committed, false, 'request success alone does not report a committed photo' );
assert.equal( fixture.records.get( id ), legacy );
fixture.records.set( id, fixture.lastWrite.record ); fixture.lastWrite.tx.oncomplete();
const next = await write;
assert.equal( next.blob, nextBlob ); assert.equal( next.created, 1800000000000 );
fixture.mode = 'abort';
await assert.rejects( store.put( legacy.blob ), /中断/ );
assert.equal( fixture.records.get( id ), next, 'aborted replacement preserves previous photo' );
fixture.mode = 'quota';
await assert.rejects( store.put( legacy.blob ), /QuotaExceededError/ );
assert.equal( fixture.records.get( id ), next, 'quota failure preserves previous photo' );
await assert.rejects( store.put( new Blob( [], { type: 'image/jpeg' } ) ), /图片/ );
await assert.rejects( store.put( new Blob( [ 'plain text' ], { type: 'text/plain' } ) ), /图片/ );
await assert.rejects( store.put( new Blob( [ new Uint8Array( MAX_IMAGE_BYTES + 1 ) ], { type: 'image/jpeg' } ) ), /8 MB/ );
fixture.db.onversionchange(); assert.equal( store.db, null ); assert.equal( fixture.closed, 1 );
assert.equal( await store.get(), next ); assert.equal( fixture.opens, 2, 'version changes close old connection and allow reopening' );
store.close(); assert.equal( store.db, null );
assert.equal( await new KeepsakeStore( 'new-gift', { indexedDB: fixture.factory } ).get(), null );
await assert.rejects( new KeepsakeStore( id, { indexedDB: {} } ).get(), /open/ );
await assert.rejects( new KeepsakeStore( id, { indexedDB: { open() { throw new Error( 'SecurityError' ); } } } ).get(), /SecurityError/ );
const indexedDBDescriptor = Object.getOwnPropertyDescriptor( globalThis, 'indexedDB' );
try {

	Object.defineProperty( globalThis, 'indexedDB', { configurable: true, get() { throw new Error( 'SecurityError: opaque origin' ); } } );
	const unavailable = new KeepsakeStore( id );
	await assert.rejects( unavailable.get(), /无法使用照片存储/, 'a throwing browser storage getter must not crash scene construction' );

} finally {

	if ( indexedDBDescriptor ) Object.defineProperty( globalThis, 'indexedDB', indexedDBDescriptor ); else delete globalThis.indexedDB;

}
await assert.rejects( new KeepsakeStore( id, { timeout: 5, indexedDB: { open() { return {}; } } } ).get(), /及时响应/ );
let blockedRequest, closedLate = false;
const blockedStore = new KeepsakeStore( id, { indexedDB: { open() {

	blockedRequest = { result: { close() { closedLate = true; } } };
	queueMicrotask( () => blockedRequest.onblocked() );
	return blockedRequest;

} } } );
await assert.rejects( blockedStore.get(), /其他页面/ );
blockedRequest.onsuccess(); assert( closedLate, 'a blocked open that later succeeds is closed' );
fixture.records.set( id, { blob: null, created: 1 } );
await assert.rejects( store.get(), /记录不完整/ );

const originalDocument = globalThis.document, originalURL = globalThis.URL;
let copied = false, encoded = false, outputCanvas, encodingMode = 'success', downloadClicked = false, removed = false, revoked = 0;
const painted = [];
const context = {

	drawImage( source, x, y, width, height ) { copied = true; assert.equal( source.frame, 'rendered' ); assert( ! encoded ); painted.push( [ width, height ] ); },
	measureText: text => ( { width: [ ...text ].length * 14 } ),
	createLinearGradient: () => ( { addColorStop() {} } ),
	fillRect() {},
	fillText( text ) { painted.push( text ); },

};
globalThis.document = {

	body: { appendChild() {} },
	createElement( type ) {

		if ( type === 'canvas' ) {

			outputCanvas = { width: 0, height: 0, getContext: () => context, toBlob( callback, mime, quality ) {

				assert( copied, 'source was copied synchronously before JPEG encoding' );
				assert.equal( mime, 'image/jpeg' ); assert.equal( quality, .88 ); encoded = true;
				queueMicrotask( () => callback( encodingMode === 'null' ? null : new Blob( [ 'jpeg-fixture' ], { type: mime } ) ) );

			} };
			return outputCanvas;

		}
		assert.equal( type, 'a' );
		return { style: {}, download: '', click() { downloadClicked = true; }, remove() { removed = true; } };

	},

};
try {

	const promise = capture( { width: 3840, height: 2160, frame: 'rendered' }, { recipient: '今天的寿星', souvenir: { title: '星空为你庆祝的夜晚' }, birthdayWishText: 'DO-NOT-EXPORT-PRIVATE-WISH' } );
	assert( copied, 'capture copies pixels before returning its promise' );
	const photo = await promise;
	assert.equal( photo.blob.type, 'image/jpeg' ); assert.equal( photo.width, 1280 ); assert.equal( photo.height, 720 );
	assert( Number.isFinite( photo.created ) );
	assert( painted.includes( '生日快乐，今天的寿星' ) ); assert( painted.includes( '星空为你庆祝的夜晚' ) );
	assert( ! JSON.stringify( painted ).includes( 'DO-NOT-EXPORT-PRIVATE-WISH' ), 'private wishes are never included in the image' );
	encoded = false;
	const portrait = await capture( { width: 1170, height: 2532, frame: 'rendered' }, {}, { maxEdge: 9999 } );
	assert.equal( portrait.height, PHOTO_MAX_EDGE ); assert.equal( portrait.width, 739 );
	await assert.rejects( capture( { width: 0, height: 0 } ), /尚未准备好/ );
	encodingMode = 'null'; encoded = false;
	await assert.rejects( capture( { width: 1280, height: 720, frame: 'rendered' } ), /编码失败/ );
	globalThis.URL = { createObjectURL( blob ) { assert.equal( blob, photo.blob ); return 'blob:test-image'; }, revokeObjectURL( url ) { assert.equal( url, 'blob:test-image' ); revoked ++; } };
	const download = saveImage( photo.blob, '生日纪念.jpg' );
	assert( downloadClicked && removed ); assert.equal( download.url, 'blob:test-image' ); assert( download.downloadSupported );
	download.revoke(); download.revoke(); assert.equal( revoked, 1, 'preview URL can be released safely more than once' );
	assert.throws( () => saveImage( new Blob( [ 'text' ], { type: 'text/plain' } ) ), /导出/ );

} finally {

	globalThis.document = originalDocument;
	globalThis.URL = originalURL;

}

console.log( JSON.stringify( { status: 'pass', legacyDatabase: KEEPSAKE_DB, legacyStore: KEEPSAKE_STORE, exactGiftKey: id, transactionCommit: true, abortedReplacement: true, quotaFailure: true, blockedOpen: true, versionChange: true, synchronousCopy: true, jpegQuality: .88, imageMaxEdge: PHOTO_MAX_EDGE, privateWishExcluded: true, browserPixels: 'requires actual-browser acceptance' } ) );
