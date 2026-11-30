import type { InferenceSource } from 'firebase/ai';
import type { Finding, Risk } from '../shared/finding';
import type { OnDeviceStatus } from './prompt-scanner';

export type RewriteView =
  | { readonly state: 'loading' }
  | { readonly state: 'ready'; readonly text: string; readonly source: InferenceSource }
  | { readonly state: 'failed'; readonly error: string };

export interface PanelView {
  readonly findings: readonly Finding[];
  readonly onDevice: OnDeviceStatus;
  readonly rewrite?: RewriteView;
}

export interface PanelHandlers {
  maskAndSend(): void;
  makeSafe(): void;
  useRewrite(): void;
  sendAnyway(): void;
  edit(): void;
}

const RISK_COLOR: Record<Risk, string> = { high: '#ff4d3d', medium: '#ff9f1c', low: '#ffd23f' };

const ON_DEVICE_STATUS: Record<OnDeviceStatus, string> = {
  scanning: '🔒 Gemini Nano is scanning on your device…',
  on: '🔒 Scanned on-device with Gemini Nano. Nothing left your computer.',
  off: '⚠ Gemini Nano unavailable: checking card numbers, IDs, phones, emails and keys only.',
};

const BADGE: Record<InferenceSource, string> = {
  in_cloud: '☁ cloud · masked text only',
  on_device: '🔒 on-device',
};

const STYLES = `
  :host { all: initial; }
  .card { position: fixed; left: 50%; bottom: 120px; transform: translateX(-50%); z-index: 2147483647;
    width: min(560px, calc(100vw - 32px)); max-height: 70vh; overflow: auto; box-sizing: border-box;
    background: #141312; color: #f4f1ea; border: 1px solid #2f2c29; border-radius: 16px; padding: 18px 18px 16px;
    font: 14px/1.5 ui-sans-serif, system-ui, "Segoe UI", sans-serif; box-shadow: 0 24px 60px rgba(0,0,0,.45); }
  h2 { margin: 0 0 4px; font: 700 17px/1.3 inherit; font-family: inherit; }
  .status { color: #a19d95; font-size: 12.5px; margin-bottom: 12px; }
  ul { list-style: none; margin: 0 0 14px; padding: 0; display: grid; gap: 6px; }
  li { display: flex; align-items: center; gap: 10px; padding: 7px 10px; background: #1d1b19; border-radius: 9px; }
  .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
  .label { font: 600 11px/1 ui-monospace, Consolas, monospace; letter-spacing: .04em; color: #cfcac0; flex: none; }
  .value { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .src { font-size: 11px; color: #8d8a83; flex: none; }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; }
  button { font: 600 13px/1 inherit; font-family: inherit; border: 1px solid #3a3632; background: transparent; color: #f4f1ea;
    padding: 10px 14px; border-radius: 9px; cursor: pointer; }
  button:hover { background: #24211f; }
  button.primary { background: #f4f1ea; color: #0b0b0b; border-color: #f4f1ea; }
  button.primary:hover { background: #fff; }
  button.quiet { border-color: transparent; color: #a19d95; }
  .rewrite { margin: 0 0 14px; padding: 12px; border-radius: 10px; background: #1b2420; border: 1px solid #27443a; }
  .rewrite .badge { font-size: 11.5px; color: #8fdcb4; margin-bottom: 6px; }
  .rewrite pre { margin: 0 0 10px; white-space: pre-wrap; font: 13px/1.5 inherit; font-family: inherit; }
  .error { color: #ff8a7a; }
`;

type Child = Node | string;

function el(tag: string, props: { class?: string; style?: string; onclick?: () => void } = {}, ...children: Child[]): HTMLElement {
  const node = document.createElement(tag);
  if (props.class) node.className = props.class;
  if (props.style) node.setAttribute('style', props.style);
  if (props.onclick) node.addEventListener('click', props.onclick);
  node.append(...children);
  return node;
}

/** The send-time review card. Pure view: renders a PanelView, reports clicks, owns no decisions. */
export class InterceptPanel {
  private readonly host = document.createElement('blackout-panel');
  private readonly root = this.host.attachShadow({ mode: 'closed' });

  constructor(private readonly handlers: PanelHandlers) {
    const style = document.createElement('style');
    style.textContent = STYLES;
    this.root.append(style);
  }

  get isOpen(): boolean {
    return this.host.isConnected;
  }

  render(view: PanelView): void {
    this.root.querySelector('.card')?.remove();
    this.root.append(this.card(view));
    if (!this.isOpen) document.body.append(this.host);
  }

  close(): void {
    this.host.remove();
  }

  private card(view: PanelView): HTMLElement {
    const count = view.findings.length;
    const title = count > 0 ? `Blackout caught ${count} private item${count === 1 ? '' : 's'}` : 'Checking your prompt…';
    return el(
      'div',
      { class: 'card' },
      el('h2', {}, title),
      el('div', { class: 'status' }, ON_DEVICE_STATUS[view.onDevice]),
      el('ul', {}, ...view.findings.map((f) => this.findingRow(f))),
      ...(view.rewrite ? [this.rewriteBox(view.rewrite)] : []),
      this.actions(count > 0),
    );
  }

  private findingRow(finding: Finding): HTMLElement {
    return el(
      'li',
      {},
      el('span', { class: 'dot', style: `background:${RISK_COLOR[finding.risk]}` }),
      el('span', { class: 'label' }, finding.label),
      el('span', { class: 'value' }, finding.value),
      el('span', { class: 'src' }, finding.source === 'on-device' ? '🔒 Nano' : 'pattern'),
    );
  }

  private rewriteBox(rewrite: RewriteView): HTMLElement {
    switch (rewrite.state) {
      case 'loading':
        return el('div', { class: 'rewrite' }, el('div', { class: 'badge' }, BADGE.in_cloud), 'Rewriting the masked prompt…');
      case 'failed':
        return el('div', { class: 'rewrite' }, el('div', { class: 'error' }, `Rewrite failed: ${rewrite.error}`));
      case 'ready':
        return el(
          'div',
          { class: 'rewrite' },
          el('div', { class: 'badge' }, BADGE[rewrite.source]),
          el('pre', {}, rewrite.text),
          el('button', { class: 'primary', onclick: () => this.handlers.useRewrite() }, 'Use this & send'),
        );
    }
  }

  private actions(hasFindings: boolean): HTMLElement {
    if (!hasFindings) {
      return el(
        'div',
        { class: 'actions' },
        el('button', { onclick: () => this.handlers.sendAnyway() }, 'Send without waiting'),
        el('button', { class: 'quiet', onclick: () => this.handlers.edit() }, 'Cancel'),
      );
    }
    return el(
      'div',
      { class: 'actions' },
      el('button', { class: 'primary', onclick: () => this.handlers.maskAndSend() }, 'Mask & send'),
      el('button', { onclick: () => this.handlers.makeSafe() }, '☁ Make it safe'),
      el('button', { onclick: () => this.handlers.sendAnyway() }, 'Send anyway'),
      el('button', { class: 'quiet', onclick: () => this.handlers.edit() }, 'Edit'),
    );
  }
}
