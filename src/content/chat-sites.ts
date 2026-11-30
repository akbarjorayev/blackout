/**
 * The only things that differ between chatbots: where the prompt box and the send button live.
 * Supporting a new site means adding a profile here and its URL to manifest.config.ts.
 */
export interface ChatSiteProfile {
  readonly name: string;
  readonly hostnames: readonly string[];
  /** The contenteditable prompt box. */
  readonly editor: string;
  readonly sendButton: string;
  /** Matches the send button while it acts as "stop generating"; those clicks must pass through. */
  readonly stopButton: string;
}

export const CHAT_SITES: readonly ChatSiteProfile[] = [
  {
    name: 'Gemini',
    hostnames: ['gemini.google.com'],
    editor: 'rich-textarea .ql-editor[contenteditable="true"]',
    sendButton: 'button.send-button, button[aria-label="Send message"]',
    stopButton: 'button.stop, button[aria-label*="Stop" i]',
  },
  {
    name: 'ChatGPT',
    hostnames: ['chatgpt.com', 'chat.openai.com'],
    // ChatGPT dropped the #prompt-textarea id; the composer is now a plain ProseMirror inside the form.
    editor: 'form div.ProseMirror[contenteditable="true"], #prompt-textarea[contenteditable="true"]',
    sendButton: 'form button[type="submit"][aria-label="Send"], button[data-testid="send-button"], button#composer-submit-button',
    stopButton: 'button[data-testid="stop-button"], button[aria-label*="Stop" i]',
  },
  {
    name: 'Claude',
    hostnames: ['claude.ai'],
    editor: 'div.ProseMirror[contenteditable="true"]',
    sendButton: 'button[data-testid="chat-input-send"], button[aria-label="Send message" i]',
    stopButton: 'button[aria-label*="Stop" i]',
  },
];

export function findChatSite(hostname: string): ChatSiteProfile | undefined {
  return CHAT_SITES.find((site) => site.hostnames.includes(hostname));
}
