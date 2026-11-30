import type { Envelope } from './shared/messages';

const OFFSCREEN_URL = 'src/offscreen/offscreen.html';

/** Creates the offscreen AI host once; concurrent callers share the same creation. */
class OffscreenHost {
  private creating: Promise<void> | null = null;

  async ensure(): Promise<void> {
    const existing = await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
      documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)],
    });
    if (existing.length > 0) return;

    this.creating ??= chrome.offscreen
      .createDocument({
        url: OFFSCREEN_URL,
        reasons: [chrome.offscreen.Reason.WORKERS],
        justification: 'Runs Gemini Nano on-device through Firebase AI Logic to detect private data.',
      })
      .finally(() => (this.creating = null));
    await this.creating;
  }
}

const offscreen = new OffscreenHost();

chrome.runtime.onMessage.addListener((envelope: Envelope, _sender, sendResponse) => {
  if (envelope.target !== 'background') return false;
  offscreen
    .ensure()
    .then(() => chrome.runtime.sendMessage({ ...envelope, target: 'offscreen' } satisfies Envelope))
    .then(sendResponse, (e) => sendResponse({ ok: false, error: String(e) }));
  return true;
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === chrome.runtime.OnInstalledReason.INSTALL) chrome.runtime.openOptionsPage();
});

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
