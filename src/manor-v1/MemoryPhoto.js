import { MAX_IMAGE_BYTES } from './KeepsakeStore.js';

export const PHOTO_MAX_EDGE = 1600;
export const PHOTO_DEFAULT_EDGE = 1280;

function wrap( context, text, width ) {

	const lines = []; let line = '';
	for ( const char of text ) {

		if ( line && context.measureText( line + char ).width > width ) { lines.push( line ); line = ''; }
		line += char;

	}
	if ( line ) lines.push( line );
	return lines;

}

function caption( context, width, height, config ) {

	// Use the existing V3 birthday caption and author-configured souvenir title only.
	const greeting = '生日快乐，' + ( config.recipient || '今天的寿星' );
	const title = typeof config.souvenir?.title === 'string' ? config.souvenir.title.trim() : '';
	let size = Math.max( 14, Math.round( Math.min( width, height ) * .044 ) );
	const margin = Math.max( 12, Math.round( width * .04 ) );
	let lines;
	do {

		context.font = `500 ${ size }px "Microsoft YaHei", "PingFang SC", sans-serif`;
		lines = wrap( context, greeting, width - margin * 2 );
		if ( lines.length <= 2 || size <= 10 ) break;
		size --;

	} while ( size > 0 );
	const lineHeight = size * 1.4;
	const titleSize = Math.max( 10, Math.round( size * .56 ) );
	const band = Math.min( height * .36, lines.length * lineHeight + ( title ? titleSize * 1.5 : 0 ) + margin * 1.2 );
	const gradient = context.createLinearGradient( 0, height - band * 1.5, 0, height );
	gradient.addColorStop( 0, 'rgba(4,13,30,0)' );
	gradient.addColorStop( .52, 'rgba(4,13,30,.54)' );
	gradient.addColorStop( 1, 'rgba(4,13,30,.86)' );
	context.fillStyle = gradient;
	context.fillRect( 0, height - band * 1.5, width, band * 1.5 );
	context.textAlign = 'center';
	context.textBaseline = 'middle';
	context.fillStyle = '#fff0c7';
	const top = height - band + lineHeight * .5;
	lines.forEach( ( line, index ) => context.fillText( line, width / 2, top + index * lineHeight, width - margin * 2 ) );
	if ( title ) {

		context.font = `400 ${ titleSize }px "Microsoft YaHei", "PingFang SC", sans-serif`;
		context.fillStyle = '#f2e9dc';
		context.fillText( title, width / 2, top + lines.length * lineHeight + titleSize * .35, width - margin * 2 );

	}

}

// Call directly in the same task after GPU.submit(). drawImage happens before any await,
// so the WebGPU frame is copied while its presented canvas texture is still available.
export async function capture( source, config = {}, options = {} ) {

	if ( ! source || ! Number.isFinite( source.width ) || ! Number.isFinite( source.height ) || source.width < 1 || source.height < 1 ) throw new Error( '运行画面尚未准备好，请稍后重试。' );
	const requested = Number.isFinite( options.maxEdge ) ? Math.round( options.maxEdge ) : PHOTO_DEFAULT_EDGE;
	const maxEdge = Math.max( 320, Math.min( PHOTO_MAX_EDGE, requested ) );
	const scale = Math.min( 1, maxEdge / Math.max( source.width, source.height ) );
	const canvas = document.createElement( 'canvas' );
	const crop = options.crop || { x: 0, y: 0, width: 1, height: 1 };
	if ( ! [crop.x, crop.y, crop.width, crop.height].every( Number.isFinite ) || crop.x < 0 || crop.y < 0 || crop.width <= 0 || crop.height <= 0 || crop.x + crop.width > 1.001 || crop.y + crop.height > 1.001 ) throw new Error( '取景范围无效，请重新取景。' );
	canvas.width = Math.max( 1, Math.round( source.width * crop.width * scale ) );
	canvas.height = Math.max( 1, Math.round( source.height * crop.height * scale ) );
	const context = canvas.getContext( '2d', { alpha: false } );
	if ( ! context ) throw new Error( '浏览器无法生成纪念照，本次没有保存图片。' );
	context.drawImage( source, source.width * crop.x, source.height * crop.y, source.width * crop.width, source.height * crop.height, 0, 0, canvas.width, canvas.height );
	const created = Date.now();
	caption( context, canvas.width, canvas.height, config );
	if ( options.frame === 'paper' || options.frame === 'night' ) {
		const border = Math.max( 6, Math.round( Math.min( canvas.width, canvas.height ) * .024 ) );
		context.strokeStyle = options.frame === 'paper' ? '#efe6d1' : '#193c51';
		context.lineWidth = border * 2;
		context.strokeRect( 0, 0, canvas.width, canvas.height );
		context.strokeStyle = options.frame === 'paper' ? '#b59a66' : '#c2d8dd';
		context.lineWidth = 1;
		context.strokeRect( border + 3, border + 3, canvas.width - border * 2 - 6, canvas.height - border * 2 - 6 );
	}
	const blob = await new Promise( ( resolve, reject ) => canvas.toBlob( value => {

		if ( ! value || ! value.size || value.type !== 'image/jpeg' ) { reject( new Error( '这次留影编码失败，请重新留影。' ) ); return; }
		if ( value.size > MAX_IMAGE_BYTES ) { reject( new Error( '这次留影图片过大，请缩小画面后重试。' ) ); return; }
		resolve( value );

	}, 'image/jpeg', .88 ) );
	return { blob, created, width: canvas.width, height: canvas.height };

}

// Invoke in a button/pointer handler. Browsers without download support can display url in
// an <img> for long-press saving; retain this handle until that preview closes, then revoke().
export function saveImage( blob, filename = 'birthday-memory.jpg' ) {

	if ( ! ( blob instanceof Blob ) || ! blob.size || ! /^image\/(jpeg|png|webp)$/i.test( blob.type ) ) throw new Error( '没有可导出的图片。' );
	const url = URL.createObjectURL( blob ), anchor = document.createElement( 'a' );
	const name = String( filename ).replace( /[<>:"/\\|?*\u0000-\u001f]/g, '-' ).slice( 0, 180 ) || 'birthday-memory.jpg';
	let revoked = false;
	const revoke = () => { if ( ! revoked ) { URL.revokeObjectURL( url ); revoked = true; } };
	anchor.href = url;
	anchor.download = name;
	anchor.rel = 'noopener';
	anchor.style.display = 'none';
	try {

		document.body.appendChild( anchor );
		anchor.click();

	} catch ( error ) { revoke(); throw error; }
	finally { anchor.remove(); }
	return { url, revoke, downloadSupported: 'download' in anchor };

}
