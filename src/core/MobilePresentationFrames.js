// Modal HTML and video keep receiving input/RAF while the last island image is
// held. Only these stationary presentations can safely stop the world renderer.
export function canHoldMobileScene( app ) {
	const game = app.entryGame;
	if ( ! app.villaMobilePerformance || game?.ready !== true ) return false;
	if ( game.cinematic?.active ) return game.cinematic.phase === 'film';
	return game.owner === 'start' || game.owner === 'pause';
}

export class MobilePresentationFrames {
	constructor( app ) {
		this.app = app;
		this.dirty = true;
		this.held = false;
		this.renderedFrames = 0;
		this.heldFrames = 0;
		// Assigning canvas.width clears the surface even at an unchanged size.
		app.engine.onResize.push( () => { this.dirty = true; } );
	}

	update( dt ) {
		const app = this.app;
		if ( ! this.dirty && canHoldMobileScene( app ) ) {
			this.held = true;
			this.heldFrames ++;
			// In the full path player.update is bound to entryGame.update. Never
			// run both paths in one frame, including when a CG finishes here.
			app.entryGame.update( dt );
			app.entryPreparation?.update();
			// Background resource uploads may leave commands; do not drop them.
			if ( app.gpu.encoder ) app.gpu.submit();
			app.performanceReport?.sample( performance.now(), false );
			app.updateAudio( dt );
			app.ui?.update( dt );
			app.input.endFrame();
			return true;
		}
		if ( this.held ) {
			this.held = false;
			// The first new frame may have a different camera or time of day.
			app.post._hasPrev = false;
			if ( app.post.motionBlur ) app.post.motionBlur._hasPrev = false;
			if ( app.post.taau ) app.post.taau._needsRestart = true;
			if ( app._fps ) {
				app._fps.lastAt = null;
				app._fps.acc = app._fps.n = app._fps.worst = 0;
			}
		}
		return false;
	}

	didRender() { this.dirty = false; this.renderedFrames ++; }
}
