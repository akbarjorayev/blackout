import { defineManifest } from '@crxjs/vite-plugin';
import pkg from './package.json' with { type: 'json' };

export default defineManifest({
  manifest_version: 3,
  name: 'Blackout',
  description: 'Stops your private data from leaking into AI chatbots. Detection runs on-device with Gemini Nano.',
  version: pkg.version,
  minimum_chrome_version: '139',
  action: { default_title: 'Blackout' },
  options_page: 'src/onboarding/onboarding.html',
  background: { service_worker: 'src/background.ts', type: 'module' },
  permissions: ['offscreen'],
  content_scripts: [
    {
      matches: ['https://gemini.google.com/*'],
      js: ['src/content/main.ts'],
      run_at: 'document_idle',
    },
  ],
});
