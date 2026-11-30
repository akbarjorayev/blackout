/**
 * Everything that knows about gemini.google.com's DOM. When Gemini ships a redesign,
 * this is the only file that should need to change.
 */
const SELECTORS = {
  editor: 'rich-textarea .ql-editor[contenteditable="true"]',
  sendButton: 'button.send-button, button[aria-label="Send message"]',
} as const;

export class GeminiPage {
  isInsideEditor(node: EventTarget | Node | null): boolean {
    const editor = this.editor();
    return !!editor && node instanceof Node && editor.contains(node);
  }

  isInsideAnyEditable(node: Node): boolean {
    return !!node.parentElement?.closest('[contenteditable="true"]');
  }

  /** While a reply streams, Gemini turns the send button into Stop; that click must pass through. */
  isSendButton(target: EventTarget | null): boolean {
    const button = target instanceof Element ? target.closest(SELECTORS.sendButton) : null;
    return !!button && !/stop/i.test(button.getAttribute('aria-label') ?? '') && !button.classList.contains('stop');
  }

  promptText(): string {
    return this.editor()?.innerText.trimEnd() ?? '';
  }

  /** Goes through execCommand so Gemini's Quill editor sees a real edit and updates its model. */
  replacePrompt(text: string): void {
    const editor = this.requireEditor();
    editor.focus();
    document.execCommand('selectAll');
    document.execCommand('insertText', false, text);
  }

  /** Waits a frame so the send button reflects the edited prompt before it's clicked. */
  submit(): Promise<void> {
    return new Promise((resolve, reject) =>
      requestAnimationFrame(() => {
        const button = document.querySelector<HTMLButtonElement>(SELECTORS.sendButton);
        if (!button) return reject(new Error('Blackout could not find Gemini\'s send button.'));
        button.click();
        // selectAll in replacePrompt would otherwise leave a stray selection on the sent message.
        window.getSelection()?.removeAllRanges();
        resolve();
      }),
    );
  }

  private editor(): HTMLElement | null {
    return document.querySelector<HTMLElement>(SELECTORS.editor);
  }

  private requireEditor(): HTMLElement {
    const editor = this.editor();
    if (!editor) throw new Error('Blackout could not find Gemini\'s prompt box.');
    return editor;
  }
}
