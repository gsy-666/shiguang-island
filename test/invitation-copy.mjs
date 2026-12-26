import assert from 'node:assert/strict';
import {invitationCopy} from '../src/manor-v1/InvitationCopy.js';

const config=Object.freeze({recipient:'XXX',tagline:'今天，换我为你留一束光。'});
const checks=[];
function check(name,fn){fn();checks.push(name)}
check('first arrival is personalized without claiming previous choices',()=>{
 const copy=invitationCopy(config,Object.freeze({}));
 assert.equal(copy.returning,false);assert.equal(copy.heading,'XXX，生日快乐');
 assert.equal(copy.dedication,config.tagline);assert.doesNotMatch(copy.body,/你种下|回来/);
});
check('birthday completion facts recognize returning guests without writes',()=>{
 for(const key of ['afterPartyEntered','fireworksCompleted','birthdayEpilogueRead']){
  const story=Object.freeze({[key]:true}),before=JSON.stringify(story),copy=invitationCopy(config,story);
  assert.equal(copy.returning,true);assert.equal(copy.heading,'XXX，你回来啦');
  assert.equal(JSON.stringify(story),before);assert.doesNotMatch(copy.body,/你种下/);
 }
});
check('unfinished birthday and malformed completion values stay first arrival',()=>{
 assert.equal(invitationCopy(config,{birthdayNight:true,fireworksSeen:true}).returning,false);
 assert.equal(invitationCopy(config,{afterPartyEntered:'true',fireworksCompleted:1}).returning,false);
});
check('flower callback appears only when a flower was actually planted',()=>{
 const copy=invitationCopy(config,Object.freeze({afterPartyEntered:true,flowerPlanted:true}));
 assert.match(copy.body,/你种下的花/);
 assert.doesNotMatch(invitationCopy(config,{afterPartyEntered:true,selectedFlower:'pink'}).body,/你种下的花/);
});
check('dedicated invitation carries its own greeting and sender without inventing shared memories',()=>{
 const copy=invitationCopy({...config,sender:'关山月'},Object.freeze({}),{dedicated:true,entered:false});
 assert.equal(copy.addressee,'致XXX');assert.equal(copy.signature,'——关山月');
 assert.equal(copy.dedication,'给小太阳：');assert.match(copy.body,/欢迎来到小岛/);
 assert.equal(copy.returning,false);assert.doesNotMatch(copy.body,/记得|我们曾|你种下|回来/);
});
check('dedicated invitation resumes an early visit without claiming birthday completion',()=>{
 const copy=invitationCopy(config,Object.freeze({}),{dedicated:true,entered:true});
 assert.equal(copy.returning,true);assert.equal(copy.heading,'XXX，你回来啦');
 assert.doesNotMatch(copy.body,/种下|烟花|愿望已经/);
 assert.equal(invitationCopy(config,{}, {entered:true}).returning,false,'ordinary entry copy remains compatible');
});
console.log(JSON.stringify({status:'pass',checks:checks.length,names:checks},null,2));
