// Original, lightweight line artwork: no textures or icon-font requests.
const paths={
 whale:'<path d="M3 17c4 0 5 6 13 6s11-5 11-11c-3 0-5 2-6 4-1-2-3-3-5-3 0 3 2 5 4 6M5 17v-5m-3 0c0-4 6-4 6 0M2 27c3-2 5 2 8 0s5 2 8 0 5 2 10 0"/><circle cx="8" cy="19" r=".7"/>',
 helm:'<circle cx="16" cy="16" r="8"/><circle cx="16" cy="16" r="2"/><path d="M16 3v11m0 4v11M3 16h11m4 0h11M7 7l8 8m2 2 8 8M7 25l8-8m2-2 8-8"/>',
 dive:'<path d="M4 9h24v8c0 5-9 5-10 0h-4c-1 5-10 5-10 0Zm0 3H2m26 0h2M24 9V4h4v13c0 7-3 11-8 11M6 26c2-2 4-2 6 0"/>',
 board:'<path d="m4 18 4 8h16l4-8ZM9 18v-6h10v6M14 12V6m-4 3 4-4 4 4M3 29c3-2 5 2 8 0s5 2 8 0 5 2 10 0"/>',
 light:'<path d="m6 23 9-9 5 5-9 9ZM15 14l1-5 7 7-3 3M20 7l3-3m2 8 4-1m-13-7 1-3"/><path class="sea-light-rays" d="m24 8 4-4m-2 12 4 1M15 6l-1-4"/>',
 return:'<path d="m12 15 9-8 9 8M15 13v14h12V13M19 27v-8h5v8M12 7H7a4 4 0 0 0-4 4v8m-3-4 3 4 4-4"/>',
 help:'<circle cx="16" cy="16" r="12"/><path d="M12 12a4 4 0 0 1 8 0c0 3-4 3-4 6m0 5v.2"/>',
};
export function seaIcon(name){return `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths[name]||paths.help}</svg>`}
export function seaAction(name,label,accessible,key=''){
 return `<button type="button" data-sea="${name}" aria-label="${accessible}" title="${accessible}${key?' · '+key:''}"${name==='light'?' aria-pressed="false"':''}${name==='help'?' aria-expanded="false" aria-controls="sea-help"':''}><span class="sea-action-icon">${seaIcon(name)}${key?`<kbd>${key}</kbd>`:''}</span><span class="sea-action-label">${label}</span></button>`;
}
