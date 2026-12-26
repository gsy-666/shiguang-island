// Raw 8-bit RGBA PNG decoding. No browser image decoding, colour conversion or
// vertical flip: the exact baked bytes are used by browser and Node tooling.
export async function decodePNG( buffer, { yieldTask = null, rowBudget = 8 } = {} ) {

	if ( ! Number.isInteger( rowBudget ) || rowBudget < 1 || rowBudget > 16 ) throw new RangeError( 'decodePNG: row budget must be 1..16' );
	const u8 = new Uint8Array( buffer ), dv = new DataView( buffer );
	const signature = [ 137, 80, 78, 71, 13, 10, 26, 10 ];
	if ( u8.length < 33 || ! signature.every( ( value, i ) => u8[ i ] === value ) ) throw new Error( 'decodePNG: invalid PNG signature' );
	let p = 8, width = 0, height = 0, ended = false;
	const idat = [];
	while ( p + 12 <= u8.length ) {

		const len = dv.getUint32( p );
		if ( len > u8.length - p - 12 ) throw new Error( 'decodePNG: truncated chunk' );
		const type = String.fromCharCode( u8[ p + 4 ], u8[ p + 5 ], u8[ p + 6 ], u8[ p + 7 ] );
		if ( type === 'IHDR' ) {

			if ( p !== 8 || len !== 13 ) throw new Error( 'decodePNG: invalid header' );
			width = dv.getUint32( p + 8 ); height = dv.getUint32( p + 12 );
			if ( ! width || ! height || width * height > 67108864 ) throw new Error( 'decodePNG: invalid dimensions' );
			if ( u8[ p + 16 ] !== 8 || u8[ p + 17 ] !== 6 || u8[ p + 18 ] !== 0 || u8[ p + 19 ] !== 0 || u8[ p + 20 ] !== 0 ) throw new Error( 'decodePNG: expects 8-bit RGBA, non-interlaced' );

		} else if ( type === 'IDAT' ) idat.push( u8.subarray( p + 8, p + 8 + len ) );
		else if ( type === 'IEND' ) { ended = true; break; }
		p += 12 + len;

	}
	if ( ! width || ! height || ! ended || ! idat.length ) throw new Error( 'decodePNG: incomplete PNG' );
	const stream = new Blob( idat ).stream().pipeThrough( new DecompressionStream( 'deflate' ) );
	const raw = new Uint8Array( await new Response( stream ).arrayBuffer() );
	const stride = width * 4;
	if ( raw.length !== ( stride + 1 ) * height ) throw new Error( 'decodePNG: invalid scanline data' );
	const out = new Uint8Array( stride * height );
	// Fallback work starts in a fresh task and yields at a bounded row budget.
	if ( yieldTask ) await yieldTask();
	for ( let y = 0; y < height; y ++ ) {

		const f = raw[ y * ( stride + 1 ) ];
		const src = y * ( stride + 1 ) + 1, dst = y * stride, prev = dst - stride;
		if ( f > 4 ) throw new Error( 'decodePNG: unsupported filter' );
		if ( f === 0 ) out.set( raw.subarray( src, src + stride ), dst );
		else if ( f === 2 ) {

			if ( y === 0 ) out.set( raw.subarray( src, src + stride ), dst );
			else for ( let x = 0; x < stride; x ++ ) out[ dst + x ] = ( raw[ src + x ] + out[ prev + x ] ) & 255;

		} else {

			for ( let x = 0; x < stride; x ++ ) {

				const a = x >= 4 ? out[ dst + x - 4 ] : 0, b = y > 0 ? out[ prev + x ] : 0, c = x >= 4 && y > 0 ? out[ prev + x - 4 ] : 0;
				let v = raw[ src + x ];
				if ( f === 1 ) v += a;
				else if ( f === 3 ) v += ( a + b ) >> 1;
				else if ( f === 4 ) {

					const pp = a + b - c, pa = Math.abs( pp - a ), pb = Math.abs( pp - b ), pc = Math.abs( pp - c );
					v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;

				}
				out[ dst + x ] = v & 255;

			}

		}
		if ( yieldTask && ( y + 1 ) % rowBudget === 0 && y + 1 < height ) await yieldTask();

	}
	return { width, height, data: out };

}
