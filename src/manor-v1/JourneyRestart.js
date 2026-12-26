import {DEFAULT_SAVE_KEY, BIRTHDAY_INVITATION_ID} from './InvitationSession.js';

// Receive the session made by createInvitationSession, never a URL or a free
// storage key. Ordinary and invited journeys remain separate namespaces.
function keysFor(session) {
	if (!session || typeof session !== 'object' || typeof session.active !== 'boolean') {
		throw new TypeError('Expected a verified island invitation session');
	}
	const id = session.active ? BIRTHDAY_INVITATION_ID : null;
	const current = session.active ? `${DEFAULT_SAVE_KEY}:invitation:${id}` : DEFAULT_SAVE_KEY;
	if (session.id !== id || session.saveKey !== current || typeof session.currentStorageKey !== 'function' || typeof session.advanceGeneration !== 'function') {
		throw new TypeError('Expected a verified island invitation session');
	}
	return {current, backup: `${current}:before-restart`};
}

function read(storage, key) {
	const value = storage.getItem(key);
	if (value !== null && typeof value !== 'string') throw new TypeError('Invalid stored journey value');
	return value;
}

export function hasJourneyRestartBackup(session, storage) {
	return !!read(storage, keysFor(session).backup);
}

/**
 * Save the exact previous bytes before selecting an empty new generation.
 * Web Storage operations are synchronous and atomic on failure. Any read,
 * backup or pointer-write error reaches the caller; do not reload on failure.
 * Old generation keys stay inactive: old tabs cannot resurrect the new journey
 * by writing their cached progress, even if they predate the generation guard.
 * Photos in IndexedDB and all other localStorage entries are left untouched.
 */
export function restartJourney(session, storage) {
	const {backup} = keysFor(session);
	const selected = session.currentStorageKey(storage), previous = read(storage, selected);
	session.currentStorageKey(storage);
	if (previous) storage.setItem(backup, previous);
	// Preserve the last meaningful backup when starting over from an empty
	// journey. All fallible preparation finishes before changing the pointer.
	const backupAvailable = previous ? true : !!read(storage, backup);
	session.advanceGeneration(storage);
	return {status: previous ? 'reset' : 'empty', hadProgress: !!previous, backupAvailable};
}

/** Restore explicitly, only while there is no newer current journey to lose. */
export function restoreJourneyRestart(session, storage) {
	const {backup} = keysFor(session), selected = session.currentStorageKey(storage);
	const previous = read(storage, backup);
	if (!previous) return {status: 'missing-backup', restored: false};
	if (read(storage, selected)) return {status: 'current-progress-exists', restored: false};
	session.currentStorageKey(storage);
	storage.setItem(selected, previous);
	session.currentStorageKey(storage);
	// Retain the backup as well: neither a failed reload nor a second restore
	// should consume the sole copy of the prior journey.
	return {status: 'restored', restored: true};
}
