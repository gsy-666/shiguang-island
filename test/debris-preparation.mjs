import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { DebrisPlacer } from '../src/world/debris/DebrisPlacement.js';
import { ScannedDebris } from '../src/world/debris/ScannedDebris.js';
import { PebbleField } from '../src/world/debris/PebbleField.js';
import { Group, Matrix4, Vector3, Mesh, BufferGeometry } from '../src/engine/index.js';
import { KIND } from '../src/world/debris/DebrisShapes.js';
import { Colliders } from '../src/world/Colliders.js';

const checks = [], phases = [ 'village', 'boats', 'logs', 'palms', 'wrack', 'coves', 'mask' ];
const methods = [ '_village', '_boatsAndYards', '_logs', '_palmLitter', '_wrack', '_coves', '_mask' ];
const gate = () => { let resolve; const promise = new Promise( done => { resolve = done; } ); return { promise, resolve }; };
const tick = () => new Promise( resolve => setTimeout( resolve, 0 ) );
const originalMethods = Object.fromEntries( [ '_buildObstacles', ...methods ].map( name => [ name, DebrisPlacer.prototype[ name ] ] ) );
const originalLoad = ScannedDebris.prototype._load;
const originalPebbleMaterial = PebbleField.prototype._createMaterial;
const originalRunSteps = DebrisPlacer.prototype.runSteps;
// Replace only the terrain-material import boundary, whose first use generates
// a large unrelated GPU texture. Every Debris method below is production source.
const sourceURL = new URL( '../src/world/Debris.js', import.meta.url );
const materialStub = 'data:text/javascript,' + encodeURIComponent( 'export const createNatureMaterial = gpu => ({ dispose() { gpu.natureDisposes ++; } });' );
const sourceText = ( await readFile( sourceURL, 'utf8' ) ).replace( /from\s+(['"])([^'"]+)\1/g, ( _, quote, path ) => 'from ' + JSON.stringify( path === './debris/NatureMaterial.js' ? materialStub : new URL( path, sourceURL ).href ) );
const { Debris } = await import( 'data:text/javascript;base64,' + Buffer.from( sourceText ).toString( 'base64' ) );
PebbleField.prototype._createMaterial = function () { return { dispose: () => this.gpu.pebbleMaterialDisposes ++ }; };
const triangle = { p: [ 0, 0, 0, 1, 0, 0, 0, 0, 1 ], n: [ 0, 1, 0, 0, 1, 0, 0, 1, 0 ], uv: [ 0, 0, 1, 0, 0, 1 ], idx: [ 0, 2, 1 ] };

// Replace expensive world population and asynchronous image/GPU work at their
// boundaries. The production placer iterator, seeded RNG, batch assembly,
// contact bake, shadow ranges, PebbleField and ScannedDebris constructor run.
DebrisPlacer.prototype._buildObstacles = function () {};
for ( let i = 0; i < methods.length; i ++ ) DebrisPlacer.prototype[ methods[ i ] ] = function () {

	const name = phases[ i ];
	this.T.phaseLog.push( name );
	if ( this.T.failPhase === name ) throw Error( 'controlled placement failure' );
	const x = this.rand(), z = this.rand();
	this.count( name, 1, x, z );
	this.colliders.push( { name, x, z, previous: this.colliders.length } ); this.newColliders ++;
	const key = [ 'wood', 'hard', 'nature', 'rope', 'net', 'nature', 'wood' ][ i ];
	this.B.batch( key ).add( triangle, new Matrix4().makeTranslation( x, .04 + i * .01, z ), [ x, .5, z ], [ x, KIND.STONE, 2, i % 2 ? .1 : .3 ] );
	this.scanned.push( { asset: 0, x, y: 0, z, yaw: x, sx: 1, sy: 1, sz: 1, rnd: z } );
	if ( name === 'mask' ) this.mask = { res: 4, texel: 2, data: new Uint8Array( 4 * 4 * 4 ).map( ( _, index ) => ( index * 17 ) % 256 ) };

};
ScannedDebris.prototype._load = async function () {

	this.gpu.scanStarts ++;
	await this.gpu.scanGate.promise;
	this.ready = true;

};
function fixture() {

	const data = { size: 8, origin: 0, res: 4, texel: 2, heights: new Float32Array( 16 ).fill( .02 ), heightAt: () => .02, phaseLog: [] };
	const gpu = { module: {}, sunModulationModule: {}, scanGate: gate(), scanStarts: 0, natureDisposes: 0, pebbleMaterialDisposes: 0, sharedDisposes: 0 };
	const sharedMaterial = () => ( { dispose() { gpu.sharedDisposes ++; } } );
	return { scene: new Group(), terrain: { data, gpu }, village: { materials: { wood: sharedMaterial(), hard: sharedMaterial(), fabric: sharedMaterial() } }, colliders: [], seed: 5150 };

}
function geometry( mesh ) {

	return { name: mesh.name, attributes: Object.fromEntries( Object.entries( mesh.geometry.attributes ).map( ( [ name, attr ] ) => [ name, { itemSize: attr.itemSize, values: Array.from( attr.array ) } ] ) ), index: Array.from( mesh.geometry.index.array ), range: { ...mesh.geometry.drawRange }, castShadow: mesh.castShadow, receiveShadow: mesh.receiveShadow, layers: mesh.layers.mask };

}
function snapshot( debris, options ) {

	return { counts: debris.counts, colliders: options.colliders, phases: options.terrain.data.phaseLog, shadowTriangles: debris.shadowTriangles, natureCasterTris: debris.natureCasterTris, meshes: debris.meshes.map( geometry ), mask: Array.from( debris.pebbles.maskTex.pendingData ), occupied: debris.pebbles.occupiedCells, flags: Array.from( debris.pebbles.cellFlags ), minY: Array.from( debris.pebbles.cellMinY ), maxY: Array.from( debris.pebbles.cellMaxY ), scanned: debris.scanned.instances.map( instance => ( { ...instance, matrix: instance.matrix.toArray() } ) ) };

}

class InspectedDebris extends Debris {

	*_build( options ) {

		options.built = this;
		try { yield* super._build( options ); } finally { options.buildClosed = true; }

	}

	_assemble( ...args ) {

		super._assemble( ...args );
		this.disposedGeometry = [];
		for ( const mesh of this.meshes ) mesh.geometry.addEventListener( 'dispose', () => this.disposedGeometry.push( mesh.geometry ) );

	}

}

function hashBytes( array ) {

	return createHash( 'sha256' ).update( Buffer.from( array.buffer, array.byteOffset, array.byteLength ) ).digest( 'hex' );

}

try {

	const syncOptions = fixture(), sync = new Debris( syncOptions );
	assert.deepEqual( syncOptions.terrain.data.phaseLog, phases );
	assert.equal( syncOptions.scene.children[ 0 ], sync.group ); assert.equal( syncOptions.terrain.gpu.scanStarts, 1 );
	assert.equal( sync.scanned.ready, false );
	const cooperativeOptions = fixture(), held = gate(), visited = [];
	let done = false, inputTicks = 0;
	const timer = setInterval( () => inputTicks ++, 0 );
	let cooperative;
	try {

		const building = Debris.create( cooperativeOptions, { yieldTask: async phase => {

			visited.push( phase );
			assert.equal( cooperativeOptions.scene.children.length, 0, 'Partial debris cannot enter the scene' );
			assert.equal( cooperativeOptions.terrain.gpu.scanStarts, 0, 'Scanned asset loading starts only after all procedural chunks' );
			await tick();
			if ( phase === 'pebbles' ) await held.promise;

		} } );
		building.then( () => { done = true; } );
		while ( visited.length < 9 ) await tick();
		assert.equal( done, false ); assert.equal( cooperativeOptions.scene.children.length, 0 ); assert.equal( inputTicks >= 8, true );
		held.resolve(); cooperative = await building;

	} finally { clearInterval( timer ); }
	assert.deepEqual( visited, [ ...phases.map( name => 'place:' + name ), 'assemble', 'pebbles' ] );
	assert.deepEqual( snapshot( cooperative, cooperativeOptions ), snapshot( sync, syncOptions ) );
	assert.equal( cooperativeOptions.scene.children[ 0 ], cooperative.group );
	assert.equal( cooperative.scanned.ready, false, 'Procedural completion does not bypass scanned-asset readiness' );
	const diagnostics = cooperative.generationDiagnostics;
	assert.equal( diagnostics.yields, 9 ); assert.equal( diagnostics.chunks.length, 10 );
	assert.equal( diagnostics.maxChunkMs, Math.max( ...diagnostics.chunks.map( chunk => chunk.durationMs ) ) );
	assert( diagnostics.elapsedMs >= diagnostics.activeMs );
	assert.equal( cooperative.timings.total, cooperative.timings.place + cooperative.timings.assemble + cooperative.timings.pebbles );
	syncOptions.terrain.gpu.scanGate.resolve(); cooperativeOptions.terrain.gpu.scanGate.resolve();
	await Promise.all( [ sync.scanned.promise, cooperative.scanned.promise ] ); assert.equal( cooperative.scanned.ready, true );
	checks.push( 'Shared production build and ordered placer steps preserve seeded outputs, collider order, exact geometry/index/mask bytes, material ranges, shadow selection, pebble cells and scanned instance transforms' );
	checks.push( 'Nine actual task yields permit timer/input work; incomplete debris stays outside the scene, scanned loading starts after procedural work and retains its separate ready gate; diagnostics exclude waiting from active chunk times' );

	const failedPlacement = fixture(); failedPlacement.terrain.data.failPhase = 'wrack';
	await assert.rejects( InspectedDebris.create( failedPlacement, { yieldTask: tick } ), /controlled placement failure/ );
	assert.equal( failedPlacement.scene.children.length, 0 ); assert.equal( failedPlacement.terrain.gpu.scanStarts, 0 );
	assert.deepEqual( failedPlacement.terrain.data.phaseLog, phases.slice( 0, 5 ) );
	assert.equal( failedPlacement.buildClosed, true ); assert.equal( failedPlacement.colliders._debrisPreparationInvalid, true );
	const collidersAfterFailure = [ ...failedPlacement.colliders ], phasesAfterFailure = [ ...failedPlacement.terrain.data.phaseLog ];
	await assert.rejects( Debris.create( failedPlacement, { yieldTask: tick } ), /failed previously.*new collision world/ );
	assert.throws( () => new Debris( failedPlacement ), /failed previously.*new collision world/ );
	assert.deepEqual( [ ...failedPlacement.colliders ], collidersAfterFailure ); assert.deepEqual( failedPlacement.terrain.data.phaseLog, phasesAfterFailure );
	assert.equal( '_debrisPreparationInvalid' in failedPlacement.terrain, false );
	assert.equal( '_debrisPreparationInvalid' in failedPlacement.terrain.data, false );
	delete failedPlacement.terrain.data.failPhase;
	const freshWorld = { ...failedPlacement, colliders: [], scene: new Group() };
	const retried = await Debris.create( freshWorld, { yieldTask: tick } );
	assert.equal( freshWorld.scene.children[ 0 ], retried.group, 'The same read-only terrain can be used with a fresh collision world' );
	freshWorld.terrain.gpu.scanGate.resolve(); await retried.scanned.promise;

	let placementClosed = false;
	DebrisPlacer.prototype.runSteps = function* () { try { yield* originalRunSteps.call( this ); } finally { placementClosed = true; } };
	const failedFirstYield = fixture(), rejection = Error( 'controlled rejected scheduling promise' );
	await assert.rejects( InspectedDebris.create( failedFirstYield, { yieldTask: () => Promise.reject( rejection ) } ), error => error === rejection );
	assert.equal( failedFirstYield.buildClosed, true ); assert.equal( placementClosed, true );
	assert.equal( failedFirstYield.colliders.length, 1 ); assert.equal( failedFirstYield.colliders._debrisPreparationInvalid, true );
	DebrisPlacer.prototype.runSteps = originalRunSteps;

	const failedYield = fixture();
	await assert.rejects( InspectedDebris.create( failedYield, { yieldTask: phase => { if ( phase === 'assemble' ) throw Error( 'controlled yield failure' ); } } ), /controlled yield failure/ );
	assert.equal( failedYield.scene.children.length, 0 ); assert.equal( failedYield.terrain.gpu.scanStarts, 0 );
	assert.equal( failedYield.buildClosed, true ); assert.equal( failedYield.terrain.gpu.natureDisposes, 1 );
	assert.equal( failedYield.built.disposedGeometry.length, failedYield.built.meshes.length );
	assert.equal( failedYield.terrain.gpu.sharedDisposes, 0 );

	const failedPebbles = fixture(); let maskDisposes = 0, pebbleGeometryDisposes = 0;
	await assert.rejects( InspectedDebris.create( failedPebbles, { yieldTask: phase => {

		if ( phase !== 'pebbles' ) return;
		const pebbles = failedPebbles.built.pebbles, destroy = pebbles.maskTex.destroy.bind( pebbles.maskTex );
		pebbles.maskTex.destroy = () => { maskDisposes ++; destroy(); };
		pebbles.geometry.addEventListener( 'dispose', () => pebbleGeometryDisposes ++ );
		failedPebbles.built.materials.nature.dispose = () => { failedPebbles.terrain.gpu.natureDisposes ++; throw Error( 'controlled cleanup failure' ); };
		throw rejection;

	} } ), error => error === rejection );
	assert.equal( failedPebbles.buildClosed, true ); assert.equal( failedPebbles.terrain.gpu.natureDisposes, 1 );
	assert.equal( failedPebbles.built.disposedGeometry.length, failedPebbles.built.meshes.length - 1 );
	assert.equal( maskDisposes, 1 ); assert.equal( pebbleGeometryDisposes, 1 ); assert.equal( failedPebbles.terrain.gpu.pebbleMaterialDisposes, 1 );
	assert.equal( failedPebbles.terrain.gpu.sharedDisposes, 0 ); assert.equal( failedPebbles.terrain.gpu.scanStarts, 0 );
	assert.equal( failedPebbles.scene.children.length, 0 );

	// A failure in scene.add occurs after the scan loader has started. Its later
	// completion must not leave textures/meshes alive in the discarded group.
	const failedPublish = fixture(); let scanGeometryDisposes = 0, scanMaterialDisposes = 0, scanTextureDisposes = 0, lateScanMesh;
	ScannedDebris.prototype._load = async function () {

		this.gpu.scanStarts ++;
		await this.gpu.scanGate.promise;
		const geometry = new BufferGeometry(); geometry.addEventListener( 'dispose', () => scanGeometryDisposes ++ );
		const mesh = new Mesh( geometry, {} ); lateScanMesh = mesh; this.parent.add( mesh ); this.meshes.push( mesh );
		this.material = { dispose() { scanMaterialDisposes ++; } };
		this.textures = { atlas: { destroy() { scanTextureDisposes ++; } } };
		this.ready = true;

	};
	failedPublish.scene.add = function ( group ) { Group.prototype.add.call( this, group ); throw rejection; };
	await assert.rejects( InspectedDebris.create( failedPublish, { yieldTask: () => {} } ), error => error === rejection );
	assert.equal( failedPublish.scene.children.length, 0 ); assert.equal( failedPublish.terrain.gpu.scanStarts, 1 );
	assert.equal( scanGeometryDisposes, 0 ); assert.equal( failedPublish.terrain.gpu.natureDisposes, 1 );
	assert.equal( failedPublish.terrain.gpu.pebbleMaterialDisposes, 1 ); assert.equal( failedPublish.terrain.gpu.sharedDisposes, 0 );
	failedPublish.terrain.gpu.scanGate.resolve(); await failedPublish.built.scanned.promise; await tick();
	assert.equal( scanGeometryDisposes, 1 ); assert.equal( scanMaterialDisposes, 1 ); assert.equal( scanTextureDisposes, 1 );
	assert.equal( lateScanMesh.parent, null ); assert.equal( failedPublish.built.scanned.meshes.length, 0 );

	const invalidScheduler = fixture();
	await assert.rejects( Debris.create( invalidScheduler, { yieldTask: null } ), /yieldTask/ );
	assert.equal( invalidScheduler.colliders._debrisPreparationInvalid, undefined );
	checks.push( 'Placement, thrown/rejected scheduling and scene-publication failures close build/placement iterators, dispose only owned geometry/nature/pebbles and late scanned resources, and preserve Village shared materials' );
	checks.push( 'Failed collider worlds are marked invalid and cannot be retried through either entry point; terrain is not invalidated and remains reusable with fresh colliders; invalid scheduler input performs no preparation' );

	// Exercise every production placement method, emitter and mask loop without
	// replacing phases. A small land footprint keeps geometry output modest;
	// only GPU material creation and asynchronous asset loading remain mocked.
	Object.assign( DebrisPlacer.prototype, originalMethods );
	ScannedDebris.prototype._load = async function () { this.gpu.scanStarts ++; await this.gpu.scanGate.promise; this.ready = true; };
	const size = 1024, res = 1024, origin = - 512, texel = 1;
	const heightAt = ( x, z ) => {

		if ( x >= - 30 && x <= 42 && z >= - 150 && z <= - 40 ) return z < - 90 ? 2.8 : ( - z - 45 ) * .08;
		if ( x >= 145 && x <= 165 && z >= - 85 && z <= - 55 ) return 1;
		return - 2;

	};
	const heights = new Float32Array( res * res ), sand = new Uint8Array( res * res ), rock = new Float32Array( res * res ), path = new Uint8Array( res * res );
	for ( let j = 0; j < res; j ++ ) for ( let i = 0; i < res; i ++ ) {

		const x = origin + i + .5, z = origin + j + .5, k = j * res + i;
		heights[ k ] = heightAt( x, z );
		if ( x >= 145 && x <= 165 && z >= - 85 && z <= - 55 ) rock[ k ] = .8;
		else if ( heights[ k ] > - 2 ) sand[ k ] = 255;

	}
	const terrainData = Object.freeze( { size, res, origin, texel, heights, sand, rock, path, heightAt, pathDistance: () => Infinity } );
	const terrainHashes = () => [ heights, sand, rock, path ].map( hashBytes );
	const originalTerrainHashes = terrainHashes();
	const realFixture = () => {

		const options = fixture();
		options.terrain = Object.freeze( { data: terrainData, gpu: options.terrain.gpu } );
		options.village.buildings = [ { name: 'fixtureHouse', x: 20, z: - 120, floorY: 2.8, stilts: false } ];
		options.village.getFootprints = () => [];
		options.colliders = new Colliders();
		options.colliders.addBox( new Vector3( 20, 4.8, - 120 ), new Vector3( 4, 2, 3 ), .2, { tag: 'house' } );
		options.vegetation = { records: { palms: [ - 15, - 8, 0, 8, 16 ].map( x => ( { x, z: - 77, s: 1 } ) ) } };
		options.rocks = { instances: [ { x: 155, z: - 65, y: 1, size: 1 } ] };
		return options;

	};
	const exactGeometry = mesh => ( {
		name: mesh.name, attributes: Object.fromEntries( Object.entries( mesh.geometry.attributes ).map( ( [ name, attr ] ) => [ name, { itemSize: attr.itemSize, type: attr.array.constructor.name, bytes: attr.array.byteLength, hash: hashBytes( attr.array ) } ] ) ),
		index: { type: mesh.geometry.index.array.constructor.name, bytes: mesh.geometry.index.array.byteLength, hash: hashBytes( mesh.geometry.index.array ) }, range: { ...mesh.geometry.drawRange }, castShadow: mesh.castShadow, receiveShadow: mesh.receiveShadow, layers: mesh.layers.mask,
	} );
	const exactSnapshot = ( debris, options ) => ( {
		counts: debris.counts, colliders: { boxes: options.colliders.boxes, cylinders: options.colliders.cylinders }, newColliders: debris.newColliders,
		shadowTriangles: debris.shadowTriangles, natureCasterTris: debris.natureCasterTris, meshes: debris.meshes.map( exactGeometry ),
		mask: hashBytes( debris.pebbles.maskTex.pendingData ), flags: hashBytes( debris.pebbles.cellFlags ), minY: hashBytes( debris.pebbles.cellMinY ), maxY: hashBytes( debris.pebbles.cellMaxY ), occupied: debris.pebbles.occupiedCells,
		scanned: debris.scanned.instances.map( instance => ( { ...instance, matrix: instance.matrix.toArray() } ) ),
	} );
	const realSyncOptions = realFixture(), realSync = new Debris( realSyncOptions );
	const realCooperativeOptions = realFixture(), realVisited = [];
	const realCooperative = await Debris.create( realCooperativeOptions, { yieldTask: phase => { realVisited.push( phase ); return tick(); } } );
	assert.deepEqual( realVisited, [ ...phases.map( name => 'place:' + name ), 'assemble', 'pebbles' ] );
	assert.deepEqual( exactSnapshot( realCooperative, realCooperativeOptions ), exactSnapshot( realSync, realSyncOptions ) );
	assert.deepEqual( terrainHashes(), originalTerrainHashes, 'Real placement and geometry assembly must not mutate terrain data' );
	assert( realCooperative.newColliders > 5 ); assert( realCooperative.scanned.instances.length > 5 );
	assert( realCooperative.counts.coveStones > 0 ); assert( realCooperative.counts.skiff > 0 );
	assert( realCooperative.counts.wheelbarrow > 0 ); assert( realCooperative.counts.frond > 0 );
	assert( realCooperative.meshes.length >= 4 ); assert( realCooperative.pebbles.occupiedCells > 0 );
	realSyncOptions.terrain.gpu.scanGate.resolve(); realCooperativeOptions.terrain.gpu.scanGate.resolve();
	await Promise.all( [ realSync.scanned.promise, realCooperative.scanned.promise ] );
	realSync.dispose(); realCooperative.dispose();
	assert.equal( realSyncOptions.terrain.gpu.sharedDisposes, 0 ); assert.equal( realCooperativeOptions.terrain.gpu.sharedDisposes, 0 );
	checks.push( 'All unmocked production placement phases, emitters, obstacle/occupancy rules, seeded RNG and full 1024² mask produce byte-identical geometry, indices, masks, pebble cells, ordered colliders and scan transforms across synchronous/cooperative builds on a populated shore fixture; frozen terrain and all terrain array hashes remain unchanged' );

} finally {

	Object.assign( DebrisPlacer.prototype, originalMethods ); DebrisPlacer.prototype.runSteps = originalRunSteps; ScannedDebris.prototype._load = originalLoad; PebbleField.prototype._createMaterial = originalPebbleMaterial;

}
console.log( JSON.stringify( { status: 'PASS_DEBRIS_PREPARATION', checks, method: 'Production cooperative build with focused failure fixtures and unmocked placement/geometry equivalence on a compact land footprint; GPU material and asynchronous image boundaries mocked; no full-world timing or native GPU claim' }, null, 2 ) );
