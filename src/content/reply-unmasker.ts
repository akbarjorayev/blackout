import type { PlaceholderVault } from '../detect/placeholder-vault';
import type { ChatPage } from './chat-page';

const HIGHLIGHT_NAME = 'blackout-restored';
const HIGHLIGHT_STYLE = `::highlight(${HIGHLIGHT_NAME}) { background-color: rgba(87, 214, 141, 0.28); color: inherit; }`;

/**
 * Puts real values back into the page as the chatbot streams its reply ("Dear [PERSON_NAME_1]" -> "Dear Aziza").
 * Only text node values are changed, never the DOM structure, so the site's own rendering keeps working.
 * Restored values are marked with the CSS Custom Highlight API, which also leaves the DOM alone.
 * The prompt box is skipped: it must keep the masked text that's about to be sent.
 */
export class ReplyUnmasker {
  /** Highlighting is cosmetic: if the API is missing, unmasking must still work. */
  private readonly restored: Highlight | null = typeof Highlight === 'function' && 'highlights' in CSS ? new Highlight() : null;

  constructor(
    private readonly vault: PlaceholderVault,
    private readonly page: ChatPage,
  ) {}

  start(): void {
    this.installHighlight();
    new MutationObserver((records) => records.forEach((r) => this.onMutation(r))).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  }

  private onMutation(record: MutationRecord): void {
    if (record.type === 'characterData') return this.unmaskTextNode(record.target);
    record.addedNodes.forEach((node) => this.unmaskTree(node));
  }

  private unmaskTree(root: Node): void {
    if (root.nodeType === Node.TEXT_NODE) return this.unmaskTextNode(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) this.unmaskTextNode(node);
  }

  private unmaskTextNode(node: Node): void {
    const original = node.nodeValue;
    if (!original || !this.vault.containsPlaceholder(original) || this.page.isInsideAnyEditable(node)) return;
    const { text, restoredSpans } = this.vault.unmaskWithSpans(original);
    node.nodeValue = text;
    if (!this.restored) return;
    for (const span of restoredSpans) {
      const range = new Range();
      range.setStart(node, span.start);
      range.setEnd(node, span.end);
      this.restored.add(range);
    }
  }

  private installHighlight(): void {
    if (!this.restored) return console.warn('[Blackout] CSS Highlight API unavailable; restored values will not be highlighted.');
    try {
      CSS.highlights.set(HIGHLIGHT_NAME, this.restored);
      const style = document.createElement('style');
      style.textContent = HIGHLIGHT_STYLE;
      document.head.append(style);
    } catch (e) {
      console.warn('[Blackout] could not install highlight; unmasking still works.', e);
    }
  }
}
