const defaultYield = () => new Promise( resolve => setTimeout( resolve, 0 ) );
const abortReason = signal => signal.reason ?? new DOMException( 'Texture preparation cancelled', 'AbortError' );

// One ordered CPU iterator serves synchronous and cooperative callers. Only publish()
// owns GPU resources, and it runs without yielding once every CPU step is complete.
export function createProceduralTexturePreparation( { steps, publish } ) {

	let cached = null, active = null;
	const createJob = ( mode, budgetMs, args ) => ( {
		iterator: steps( ...args ), started: performance.now(), settled: false,
		stats: { mode, budgetMs, steps: 0, yields: 0, activeMs: 0, elapsedMs: 0, maxTaskMs: 0 },
	} );
	const account = ( job, started ) => {
		const ms = performance.now() - started;
		job.stats.activeMs += ms;
		job.stats.maxTaskMs = Math.max( job.stats.maxTaskMs, ms );
	};
	const release = job => {
		job.settled = true;
		job.removeAbort?.();
		if ( active === job ) active = null;
	};
	const fail = ( job, error ) => {
		if ( job.settled ) return;
		release( job );
		job.iterator.return?.();
		job.reject?.( error );
	};
	const finish = ( job, value, taskStarted ) => {
		const texture = publish( value );
		account( job, taskStarted );
		job.stats.elapsedMs = performance.now() - job.started;
		texture.userData.ms = job.stats.elapsedMs;
		texture.userData.preparation = job.stats;
		cached = texture;
		release( job );
		job.resolve?.( texture );
		return texture;
	};
	const get = ( ...args ) => {
		if ( cached ) return cached;
		const job = active ?? createJob( 'sync', 0, args ), started = performance.now();
		try {
			for ( ;; ) {
				const step = job.iterator.next();
				if ( step.done ) return finish( job, step.value, started );
				job.stats.steps ++;
			}
		} catch ( error ) {
			fail( job, error );
			throw error;
		}
	};
	const waitFor = ( job, signal ) => {
		if ( ! signal ) return job.promise;
		return new Promise( ( resolve, reject ) => {
			const abort = () => { signal.removeEventListener( 'abort', abort ); reject( abortReason( signal ) ); };
			signal.addEventListener( 'abort', abort, { once: true } );
			job.promise.then( value => {
				signal.removeEventListener( 'abort', abort ); resolve( value );
			}, error => {
				signal.removeEventListener( 'abort', abort ); reject( error );
			} );
		} );
	};
	const run = async ( job, yieldTask, budgetMs ) => {
		let taskStarted = performance.now();
		try {
			while ( ! job.settled ) {
				const step = job.iterator.next();
				if ( step.done ) { finish( job, step.value, taskStarted ); return; }
				job.stats.steps ++;
				if ( performance.now() - taskStarted >= budgetMs ) {
					account( job, taskStarted );
					job.stats.yields ++;
					await yieldTask( step.value );
					taskStarted = performance.now();
				}
			}
		} catch ( error ) { fail( job, error ); }
	};
	const prepare = async ( { yieldTask = defaultYield, budgetMs = 8, signal } = {}, ...args ) => {
		if ( typeof yieldTask !== 'function' || ! Number.isFinite( budgetMs ) || budgetMs <= 0 ) throw new TypeError( 'Texture preparation requires a yieldTask and positive budgetMs' );
		if ( signal?.aborted ) throw abortReason( signal );
		if ( cached ) return cached;
		if ( active ) return waitFor( active, signal );
		const job = createJob( 'cooperative', budgetMs, args );
		job.promise = new Promise( ( resolve, reject ) => { job.resolve = resolve; job.reject = reject; } );
		active = job;
		// The first caller owns the job; a later caller can cancel its own wait only.
		if ( signal ) {
			const abort = () => fail( job, abortReason( signal ) );
			signal.addEventListener( 'abort', abort, { once: true } );
			job.removeAbort = () => signal.removeEventListener( 'abort', abort );
		}
		void run( job, yieldTask, budgetMs );
		return job.promise;
	};
	return { get, prepare };

}
