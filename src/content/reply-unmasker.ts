import type { PlaceholderVault } from '../detect/placeholder-vault';
import type { GeminiPage } from './gemini-page';

/**
 * Puts real values back into the page as Gemini streams its reply ("Dear [PERSON_NAME_1]" -> "Dear Aziza").
 * Only text node values are changed, never the DOM structure, so Gemini's own rendering keeps working.
 * The prompt box is skipped: it must keep the masked text that's about to be sent.
 */
export class ReplyUnmasker {
  constructor(
    private readonly vault: PlaceholderVault,
    private readonly page: GeminiPage,
  ) {}

  start(): void {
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
    node.nodeValue = this.vault.unmask(original);
  }
}
