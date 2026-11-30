import { createFirebaseAI } from '../ai/firebase';
import { OnDeviceDetector } from '../ai/detector';
import { CloudRewriter } from '../ai/rewriter';
import { errorMessage, type AiRequest, type AiResponseMap, type Envelope, type OnDeviceDetection, type Reply } from '../shared/messages';

/**
 * Firebase AI Logic's on-device path needs a window with the Prompt API,
 * which a service worker doesn't have, so the models live in this hidden page.
 */
class AiHost {
  constructor(
    private readonly detector: OnDeviceDetector,
    private readonly rewriter: CloudRewriter,
  ) {}

  handle(request: AiRequest): Promise<AiResponseMap[AiRequest['kind']]> {
    switch (request.kind) {
      case 'detect':
        return this.detect(request.text);
      case 'rewrite':
        return this.rewriter.rewrite(request.maskedPrompt);
    }
  }

  private async detect(text: string): Promise<OnDeviceDetection> {
    try {
      return { available: true, findings: await this.detector.detect(text) };
    } catch (e) {
      console.warn('[Blackout] on-device detection unavailable, regex-only mode:', e);
      return { available: false, error: errorMessage(e) };
    }
  }
}

const ai = createFirebaseAI();
const host = new AiHost(new OnDeviceDetector(ai), new CloudRewriter(ai, import.meta.env.VITE_CLOUD_MODEL || 'gemini-2.5-flash'));

chrome.runtime.onMessage.addListener((envelope: Envelope, _sender, sendResponse: (reply: Reply<unknown>) => void) => {
  if (envelope.target !== 'offscreen') return false;
  host.handle(envelope.request).then(
    (value) => sendResponse({ ok: true, value }),
    (e) => sendResponse({ ok: false, error: errorMessage(e) }),
  );
  return true;
});
