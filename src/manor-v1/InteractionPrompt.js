import {interactionActions} from './InteractionState.js';
import './interaction-prompt.css';

// Original outline glyphs share one visual weight without downloading a font.
const paths={
 boat:'M3 16h26l-4 10H8L3 16Zm13-13v13M17 4l8 9h-8M3 29c3-2 5 2 8 0s5 2 8 0 5 2 10 0',
 cake:'M5 16h22v12H5ZM8 16v-5h16v5M11 11V7m10 4V7M16 11V4M5 21c3 4 5-4 8 0s5-4 8 0 4-2 6 0M3 28h26',
 cup:'M8 5h13v14a6.5 6.5 0 0 1-13 0V5Zm13 2h3a4 4 0 0 1 0 8h-3M5 28h21M13 3V1m5 2V1',
 mirror:'M24 12a8 10 0 1 1-16 0 8 10 0 1 1 16 0ZM16 22v7m-6 0h12M12 8l5-3',
 music:'M13 23V7l13-3v16M13 11l13-3M13 23c0 5-9 6-9 1s9-6 9-1Zm13-3c0 5-9 6-9 1s9-6 9-1Z',
 seat:'M7 17V5h18v12M4 16v9h24v-9M4 20h24M7 25v4m18-4v4',
 letter:'M3 8h26v18H3ZM3 8l13 10L29 8M3 26l9-10m17 10-9-10M11 4h10',
 flower:'M16 17v13m0-5c-6 0-9-3-9-7 5 0 9 3 9 7Zm0-2c6 0 9-3 9-7-5 0-9 3-9 7ZM16 8c-8-8-13 3-5 5-3 8 10 10 10 2 8 0 8-11 0-9 1-8-10-7-5 2Z',
 moon:'M23 4a12 12 0 1 0 5 18A12 12 0 0 1 23 4ZM6 4v4M4 6h4M27 9v6m-3-3h6',
 star:'m16 2 3.8 8.5L29 12l-6.7 6.7L24 28l-8-4.5L8 28l1.7-9.3L3 12l9.2-1.5L16 2Z',
};
function glyph(icon){return `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[icon]||paths.star}"/></svg>`}
export class InteractionPrompt{
 constructor(game){
  this.game=game;this.signature='';this.current=null;
  const el=document.createElement('aside');el.id='interaction-prompt';el.hidden=true;el.setAttribute('aria-label','附近可以互动');
  el.innerHTML='<div class="interaction-heading"><span class="interaction-object-icon" aria-hidden="true"></span><span class="interaction-object-name"></span><span class="interaction-ready">可以互动</span></div><div class="interaction-actions"></div>';
  game.root.append(el);this.el=el;this.touch=game.root.querySelector('#interact');this.icon=el.querySelector('.interaction-object-icon');this.name=el.querySelector('.interaction-object-name');this.actions=el.querySelector('.interaction-actions');
  el.addEventListener('click',e=>{const button=e.target.closest('button[data-command]');if(!button)return;const now=interactionActions(game);if(!now||now.id!==this.current?.id||!now.actions.some(a=>a.command===button.dataset.command&&a.key===button.dataset.key))return;game.resetInput();if(button.dataset.command==='return')game.cruise.returnHome();else game.interact();this.update();if(game.owner==='play')game.app.engine.domElement.focus({preventScroll:true})});
 }
 update(){
  const g=this.game,current=interactionActions(g);this.current=current;
  const hidden=!current;if(this.el.hidden!==hidden)this.el.hidden=hidden;g.root.classList.toggle('has-interaction-prompt',!!current);
  // Native touch controls retain their familiar location and use the same label.
  const touch=this.touch,primary=current?.actions.find(a=>a.command==='interact'),disabled=!primary;
  if(touch.disabled!==disabled)touch.disabled=disabled;const label=g.mobileInterface?.enabled?'互动':primary?.label||'互动';if(touch.textContent!==label)touch.textContent=label;const ariaLabel=primary?.label||'互动';if(touch.getAttribute('aria-label')!==ariaLabel)touch.setAttribute('aria-label',ariaLabel);
  if(!current){this.signature='';return}
  const signature=JSON.stringify(current);if(signature===this.signature)return;this.signature=signature;
  this.el.dataset.target=current.id;
  this.icon.innerHTML=glyph(current.icon);
  this.name.textContent=current.name;
  const actions=this.actions;actions.replaceChildren();
  for(const [i,a]of current.actions.entries()){
   const button=document.createElement('button');button.type='button';button.dataset.command=a.command;button.dataset.key=a.key;button.className=i?'interaction-secondary':'interaction-primary';button.setAttribute('aria-label',`${a.key} · ${a.label}`);
   const key=document.createElement('kbd');key.textContent=a.key;key.setAttribute('aria-hidden','true');
   const label=document.createElement('span');label.textContent=a.label;
   const arrow=document.createElement('span');arrow.className='interaction-chevron';arrow.textContent='›';arrow.setAttribute('aria-hidden','true');
   button.append(key,label,arrow);actions.append(button);
  }
 }
}
