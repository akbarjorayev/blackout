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

new PromptGuard(page, new PromptScanner(new RegexDetector(), ai), vault, ai).start();
new ReplyUnmasker(vault, page).start();
