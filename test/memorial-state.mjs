import assert from 'node:assert/strict';
import { readKeepsakes, MemorialExperience } from '../src/manor-v1/MemorialExperience.js';

const CARD = 'birthday-card-001';
const freeze = value => {

	if ( value && typeof value === 'object' ) { Object.freeze( value ); for ( const child of Object.values( value ) ) freeze( child ); }
	return value;

};

const empty = { version: 1, cardClaimed: false, cardViewed: false };
for ( const raw of [ undefined, null, false, 1, 'broken', [], { keepsakes: null }, { keepsakes: [] }, { keepsakes: false }, { inventory: { ids: CARD, viewed: CARD } } ] ) {

	assert.deepEqual( readKeepsakes( raw ), empty, 'malformed save must not create a card or crash the entry' );

}
const legacy = freeze( { inventory: { ids: [ CARD, 'stargazing-photo', 'future-souvenir' ], viewed: [ CARD ] }, story: { birthdayWishText: 'PRIVATE-STORY-TEXT' }, customSaveData: { untouched: true } } );
const progress = readKeepsakes( legacy );
assert( progress.cardClaimed && progress.cardViewed, 'already-present legacy inventory is recognized' );
assert( ! Object.hasOwn( progress, 'inventory' ) && ! Object.hasOwn( progress, 'story' ), 'inventory and private story are not copied into the keepsake record' );
assert.equal( legacy.story.birthdayWishText, 'PRIVATE-STORY-TEXT', 'original story stays untouched' );
assert.deepEqual( readKeepsakes( { inventory: { viewed: [ CARD ] } } ), empty, 'viewing alone must not imply a claimed card' );
assert.deepEqual( readKeepsakes( { keepsakes: { cardViewed: true, cardClaimed: false } } ), empty, 'viewing requires an actually owned card' );
assert.deepEqual( readKeepsakes( { keepsakes: { cardClaimed: 'true', cardViewed: 1 } } ), empty, 'truthy malformed values do not create ownership' );
const unknown = freeze( { version: 91, cardClaimed: false, cardViewed: false, customTag: 'keep-this', extra: { future: [ 1, 2, 3 ] }, cardClaimedAt: 1234 } );
const combined = readKeepsakes( { keepsakes: unknown, inventory: { ids: [ CARD ], viewed: [ CARD ] } } );
assert( combined.cardClaimed && combined.cardViewed, 'old inventory and current flags can be combined safely' );
assert.equal( combined.customTag, unknown.customTag ); assert.equal( combined.extra, unknown.extra ); assert.equal( combined.cardClaimedAt, 1234 );
assert.equal( unknown.version, 91, 'normalization does not mutate the original save' );
assert.deepEqual( readKeepsakes( { keepsakes: combined } ), combined, 'save normalization is idempotent across refreshes' );
assert.deepEqual( readKeepsakes( { inventory: { ids: [ 'a-different-card' ], viewed: [ 'a-different-card' ] } } ), empty, 'unrelated inventory IDs never claim this card' );

function claimant( success = true ) {

	const nodes = new Map();
	const root = { querySelector( selector ) { if ( ! nodes.has( selector ) ) nodes.set( selector, {} ); return nodes.get( selector ); } };
	const experience = { progress: { ...empty }, card: { ready: true }, busy: false, claimCount: 0 };
	const game = { owner: 'card', root, events: [], saves: 0, save() { this.saves ++; return success; } };
	experience.game = game;
	experience.claim = () => MemorialExperience.prototype.claim.call( experience );
	return experience;

}

const fresh = claimant();
fresh.claim(); fresh.claim(); fresh.claim();
assert.equal( fresh.game.saves, 1, 'duplicate claim attempts commit exactly once' );
assert.equal( fresh.claimCount, 1 ); assert.equal( fresh.game.events.length, 1 );
assert( fresh.progress.cardClaimed && fresh.progress.cardViewed );
assert( Number.isFinite( fresh.progress.cardClaimedAt ) );
const failure = claimant( false );
failure.progress.cardClaimedAt = 1234; failure.progress.customTag = 'retain-on-failure';
const before = structuredClone( failure.progress );
failure.claim();
assert.deepEqual( failure.progress, before, 'storage failure restores the full prior claim record' );
assert.equal( failure.claimCount, 0 ); assert.equal( failure.game.events.length, 0 );
const busy = claimant(); busy.busy = true; busy.claim(); assert.equal( busy.game.saves, 0, 'claiming before assets are ready does not write ownership' );
const missing = claimant(); missing.card = null; missing.claim(); assert.equal( missing.game.saves, 0 );
const unrelated = claimant(); unrelated.game.owner = 'play'; unrelated.claim(); assert.equal( unrelated.game.saves, 0, 'background or closed card cannot be claimed' );

const deferred = () => { let resolve, reject; const promise = new Promise( ( a, b ) => { resolve = a; reject = b; } ); return { promise, resolve, reject }; };
const blob = new Blob( [ 'actual-image-fixture' ], { type: 'image/jpeg' } ), record = { blob, created: 1800000000000 };
function photoFlow() {

	const flow = { photoEpoch: 1, restoreEpoch: 1, busy: true, pendingCapture: false, token: 1, status: '', view: 'bag', reads: 0, writes: 0, previews: 0, setPhotos: [] };
	flow.game = { owner: 'photo-capture', events: [], toast() {}, resetInput() {}, root: { querySelector: () => ( { classList: { remove() {} } } ) }, story: { birthdayNight: true, stargazingSeen: true }, app: { engine: { domElement: {} } } };
	flow.store = { put: async () => { flow.writes ++; }, get: async () => null, listPhotos: async () => [] };
	flow.album = [];
	flow.studio = { active: false, open() { this.active = true; flow.game.owner = 'photo-compose'; }, close() { this.active = false; } };
	flow.releaseAlbum = () => {};
	flow.setPhoto = value => flow.setPhotos.push( value );
	flow.openPhoto = () => { flow.previews ++; };
	flow.open = () => { flow.reads ++; };
	flow.releaseExport = () => {};
	return flow;

}
const encoding = deferred(), cancelled = photoFlow();
const cancelledEncoding = MemorialExperience.prototype.finishPhoto.call( cancelled, encoding.promise, cancelled.photoEpoch );
cancelled.photoEpoch ++; cancelled.game.owner = 'play'; encoding.resolve( record ); await cancelledEncoding;
assert.equal( cancelled.writes, 0, 'closing during encoding must not start a later database write' );
assert.equal( cancelled.previews, 0, 'cancelled encoding must not reopen a panel' );
const writing = deferred(), interrupted = photoFlow();
interrupted.store.put = async () => { interrupted.writes ++; await writing.promise; };
const cancelledWrite = MemorialExperience.prototype.finishPhoto.call( interrupted, Promise.resolve( record ), interrupted.photoEpoch );
await new Promise( resolve => setImmediate( resolve ) );
interrupted.photoEpoch ++; interrupted.game.owner = 'play'; writing.resolve(); await cancelledWrite;
assert.equal( interrupted.writes, 1 ); assert.equal( interrupted.previews, 0 ); assert.equal( interrupted.setPhotos.length, 0, 'late commit must not replace the closed UI' );
const albumRead = deferred(), staleAlbum = photoFlow(), currentAlbum = [ { ...record, created: record.created + 1 } ];
staleAlbum.album = currentAlbum; staleAlbum.store.listPhotos = () => albumRead.promise;
const lateAlbum = MemorialExperience.prototype.finishPhoto.call( staleAlbum, Promise.resolve( record ), staleAlbum.photoEpoch );
await new Promise( resolve => setImmediate( resolve ) ); staleAlbum.photoEpoch ++;
albumRead.resolve( [ record ] ); await lateAlbum;
assert.equal( staleAlbum.album, currentAlbum, 'a canceled older read must not replace the current album' );
assert.equal( staleAlbum.previews, 0 );
const failedList = photoFlow(), sameTimeOld = { ...record, blob: new Blob( [ 'different old photo' ], { type: 'image/jpeg' } ) };
failedList.album = [ sameTimeOld ]; failedList.store.listPhotos = async () => { throw new Error( 'read failure after commit' ); };
await MemorialExperience.prototype.finishPhoto.call( failedList, Promise.resolve( record ), failedList.photoEpoch );
assert.equal( failedList.album.length, 2, 'list fallback must retain distinct photographs with equal timestamps' );
assert.equal( failedList.album[ 1 ], sameTimeOld );
const denied = photoFlow(); denied.store.put = async () => { throw new Error( 'QuotaExceededError' ); };
await MemorialExperience.prototype.finishPhoto.call( denied, Promise.resolve( record ), denied.photoEpoch );
assert.equal( denied.previews, 1, 'photo remains available for immediate export after persistence failure' );
assert.equal( denied.setPhotos[ 0 ], record ); assert.equal( denied.game.events[ 0 ].persisted, false );
assert.equal( denied.photoEphemeral, true ); assert( denied.status.includes( '还没有存入相册' ), 'failed-save status must survive returning to bag' );
const oldRead = deferred(), restored = photoFlow(); restored.game.owner = 'memories'; restored.store.get = () => oldRead.promise;
const restore = MemorialExperience.prototype.restorePhoto.call( restored );
restored.busy = false;
MemorialExperience.prototype.requestPhoto.call( restored );
MemorialExperience.prototype.close.call( restored );
restored.game.owner = 'play'; oldRead.resolve( record ); await restore;
assert.equal( restored.setPhotos.length, 0, 'an old restore cannot overwrite a newer capture' );
const exportView = photoFlow(); exportView.view = 'export'; exportView.game.owner = 'memories'; exportView.store.get = async () => record;
await MemorialExperience.prototype.restorePhoto.call( exportView );
assert.equal( exportView.reads, 0, 'late restoration must not replace an export preview with the bag' );
assert.equal( exportView.setPhotos.length, 1, 'a valid late record is still loaded for future viewing' );
const slowRead = deferred(), closedPanel = photoFlow(); closedPanel.game.owner = 'letter'; closedPanel.store.get = () => slowRead.promise;
const initialRestore = MemorialExperience.prototype.restorePhoto.call( closedPanel );
MemorialExperience.prototype.close.call( closedPanel ); closedPanel.game.owner = 'play';
slowRead.resolve( record ); await initialRestore;
assert.equal( closedPanel.setPhotos.length, 1, 'closing an ordinary panel must not cancel the initial old-photo restoration' );
assert.equal( closedPanel.reads, 0, 'background restoration does not open a panel the user closed' );

// Start a real bag panel, begin a slow photo read, then use each actual panel
// method. Resolving that read must load the photo without replacing the page the
// user chose in the meantime. Stubbing view alone would miss a method which
// forgot to change it (the original voucher/messages/confirmation regression).
function delayedPanelFlow() {

	const flow = photoFlow();
	flow.busy = false; flow.progress = { ...empty }; flow.record = record;
	flow.game.owner = 'play'; flow.game.birthdayCompleted = true;
	flow.game.config = {

		giftTitle: 'Existing voucher title', giftNote: 'Existing voucher text', recipient: 'Recipient', sender: 'Sender',
		souvenir: { title: 'Existing photo title' }, messages: [ { from: 'Existing sender', text: 'Existing message' } ], futureNote: 'Existing future note',

	};
	flow.game.root.querySelector = () => ( { classList: { toggle() {}, add() {}, remove() {} } } );
	flow.game.panel = ( html, owner ) => { flow.panelHTML = html; flow.game.owner = owner; };
	flow.panel = MemorialExperience.prototype.panel;
	flow.open = () => { flow.reads ++; MemorialExperience.prototype.open.call( flow ); };
	flow.open();
	return flow;

}

for ( const [ method, expectedView ] of [ [ 'voucher', 'voucher' ], [ 'messages', 'messages' ], [ 'future', 'future' ], [ 'requestPhoto', 'photo-confirm' ] ] ) {

	const delayed = deferred(), flow = delayedPanelFlow();
	const initialBag = flow.panelHTML;
	flow.store.get = () => delayed.promise;
	const reading = MemorialExperience.prototype.restorePhoto.call( flow );
	MemorialExperience.prototype[ method ].call( flow );
	const chosenPanel = flow.panelHTML;
	assert.notEqual( chosenPanel, initialBag, `${ method } must actually replace the bag with its chosen panel` );
	delayed.resolve( record ); await reading;
	assert.equal( flow.panelHTML, chosenPanel, `late photo restoration must not replace the ${ method } panel` );
	assert.equal( flow.view, expectedView, `${ method } identifies its own view instead of leaving bag active` );
	assert.equal( flow.reads, 1, `late photo restoration must not redraw the bag over ${ method }` );
	assert.equal( flow.setPhotos.length, 1, `${ method } still accepts the valid restored photo in the background` );
	assert.equal( flow.game.owner, 'memories' );

}

// The photo store accepts all three formats. Re-export preserves the source
// bytes, so the filename must describe those bytes rather than always say JPEG.
for ( const [ mime, extension ] of [ [ 'image/jpeg', 'jpg' ], [ 'image/png', 'png' ], [ 'image/webp', 'webp' ] ] ) {

	const image = new Blob( [ 'unchanged-supported-image-fixture' ], { type: mime } );
	let exported;
	const flow = {

		record: { blob: image, created: record.created }, game: { config: { souvenir: { title: 'Existing photo title' } } },
		showExport( bytes, filename, title ) { exported = { bytes, filename, title }; },

	};
	MemorialExperience.prototype.openPhoto.call( flow );
	assert.equal( exported.bytes, image, 're-export preserves the restored image blob' );
	assert.equal( exported.bytes.type, mime );
	assert.equal( exported.filename, `拾光岛-观星纪念.${ extension }`, `${ mime } is downloaded with its matching extension` );
	assert.equal( exported.title, flow.game.config.souvenir.title );

}

const cardImage = deferred(), button = { isConnected: true }, pausedExport = {

	busy: false, progress: { cardClaimed: true }, token: 4, card: { exportImage: () => cardImage.promise, dispose() {} }, previews: 0,
	game: { owner: 'card', root: { querySelector: () => button } },
	showExport() { this.previews ++; this.game.owner = 'memories'; },

};
const generating = MemorialExperience.prototype.exportCard.call( pausedExport );
MemorialExperience.prototype.pausePending.call( pausedExport );
pausedExport.game.owner = 'pause'; cardImage.resolve( { blob, filename: 'card.png' } ); await generating;
assert.equal( pausedExport.game.owner, 'pause', 'an asynchronous export must not replace pause and strand audio/resume state' );
assert.equal( pausedExport.previews, 0 );
assert.equal( pausedExport.resumeCard, true, 'interrupted loading/export marks the card for safe reload on resume' );
const staleImage = deferred(), staleButton = { isConnected: false }, reopened = {

	busy: false, progress: { cardClaimed: true }, token: 8, card: { exportImage: () => staleImage.promise, dispose() {} },
	game: { owner: 'card', root: { querySelector: () => staleButton } }, showExport() { throw new Error( 'stale export must not display' ); },

};
const staleExport = MemorialExperience.prototype.exportCard.call( reopened );
MemorialExperience.prototype.pausePending.call( reopened );
// The user has already resumed and started loading a fresh card before old encoding finishes.
reopened.token ++; reopened.busy = true; reopened.resumeCard = false;
staleImage.resolve( { blob, filename: 'card.png' } ); await staleExport;
assert.equal( reopened.busy, true, 'an old export finalizer must not clear busy on a new loading operation' );
const successButton = { isConnected: false, classList: { toggle() {} } }, successfulExport = {

	busy: false, progress: { cardClaimed: true }, token: 11, card: { ready: true, exportImage: async () => ( { blob, filename: 'card.jpg' } ), dispose() {} },
	game: { owner: 'card', root: { querySelector: () => successButton }, panel( html, owner ) { this.owner = owner; } },
	panel: MemorialExperience.prototype.panel, showExport: MemorialExperience.prototype.showExport, releaseExport: MemorialExperience.prototype.releaseExport,

};
await MemorialExperience.prototype.exportCard.call( successfulExport );
assert.equal( successfulExport.game.owner, 'memories' ); assert.equal( successfulExport.view, 'export' );
assert.equal( successfulExport.busy, false, 'successful image generation ends busy even though its preview opens a new panel token' );
successfulExport.releaseExport();
const diagnostic = MemorialExperience.prototype.diagnostics.call( { progress: { ...empty, unknownPrivateField: 'PRIVATE-KEEPSAKE-DATA' }, album: [], studio: { diagnostics: () => ( { active: false } ) }, postcard: { diagnostics: () => ( { pending: false, result: null } ) }, claimCount: 0, record, busy: false, pendingCapture: false } );
assert( ! JSON.stringify( diagnostic ).includes( 'PRIVATE-KEEPSAKE-DATA' ), 'unknown retained save fields must not leak into diagnostics/evidence logs' );

console.log( JSON.stringify( { status: 'pass', legacyInventory: true, malformedSave: true, normalizationIdempotent: true, unknownOriginalFieldsPreserved: true, privateStoryNotCopied: true, duplicateClaim: true, claimSaveFailureRollback: true, lateCaptureCancelled: true, lateRestoreIgnored: true, lateRestoreKeepsChosenPanel: true, photoFilenameMatchesMime: true, persistenceFailureCanExport: true, pauseNotOverriddenByExport: true, privateDiagnosticsExcluded: true } ) );
