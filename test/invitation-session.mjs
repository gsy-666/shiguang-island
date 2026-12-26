import assert from 'node:assert/strict';
import {createInvitationSession,DEFAULT_SAVE_KEY} from '../src/manor-v1/InvitationSession.js';
import {KeepsakeStore} from '../src/manor-v1/KeepsakeStore.js';

const checks=[];
async function check(name,fn){await fn();checks.push(name)}
function storage(seed=[]){
 const records=new Map(seed),reads=[],writes=[];
 return {records,reads,writes,getItem(key){reads.push(key);return records.get(key)??null},setItem(key,value){writes.push(key);records.set(key,value)}};
}
const normal=createInvitationSession(''),invited=createInvitationSession('?invite=xxx-2026');
await check('only the explicit published invitation selects a new namespace',()=>{
 assert.equal(normal.saveKey,DEFAULT_SAVE_KEY);assert.equal(normal.active,false);
 assert.equal(invited.active,true);assert.notEqual(invited.saveKey,normal.saveKey);
 for(const query of ['?invite=','?invite=someone','?invite=xxx-2026&invite=xxx-2026','?invite=xxx-2026&invite=other'])assert.equal(createInvitationSession(query).saveKey,DEFAULT_SAVE_KEY);
 assert.equal(createInvitationSession('?utm_source=card&invite=xxx-2026').saveKey,invited.saveKey);
});
await check('first invitation reads neither ordinary progress nor a fallback save',()=>{
 const old=JSON.stringify({version:4,birthdayCompleted:true,story:{sunConstellationSeen:true,birthdayWishText:'private test'}});
 const store=storage([[normal.saveKey,old]]);
 assert.deepEqual(invited.read(store),{});assert(store.reads.every(key=>[invited.saveKey,invited.generationKey].includes(key)));assert.equal(store.writes.length,0);
 assert.equal(store.records.get(normal.saveKey),old);
 assert.equal(normal.read(store).birthdayCompleted,true);
});
await check('reopening the invitation resumes its own progress and preserves ordinary progress',()=>{
 const old=JSON.stringify({birthdayCompleted:true}),store=storage([[normal.saveKey,old]]),raw={version:4,story:{flowerPlanted:true,selectedFlower:'pink'},position:[1,2,3]};
 raw.invitation=invited.enteredProgress(raw);invited.write(raw,store);
 const reopened=createInvitationSession('?invite=xxx-2026'),restored=reopened.read(store);
 assert.deepEqual(restored,raw);assert.equal(reopened.hasEntered(restored),true);
 assert.equal(store.records.get(normal.saveKey),old);assert.deepEqual(store.writes,[invited.saveKey]);
});
await check('corrupt invitation data never imports the ordinary journey',()=>{
 for(const bad of ['{','null','false','[]','"text"']){
  const store=storage([[normal.saveKey,'{"birthdayCompleted":true}'],[invited.saveKey,bad]]);
  assert.deepEqual(invited.read(store),{});assert(store.reads.every(key=>[invited.saveKey,invited.generationKey].includes(key)));assert.equal(store.writes.length,0);
 }
});
await check('entry facts are explicit and storage failures do not clear another save',()=>{
 assert.equal(invited.hasEntered({invitation:{id:'xxx-2026',entered:'true'}}),false);
 assert.equal(invited.hasEntered({invitation:{id:'other',entered:true}}),false);
 const raw=Object.freeze({story:Object.freeze({flowerPlanted:true})});assert.deepEqual(invited.enteredProgress(raw),{version:1,id:'xxx-2026',entered:true});
 assert.equal(Object.hasOwn(raw,'invitation'),false);
 assert.throws(()=>invited.write(raw,{getItem(){return null},setItem(){throw Error('QuotaExceeded')}}),/QuotaExceeded/);
});

await check('legacy sessions bind once and a changed generation cannot silently rebase a read or write',()=>{
 const session=createInvitationSession('?invite=xxx-2026'),store=storage([[session.saveKey,'{"version":4,"story":{"flowerPlanted":true}}']]);
 assert.equal(session.storageKey,session.saveKey);assert.equal(session.read(store).story.flowerPlanted,true);
 store.records.set(session.generationKey,'new-generation');
 const fresh=createInvitationSession('?invite=xxx-2026');assert.deepEqual(fresh.read(store),{});assert.equal(fresh.storageKey,session.generationKey+':new-generation');
 assert.throws(()=>session.read(store),{name:'StaleJourneySessionError'});
 assert.throws(()=>session.write({story:{flowerPlanted:true}},store),{name:'StaleJourneySessionError'});
 store.records.delete(session.generationKey);
 assert.throws(()=>session.read(store),{name:'StaleJourneySessionError'},'a stale session stays stale even if an external writer restores its old pointer');
});
await check('a new generation reads and writes only its own key, while readonly diagnostics make no storage calls',()=>{
 const session=createInvitationSession('?invite=xxx-2026'),key=session.generationKey+':fresh-1';
 const store=storage([[session.generationKey,'fresh-1'],[session.saveKey,'{"birthdayCompleted":true}']]);
 assert.deepEqual(session.read(store),{});const reads=store.reads.length;assert.equal(session.storageKey,key);assert.equal(store.reads.length,reads);
 session.write({version:4,story:{flowerPlanted:true}},store);assert.deepEqual(store.writes,[key]);assert.equal(store.records.get(session.saveKey),'{"birthdayCompleted":true}');
 assert.deepEqual(createInvitationSession('?invite=xxx-2026').read(store),{version:4,story:{flowerPlanted:true}});
});

// A small asynchronous IDB fixture runs the real photo store, including its album
// cursor filter. Both journeys share one database but never each other's records.
function photoDatabase(records){
 const db={objectStoreNames:{contains:()=>true},close(){},transaction(){
  const tx={};let pending=0;
  const finish=()=>{if(--pending===0)queueMicrotask(()=>{if(pending===0)tx.oncomplete?.()})};
  const request=work=>{const req={};pending++;queueMicrotask(()=>{work(req);req.onsuccess?.();finish()});return req};
  tx.objectStore=()=>({
   get:key=>request(req=>{req.result=records.get(key)}),
   put:(value,key)=>request(()=>records.set(key,value)),
   openCursor(){
    const req={},entries=[...records];let index=0;pending++;
    const next=()=>queueMicrotask(()=>{const entry=entries[index++];req.result=entry?{key:entry[0],value:entry[1],continue:next}:null;req.onsuccess?.();if(!entry)finish()});next();return req;
   }
  });return tx;
 }};
 return {open(){const req={result:db};queueMicrotask(()=>req.onsuccess?.());return req}};
}
await check('invitation photos and archived album stay isolated through the real keepsake store',async()=>{
 const id='birthday-island-garden-v3',old={blob:new Blob(['ordinary'],{type:'image/jpeg'}),created:1},archive={blob:new Blob(['archive'],{type:'image/jpeg'}),created:2};
 const records=new Map([[id,old],[id+':memory:2',archive]]),factory=photoDatabase(records);
 const ordinaryStore=new KeepsakeStore(normal.keepsakeKey(id),{indexedDB:factory});
 const inviteStore=new KeepsakeStore(invited.keepsakeKey(id),{indexedDB:factory});
 assert.equal(await inviteStore.get(),null);assert.deepEqual(await inviteStore.listPhotos(),[]);
 const photo=new Blob(['invitation-photo'],{type:'image/jpeg'});await inviteStore.put(photo,3);
 assert.equal((await inviteStore.get()).blob,photo);assert.deepEqual((await inviteStore.listPhotos()).map(item=>item.created),[3]);
 assert.deepEqual((await ordinaryStore.listPhotos()).map(item=>item.created),[2,1]);assert.equal((await ordinaryStore.get()).blob,old.blob);
 assert.equal(records.get(id),old);assert.equal(records.get(id+':memory:2'),archive);
 const reopened=new KeepsakeStore(createInvitationSession('?invite=xxx-2026').keepsakeKey(id),{indexedDB:factory});
 assert.equal((await reopened.get()).blob,photo);ordinaryStore.close();inviteStore.close();reopened.close();
});
console.log(JSON.stringify({status:'pass',checks:checks.length,names:checks},null,2));
