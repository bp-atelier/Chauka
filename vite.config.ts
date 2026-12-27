import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    preact(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src/pwa',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,wasm}'],
      },
      manifest: {
        name: 'Chauka',
        short_name: 'Chauka',
        description: 'Chauka — 3D Connect-4 Progressive Web App',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#121826',
        background_color: '#121826',
        icons: [],
      },
    }),
  ],
  worker: {
    format: 'es',
  },
});
