import { defineManifest } from '@crxjs/vite-plugin';
import pkg from './package.json' with { type: 'json' };

const CHAT_SITES = ['https://gemini.google.com/*', 'https://chatgpt.com/*', 'https://chat.openai.com/*', 'https://claude.ai/*'];

export default defineManifest({
  manifest_version: 3,
  name: 'Blackout',
  description: 'Stops your private data from leaking into AI chatbots. Detection runs on-device with Gemini Nano.',
  version: pkg.version,
  minimum_chrome_version: '139',
  icons: { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png', 48: 'icons/icon-48.png', 128: 'icons/icon-128.png' },
  action: { default_title: 'Blackout', default_icon: { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png' } },
  options_page: 'src/onboarding/onboarding.html',
  background: { service_worker: 'src/background.ts', type: 'module' },
  permissions: ['offscreen'],
  content_scripts: [
    {
      matches: CHAT_SITES,
      js: ['src/content/main.ts'],
      run_at: 'document_idle',
    },
  ],
  // The in-chat panel shows the Blackout logo.
  web_accessible_resources: [{ resources: ['icons/icon-32.png'], matches: CHAT_SITES }],
});
