import { mergeFindings, type Finding } from '../shared/finding';
import { errorMessage, type OnDeviceDetection } from '../shared/messages';
import type { RegexDetector } from '../detect/regex-detector';
import type { AiClient } from './ai-client';

export type OnDeviceStatus = 'scanning' | 'on' | 'off';

export interface ScanResult {
  readonly findings: Finding[];
  readonly onDevice: Exclude<OnDeviceStatus, 'scanning'>;
}

/** Nano takes seconds; keep the latest few results so a prefetch while typing makes Send instant. */
const MAX_CACHED_SCANS = 8;

/** A stuck Nano (e.g. mid-download) must never block sending; past this we fall back to regex results. */
const ON_DEVICE_TIMEOUT_MS = 20_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`On-device scan took longer than ${ms / 1000}s`)), ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** Combines the instant regex layer with the slower on-device Nano layer. */
export class PromptScanner {
  private readonly onDeviceScans = new Map<string, Promise<OnDeviceDetection>>();

  constructor(
    private readonly regex: RegexDetector,
    private readonly ai: AiClient,
  ) {}

  instant(text: string): Finding[] {
    return mergeFindings(this.regex.detect(text));
  }

  prefetch(text: string): void {
    void this.onDevice(text);
  }

  async complete(text: string): Promise<ScanResult> {
    const nano = await this.onDevice(text);
    const nanoFindings = nano.available ? nano.findings : [];
    return {
      findings: mergeFindings([...this.regex.detect(text), ...nanoFindings]),
      onDevice: nano.available ? 'on' : 'off',
    };
  }

  private onDevice(text: string): Promise<OnDeviceDetection> {
    const cached = this.onDeviceScans.get(text);
    if (cached) return cached;

    const scan = withTimeout(this.ai.request({ kind: 'detect', text }), ON_DEVICE_TIMEOUT_MS).catch(
      (e): OnDeviceDetection => {
        this.onDeviceScans.delete(text); // let the next attempt retry instead of caching the failure
        return { available: false, error: errorMessage(e) };
      },
    );
    this.onDeviceScans.set(text, scan);
    this.evictOldest();
    return scan;
  }

  private evictOldest(): void {
    if (this.onDeviceScans.size <= MAX_CACHED_SCANS) return;
    const oldest = this.onDeviceScans.keys().next().value;
    if (oldest !== undefined) this.onDeviceScans.delete(oldest);
  }
}
