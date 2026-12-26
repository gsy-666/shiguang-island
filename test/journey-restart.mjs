import assert from 'node:assert/strict';
import {createInvitationSession, DEFAULT_SAVE_KEY} from '../src/manor-v1/InvitationSession.js';
import {restartJourney, restoreJourneyRestart, hasJourneyRestartBackup} from '../src/manor-v1/JourneyRestart.js';

const ordinary=createInvitationSession(''),invited=createInvitationSession('?invite=xxx-2026');
const again=session=>createInvitationSession(session.active?'?invite=xxx-2026':'');
const backupKey=session=>`${session.saveKey}:before-restart`,checks=[];
function check(name,run){run();checks.push(name);console.log('PASS '+name)}
function memory(seed=[]){const data=new Map(seed),calls=[];return{data,calls,
 getItem(key){calls.push(['get',key]);return data.get(key)??null},
 setItem(key,value){calls.push(['set',key]);data.set(key,value)},
 removeItem(key){calls.push(['remove',key]);data.delete(key)},
 clear(){throw Error('A restart must never clear storage')}
}}

check('ordinary and invitation resets select an empty generation and preserve other records',()=>{
 for(const session of[ordinary,invited]){
  const other=session===ordinary?invited:ordinary,previous=' { "story": {"birthdayWishText":"private fixture"}, "version": 4 }\n';
  const store=memory([[session.saveKey,previous],[other.saveKey,'{"keep":true}'],[backupKey(other),'other backup'],['audio-volume','.55'],['unrelated','untouched']]);
  assert.deepEqual(restartJourney(session,store),{status:'reset',hadProgress:true,backupAvailable:true});
  assert.equal(store.data.get(session.saveKey),previous,'the inactive legacy key is retained');assert.equal(store.data.get(backupKey(session)),previous,'the backup retains exact raw bytes');
  assert.deepEqual(again(session).read(store),{});assert.equal(store.data.get(other.saveKey),'{"keep":true}');assert.equal(store.data.get(backupKey(other)),'other backup');
  assert.equal(store.data.get('audio-volume'),'.55');assert.equal(store.data.get('unrelated'),'untouched');
  assert.deepEqual(store.calls.filter(([op])=>op!=='get'),[['set',backupKey(session)],['set',session.generationKey]]);
 }
});
check('invalid or corrupt JSON is backed up verbatim without parsing it',()=>{
 for(const previous of['{broken','null','[]']){const store=memory([[invited.saveKey,previous]]);restartJourney(invited,store);assert.equal(store.data.get(backupKey(invited)),previous);assert.deepEqual(again(invited).read(store),{})}
});
check('backup quota failure preserves the old journey and never changes the generation',()=>{
 const store=memory([[invited.saveKey,'{"original":true}'],[backupKey(invited),'prior backup']]);
 store.setItem=key=>{store.calls.push(['failed-set',key]);throw new DOMException('Quota full','QuotaExceededError')};
 assert.throws(()=>restartJourney(invited,store),{name:'QuotaExceededError'});assert.equal(store.data.get(invited.saveKey),'{"original":true}');assert.equal(store.data.get(backupKey(invited)),'prior backup');
 assert.equal(store.data.has(invited.generationKey),false);assert.deepEqual(invited.read(store),{original:true});
});
check('generation pointer failure leaves current journey and completed backup readable',()=>{
 for(const generation of[null,'existing-generation']){
  const session=again(invited),key=generation?session.generationKey+':'+generation:session.saveKey;
  const store=memory([[key,'{"original":true}'],...(generation?[[session.generationKey,generation]]:[])]),write=store.setItem;
  store.setItem=(target,value)=>{if(target===session.generationKey)throw new DOMException('Quota full','QuotaExceededError');write(target,value)};
  assert.throws(()=>restartJourney(session,store),{name:'QuotaExceededError'});assert.equal(store.data.get(key),'{"original":true}');assert.equal(store.data.get(backupKey(session)),'{"original":true}');
  assert.equal(store.data.get(session.generationKey)??null,generation);assert.deepEqual(session.read(store),{original:true});
 }
});
check('a rejected removeItem cannot break reset because committing a generation requires no deletion',()=>{
 const store=memory([[invited.saveKey,'original']]);store.removeItem=()=>{throw new DOMException('Blocked','SecurityError')};
 assert.equal(restartJourney(invited,store).status,'reset');assert.equal(store.data.get(invited.saveKey),'original');assert.deepEqual(again(invited).read(store),{});assert(!store.calls.some(([op])=>op==='remove'));
});
check('read errors cause no writes or pointer change',()=>{
 const store=memory([[invited.saveKey,'original']]);store.getItem=()=>{throw new DOMException('Blocked','SecurityError')};assert.throws(()=>restartJourney(invited,store),{name:'SecurityError'});assert.equal(store.data.get(invited.saveKey),'original');assert.deepEqual(store.calls,[]);
});
check('repeated empty generations preserve the last meaningful backup and old sessions cannot retry',()=>{
 const store=memory([[ordinary.saveKey,'first journey']]);restartJourney(ordinary,store);assert.throws(()=>restartJourney(ordinary,store),{name:'StaleJourneySessionError'});
 assert.deepEqual(restartJourney(again(ordinary),store),{status:'empty',hadProgress:false,backupAvailable:true});assert.deepEqual(restartJourney(again(ordinary),store),{status:'empty',hadProgress:false,backupAvailable:true});
 assert.equal(store.data.get(backupKey(ordinary)),'first journey');assert.equal(store.calls.filter(([op,key])=>op==='set'&&key===backupKey(ordinary)).length,1);
 assert.deepEqual(restartJourney(invited,memory()),{status:'empty',hadProgress:false,backupAvailable:false});
});
check('restore writes the current empty generation and retains backup and other journeys',()=>{
 const old='\n{"version":4,"story":{"birthdayWishText":"saved wish"}}\n',store=memory([[invited.saveKey,old],[ordinary.saveKey,'normal journey']]);restartJourney(invited,store);const fresh=again(invited);
 assert.equal(hasJourneyRestartBackup(fresh,store),true);assert.equal(hasJourneyRestartBackup(ordinary,store),false);assert.deepEqual(restoreJourneyRestart(fresh,store),{status:'restored',restored:true});
 assert.equal(store.data.get(fresh.currentStorageKey(store)),old);assert.notEqual(fresh.storageKey,invited.saveKey);assert.equal(store.data.get(backupKey(invited)),old);assert.equal(store.data.get(ordinary.saveKey),'normal journey');
 assert.deepEqual(restoreJourneyRestart(fresh,store),{status:'current-progress-exists',restored:false});
});
check('missing backup, newer progress and restore write errors never destroy a journey',()=>{
 const empty=memory([[invited.saveKey,'new journey']]);assert.deepEqual(restoreJourneyRestart(invited,empty),{status:'missing-backup',restored:false});assert.equal(empty.data.get(invited.saveKey),'new journey');
 const current=memory([[invited.saveKey,'new journey'],[backupKey(invited),'old journey']]);assert.deepEqual(restoreJourneyRestart(invited,current),{status:'current-progress-exists',restored:false});assert.equal(current.data.get(invited.saveKey),'new journey');
 const blocked=memory([[backupKey(invited),'old journey']]);blocked.setItem=()=>{throw new DOMException('Quota full','QuotaExceededError')};assert.throws(()=>restoreJourneyRestart(invited,blocked),{name:'QuotaExceededError'});assert.equal(blocked.data.has(invited.saveKey),false);assert.equal(blocked.data.get(backupKey(invited)),'old journey');
});
check('updated stale tabs and pre-generation legacy tabs cannot resurrect current progress',()=>{
 const oldTab=again(invited),resetTab=again(invited),store=memory([[invited.saveKey,'{"old":true}']]);oldTab.read(store);resetTab.read(store);restartJourney(resetTab,store);
 assert.throws(()=>oldTab.read(store),{name:'StaleJourneySessionError'});assert.throws(()=>oldTab.write({old:true},store),{name:'StaleJourneySessionError'});
 store.setItem(invited.saveKey,'{"old":true,"lateLegacyWrite":true}');const fresh=again(invited);assert.deepEqual(fresh.read(store),{});fresh.write({newJourney:true},store);
 assert.deepEqual(again(invited).read(store),{newJourney:true});assert.equal(store.data.get(invited.saveKey),'{"old":true,"lateLegacyWrite":true}');
});
check('a reset between a write check and set sends the late write only to its old generation',()=>{
 const store=memory([[invited.saveKey,'{"legacy":true}']]);restartJourney(again(invited),store);const oldTab=again(invited),resetTab=again(invited);oldTab.read(store);oldTab.write({before:true},store);resetTab.read(store);
 const oldKey=oldTab.storageKey,write=store.setItem;let raced=false;store.setItem=(key,value)=>{if(key===oldKey&&!raced){raced=true;restartJourney(resetTab,store)}write(key,value)};
 assert.throws(()=>oldTab.write({late:true},store),{name:'StaleJourneySessionError'});assert(raced);const fresh=again(invited);assert.deepEqual(fresh.read(store),{});assert.notEqual(fresh.storageKey,oldKey);
 assert.equal(store.data.get(oldKey),'{"late":true}');assert.equal(store.data.get(backupKey(invited)),'{"before":true}');fresh.write({newJourney:true},store);assert.deepEqual(again(invited).read(store),{newJourney:true});
});
check('resetting the invitation never stales the ordinary journey session',()=>{
 const store=memory(),normal=again(ordinary),special=again(invited);normal.read(store);special.read(store);restartJourney(special,store);normal.write({stillHere:true},store);assert.deepEqual(normal.read(store),{stillHere:true});assert.equal(store.data.has(normal.generationKey),false);
});
check('arbitrary keys and mismatched session metadata are rejected before storage access',()=>{
 const store=memory();for(const session of[null,DEFAULT_SAVE_KEY,{active:false,id:null,saveKey:'audio-volume'},{active:true,id:'other',saveKey:invited.saveKey},{active:false,id:'xxx-2026',saveKey:ordinary.saveKey},{...invited,saveKey:ordinary.saveKey}])for(const action of[restartJourney,restoreJourneyRestart,hasJourneyRestartBackup])assert.throws(()=>action(session,store),TypeError);assert.deepEqual(store.calls,[]);
});
console.log(JSON.stringify({status:'pass',checks:checks.length,scope:'generation-isolated storage reset; no UI, browser or deployed user progress modified'}));
