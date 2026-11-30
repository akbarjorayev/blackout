import { defineConfig } from 'vite';
import { crx } from '@crxjs/vite-plugin';
import manifest from './manifest.config.ts';

export default defineConfig({
  plugins: [crx({ manifest })],
  build: {
    rollupOptions: {
      // The offscreen document is created at runtime, so the manifest doesn't reference it.
      input: { offscreen: 'src/offscreen/offscreen.html' },
    },
  },
});
