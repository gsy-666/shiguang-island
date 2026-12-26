import { defineConfig } from 'vite';

export default defineConfig( {
	// relative asset paths: the build runs from any sub-path (GitHub Pages serves it under /tidewater/)
	base: './',
	build: { outDir: 'dist', target: 'esnext', chunkSizeWarningLimit: 4000, rollupOptions: { input: { tidewater: 'index.html', birthday: 'birthday.html', manor: 'manor.html' } } },
	server: { port: 5188, strictPort: true, host: '127.0.0.1' },
} );
