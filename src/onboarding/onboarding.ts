import { createFirebaseAI } from '../ai/firebase';
import { NANO_LANGUAGE_OPTIONS, OnDeviceDetector } from '../ai/detector';
import { errorMessage } from '../shared/messages';
import { RedactionField, type FieldColors } from './redaction-field';

const PENDING_DELAY_MS = 500;

/** The "Turn on on-device detection" step: Chrome only starts a Nano download from a user click. */
class OnboardingPage {
  constructor(
    private readonly detector: OnDeviceDetector,
    private readonly field: RedactionField,
    private readonly button: HTMLButtonElement,
    private readonly status: HTMLElement,
  ) {}

  start(): void {
    this.button.addEventListener('click', () => this.enable());
  }

  private async enable(): Promise<void> {
    this.button.disabled = true;
    this.field.redactAll();
    // Only mention the wait if there is one; a fast answer then shows a single message, no flicker.
    const pending = setTimeout(() => this.show('Getting Gemini Nano ready…', 'pending'), PENDING_DELAY_MS);
    try {
      await this.detector.prepare((fraction) => this.show(`Downloading Gemini Nano… ${Math.round(fraction * 100)}%`, 'pending', 'This happens once.'));
      clearTimeout(pending);
      this.button.textContent = 'On-device detection is on';
      this.button.dataset.done = '';
      this.show('Protection is on.', 'ok', 'Open Gemini, ChatGPT or Claude and type as usual.');
    } catch (e) {
      clearTimeout(pending);
      this.button.disabled = false;
      this.button.textContent = 'Try again';
      const chromeSays = await describeChromeAvailability();
      // Expected on unsupported hardware, so info level: it shouldn't show up as an extension error.
      console.info('[Blackout] Gemini Nano unavailable:', errorMessage(e), chromeSays);
      this.show("Gemini Nano isn't available on this device.", 'error', 'Cards, IDs, phones, emails and keys are still masked.');
      this.status.title = chromeSays;
    }
  }

  /** A short bold headline plus an optional quieter explanation, rendered as the page's status pill. */
  private show(headline: string, tone: 'pending' | 'ok' | 'error', detail = ''): void {
    const state = document.createElement('span');
    state.className = 'state';
    const title = document.createElement('b');
    title.textContent = headline;
    const parts: Node[] = [state, title];
    if (detail) {
      const explanation = document.createElement('span');
      explanation.className = 'detail';
      explanation.textContent = detail;
      parts.push(explanation);
    }
    this.status.replaceChildren(...parts);
    this.status.dataset.tone = tone;
  }
}

/** Asks the Prompt API directly, so a setup failure names its real cause (missing API vs. ineligible device). */
async function describeChromeAvailability(): Promise<string> {
  const api = (globalThis as { LanguageModel?: { availability(options: object): Promise<string> } }).LanguageModel;
  if (!api) return 'LanguageModel API missing (enable chrome://flags/#prompt-api-for-gemini-nano)';
  try {
    return `availability() = "${await api.availability(NANO_LANGUAGE_OPTIONS)}"`;
  } catch (e) {
    return `availability() threw: ${errorMessage(e)}`;
  }
}

const element = <T extends HTMLElement>(id: string): T => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Onboarding markup is missing #${id}`);
  return found as T;
};

/** The canvas can't use CSS variables directly, so it reads the page's tokens and re-reads them when the theme flips. */
function readFieldColors(): FieldColors {
  const tokens = getComputedStyle(document.documentElement);
  const token = (name: string) => tokens.getPropertyValue(name).trim();
  return { text: token('--field-text'), secret: token('--field-secret'), bar: token('--field-dots') };
}

const field = new RedactionField(element('field'), readFieldColors());
field.start();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => field.setColors(readFieldColors()));

try {
  new OnboardingPage(new OnDeviceDetector(createFirebaseAI()), field, element('enable'), element('status')).start();
} catch (e) {
  const status = element('status');
  status.textContent = `Blackout isn't configured: ${errorMessage(e)}`;
  status.dataset.tone = 'error';
}
