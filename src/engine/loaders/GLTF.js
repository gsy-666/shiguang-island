// Binary glTF (.glb) reader for skinned, animated characters (engine side of loaders; the debris
// scans use the smaller world/debris/GLB.js). Returns plain data, no GPU objects:
//
//   const gltf = await loadGLB( url )            // or parseGLB( arrayBuffer )
//   gltf.nodes[ i ]  = { name, children: [ ... ], t: [ x, y, z ], r: [ x, y, z, w ], s: [ x, y, z ], mesh, skin }
//   gltf.roots       = scene root node indices
//   gltf.meshes[ i ] = [ { attributes: { POSITION: { array, itemSize, normalized }, ... }, indices, material } ]
//   gltf.skins[ i ]  = { joints: [ node indices ], inverseBindMatrices: Float32Array( 16 * n ) }
//   gltf.animations  = [ { name, duration, channels: [ { node, path: 'translation' | 'rotation' | 'scale', times, values } ] } ]
//   gltf.materials   = the glTF material objects (name, pbrMetallicRoughness, normalTexture, alphaMode, ...)
//   gltf.images[ i ] = { bytes: Uint8Array, mimeType }  (decode with decodeImage)
//
// Handled: embedded buffer, interleaved / packed accessors of every component type (normalized
// or not), node TRS/matrix, sparse accessors, morph targets and LINEAR/STEP/CUBICSPLINE animation.
// Not handled: external buffers, Draco / meshopt.
//
// Asset hooks for headless runs (no fetch of relative URLs / no image decoding in Node):
//   globalThis.__assetFile( url ) -> ArrayBuffer, globalThis.__assetImage( bytes, mimeType ) -> { data, width, height }

import { Matrix4, Quaternion, Vector3 } from '../math/index.js';
import { fetchAssetBytes } from './AssetBytes.js';

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const ARRAYS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

export async function loadGLB( url, onPhase = null, preloaded = null ) {

	const buffer = await ( preloaded || fetchAssetBytes( url ) );

	onPhase?.( 'parse-start' );
	const result = parseGLB( buffer );
	onPhase?.( 'parse-end' );
	return result;

}

export function parseGLB( buffer ) {

	const dv = new DataView( buffer );
	if ( dv.getUint32( 0, true ) !== 0x46546C67 ) throw new Error( 'GLB: bad magic' );
	const length = dv.getUint32( 8, true );
	let json = null, bin = null;
	for ( let o = 12; o < length; ) {

		const len = dv.getUint32( o, true ), type = dv.getUint32( o + 4, true );
		if ( type === 0x4E4F534A ) json = JSON.parse( new TextDecoder().decode( new Uint8Array( buffer, o + 8, len ) ) );
		else if ( type === 0x004E4942 ) bin = new Uint8Array( buffer, o + 8, len );
		o += 8 + len;

	}

	if ( ! json ) throw new Error( 'GLB: no JSON chunk' );
	if ( json.extensionsRequired && json.extensionsRequired.length ) throw new Error( 'GLB: unsupported extensions ' + json.extensionsRequired.join( ', ' ) );

	const viewBytes = ( i ) => {

		const bv = json.bufferViews[ i ];
		if ( bv.buffer !== 0 || ! bin ) throw new Error( 'GLB: external buffers are not supported' );
		return new Uint8Array( bin.buffer, bin.byteOffset + ( bv.byteOffset || 0 ), bv.byteLength );

	};

	// accessor -> tightly packed typed array
	const read = ( i ) => {

		const a = json.accessors[ i ];
		const n = COMPONENTS[ a.type ];
		const Arr = ARRAYS[ a.componentType ];
		const out = new Arr( a.count * n );
		if ( a.bufferView !== undefined ) {

			const bv = json.bufferViews[ a.bufferView ];
			const bytes = viewBytes( a.bufferView );
			const base = bytes.byteOffset + ( a.byteOffset || 0 );
			const size = Arr.BYTES_PER_ELEMENT;
			const stride = bv.byteStride || n * size;
			if ( stride === n * size && base % size === 0 ) out.set( new Arr( bytes.buffer, base, a.count * n ) );
			else {

				const src = new DataView( bytes.buffer );
				const get = {
					5120: ( o ) => src.getInt8( o ), 5121: ( o ) => src.getUint8( o ), 5122: ( o ) => src.getInt16( o, true ),
					5123: ( o ) => src.getUint16( o, true ), 5125: ( o ) => src.getUint32( o, true ), 5126: ( o ) => src.getFloat32( o, true ),
				}[ a.componentType ];
				for ( let k = 0; k < a.count; k ++ ) for ( let c = 0; c < n; c ++ ) out[ k * n + c ] = get( base + k * stride + c * size );

			}

		}

		if ( a.sparse ) {
            const sp = a.sparse, I = ARRAYS[sp.indices.componentType];
            const ib = viewBytes(sp.indices.bufferView), vb = viewBytes(sp.values.bufferView);
            const indices = new I(ib.buffer, ib.byteOffset + (sp.indices.byteOffset || 0), sp.count);
            const values = new Arr(vb.buffer, vb.byteOffset + (sp.values.byteOffset || 0), sp.count * n);
            for(let k=0;k<sp.count;k++) {
                if(indices[k]>=a.count) throw Error('GLB: sparse index outside accessor');
                for(let c=0;c<n;c++) out[indices[k]*n+c]=values[k*n+c];
            }
        }
		return { array: out, itemSize: n, normalized: !! a.normalized, componentType: a.componentType };

	};

	// normalized integers -> floats
	const readFloat = ( i ) => {

		const r = read( i );
		if ( r.array instanceof Float32Array ) return r.array;
		const f = new Float32Array( r.array.length );
		const k = r.normalized ? 1 / NORM[ r.componentType ] : 1;
		for ( let j = 0; j < f.length; j ++ ) f[ j ] = Math.max( r.array[ j ] * k, - 1 );
		return f;

	};

    // Morphs retain views of packed/sparse data, avoiding a dense allocation for every shape.
    const morphCache = new Map();
    const readMorph = i => {
        if(morphCache.has(i)) return morphCache.get(i);
        const a=json.accessors[i], n=COMPONENTS[a.type], Arr=ARRAYS[a.componentType];
        if(a.componentType!==5126) throw Error('GLB: morph deltas must be FLOAT');
        let array=null, sparse=null;
        if(a.bufferView!==undefined){
            const bytes=viewBytes(a.bufferView),bv=json.bufferViews[a.bufferView];
            if(bv.byteStride && bv.byteStride!==n*4) array=read(i).array;
            else array=new Arr(bytes.buffer,bytes.byteOffset+(a.byteOffset||0),a.count*n);
        }
        if(a.sparse){
            const sp=a.sparse,ib=viewBytes(sp.indices.bufferView),vb=viewBytes(sp.values.bufferView),I=ARRAYS[sp.indices.componentType];
            sparse={indices:new I(ib.buffer,ib.byteOffset+(sp.indices.byteOffset||0),sp.count),values:new Arr(vb.buffer,vb.byteOffset+(sp.values.byteOffset||0),sp.count*n)};
            if(array) { array=read(i).array; sparse=null; } // sparse overrides a nonzero base, not an additive second target
        }
        const r={array,sparse,count:a.count,itemSize:n};morphCache.set(i,r);return r;
    };

	const m = new Matrix4(), t = new Vector3(), q = new Quaternion(), s = new Vector3();
	const nodes = ( json.nodes || [] ).map( ( n ) => {

		let T = n.translation || [ 0, 0, 0 ], R = n.rotation || [ 0, 0, 0, 1 ], S = n.scale || [ 1, 1, 1 ];
		if ( n.matrix ) {

			m.fromArray( n.matrix ).decompose( t, q, s );
			T = [ t.x, t.y, t.z ]; R = [ q.x, q.y, q.z, q.w ]; S = [ s.x, s.y, s.z ];

		}

		return { name: n.name || '', children: n.children || [], t: T.slice(), r: R.slice(), s: S.slice(), mesh: n.mesh, skin: n.skin, weights: (n.weights || json.meshes?.[n.mesh]?.weights || []).slice() };

	} );

	const meshes = ( json.meshes || [] ).map( ( me ) => me.primitives.map( ( p ) => {

		const attributes = {};
		for ( const k in p.attributes ) attributes[ k ] = read( p.attributes[ k ] );
        const targets=(p.targets||[]).map(target=>Object.fromEntries(Object.entries(target).map(([k,i])=>{
            if(!['POSITION','NORMAL','TANGENT'].includes(k)) throw Error('GLB: unsupported morph semantic '+k);
            return [k,readMorph(i)];
        })));
		return { attributes, targets, targetNames: me.extras?.targetNames || [], defaultWeights: me.weights || [], indices: p.indices !== undefined ? read( p.indices ).array : null, material: p.material, mode: p.mode ?? 4 };

	} ) );

	const skins = ( json.skins || [] ).map( ( sk ) => ( {
		name: sk.name || '',
		joints: sk.joints,
		skeleton: sk.skeleton,
		inverseBindMatrices: sk.inverseBindMatrices !== undefined ? readFloat( sk.inverseBindMatrices ) : identities( sk.joints.length ),
	} ) );

	const animations = ( json.animations || [] ).map( ( an ) => {

		let duration = 0;
		const channels = [];
		for ( const ch of an.channels ) {

			if ( ch.target.node === undefined ) continue;
			const smp = an.samplers[ ch.sampler ];
			const times = readFloat( smp.input );
			let values = readFloat( smp.output );
            const w = ch.target.path === 'weights' ? (json.meshes[nodes[ch.target.node].mesh].primitives[0].targets?.length || 0) : ch.target.path === 'rotation' ? 4 : 3;
            const interpolation=smp.interpolation||'LINEAR';
            if(!['LINEAR','STEP','CUBICSPLINE'].includes(interpolation)) throw Error('GLB: unsupported interpolation '+interpolation);
            if(!w || values.length!==times.length*w*(interpolation==='CUBICSPLINE'?3:1)) throw Error('GLB: invalid animation output width');

			duration = Math.max( duration, times[ times.length - 1 ] );
			channels.push( { node: ch.target.node, path: ch.target.path, times, values, components: w, interpolation, step: interpolation === 'STEP' } );

		}

		// clips exported from a frame range start at t0 > 0: shift to 0
		let t0 = Infinity;
		for ( const c of channels ) t0 = Math.min( t0, c.times[ 0 ] );
		if ( t0 > 0 && t0 < Infinity ) {

			for ( const c of channels ) for ( let k = 0; k < c.times.length; k ++ ) c.times[ k ] -= t0;
			duration -= t0;

		}

		return { name: an.name || 'clip', duration, channels };

	} );

	const images = ( json.images || [] ).map( ( im ) => ( { bytes: im.bufferView !== undefined ? viewBytes( im.bufferView ) : null, mimeType: im.mimeType, uri: im.uri } ) );
	const scene = json.scenes ? json.scenes[ json.scene || 0 ] : null;
	const roots = scene ? scene.nodes : nodes.map( ( _, i ) => i ).filter( ( i ) => ! nodes.some( ( n ) => n.children.includes( i ) ) );

	return { json, nodes, roots, meshes, skins, animations, materials: json.materials || [], textures: json.textures || [], images };

}

function identities( n ) {

	const a = new Float32Array( n * 16 );
	for ( let i = 0; i < n; i ++ ) a[ i * 16 ] = a[ i * 16 + 5 ] = a[ i * 16 + 10 ] = a[ i * 16 + 15 ] = 1;
	return a;

}

// Decoded RGBA8 pixels (top row first) of an embedded image.
export async function decodeImage( bytes, mimeType ) {

	if ( globalThis.__assetImage ) return globalThis.__assetImage( bytes, mimeType );
	const bmp = await createImageBitmap( new Blob( [ bytes ], { type: mimeType } ), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' } );
	const cv = new OffscreenCanvas( bmp.width, bmp.height );
	const ctx = cv.getContext( '2d', { willReadFrequently: true } );
	ctx.drawImage( bmp, 0, 0 );
	const width = bmp.width, height = bmp.height;
	const d = ctx.getImageData( 0, 0, width, height ).data;
	// (read the size first: a closed ImageBitmap reports 0 x 0)
	bmp.close && bmp.close();
	return { data: new Uint8Array( d.buffer, d.byteOffset, d.byteLength ), width, height };

}
