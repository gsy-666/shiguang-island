// One retained whale, loaded after entry. Failed attempts remain manually retryable.
export class DeferredWhale{
 constructor(app,game=app.game){this.app=app;this.game=game;this.state='waiting';this.attempts=0;this.error='';this.events=[];this.beginAt=0;this.pending=null}
 begin(){if(!this.beginAt)this.beginAt=performance.now()}
 update(){if(this.state==='waiting'&&this.beginAt&&performance.now()-this.beginAt>12000&&!document.hidden&&!this.game.orientationSuspended&&this.game.owner==='play'&&(!this.app.entryPreparation||this.app.entryPreparation.complete))this.request()}
 request(){
  if(this.pending)return this.pending;if(this.state==='ready')return Promise.resolve(true);if(document.hidden||this.game.orientationSuspended)return Promise.resolve(false);
  this.state='loading';this.error='';this.attempts++;this.events.push({type:'start',at:performance.now()});
  this.pending=this.app.whale.load().then(()=>{this.app.reef?.setWhale?.(this.app.whale);this.state='ready';this.events.push({type:'ready',at:performance.now()});return true}).catch(e=>{this.state='failed';this.error=e.message;this.events.push({type:'failed',at:performance.now()});this.game.toast?.('海上的景物还没加载好，可在暂停菜单重试。');return false}).finally(()=>{this.pending=null;this.game.root?.querySelector('#whale-retry')?.toggleAttribute('hidden',this.state!=='failed')});return this.pending;
 }
 diagnostics(){return{state:this.state,attempts:this.attempts,ready:!!this.app.whale?.ready,error:this.error,events:this.events}}
}
