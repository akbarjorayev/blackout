import type { PlaceholderVault } from '../detect/placeholder-vault';
import type { Finding } from '../shared/finding';
import { errorMessage } from '../shared/messages';
import type { AiClient } from './ai-client';
import type { ChatPage } from './chat-page';
import { InterceptPanel, type PanelHandlers, type PanelView } from './intercept-panel';
import type { PromptScanner } from './prompt-scanner';
import { ScanIndicator } from './scan-indicator';

const PREFETCH_DELAY_MS = 600;

interface Review {
  readonly text: string;
  view: PanelView;
}

/**
 * Watches the chatbot's prompt box: prefetches on-device scans while the user types,
 * holds back Send while anything risky is in the prompt, and carries out the panel choices.
 */
export class PromptGuard implements PanelHandlers {
  private readonly panel = new InterceptPanel(this);
  private readonly indicator = new ScanIndicator();
  private review: Review | null = null;
  private sendingApproved = false;
  private prefetchTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly page: ChatPage,
    private readonly scanner: PromptScanner,
    private readonly vault: PlaceholderVault,
    private readonly ai: AiClient,
  ) {}

  start(): void {
    document.addEventListener('keydown', (e) => this.onKeyDown(e), true);
    document.addEventListener('click', (e) => this.onClick(e), true);
    document.addEventListener('input', (e) => this.onInput(e), true);
  }

  maskAndSend(selected: readonly Finding[]): void {
    this.withReview((review) => this.replaceAndSend(this.vault.mask(review.text, selected)));
  }

  makeSafe(selected: readonly Finding[]): void {
    this.withReview(async (review) => {
      const maskedPrompt = this.vault.mask(review.text, selected);
      this.update(review, { rewrite: { state: 'loading' } });
      try {
        const rewrite = await this.ai.request({ kind: 'rewrite', maskedPrompt });
        this.update(review, { rewrite: { state: 'ready', ...rewrite } });
      } catch (e) {
        // The user gets a plain sentence; the technical cause goes to the console for debugging.
        console.error('[Blackout] cloud rewrite failed:', errorMessage(e));
        this.update(review, { rewrite: { state: 'failed' } });
      }
    });
  }

  useRewrite(): void {
    this.withReview((review) => {
      const rewrite = review.view.rewrite;
      if (rewrite?.state !== 'ready') return;
      return this.replaceAndSend(rewrite.text);
    });
  }

  sendAnyway(): void {
    this.withReview(() => {
      this.endReview();
      return this.approvedSend();
    });
  }

  edit(): void {
    this.endReview();
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing || !this.page.isInsideEditor(e.target)) return;
    this.interceptSend(e);
  }

  private onClick(e: MouseEvent): void {
    if (this.page.isSendButton(e.target)) this.interceptSend(e);
  }

  private onInput(e: Event): void {
    if (!this.page.isInsideEditor(e.target)) return;
    clearTimeout(this.prefetchTimer);
    this.prefetchTimer = setTimeout(() => {
      const text = this.page.promptText();
      if (text.trim()) this.scanner.prefetch(text);
    }, PREFETCH_DELAY_MS);
  }

  private interceptSend(e: Event): void {
    if (this.sendingApproved) return;
    const text = this.page.promptText();
    if (!text.trim()) return;

    e.preventDefault();
    e.stopImmediatePropagation();
    this.startReview(text).catch((err) => console.error('[Blackout] review failed', err));
  }

  /**
   * The panel only appears when there is something to decide about. With no instant (regex) findings,
   * a small indicator covers the on-device scan; a clean prompt is then sent without any panel at all.
   */
  private async startReview(text: string): Promise<void> {
    const instant = this.scanner.instant(text);
    const review: Review = { text, view: { findings: instant, onDevice: 'scanning' } };
    this.review = review;
    if (instant.length > 0) this.panel.render(review.view);
    else this.indicator.show();

    const result = await this.scanner.complete(text).finally(() => this.indicator.hide());
    if (this.review !== review) return; // the user cancelled or started over meanwhile

    if (result.findings.length === 0) {
      this.endReview();
      return this.approvedSend();
    }
    this.update(review, result);
  }

  private update(review: Review, change: Partial<PanelView>): void {
    if (this.review !== review) return;
    review.view = { ...review.view, ...change };
    this.panel.render(review.view);
  }

  private async replaceAndSend(prompt: string): Promise<void> {
    this.endReview();
    this.page.replacePrompt(prompt);
    await this.approvedSend();
  }

  /** Lets exactly one send through our own capture listeners. */
  private async approvedSend(): Promise<void> {
    this.sendingApproved = true;
    try {
      await this.page.submit();
    } finally {
      this.sendingApproved = false;
    }
  }

  private endReview(): void {
    this.review = null;
    this.panel.close();
  }

  private withReview(action: (review: Review) => void | Promise<void>): void {
    const review = this.review;
    if (!review) return;
    Promise.resolve(action(review)).catch((e) => console.error('[Blackout] action failed', e));
  }
}
