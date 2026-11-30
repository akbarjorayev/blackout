import { RegexDetector } from '../detect/regex-detector';
import { PlaceholderVault } from '../detect/placeholder-vault';
import { AiClient } from './ai-client';
import { ChatPage } from './chat-page';
import { findChatSite } from './chat-sites';
import { PromptGuard } from './prompt-guard';
import { PromptScanner } from './prompt-scanner';
import { ReplyUnmasker } from './reply-unmasker';

function start(): void {
  const site = findChatSite(location.hostname);
  if (!site) return console.warn(`[Blackout] no chat site profile for ${location.hostname}`);

  const page = new ChatPage(site);
  const vault = new PlaceholderVault();
  const ai = new AiClient();

  // Started separately so a failure in one never disables the other.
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
}

start();
