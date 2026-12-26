import assert from 'node:assert/strict';
import fs from 'node:fs';

// Load the production module without its build-time CSS import. No browser or
// GPU is faked as "accepted": only the availability gate is under test here.
const source = fs.readFileSync(new URL('../src/manor-v1/BrowserCompatibility.js', import.meta.url), 'utf8').replace("import './browser-compatibility.css';", '');
const load = suffix => import('data:text/javascript;base64,' + Buffer.from(source + '\n//' + suffix).toString('base64'));
const {probeBrowserCompatibility: probe, compatibilityPlayUrl: playUrl} = await load('pure');
let passed = 0;
async function check(name, fn) { await fn(); passed++; console.log('PASS ' + name); }
function deferred() { let resolve, reject; const promise = new Promise((a,b) => { resolve=a; reject=b; }); return {promise, resolve, reject}; }
function clock() { let run, cleared = 0; return {setTimer(fn) { run=fn; return 1; }, clearTimer(id) { assert.equal(id, 1); cleared++; }, expire() { run(); }, get cleared() { return cleared; }}; }

await check('invitation values retain order, duplicates and encoding; private flags/hash are removed', () => {
	assert.equal(playUrl('https://example.com/?invite=xxx-2026&diagnostics&invite=second%20value&landscape-content=1#private'), 'https://example.com/?invite=xxx-2026&invite=second+value');
	assert.equal(playUrl('https://example.com/manor.html?diagnostics#private'), 'https://example.com/manor.html');
});
await check('insecure pages and absent WebGPU never request an adapter', async () => {
	let calls=0; const gpu={requestAdapter() { calls++; }};
	assert.deepEqual(await probe({secureContext:false,gpu}), {ok:false,reason:'secure-context'});
	assert.deepEqual(await probe({secureContext:true,gpu:null}), {ok:false,reason:'unavailable'});
	assert.deepEqual(await probe({secureContext:true,gpu:{}}), {ok:false,reason:'unavailable'});
	assert.equal(calls,0);
});
await check('usable adapter passes without requesting a device or rejecting a WeChat user agent', async () => {
	const adapter={requestDevice() { throw new Error('Device creation is outside this gate'); }}; let calls=0;
	const result=await probe({secureContext:true,gpu:{async requestAdapter(options) { calls++; assert.deepEqual(options,{powerPreference:'high-performance'}); return adapter; }}});
	assert.deepEqual(result,{ok:true,reason:'available'}); assert.equal(calls,1);
});
await check('null, rejected and synchronously thrown adapter results stay blocked', async () => {
	assert.deepEqual(await probe({secureContext:true,gpu:{requestAdapter:async()=>null}}),{ok:false,reason:'no-adapter'});
	assert.deepEqual(await probe({secureContext:true,gpu:{requestAdapter:async()=>{throw new Error('driver');}}}),{ok:false,reason:'adapter-rejected'});
	assert.deepEqual(await probe({secureContext:true,gpu:{requestAdapter(){throw new Error('policy');}}}),{ok:false,reason:'adapter-rejected'});
});
await check('timeout releases the check; a late adapter or rejection cannot change that result', async () => {
	for (const late of ['resolve','reject']) {
		const pending=deferred(),timer=clock();
		const result=probe({secureContext:true,gpu:{requestAdapter:()=>pending.promise},...timer});
		await Promise.resolve(); timer.expire(); assert.deepEqual(await result,{ok:false,reason:'timeout'}); assert.equal(timer.cleared,1);
		pending[late](late==='resolve'?{}:new Error('late failure')); await Promise.resolve();
		assert.deepEqual(await result,{ok:false,reason:'timeout'});
	}
});

// Minimal DOM fixture tests the real gate's pending/retry/copy lifecycle.
class Element {
	constructor(tag='div') { this.tag=tag; this.attrs=new Map(); this.inert=false; this.hidden=false; this.children=[]; this.isConnected=false; this.disabled=false; this.dataset={}; this.textContent=''; this.value=''; }
	setAttribute(k,v) { this.attrs.set(k,String(v)); }
	getAttribute(k) { return this.attrs.has(k)?this.attrs.get(k):null; }
	removeAttribute(k) { this.attrs.delete(k); }
	set innerHTML(v) { this.html=v; if(this.id==='browser-compatibility') this.nodes=Object.fromEntries(['.compatibility-direction','textarea','.compatibility-copy','.compatibility-copy-status','.compatibility-link','.compatibility-retry','.compatibility-reason','footer'].map(k=>[k,new Element()])); }
	get innerHTML() { return this.html; }
	querySelector(s) { return this.nodes?.[s]; }
	append(e) { this.children.push(e); e.parent=this; e.isConnected=true; }
	focus() { document.activeElement=this; }
	select() { this.selected=true; }
	setSelectionRange(a,b) { this.selection=[a,b]; }
	remove() { this.isConnected=false; if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this); }
}
const classes=new Set(),body=new Element('body'); body.classList={add:x=>classes.add(x),remove:x=>classes.delete(x)};
const background=new Element();background.setAttribute('aria-hidden','false');body.append(background);
globalThis.document={body,createElement:tag=>new Element(tag),querySelector:()=>null};
globalThis.location={href:'https://example.com/?invite=xxx-2026&diagnostics&landscape-content=1'};
globalThis.isSecureContext=true;
const nav={userAgent:'MicroMessenger test',gpu:null,clipboard:{writeText:async()=>{throw new Error('denied');}}};
Object.defineProperty(globalThis,'navigator',{configurable:true,value:nav});
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};

await check('unsupported entry remains pending; copying works manually and retry permits one entry', async () => {
	const {ensureBrowserCompatibility}=await load('lifecycle');
	let resolved=0;const promise=ensureBrowserCompatibility();promise.then(()=>resolved++);
	assert.equal(ensureBrowserCompatibility(),promise);await flush();assert.equal(resolved,0);
	const panel=body.children.find(x=>x.id==='browser-compatibility');assert(panel);assert.equal(panel.dataset.reason,'unavailable');
	assert.match(panel.querySelector('.compatibility-direction').textContent,/微信右上角/);assert.equal(background.inert,true);assert.equal(background.getAttribute('aria-hidden'),'true');
	const copy=panel.querySelector('.compatibility-copy');await copy.onclick();
	assert.equal(panel.querySelector('.compatibility-link').hidden,false);assert.equal(panel.querySelector('textarea').value,'https://example.com/?invite=xxx-2026');assert(panel.querySelector('textarea').selected);assert.equal(copy.disabled,false);
	let calls=0;const pending=deferred();nav.gpu={requestAdapter:()=>{calls++;return pending.promise;}};
	const retry=panel.querySelector('.compatibility-retry');retry.onclick();retry.onclick();await flush();assert.equal(calls,1);assert.equal(retry.disabled,true);assert.equal(resolved,0);
	pending.resolve({});assert.equal(await promise,true);await flush();assert.equal(resolved,1);assert.equal(panel.isConnected,false);assert.equal(background.inert,false);assert.equal(background.getAttribute('aria-hidden'),'false');assert.equal(classes.size,0);
	assert.equal(ensureBrowserCompatibility(),promise);retry.onclick();await flush();assert.equal(calls,1);
});
await check('a failed retry remains actionable without resolving the entry', async () => {
	nav.gpu=null;const {ensureBrowserCompatibility}=await load('retry-failure');let resolved=false;ensureBrowserCompatibility().then(()=>resolved=true);await flush();
	const panel=body.children.find(x=>x.id==='browser-compatibility');const retry=panel.querySelector('.compatibility-retry');
	nav.gpu={requestAdapter:async()=>null};retry.onclick();await flush();assert.equal(resolved,false);assert.equal(panel.dataset.reason,'no-adapter');assert.equal(retry.disabled,false);
	nav.gpu={requestAdapter:async()=>({})};retry.onclick();await flush();assert.equal(resolved,true);assert.equal(panel.isConnected,false);
});
await check('supported browser passes directly, including WeChat, with no advice element', async () => {
	const {ensureBrowserCompatibility}=await load('supported');nav.gpu={requestAdapter:async()=>({})};const before=body.children.length;assert.equal(await ensureBrowserCompatibility(),true);assert.equal(body.children.length,before);assert.equal(background.inert,false);
});
console.log(JSON.stringify({passed,scope:'availability and entry lifecycle only; no real browser/GPU compatibility claim'}));
