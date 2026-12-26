export const DEFAULT_SAVE_KEY = 'shiguang:tidewater:manor-wardrobe-v1:recipient';
export const BIRTHDAY_INVITATION_ID = 'xxx-2026';
let generationSerial = 0;

export class StaleJourneySessionError extends Error {
 constructor() {
  super('这段旅程已在另一个页面重新开始。请刷新页面后继续，旧进度未写入当前旅程。');
  this.name = 'StaleJourneySessionError';
  this.code = 'STALE_JOURNEY_SESSION';
 }
}

// The invitation is a separate local journey, not a reset command. Only this
// published invitation ID is accepted; ordinary URLs retain their existing save.
export function createInvitationSession(search = '') {
 const values = new URLSearchParams(String(search)).getAll('invite');
 const active = values.length === 1 && values[0] === BIRTHDAY_INVITATION_ID;
 const id = active ? BIRTHDAY_INVITATION_ID : null;
 const saveKey = active ? `${DEFAULT_SAVE_KEY}:invitation:${id}` : DEFAULT_SAVE_KEY;
 const generationKey = `${saveKey}:generation`, captures = new WeakMap();
 let boundKey = saveKey;
 const readGeneration = storage => {
  const value = storage.getItem(generationKey);
  if (value !== null && (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(value))) throw new Error('Invalid island journey generation');
  return value;
 };
 const current = storage => {
  const generation = readGeneration(storage);
  let captured = captures.get(storage);
  if (captured && (captured.stale || captured.generation !== generation)) {
   captured.stale = true;
   throw new StaleJourneySessionError();
  }
  if (!captured) {
   captured = {generation, key: generation === null ? saveKey : `${generationKey}:${generation}`, stale: false};
   captures.set(storage, captured);
   boundKey = captured.key;
  }
  return captured;
 };
 return Object.freeze({
  active, id, saveKey, generationKey,
  get storageKey() { return boundKey; },
  // Diagnostics may inspect the selected key, but must not silently adopt a
  // different journey after a restart in another tab.
  currentStorageKey(storage) { return current(storage).key; },
  read(storage) {
   const selected = current(storage), text = storage.getItem(selected.key);
   current(storage);
   if (!text) return {};
   let raw; try { raw = JSON.parse(text); } catch { return {}; }
   return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  },
  write(raw, storage) {
   // Let the game's existing error handling report quota / permission failures.
   // Never delete, import, or fall back to the ordinary journey.
   const text = JSON.stringify(raw), selected = current(storage);
   storage.setItem(selected.key, text);
   // A reset may commit between the check and set in another tab. The write
   // still only reaches its captured old key, never the new generation.
   current(storage);
  },
  advanceGeneration(storage) {
   const selected = current(storage);
   let token, nextKey, attempts = 0;
   do {
    if (++attempts > 5) throw new Error('Could not allocate a new island journey');
    token = globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${(++generationSerial).toString(36)}-${Math.random().toString(36).slice(2)}`;
    nextKey = `${generationKey}:${token}`;
   } while (storage.getItem(nextKey) !== null);
   current(storage);
   // The pointer is the final, atomic commit. Keep old keys: even an already
   // open pre-generation release can only save to the now-inactive base key.
   // No fallible storage operation runs after committing the new generation.
   storage.setItem(generationKey, token);
   selected.stale = true;
   return {generation: token, storageKey: nextKey};
  },
  keepsakeKey(baseId) {
   return active ? `${baseId}:invitation:${id}` : baseId;
  },
  hasEntered(raw = {}) {
   return active && raw?.invitation?.id === id && raw.invitation.entered === true;
  },
  enteredProgress(raw = {}) {
   return active ? {version: 1, id, entered: true} : raw.invitation;
  }
 });
}
