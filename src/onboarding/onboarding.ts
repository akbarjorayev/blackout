import { createFirebaseAI } from '../ai/firebase';
import { OnDeviceDetector } from '../ai/detector';
import { errorMessage } from '../shared/messages';

/** The "Enable on-device protection" step: Chrome only starts a Nano download from a user click. */
class OnboardingPage {
  constructor(
    private readonly detector: OnDeviceDetector,
    private readonly button: HTMLButtonElement,
    private readonly status: HTMLElement,
  ) {}

  start(): void {
    this.button.addEventListener('click', () => this.enable());
  }

  private async enable(): Promise<void> {
    this.button.disabled = true;
    this.show('Preparing Gemini Nano…', 'pending');
    try {
      await this.detector.prepare((fraction) => this.show(`Downloading Gemini Nano… ${Math.round(fraction * 100)}%`, 'pending'));
      this.show('🔒 On-device protection is on. Open gemini.google.com and try it.', 'ok');
    } catch (e) {
      this.button.disabled = false;
      this.show(`Gemini Nano isn't available here (${errorMessage(e)}). Blackout will run in regex-only mode. See README for chrome://flags setup.`, 'error');
    }
  }

  private show(message: string, tone: 'pending' | 'ok' | 'error'): void {
    this.status.textContent = message;
    this.status.dataset.tone = tone;
  }
}

const element = <T extends HTMLElement>(id: string): T => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Onboarding markup is missing #${id}`);
  return found as T;
};

new OnboardingPage(new OnDeviceDetector(createFirebaseAI()), element('enable'), element('status')).start();
