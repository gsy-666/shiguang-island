import { GRAVITY } from '../engine/render/Frame.js';

// Offline wave-propagation field for shoreline waves.
//
// Solves the Eikonal equation |grad T| = 1 / c(x) with the Fast Marching Method, where
// c = sqrt(g * depth) is the shallow-water wave speed (capped offshore). Sources are the
// domain borders initialized with a plane wave travelling along `swellDir`, so wave fronts
// refract naturally around headlands and align with the depth contours near the beach.
//
// Output texture (RGBA float, res x res over the terrain domain):
//   r = arrival time T (s), g,b = propagation direction * exposure (length = exposure 0..1),
//   a = arrival time at the nearest shoreline (extended onto land for swash timing)

class MinHeap {

	constructor( cap ) {

		this.keys = new Float64Array( cap );
		this.vals = new Int32Array( cap );
		this.size = 0;

	}

	push( k, v ) {

		let i = this.size ++;
		const keys = this.keys, vals = this.vals;
		while ( i > 0 ) {

			const p = ( i - 1 ) >> 1;
			if ( keys[ p ] <= k ) break;
			keys[ i ] = keys[ p ]; vals[ i ] = vals[ p ];
			i = p;

		}

		keys[ i ] = k; vals[ i ] = v;

	}

	pop() {

		const keys = this.keys, vals = this.vals;
		const top = vals[ 0 ];
		const k = keys[ -- this.size ], v = vals[ this.size ];
		let i = 0;
		const n = this.size;
		while ( true ) {

			let c = 2 * i + 1;
			if ( c >= n ) break;
			if ( c + 1 < n && keys[ c + 1 ] < keys[ c ] ) c ++;
			if ( keys[ c ] >= k ) break;
			keys[ i ] = keys[ c ]; vals[ i ] = vals[ c ];
			i = c;

		}

		keys[ i ] = k; vals[ i ] = v;
		return top;

	}

}

export function computeShoreField( terrain, options = {} ) {

	const steps = shoreFieldSteps( terrain, options );
	let step;
	do { step = steps.next(); } while ( ! step.done );
	return step.value;

}

// Loading can yield between rows and complete heap operations. The synchronous
// API drains this same iterator, preserving every rounding and heap tie-break.
export async function computeShoreFieldAsync( terrain, options = {}, {
	yieldTask = () => globalThis.scheduler?.yield?.() ?? new Promise( resolve => setTimeout( resolve, 0 ) ),
	budgetMs = 8, signal,
} = {} ) {

	if ( typeof yieldTask !== 'function' ) throw new TypeError( 'Shore field yieldTask must be a function' );
	if ( ! Number.isFinite( budgetMs ) || budgetMs <= 0 ) throw new RangeError( 'Shore field budget must be positive' );
	const abortReason = () => signal.reason ?? Object.assign( new Error( 'Shore field aborted' ), { name: 'AbortError' } );
	const check = () => { if ( signal?.aborted ) throw abortReason(); };
	check();
	const steps = shoreFieldSteps( terrain, options );
	const started = performance.now();
	let workStarted = started, yields = 0, workMs = 0, maxWorkMs = 0, count = 0;
	const yieldOnce = stage => {
		if ( ! signal ) return yieldTask( stage );
		return new Promise( ( resolve, reject ) => {
			const abort = () => { signal.removeEventListener( 'abort', abort ); reject( abortReason() ); };
			signal.addEventListener( 'abort', abort, { once: true } );
			Promise.resolve().then( () => { check(); return yieldTask( stage ); } ).then( value => {
				signal.removeEventListener( 'abort', abort ); resolve( value );
			}, error => {
				signal.removeEventListener( 'abort', abort ); reject( error );
			} );
		} );
	};
	try {
		for ( ;; ) {
			check();
			const step = steps.next(), at = performance.now(), chunkMs = at - workStarted;
			if ( ! step.done ) count ++;
			if ( step.done || chunkMs >= budgetMs ) {
				workMs += chunkMs; maxWorkMs = Math.max( maxWorkMs, chunkMs );
				if ( step.done ) return { ...step.value, scheduling: { yields, workMs, maxWorkMs, elapsedMs: at - started, steps: count } };
				yields ++; await yieldOnce( step.value ); workStarted = performance.now();
			}
		}
	} finally { steps.return(); }

}

function* shoreFieldSteps( terrain, { res = 512, swellDir = [ 0, - 1 ], seaLevel = 0, maxDepth = 25, minDepth = 0.25 } = {} ) {

	const size = terrain.size;
	const origin = terrain.origin;
	const h = size / res;
	const N = res * res;

	const depth = new Float32Array( N );
	const speed = new Float32Array( N );
	for ( let j = 0; j < res; j ++ ) {

		const z = origin + ( j + 0.5 ) * h;
		for ( let i = 0; i < res; i ++ ) {

			const x = origin + ( i + 0.5 ) * h;
			const d = seaLevel - terrain.heightAt( x, z );
			depth[ j * res + i ] = d;
			speed[ j * res + i ] = d > 0 ? Math.sqrt( GRAVITY * Math.min( Math.max( d, minDepth ), maxDepth ) ) : 0;

		}

		yield 'shore-depth-row';
	}

	const T = new Float32Array( N ).fill( Infinity );
	const state = new Uint8Array( N ); // 0 far, 1 trial, 2 known
	const heap = new MinHeap( N * 4 );
	const [ sdx, sdz ] = swellDir;
	const c0 = Math.sqrt( GRAVITY * maxDepth );

	// plane-wave initial condition on the border water cells
	for ( let j = 0; j < res; j ++ ) {
		for ( let i = 0; i < res; i ++ ) {

			if ( i !== 0 && j !== 0 && i !== res - 1 && j !== res - 1 ) continue;
			const k = j * res + i;
			if ( speed[ k ] <= 0 ) continue;
			const x = origin + ( i + 0.5 ) * h, z = origin + ( j + 0.5 ) * h;
			T[ k ] = ( x * sdx + z * sdz ) / c0 + size; // offset keeps T positive
			state[ k ] = 1;
			heap.push( T[ k ], k );

		}
		yield 'shore-border-row';
	}

	const solve = ( i, j ) => {

		const k = j * res + i;
		const c = speed[ k ];
		if ( c <= 0 ) return Infinity;
		const f = h / c;
		const tx = Math.min(
			i > 0 && state[ k - 1 ] === 2 ? T[ k - 1 ] : Infinity,
			i < res - 1 && state[ k + 1 ] === 2 ? T[ k + 1 ] : Infinity );
		const tz = Math.min(
			j > 0 && state[ k - res ] === 2 ? T[ k - res ] : Infinity,
			j < res - 1 && state[ k + res ] === 2 ? T[ k + res ] : Infinity );
		const a = Math.min( tx, tz ), b = Math.max( tx, tz );
		if ( ! isFinite( b ) || b - a >= f ) return a + f;
		return 0.5 * ( a + b + Math.sqrt( 2 * f * f - ( a - b ) * ( a - b ) ) );

	};

	while ( heap.size > 0 ) {
		for ( let pops = 0; pops < 256 && heap.size > 0; pops ++ ) {

			const k = heap.pop();
			if ( state[ k ] === 2 ) continue;
			state[ k ] = 2;
			const i = k % res, j = ( k / res ) | 0;
			const nb = [ [ i - 1, j ], [ i + 1, j ], [ i, j - 1 ], [ i, j + 1 ] ];
			for ( const [ ni, nj ] of nb ) {

				if ( ni < 0 || nj < 0 || ni >= res || nj >= res ) continue;
				const nk = nj * res + ni;
				if ( state[ nk ] === 2 || speed[ nk ] <= 0 ) continue;
				const t = solve( ni, nj );
				if ( t < T[ nk ] ) {

					T[ nk ] = t;
					state[ nk ] = 1;
					heap.push( t, nk );

				}

			}

		}
		yield 'shore-heap';
	}

	// Extend a field onto land one ring of cells per pass (average of the known neighbours + inc).
	// Each pass reads the previous pass only: filling in place while scanning would let values from
	// far away (e.g. the other side of the island) sweep across the land in a single pass.
	const extend = function* ( F, passes, inc ) {

		const prev = new Float32Array( N );
		for ( let pass = 0; pass < passes; pass ++ ) {

			prev.set( F );
			let changed = false;
			for ( let j = 0; j < res; j ++ ) {
				for ( let i = 0; i < res; i ++ ) {

					const k = j * res + i;
					if ( isFinite( prev[ k ] ) ) continue;
					let s = 0, n = 0;
					if ( i > 0 && isFinite( prev[ k - 1 ] ) ) { s += prev[ k - 1 ]; n ++; }
					if ( i < res - 1 && isFinite( prev[ k + 1 ] ) ) { s += prev[ k + 1 ]; n ++; }
					if ( j > 0 && isFinite( prev[ k - res ] ) ) { s += prev[ k - res ]; n ++; }
					if ( j < res - 1 && isFinite( prev[ k + res ] ) ) { s += prev[ k + res ]; n ++; }
					if ( n > 0 ) { F[ k ] = s / n + inc; changed = true; }

				}
				yield 'shore-extend-row';
			}

			if ( ! changed ) break;

		}

	};

	// arrival time at the nearest shoreline, extended unchanged onto land (swash timing)
	const Tshore = new Float32Array( T );
	yield* extend( Tshore, 40, 0 );

	// extend T onto land (so the swash zone has a continuous phase), continuing slowly up the beach
	const Tfilled = new Float32Array( T );
	yield* extend( Tfilled, 24, h / 1.5 );

	// smooth to remove first-order FMM kinks (keeps phase monotonic)
	let Ts = Tfilled;
	for ( let it = 0; it < 3; it ++ ) {

		const out = new Float32Array( N );
		for ( let j = 0; j < res; j ++ ) {
			for ( let i = 0; i < res; i ++ ) {

				const k = j * res + i;
				if ( ! isFinite( Ts[ k ] ) ) { out[ k ] = Ts[ k ]; continue; }
				let s = Ts[ k ] * 4, w = 4;
				for ( const [ di, dj ] of [ [ - 1, 0 ], [ 1, 0 ], [ 0, - 1 ], [ 0, 1 ] ] ) {

					const ni = i + di, nj = j + dj;
					if ( ni < 0 || nj < 0 || ni >= res || nj >= res ) continue;
					const v = Ts[ nj * res + ni ];
					if ( isFinite( v ) ) { s += v; w ++; }

				}

				out[ k ] = s / w;

			}
			yield 'shore-smooth-row';
		}

		Ts = out;

	}

	// directions + exposure
	const data = new Float32Array( N * 4 );
	const sl = Math.hypot( sdx, sdz );
	for ( let j = 0; j < res; j ++ ) {
		for ( let i = 0; i < res; i ++ ) {

			const k = j * res + i;
			const t = Ts[ k ];
			const g = ( a, b ) => ( isFinite( a ) && isFinite( b ) ) ? ( a - b ) : 0;
			const tl = i > 0 ? Ts[ k - 1 ] : t, tr = i < res - 1 ? Ts[ k + 1 ] : t;
			const td = j > 0 ? Ts[ k - res ] : t, tu = j < res - 1 ? Ts[ k + res ] : t;
			let gx = g( tr, tl ), gz = g( tu, td );
			if ( gx === 0 && isFinite( tr ) && isFinite( t ) ) gx = tr - t;
			if ( gz === 0 && isFinite( tu ) && isFinite( t ) ) gz = tu - t;
			const len = Math.hypot( gx, gz ) || 1;
			const dx = gx / len, dz = gz / len;
			// exposure: how directly the local wave direction faces the incoming swell
			const align = ( dx * sdx + dz * sdz ) / sl;
			const exposure = Math.min( 1, Math.max( 0.02, align * 1.4 + 0.1 ) );
			// direction scaled by exposure (length = exposure), alpha = shoreline arrival time
			data[ k * 4 ] = isFinite( t ) ? t : 1e5;
			data[ k * 4 + 1 ] = dx * exposure;
			data[ k * 4 + 2 ] = dz * exposure;
			data[ k * 4 + 3 ] = isFinite( Tshore[ k ] ) ? Tshore[ k ] : ( isFinite( t ) ? t : 1e5 );

		}
		yield 'shore-direction-row';
	}

	return { data, res, cellSize: h, origin, size, depth };

}
