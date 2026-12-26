import { decodePNG } from './PNGDecoder.js';

globalThis.onmessage = async event => {

	const request = event.data;
	if ( request?.protocol !== 'whale-png-v1' || request.type !== 'decode' ) return;
	try {

		const image = await decodePNG( request.buffer );
		globalThis.postMessage( { protocol: 'whale-png-v1', type: 'ready', ...image }, [ image.data.buffer ] );

	} catch ( error ) {

		globalThis.postMessage( { protocol: 'whale-png-v1', type: 'error', message: String( error?.message || error ) } );

	}

};
