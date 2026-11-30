import { RegexDetector } from '../detect/regex-detector';
import { PlaceholderVault } from '../detect/placeholder-vault';
import { AiClient } from './ai-client';
import { ChatPage } from './chat-page';
import { findChatSite, type ChatSiteProfile } from './chat-sites';
import { DEMO_FRAGMENT, demoPrompt } from './demo-prompt';
import { PromptGuard } from './prompt-guard';
import { PromptScanner } from './prompt-scanner';
import { ReplyUnmasker } from './reply-unmasker';

const EDITOR_TIMEOUT_MS = 15_000;

/**
 * Opened from the setup page's "Works on" links: types the demo prompt without sending it,
 * so the user presses Enter and sees Blackout step in.
 */
async function fillDemoPrompt(site: ChatSiteProfile, page: ChatPage): Promise<void> {
  if (location.hash !== `#${DEMO_FRAGMENT}`) return;
  history.replaceState(history.state, '', location.pathname + location.search);
  await page.waitForEditor(EDITOR_TIMEOUT_MS);
  page.replacePrompt(demoPrompt(site.name));
}

function start(): void {
  const site = findChatSite(location.hostname);
  if (!site) return console.warn(`[Blackout] no chat site profile for ${location.hostname}`);

  const page = new ChatPage(site);
  const vault = new PlaceholderVault();
  const ai = new AiClient();

  // Started separately so a failure in one never disables the others.
  try {
    new PromptGuard(page, new PromptScanner(new RegexDetector(), ai), vault, ai).start();
  } catch (e) {
    console.error('[Blackout] send guard failed to start', e);
  }
  try {
    new ReplyUnmasker(vault, page).start();
  } catch (e) {
    console.error('[Blackout] reply unmasker failed to start', e);
  }
  fillDemoPrompt(site, page).catch((e) => console.error('[Blackout] demo prompt failed', e));
}

start();
