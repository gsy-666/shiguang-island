import { TerrainData } from './TerrainData.js';
import { Noise2D } from '../util/Noise.js';
import { WORLD } from './WorldLayout.js';

const PROTOCOL = 'terrain-generation-v1';
const RESOLUTION = 2048;
const floatFields = [ 'heights', 'rock' ];
const byteFields = [ 'sand', 'path', 'gully', 'seagrass', 'rubble', 'scarp' ];
const clock = () => performance.now();

// Only complete data from the original generator is accepted. No blank terrain
// becomes visible while the worker is running, and the large buffers are reused.
function hydrate( data ) {
 if ( ! data || data.res !== RESOLUTION || data.size !== WORLD.terrainSize || data.texel !== data.size / data.res || data.origin !== - data.size / 2 ) throw Error( 'Invalid generated terrain dimensions' );
 const n = data.res * data.res;
 for ( const key of floatFields ) if ( ! ( data[ key ] instanceof Float32Array ) || data[ key ].length !== n ) throw Error( 'Invalid generated terrain field: ' + key );
 for ( const key of byteFields ) if ( ! ( data[ key ] instanceof Uint8Array ) || data[ key ].length !== n ) throw Error( 'Invalid generated terrain field: ' + key );
 for ( const key of [ 'noise', 'noise2', 'noise3' ] ) {
  const noise = data[ key ];
  if ( ! noise || ! ( noise.perm instanceof Uint8Array ) || noise.perm.length !== 512 || ! ( noise.grad instanceof Float32Array ) || noise.grad.length !== 512 ) throw Error( 'Invalid generated noise: ' + key );
 }
 if ( data.mmTile !== 8 || data.mmN !== data.res / 8 || ! Array.isArray( data.mmLevels ) || data.mmLevels.length !== 9 ) throw Error( 'Invalid generated terrain bounds' );
 for ( let i = 0; i < data.mmLevels.length; i ++ ) {
  const level = data.mmLevels[ i ], side = data.mmN >> i;
  if ( level.n !== side || ! ( level.min instanceof Float32Array ) || ! ( level.max instanceof Float32Array ) || level.min.length !== side * side || level.max.length !== side * side ) throw Error( 'Invalid generated terrain bound level' );
 }
 if ( data.mmMin !== data.mmLevels[ 0 ].min || data.mmMax !== data.mmLevels[ 0 ].max || ! Array.isArray( data.rockSites ) || ! Array.isArray( data.pads ) || data.pads.length || ! Array.isArray( data.paths ) || ! data.timings || ! data._F || ! data._out ) throw Error( 'Incomplete generated terrain' );
 // Structured cloning preserves arrays and shared references, but not prototypes.
 for ( const key of [ 'noise', 'noise2', 'noise3' ] ) Object.setPrototypeOf( data[ key ], Noise2D.prototype );
 return Object.setPrototypeOf( data, TerrainData.prototype );
}

function workerResult( worker, seed, timeoutMs ) {
 return new Promise( ( resolve, reject ) => {
  let settled = false, timer;
  const finish = ( error, result ) => {
   if ( settled ) return;
   settled = true;clearTimeout( timer );
   worker.removeEventListener( 'message', message );
   worker.removeEventListener( 'error', failed );
   worker.removeEventListener( 'messageerror', unreadable );
   if ( error ) reject( error );else resolve( result );
  };
  const message = event => {
   const result = event.data;
   if ( result?.protocol !== PROTOCOL || result.seed !== seed ) return finish( Error( 'Unexpected terrain worker response' ) );
   if ( result.type === 'error' ) return finish( Error( 'Terrain worker: ' + result.message ) );
   if ( result.type !== 'ready' ) return finish( Error( 'Incomplete terrain worker response' ) );
   finish( null, result );
  };
  const failed = event => {event.preventDefault?.();finish( Error( event.message || 'Terrain worker startup or generation failed' ) );};
  const unreadable = () => finish( Error( 'Terrain worker message could not be decoded' ) );
  worker.addEventListener( 'message', message );
  worker.addEventListener( 'error', failed );
  worker.addEventListener( 'messageerror', unreadable );
  timer = setTimeout( () => finish( Error( 'Terrain worker timed out' ) ), timeoutMs );
  try {worker.postMessage( { protocol: PROTOCOL, type: 'generate', seed } );} catch ( error ) {finish( error );}
 } );
}

// The synchronous TerrainData constructor stays available for tools and reference
// pages. Vite sees the literal module-worker URL and packages it as a local asset.
export async function createTerrainData( seed = 7, { workerFactory, onDiagnostic, timeoutMs = 60000 } = {} ) {
 if ( ! Number.isFinite( seed ) ) throw new TypeError( 'Terrain seed must be finite' );
 if ( ! Number.isFinite( timeoutMs ) || timeoutMs <= 0 ) throw new TypeError( 'Terrain worker timeout must be positive' );
 const started = clock();let worker = null, failure = null, result = null, terrain = null, hydrationMs = 0;
 try {
  if ( ! workerFactory && typeof Worker !== 'function' ) throw Error( 'Module Worker is unavailable' );
  worker = workerFactory ? workerFactory() : new Worker( new URL( './TerrainGenerationWorker.js', import.meta.url ), { type: 'module', name: 'island-terrain' } );
  result = await workerResult( worker, seed, timeoutMs );
  const hydrationStarted = clock();terrain = hydrate( result.terrain );hydrationMs = clock() - hydrationStarted;
 } catch ( error ) {
  failure = String( error?.message || error );
 } finally {
  // Terminate on success, timeout, malformed data, messageerror and startup error.
  // A failed worker never continues generating alongside the synchronous fallback.
  if ( worker ) try {await worker.terminate();} catch {}
 }
 const fallbackStarted = clock();
 if ( ! terrain ) terrain = new TerrainData( seed );
 terrain.generationDiagnostics = {
  mode: failure ? 'synchronous-fallback' : 'worker', seed, resolution: terrain.res,
  durationMs: clock() - started, generationMs: failure ? clock() - fallbackStarted : result.generationMs,
  hydrationMs, transferBytes: failure ? 0 : result.transferBytes,
  fallbackReason: failure, workerTerminated: !! worker,
 };
 // Diagnostics must not turn a completed, valid island into a second generation.
 try {onDiagnostic?.( terrain.generationDiagnostics );} catch {}
 return terrain;
}
