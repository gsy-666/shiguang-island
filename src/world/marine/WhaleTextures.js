import { Texture } from '../../engine/gpu/Texture.js';
import { generateMipmaps } from '../../engine/gpu/Mipmaps.js';

import { decodeWhalePNG } from './WhaleTextureDecode.js';
export { decodePNG } from './PNGDecoder.js';

export async function loadTexture( url, srgb ) {

	const buf = await fetch( url ).then( ( r ) => { if ( !r.ok ) throw Error( 'Whale texture: ' + r.status ); return r.arrayBuffer(); } );
	const img = await decodeWhalePNG( buf );
	// sampled with the shared anisotropic clamp sampler (was ClampToEdge, trilinear, anisotropy 8)
	const tex = new Texture( {
		label: url.split( '/' ).pop(),
		width: img.width, height: img.height,
		format: srgb ? 'rgba8unorm-srgb' : 'rgba8unorm',
		mips: true,
		usage: [ 'sample', 'copyDst' ],
		sampler: 'anisoClamp',
		data: img.data,
	} );
	tex.decodeDiagnostics = img.decodeDiagnostics;
	tex.getGPU();
	generateMipmaps( tex );
	return tex;

}
