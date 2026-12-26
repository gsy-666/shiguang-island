// Compatible with the original V3 souvenir store on the same browser origin.
// A different port, protocol or hostname has a different IndexedDB; nothing is copied implicitly.
export const KEEPSAKE_DB = 'birthday-island-keepsakes-v1';
export const KEEPSAKE_STORE = 'photos';
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

function imageBlob( blob ) {

	return blob instanceof Blob && blob.size > 0 && blob.size <= MAX_IMAGE_BYTES && /^image\/(jpeg|png|webp)$/i.test( blob.type );

}

export class KeepsakeStore {

	constructor( id, options = {} ) {

		if ( typeof id !== 'string' || ! id ) throw new Error( '纪念照缺少礼物编号。' );
		this.id = id;
		this.db = null;
		this.opening = null;
		try { this.indexedDB = options.indexedDB ?? globalThis.indexedDB; }
		catch ( error ) { this.unavailable = error; }
		this.timeout = options.timeout ?? 6000;

	}

	open() {

		if ( this.db ) return Promise.resolve( this.db );
		if ( this.opening ) return this.opening;
		const opening = new Promise( ( resolve, reject ) => {

			let request, settled = false;
			const finish = ( error, db ) => {

				if ( settled ) { if ( db ) db.close(); return; }
				settled = true;
				clearTimeout( timer );
				if ( error ) reject( error ); else resolve( db );

			};
			const timer = setTimeout( () => finish( new Error( '照片存储没有及时响应，请关闭其他小岛页面后重试。' ) ), this.timeout );
			try {

				if ( this.unavailable || ! this.indexedDB ) throw new Error( '浏览器无法使用照片存储，本次仍可下载图片。' );
				request = this.indexedDB.open( KEEPSAKE_DB, 1 );
				request.onupgradeneeded = () => {

					if ( ! request.result.objectStoreNames.contains( KEEPSAKE_STORE ) ) request.result.createObjectStore( KEEPSAKE_STORE );

				};
				request.onerror = () => finish( request.error || new Error( '无法打开照片存储。' ) );
				request.onblocked = () => finish( new Error( '照片存储暂被其他页面占用，请关闭其他小岛页面后重试。' ) );
				request.onsuccess = () => {

					const db = request.result;
					if ( settled ) { db.close(); return; }
					if ( ! db.objectStoreNames.contains( KEEPSAKE_STORE ) ) {

						db.close();
						finish( new Error( '照片存储结构不可用，本次仍可下载图片。' ) );
						return;

					}
					db.onversionchange = () => {

						db.close();
						if ( this.db === db ) this.db = null;

					};
					db.onclose = () => { if ( this.db === db ) this.db = null; };
					this.db = db;
					finish( null, db );

				};

			} catch ( error ) { finish( error ); }

		} );
		this.opening = opening;
		const clear = () => { if ( this.opening === opening ) this.opening = null; };
		opening.then( clear, clear );
		return opening;

	}

	async get() {

		const db = await this.open();
		return new Promise( ( resolve, reject ) => {

			try {

				const tx = db.transaction( KEEPSAKE_STORE, 'readonly' );
				const request = tx.objectStore( KEEPSAKE_STORE ).get( this.id );
				let record = null;
				request.onsuccess = () => { record = request.result ?? null; };
				request.onerror = () => reject( request.error || new Error( '无法读取纪念照。' ) );
				tx.oncomplete = () => {

					if ( record === null ) { resolve( null ); return; }
					if ( ! imageBlob( record.blob ) || ! Number.isFinite( record.created ) || record.created <= 0 ) {

						reject( new Error( '纪念照记录不完整，可以重新留影。' ) );
						return;

					}
					resolve( record );

				};
				tx.onerror = () => reject( tx.error || new Error( '无法读取纪念照。' ) );
				tx.onabort = () => reject( tx.error || new Error( '纪念照读取已中断。' ) );

			} catch ( error ) { reject( error ); }

		} );

	}

	async listPhotos() {
		const db = await this.open();
		return new Promise( ( resolve, reject ) => {
			const tx = db.transaction( KEEPSAKE_STORE, 'readonly' ), items = [];
			const request = tx.objectStore( KEEPSAKE_STORE ).openCursor();
			request.onsuccess = () => {
				const cursor = request.result;
				if ( ! cursor ) return;
				if ( cursor.key === this.id || typeof cursor.key === 'string' && cursor.key.startsWith( this.id + ':memory:' ) ) {
					const value = cursor.value;
					if ( imageBlob( value?.blob ) && Number.isFinite( value.created ) && value.created > 0 ) items.push( { blob: value.blob, created: value.created } );
				}
				cursor.continue();
			};
			tx.oncomplete = () => resolve( items.sort( ( a, b ) => b.created - a.created ) );
			tx.onabort = tx.onerror = () => reject( tx.error || new Error( '相册暂时无法读取，原照片仍保留。' ) );
		} );
	}

	async put( blob, created = Date.now(), options = {} ) {

		if ( ! imageBlob( blob ) ) throw new Error( '没有可保存的图片，或图片超过 8 MB。' );
		if ( ! Number.isFinite( created ) || created <= 0 ) throw new Error( '纪念照时间无效。' );
		const record = { blob, created };
		if ( options.preserveAlbum ) record.memorialImageSHA256 = Array.from( new Uint8Array( await crypto.subtle.digest( 'SHA-256', await blob.arrayBuffer() ) ), b => b.toString( 16 ).padStart( 2, '0' ) ).join( '' );
		const db = await this.open();
		return new Promise( ( resolve, reject ) => {

			try {

				const tx = db.transaction( KEEPSAKE_STORE, 'readwrite' );
				const store = tx.objectStore( KEEPSAKE_STORE );
				let cause = null;
				if ( options.preserveAlbum ) {
					// Archive the previous latest picture and replace latest atomically.
					// Original V3 key/schema stay unchanged, no automatic photo deletion.
					const previous = store.get( this.id );
					previous.onsuccess = () => {
						const old = previous.result;
						if ( ! imageBlob( old?.blob ) || ! Number.isFinite( old.created ) || old.created <= 0 ) { store.put( record, this.id ); return; }
						if ( old.created === created && old.memorialImageSHA256 === record.memorialImageSHA256 ) return;
						const keys = store.getAllKeys();
						keys.onsuccess = () => {
							let key = this.id + ':memory:' + old.created.toString( 36 ), suffix = 0;
							const archived = keys.result.filter( key => typeof key === 'string' && key.startsWith( this.id + ':memory:' ) );
							if ( archived.length >= 7 ) { cause = new Error( '相册已留满 8 张。新照片仍可下载，原照不会被删除。' ); tx.abort(); return; }
							while ( archived.includes( key ) ) key = this.id + ':memory:' + old.created.toString( 36 ) + '-' + ( ++suffix );
							store.put( old, key );
							store.put( record, this.id );
						};
					};
				} else {
					const request = store.put( record, this.id );
					request.onerror = () => reject( request.error || new Error( '照片没有写入。' ) );
				}
				// Success is reported only after commit; an aborted write keeps the previous image.
				tx.oncomplete = () => resolve( record );
				tx.onerror = () => reject( cause || tx.error || new Error( '照片没有写入。' ) );
				tx.onabort = () => reject( cause || tx.error || new Error( '照片保存已中断，原照片仍保留。' ) );

			} catch ( error ) { reject( error ); }

		} );

	}

	close() {

		this.db?.close();
		this.db = null;

	}

}
