// Older WGSL validators reject smoothstep(high, low, x) when the bounds are
// constants. Express that descending curve with the supported ascending builtin
// instead. Only numeric literal bounds are rewritten; dynamic expressions and
// vector constructors retain their original overload and evaluation.
export function normalizeDescendingSmoothstep( code ) {

	if ( ! code.includes( 'smoothstep' ) ) return code;
	// Preserve offsets and line numbers while hiding WGSL's nested comments.
	let clean = '', block = 0, line = false;
	for ( let i = 0; i < code.length; i ++ ) {

		const c = code[ i ], next = code[ i + 1 ];
		if ( line ) {

			clean += c === '\n' ? c : ' ';
			if ( c === '\n' ) line = false;

		} else if ( c === '/' && next === '*' ) { block ++; clean += '  '; i ++; }
		else if ( block && c === '*' && next === '/' ) { block --; clean += '  '; i ++; }
		else if ( block ) clean += c === '\n' ? c : ' ';
		else if ( c === '/' && next === '/' ) { line = true; clean += '  '; i ++; }
		else clean += c;

	}
	// Decimal literals, including signed/spaced negatives, exponents and f32
	// suffixes. Exclude f16 literals rather than materializing them as f32.
	const num = '[-+]?\\s*(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)(?:[eE][-+]?[0-9]+)?f?';
	const calls = new RegExp( '\\bsmoothstep\\s*\\(\\s*(' + num + ')(\\s*,\\s*)(' + num + ')\\s*,', 'g' );
	const edits = [];
	let match;
	while ( ( match = calls.exec( clean ) ) ) {

		const high = Number( match[ 1 ].replace( /\s|f$/g, '' ) );
		const low = Number( match[ 3 ].replace( /\s|f$/g, '' ) );
		if ( ! Number.isFinite( high ) || ! Number.isFinite( low ) || high <= low ) continue;
		const open = clean.indexOf( '(', match.index );
		let depth = 1, close = open + 1;
		for ( ; close < clean.length && depth; close ++ ) {

			if ( clean[ close ] === '(' ) depth ++;
			else if ( clean[ close ] === ')' ) depth --;

		}
		if ( depth ) continue; // Leave malformed WGSL to its normal diagnostic.
		const first = match.index + match[ 0 ].indexOf( match[ 1 ], open - match.index + 1 );
		const second = first + match[ 1 ].length + match[ 2 ].length;
		edits.push( { at: match.index, end: match.index, text: '(1.0 - ' } );
		edits.push( { at: first, end: first + match[ 1 ].length, text: code.slice( second, second + match[ 3 ].length ) } );
		edits.push( { at: second, end: second + match[ 3 ].length, text: code.slice( first, first + match[ 1 ].length ) } );
		edits.push( { at: close, end: close, text: ')' } );

	}
	if ( ! edits.length ) return code;
	edits.sort( ( a, b ) => a.at - b.at );
	const parts = [];
	let cursor = 0;
	for ( const edit of edits ) {

		parts.push( code.slice( cursor, edit.at ), edit.text );
		cursor = edit.end;

	}
	parts.push( code.slice( cursor ) );
	return parts.join( '' );

}
