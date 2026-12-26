import { TerrainData } from './TerrainData.js';

const PROTOCOL = 'terrain-generation-v1';
let busy = false;
self.addEventListener( 'message', event => {
 const request = event.data;
 if ( busy || request?.protocol !== PROTOCOL || request.type !== 'generate' ) return;
 busy = true;
 try {
  if ( ! Number.isFinite( request.seed ) ) throw Error( 'Terrain seed must be finite' );
  const started = performance.now();
  // Identical constructor, seed, 2048 grid, operation order and min/max pyramid.
  const terrain = new TerrainData( request.seed );
  const generationMs = performance.now() - started;
  const buffers = new Set();
  const visit = value => {
   if ( ArrayBuffer.isView( value ) ) buffers.add( value.buffer );
   else if ( value instanceof ArrayBuffer ) buffers.add( value );
   else if ( value && typeof value === 'object' ) for ( const child of Object.values( value ) ) visit( child );
  };
  visit( terrain );
  const transferBytes = [ ...buffers ].reduce( ( total, buffer ) => total + buffer.byteLength, 0 );
  self.postMessage( { protocol: PROTOCOL, type: 'ready', seed: request.seed, terrain, generationMs, transferBytes }, [ ...buffers ] );
 } catch ( error ) {
  self.postMessage( { protocol: PROTOCOL, type: 'error', seed: request.seed, message: String( error?.message || error ) } );
 }
} );
