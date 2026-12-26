// Keep touch separate from physical keys: releasing a thumb cannot release a key.
export function attachSeaTouchInput(game){
 const input=game.app.input,down=input.down,hit=input.hit,endFrame=input.endFrame;
 const active=()=>game.cruise?.aboard&&!game.cruise.transfer&&game.touchControls.sync();
 const touchDown=code=>{
  if(!active())return false;
  const {x,y}=game.joy,threshold=.18;
  if(code==='KeyW')return y>threshold;
  if(code==='KeyS')return y<-threshold;
  if(code==='KeyA')return x<-threshold;
  if(code==='KeyD')return x>threshold;
  if(code==='ShiftLeft')return !!game.touchFast;
  return game.touchControls.held(code);
 };
 const combinedDown=function(code){return down.call(this,code)||touchDown(code)};
 const combinedHit=function(code){return hit.call(this,code)||!!(active()&&game.touchControls.hit(code))};
 const finishFrame=function(...args){const result=endFrame.apply(this,args);game.touchControls.endFrame();return result};
 input.down=combinedDown;input.hit=combinedHit;input.endFrame=finishFrame;
 return()=>{if(input.down===combinedDown)input.down=down;if(input.hit===combinedHit)input.hit=hit;if(input.endFrame===finishFrame)input.endFrame=endFrame};
}

export class MobileSeaControls{
 constructor(game){
  this.game=game;this.restoreInput=attachSeaTouchInput(game);
  const controls=game.root.querySelector('#touch-controls');
  this.buttons=['rise','dive'].map((kind,index)=>{
   const button=document.createElement('button');button.id='touch-'+kind;button.type='button';button.hidden=true;
   button.setAttribute('aria-label',index?'按住下潜':'按住上浮');button.title=index?'按住下潜，松手停下':'按住上浮，松手停下';
   button.innerHTML=`<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${index?'M14 4v14m-5-5 5 5 5-5':'M14 19V5m-5 5 5-5 5 5'}M3 24q3-3 6 0t6 0 6 0 5 0"/></svg><span>${index?'下潜':'上浮'}</span>`;
   controls.append(button);
   game.touchControls.bindHold(button,index?'KeyC':'Space',{enabled:()=>this.swimming()});
   return button;
  });
 }
 swimming(){const g=this.game;return !!(g.cruise?.aboard&&!g.cruise.transfer&&g.app.player.mode==='swim')}
 sync(){
  const g=this.game,aboard=!!g.cruise?.aboard,swim=this.swimming();
  g.root.classList.toggle('manor-at-sea',aboard);g.root.dataset.seaMode=aboard?g.app.player.mode:'';
  for(const button of this.buttons)button.hidden=!swim||g.owner!=='play'||!!g.orientationSuspended||!!g.cinematic?.active;
 }
}
