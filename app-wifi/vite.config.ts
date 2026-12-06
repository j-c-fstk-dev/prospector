import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Dois builds:
//  - `npm run build`        -> PWA instalável (manifest + service worker) em dist/
//  - `npm run build:single` -> um único index.html (dist-single/) para apresentação por link
export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  return {
    plugins: [
      react(),
      single
        ? viteSingleFile()
        : VitePWA({
            registerType: 'autoUpdate',
            injectRegister: 'script',
            includeAssets: ['favicon.ico', 'apple-touch-icon.png'],
            manifest: {
              name: 'Prospector III 560 · Santhiago Tecnologias',
              short_name: 'Prospector',
              description: 'Acompanhe e controle o Prospector III 560 pelo Wi-Fi.',
              lang: 'pt-BR',
              theme_color: '#0A2540',
              background_color: '#F5F7FA',
              display: 'standalone',
              start_url: '.',
              scope: '.',
              icons: [
                { src: 'android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
                { src: 'android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
                { src: 'android-chrome-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
              ],
            },
          }),
    ],
    build: { outDir: single ? 'dist-single' : 'dist' },
  };
});
