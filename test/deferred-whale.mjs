import assert from 'node:assert/strict';
import {DeferredWhale} from '../src/manor-v1/DeferredWhale.js';
globalThis.document={hidden:false};
let calls=0,settle,reef=0,toasts=0;
const app={whale:{ready:false,load:()=>{calls++;return new Promise((resolve,reject)=>{settle={resolve,reject}})}},reef:{setWhale:()=>reef++},game:{owner:'play',orientationSuspended:false,toast:()=>toasts++}};
const formal=app.game;app.game={owner:"original-world-controller"};const d=new DeferredWhale(app,formal);d.begin();d.update();assert.equal(calls,0,'not entry blocking');d.beginAt=performance.now()-13000;
document.hidden=true;d.update();assert.equal(calls,0,'background does not start');document.hidden=false;formal.orientationSuspended=true;d.update();assert.equal(calls,0,'portrait does not start');formal.orientationSuspended=false;
d.update();const first=d.pending;assert.equal(calls,1);assert.equal(d.request(),first,'one shared in-flight attempt');settle.reject(Error('fixture network error'));assert.equal(await first,false);assert.equal(d.state,'failed');assert.equal(toasts,1);d.update();assert.equal(calls,1,'failure never auto loops');
const retry=d.request();assert.equal(calls,2);assert.equal(d.request(),retry);app.whale.ready=true;settle.resolve();assert.equal(await retry,true);assert.equal(reef,1);await d.request();assert.equal(calls,2,'ready retained whale never reloads');assert.equal(d.attempts,2);console.log('deferred-whale: PASS (entry, hidden/portrait, dedupe, manual failure retry, retained ready)');
