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
      console.info('[Blackout] on-device detection unavailable, regex-only mode:', errorMessage(e));
      return { available: false, error: errorMessage(e) };
    }
  }
}

const DEFAULT_CLOUD_MODEL = 'gemini-3.5-flash-lite';

/** Startup failures (e.g. a build without .env) are reported per request instead of leaving callers hanging. */
function createHost(): AiHost | Error {
  try {
    const ai = createFirebaseAI();
    return new AiHost(new OnDeviceDetector(ai), new CloudRewriter(ai, import.meta.env.VITE_CLOUD_MODEL || DEFAULT_CLOUD_MODEL));
  } catch (e) {
    console.error('[Blackout] AI host failed to start', e);
    return e instanceof Error ? e : new Error(String(e));
  }
}

const host = createHost();

chrome.runtime.onMessage.addListener((envelope: Envelope, _sender, sendResponse: (reply: Reply<unknown>) => void) => {
  if (envelope.target !== 'offscreen') return false;
  if (host instanceof Error) {
    sendResponse({ ok: false, error: `Blackout AI failed to start: ${host.message}` });
    return false;
  }
  host.handle(envelope.request).then(
    (value) => sendResponse({ ok: true, value }),
    (e) => sendResponse({ ok: false, error: errorMessage(e) }),
  );
  return true;
});
