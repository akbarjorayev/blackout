import { RegexDetector } from '../detect/regex-detector';
import { PlaceholderVault } from '../detect/placeholder-vault';
import { AiClient } from './ai-client';
import { GeminiPage } from './gemini-page';
import { PromptGuard } from './prompt-guard';
import { PromptScanner } from './prompt-scanner';
import { ReplyUnmasker } from './reply-unmasker';

const page = new GeminiPage();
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
