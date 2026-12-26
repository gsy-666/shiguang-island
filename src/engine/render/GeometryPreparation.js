import { GPU } from '../gpu/GPU.js';
import { StaticDrawUsage } from '../constants.js';

const defaultYield = () => globalThis.scheduler?.yield?.() ?? new Promise( resolve => setTimeout( resolve, 0 ) );
const align4 = bytes => Math.ceil( bytes / 4 ) * 4;
// Restrict this experiment to source arrays that the renderer uploads directly.
// Small integer attributes requiring a float conversion keep their normal path.
const directAttribute = ( attr, src ) => src.array instanceof Float32Array || src.array instanceof Uint32Array || src.array instanceof Int32Array ||
	( ! attr.isInterleavedBufferAttribute && [ 2, 4 ].includes( attr.itemSize ) && [ Uint8Array, Int8Array, Uint16Array, Int16Array ].some( Type => src.array instanceof Type ) );

// Entry-only pre-upload: each existing renderer helper completes its whole
// buffer synchronously. No partial cache entry or preparation scope crosses an
// await, and no simulation/render hook runs. Single-write stalls remain possible.
export async function prepareGeometry( renderer, objects, { yieldTask = defaultYield, budgetMs = 4, maxBatchBytes = 2 * 1024 * 1024, signal } = {} ) {
	if ( ! Number.isFinite( budgetMs ) || budgetMs <= 0 || ! Number.isFinite( maxBatchBytes ) || maxBatchBytes <= 0 ) throw new RangeError( 'Geometry preparation budgets must be positive' );
	const device = GPU.device, queue = GPU.queue;
	const check = () => {
		if ( signal?.aborted ) throw signal.reason ?? Object.assign( new Error( 'Geometry preparation aborted' ), { name: 'AbortError' } );
		if ( renderer.preparation || renderer.precompiling ) throw new Error( 'Geometry preparation requires closed pipeline scopes' );
		if ( GPU.device !== device || GPU.queue !== queue ) throw new Error( 'GPU changed during geometry preparation' );
	};
	check();
	const started = performance.now();
	const stats = { objects: 0, buffers: 0, uploadedBytes: 0, reused: 0, skipped: 0, yields: 0, drains: 0, maxTaskMs: 0, maxUploadMs: 0, workMs: 0, drainMs: 0, elapsedMs: 0 };
	let taskStarted = started, batchBytes = 0;
	const records = new Map(), selected = [];
	// Observe every selected geometry before the first await so disposal of a
	// later object cannot recreate its cache when its turn eventually arrives.
	for ( const object of new Set( objects ) ) {
		const geometry = object?.geometry;
		if ( ! geometry || ! object.material ) continue;
		let record = records.get( geometry );
		if ( ! record ) {
			record = { disposed: false, seen: new Set(), indexSeen: false };
			record.dispose = () => { record.disposed = true; };
			geometry.addEventListener?.( 'dispose', record.dispose ); records.set( geometry, record );
		}
		selected.push( { object, geometry, record } );
	}
	const endTask = () => {
		const ms = performance.now() - taskStarted;
		stats.workMs += ms; stats.maxTaskMs = Math.max( stats.maxTaskMs, ms );
	};
	const pause = async () => {
		endTask();
		if ( batchBytes ) {
			const at = performance.now(); await queue.onSubmittedWorkDone();
			stats.drainMs += performance.now() - at; stats.drains ++; batchBytes = 0;
		}
		check(); stats.yields ++; await yieldTask(); check(); taskStarted = performance.now();
	};
	const due = () => batchBytes >= maxBatchBytes || performance.now() - taskStarted >= budgetMs;
	const upload = ( bytes, write ) => {
		const at = performance.now(); write();
		stats.maxUploadMs = Math.max( stats.maxUploadMs, performance.now() - at );
		stats.buffers ++; stats.uploadedBytes += bytes; batchBytes += bytes;
	};
	try {
		for ( const { object, geometry, record } of selected ) {
			check(); stats.objects ++;
			if ( record.disposed || object.geometry !== geometry ) { stats.skipped ++; continue; }
			const materials = Array.isArray( object.material ) ? object.material.slice() : [ object.material ];
			for ( const material of materials ) {
				if ( ! material ) continue;
				const layout = renderer._cachedLayout( object, geometry, material );
				for ( const { attr } of layout.buffers ) {
					check();
					const currentMaterial = Array.isArray( object.material ) ? object.material.includes( material ) : object.material === material;
					const currentAttribute = object.instanceMatrix === attr || object.instanceColor === attr || Object.values( geometry.attributes ).includes( attr );
					if ( record.disposed || object.geometry !== geometry || ! currentMaterial || ! currentAttribute ) { stats.skipped ++; continue; }
					const src = attr.isInterleavedBufferAttribute ? attr.data : attr;
					if ( record.seen.has( src ) ) continue;
					record.seen.add( src );
					if ( renderer.geometries.get( geometry )?.buffers.has( src ) ) { stats.reused ++; continue; }
					if ( src.gpuBuffer || ( src.usage !== undefined && src.usage !== StaticDrawUsage ) || ! directAttribute( attr, src ) ) { stats.skipped ++; continue; }
					upload( align4( src.array.byteLength ), () => renderer._attributeBuffer( geometry, attr ) );
					if ( due() ) await pause();
				}
			}
			check();
			if ( ! record.disposed && object.geometry === geometry && ! record.indexSeen ) {
				record.indexSeen = true;
				const index = geometry.index;
				if ( index ) {
					if ( renderer.geometries.get( geometry )?.index ) stats.reused ++;
					else if ( index.gpuBuffer || ( index.usage !== undefined && index.usage !== StaticDrawUsage ) || ! ( index.array instanceof Uint16Array || index.array instanceof Uint32Array ) ) stats.skipped ++;
					else upload( align4( index.array.byteLength ), () => renderer._indexBuffer( geometry ) );
				}
			}
			if ( due() ) await pause();
		}
		if ( batchBytes ) await pause();
		endTask(); stats.elapsedMs = performance.now() - started;
		return stats;
	} finally {
		for ( const [ geometry, record ] of records ) geometry.removeEventListener?.( 'dispose', record.dispose );
	}
}
