import type { ChatSiteProfile } from './chat-sites';

/** Everything that touches a chatbot's DOM, driven by that site's selector profile. */
export class ChatPage {
  constructor(private readonly site: ChatSiteProfile) {}

  isInsideEditor(node: EventTarget | Node | null): boolean {
    const editor = this.editor();
    return !!editor && node instanceof Node && editor.contains(node);
  }

  isInsideAnyEditable(node: Node): boolean {
    return !!node.parentElement?.closest('[contenteditable="true"]');
  }

  isSendButton(target: EventTarget | null): boolean {
    const button = target instanceof Element ? target.closest(this.site.sendButton) : null;
    return !!button && !button.matches(this.site.stopButton);
  }

  /**
   * Quill and ProseMirror keep one <p> per line, and innerText puts a blank line between paragraphs,
   * which would double-space every prompt we re-type. Reading line by line keeps the text exactly as typed.
   */
  promptText(): string {
    const editor = this.editor();
    if (!editor) return '';
    const lines = [...editor.children];
    const onePerLine = lines.length > 0 && lines.every((line) => line.tagName === 'P' || line.tagName === 'DIV');
    const text = onePerLine ? lines.map((line) => line.textContent ?? '').join('\n') : editor.innerText;
    return text.trimEnd();
  }

  /**
   * Goes through execCommand so the site's editor (Quill, ProseMirror) sees a real edit and updates its model.
   * Line breaks become real paragraphs; a raw "\n" inside insertText renders inconsistently across editors.
   */
  replacePrompt(text: string): void {
    const editor = this.requireEditor();
    editor.focus();
    document.execCommand('selectAll');
    text.split('\n').forEach((line, i) => {
      if (i > 0) document.execCommand('insertParagraph');
      if (line) document.execCommand('insertText', false, line);
    });
  }

  /** Waits a frame so the send button reflects the edited prompt before it's clicked. */
  submit(): Promise<void> {
    return new Promise((resolve, reject) =>
      requestAnimationFrame(() => {
        const button = document.querySelector<HTMLButtonElement>(this.site.sendButton);
        if (!button) return reject(new Error(`Blackout could not find ${this.site.name}'s send button.`));
        button.click();
        // selectAll in replacePrompt would otherwise leave a stray selection on the sent message.
        window.getSelection()?.removeAllRanges();
        resolve();
      }),
    );
  }

  /** Chat apps render their prompt box after load; resolves once it exists, or fails after `timeoutMs`. */
  waitForEditor(timeoutMs: number): Promise<HTMLElement> {
    const ready = this.editor();
    if (ready) return Promise.resolve(ready);
    return new Promise((resolve, reject) => {
      const observer = new MutationObserver(() => {
        const editor = this.editor();
        if (!editor) return;
        clearTimeout(timer);
        observer.disconnect();
        resolve(editor);
      });
      const timer = setTimeout(() => {
        observer.disconnect();
        reject(new Error(`${this.site.name}'s prompt box did not appear within ${timeoutMs / 1000}s.`));
      }, timeoutMs);
      observer.observe(document.body, { childList: true, subtree: true });
    });
  }

  private editor(): HTMLElement | null {
    return document.querySelector<HTMLElement>(this.site.editor);
  }

  private requireEditor(): HTMLElement {
    const editor = this.editor();
    if (!editor) throw new Error(`Blackout could not find ${this.site.name}'s prompt box.`);
    return editor;
  }
}
