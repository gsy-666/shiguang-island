import { prefetchAssetBytes } from './AssetPrefetch.js';

// Network-only descriptions: importing this at entry must not pull in rendering,
// parse geometry, decode images, or change the shore's existing readiness gate.
const BASE = ( ( import.meta.env && import.meta.env.BASE_URL ) || '/' );
export const DEBRIS_BASE = BASE + 'models/debris/';
export const STALL_BASE = BASE + 'models/props/';
export const SCAN_ASSETS = [ 'dead_quiver_trunk', 'dead_quiver_branch_02', 'dead_quiver_branch_01', 'lambis_shell' ];
// Metres per surface repeat and the uv axis followed by boards / ribs.
export const STALL_SURF = [
	{ name: 'weathered_brown_planks', size: 1.8, grain: 'u' },
	{ name: 'weathered_planks', size: 2.0, grain: 'v' },
	{ name: 'worn_corrugated_iron', size: 1.8, grain: 'v' },
	{ name: 'weathered_peeling_timber', size: 1.1, grain: 'v' },
];

export async function prefetchMandatoryShoreAssets( options = {} ) {

	const fetch = url => prefetchAssetBytes( url, options ).then( () => undefined );
	const set = ( names, prefix ) => names.flatMap( name => [ 'a', 'n', 'r' ].map( map => fetch( STALL_BASE + prefix + name + '_' + map + '.jpg' ) ) );
	const infoReady = prefetchAssetBytes( STALL_BASE + 'props.json', options ).then( bytes => JSON.parse( new TextDecoder().decode( bytes ) ) );
	await Promise.all( [
		...SCAN_ASSETS.flatMap( id => [ fetch( DEBRIS_BASE + id + '.glb' ), ...[ 'albedo', 'normal', 'arm' ].map( map => fetch( DEBRIS_BASE + id + '_' + map + '.jpg' ) ) ] ),
		fetch( STALL_BASE + 'props.bin' ), fetch( STALL_BASE + 'signs.png' ),
		...set( STALL_SURF.map( surface => surface.name ), 's_' ),
		infoReady.then( info => Promise.all( set( info.layers, 'p_' ) ) ),
	] );
	// Do not return Promise.all's byte arrays to the entry: consumers release the
	// individual cache entries, and this completion promise retains no payload.

}
