import assert from 'node:assert/strict';
import fs from 'node:fs';
import {interactionActions,INTERACTION_OBJECTS} from '../src/manor-v1/InteractionState.js';
import {markerTarget} from '../src/manor-v1/QuestState.js';
import {villaFixture} from '../tools/manor-v1/scene-audit.mjs';
const checks=[];
const {villa}=await villaFixture();
assert.deepEqual(Object.keys(INTERACTION_OBJECTS).sort(),villa.interactions.map(t=>t.id).sort());
for(const target of villa.interactions){
 villa.level=target.floor;
 const near=villa.nearest({x:target.x,z:target.z});
 assert.equal(near.id,target.id);
 const descriptor=interactionActions({owner:'play',near,manor:villa});
 assert.equal(descriptor.actions[0].label,target.label);
 assert.equal(markerTarget({owner:'play',near,manor:villa},'other'),target);
}
checks.push('all nine registered scene objects resolve to their real nearest target, label and matching beacon on both floors');
const g={owner:'play',cruise:{aboard:false,nearAnchor:()=>false},manor:{level:0,interactions:[]},app:{player:{position:{x:0,y:0,z:0}}},near:null};
for(const id of Object.keys(INTERACTION_OBJECTS)){
 g.near={id,label:'操作-'+id,floor:0};const a=interactionActions(g);
 assert.equal(a.id,id);assert.equal(a.actions[0].key,'E');assert.equal(a.actions[0].label,g.near.label);assert.equal(a.actions[0].command,'interact');assert.equal(markerTarget(g,'different-object'),g.near);checks.push(id+' has matching key, action and world marker');
}
g.cruise.nearAnchor=()=>true;g.cruise.shorePoint={x:30,y:2,z:-60};
assert.equal(interactionActions(g).id,'pier');assert.equal(markerTarget(g,'cake').id,'pier');checks.push('boarding wins over a nearby villa action, matching actual handler priority');
g.toastUntil=Infinity;g.journey={quiet:true};assert.equal(interactionActions(g).id,'pier');assert.equal(markerTarget(g,'cake'),null);checks.push('quiet mode hides quest beacon but preserves the action; toast cannot suppress it');
for(const owner of ['start','pause','transfer','letter','preparation','seat','cake','wish','music','atlas','photo-compose']){g.owner=owner;assert.equal(interactionActions(g),null)}
g.owner='play';for(const flag of ['orientationSuspended']){g[flag]=true;assert.equal(interactionActions(g),null);g[flag]=false}
g.cinematic={active:true};assert.equal(interactionActions(g),null);g.cinematic.active=false;checks.push('actions disappear during dialogs, pause, transfer and cinematics');
g.cruise.aboard=true;
for(const [state,returned,z,keys]of [['docked',false,0,'ER'],['docked',true,0,'E'],['outbound',false,0,'ER'],['rest',false,10,'ER'],['rest',false,30,'R'],['departing',false,0,''],['returning',false,0,''],['turn-home',false,0,''],['turn-berth',false,0,''],['reverse',false,0,''],['mooring',false,0,'']]){
 Object.assign(g.cruise,{state,returned,z});const a=interactionActions(g);assert.equal(a?.actions.map(x=>x.key).join('')||'',keys);if(a)for(const action of a.actions)assert.equal(action.command,action.key==='R'?'return':'interact');checks.push('boat '+state+'/'+returned+'/'+z+' exposes only available controls');
}
const source=fs.readFileSync('src/manor-v1/Game.js','utf8');assert(source.includes('this.toastUntil=0'));assert(source.includes('this.interactionPrompt?.update()'));assert(!source.includes('if(now>this.toastUntil)renderHudHint(this.root.querySelector(\'#hint\'),playing?'));
checks.push('fresh-start notice timer initialized; nearby actions do not depend on notice expiry');
console.log(JSON.stringify({status:'pass',checks,interactionTypes:Object.keys(INTERACTION_OBJECTS).length+1},null,2));
