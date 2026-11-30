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

const ON_DEVICE_STATUS: Record<OnDeviceStatus, { headline: string; detail: string }> = {
  scanning: { headline: 'Checking on this device…', detail: 'Gemini Nano is reading your prompt locally.' },
  on: { headline: 'Checked on this device.', detail: 'Your prompt never left Chrome.' },
  off: { headline: "Gemini Nano isn't available here.", detail: 'Checked cards, IDs, phones, emails and keys.' },
};

const REWRITE_SOURCE: Record<InferenceSource, string> = {
  in_cloud: 'Rewritten in the cloud from the masked prompt',
  on_device: 'Rewritten on this device',
};

const SOURCE_LABEL = { regex: 'Pattern', 'on-device': 'Gemini Nano' } as const;

/** "PERSON_NAME" -> "Person name": sentence case reads as UI, not as a log line. */
const humanize = (label: string): string => {
  const words = label.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** Mirrors the setup page's design tokens so every Blackout surface looks like one product. */
const STYLES = `
  :host { all: initial; }
  .card {
    --paper: #ffffff; --ink: #17123d; --indigo: #2e2391; --muted: #6e6a8c; --rule: #dcd9ee;
    --restored: #1e7f55; --error: #a3301c; --ease: cubic-bezier(.4, 0, .2, 1);
    position: fixed; left: 50%; bottom: 120px; transform: translateX(-50%); z-index: 2147483647;
    width: min(540px, calc(100vw - 32px)); max-height: 72vh; overflow: auto; box-sizing: border-box;
    background: var(--paper); color: var(--ink); border: 1px solid var(--rule); border-radius: 24px; padding: 20px 20px 18px;
    font: 14.5px/1.5 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;
    box-shadow: 0 24px 60px rgba(23, 18, 61, .28), 0 2px 6px rgba(23, 18, 61, .08);
    animation: rise .28s var(--ease) both;
  }
  @keyframes rise { from { opacity: 0; transform: translate(-50%, 8px); } to { opacity: 1; transform: translate(-50%, 0); } }
  .card, .card * { user-select: none; -webkit-user-select: none; }
  .value, pre { user-select: text; -webkit-user-select: text; }

  header { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
  header img { width: 26px; height: 26px; flex: none; -webkit-user-drag: none; }
  h2 { margin: 0; font: 650 17px/1.3 "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif; letter-spacing: -0.01em; }

  .status { display: flex; align-items: center; gap: 9px; margin: 0 0 14px; padding: 8px 14px 8px 12px; border-radius: 999px;
    border: 1px solid var(--rule); font-size: 13.5px;
    background: radial-gradient(circle, rgba(46, 35, 145, .12) 0.8px, transparent 1.1px) 0 0 / 4px 4px, #fbfaff; }
  .status .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--indigo); }
  .status[data-tone="on"] .dot { background: var(--restored); }
  .status[data-tone="off"] .dot { background: transparent; box-shadow: inset 0 0 0 2px var(--muted); }
  .status b { font-weight: 600; white-space: nowrap; }
  .status span.detail { color: var(--muted); }

  ul { list-style: none; margin: 0 0 16px; padding: 0; display: grid; gap: 6px; }
  li { display: grid; grid-template-columns: 8px auto 1fr auto; align-items: center; gap: 10px;
    padding: 9px 12px; border-radius: 14px; background: #f7f6fc; }
  .risk { width: 8px; height: 8px; border-radius: 50%; }
  .risk[data-risk="high"] { background: var(--error); }
  .risk[data-risk="medium"] { background: var(--indigo); }
  .risk[data-risk="low"] { background: #9d97d6; }
  .label { font-weight: 600; font-size: 13px; color: var(--muted); }
  .value { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
  .src { font-size: 12px; color: var(--muted); padding: 2px 9px; border-radius: 999px; border: 1px solid var(--rule); background: #fff; }

  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  button { font: 600 14px/1 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; border-radius: 999px; cursor: pointer;
    padding: 12px 18px; border: 1px solid var(--rule); background: #fff; color: var(--ink);
    transition: transform .15s var(--ease), box-shadow .15s var(--ease), background .15s var(--ease); }
  button:hover { background: #f4f3fb; }
  button:focus-visible { outline: 3px solid var(--rule); outline-offset: 2px; }
  button.primary { background: var(--indigo); color: #fff; border-color: var(--indigo);
    box-shadow: 0 6px 18px rgba(46, 35, 145, .25), inset 0 1px 0 rgba(255, 255, 255, .18); }
  button.primary:hover { transform: translateY(-1px); background: var(--indigo); box-shadow: 0 10px 24px rgba(46, 35, 145, .32); }
  button.quiet { border-color: transparent; background: transparent; color: var(--muted); padding: 12px 10px; }
  button.quiet:hover { color: var(--ink); background: transparent; }

  .rewrite { margin: 0 0 16px; padding: 14px; border-radius: 18px; border: 1px solid var(--rule);
    background: radial-gradient(circle, rgba(46, 35, 145, .10) 0.8px, transparent 1.1px) 0 0 / 4px 4px, #fbfaff; }
  .rewrite .source { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--muted); margin-bottom: 8px; }
  .rewrite .source::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--indigo); }
  .rewrite pre { margin: 0 0 12px; white-space: pre-wrap; font: 14px/1.55 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; color: var(--ink); }
  .rewrite.failed { border-color: #efc4ba; background: radial-gradient(circle, rgba(163, 48, 28, .12) 0.8px, transparent 1.1px) 0 0 / 4px 4px, #fff6f4; color: var(--error); }

  @media (prefers-reduced-motion: reduce) { .card { animation: none; } button { transition: none; } }
`;

type Child = Node | string;

function el(tag: string, props: { class?: string; data?: Record<string, string>; onclick?: () => void } = {}, ...children: Child[]): HTMLElement {
  const node = document.createElement(tag);
  if (props.class) node.className = props.class;
  for (const [key, value] of Object.entries(props.data ?? {})) node.dataset[key] = value;
  if (props.onclick) node.addEventListener('click', props.onclick);
  node.append(...children);
  return node;
}

/** The send-time review card. Pure view: renders a PanelView, reports clicks, owns no decisions. */
export class InterceptPanel {
  private readonly host = document.createElement('blackout-panel');
  private readonly root = this.host.attachShadow({ mode: 'closed' });
  private readonly logoUrl = chrome.runtime.getURL('icons/icon-32.png');

  constructor(private readonly handlers: PanelHandlers) {
    const style = document.createElement('style');
    style.textContent = STYLES;
    this.root.append(style);
  }

  get isOpen(): boolean {
    return this.host.isConnected;
  }

  render(view: PanelView): void {
    const existing = this.root.querySelector('.card');
    const card = this.card(view);
    // Re-renders replace the content in place so the entrance animation only plays once.
    if (existing) {
      existing.replaceChildren(...card.childNodes);
    } else {
      this.root.append(card);
    }
    if (!this.isOpen) document.body.append(this.host);
  }

  close(): void {
    this.root.querySelector('.card')?.remove();
    this.host.remove();
  }

  private card(view: PanelView): HTMLElement {
    const count = view.findings.length;
    const title = count > 0 ? `${count} private detail${count === 1 ? '' : 's'} in this prompt` : 'Checking your prompt…';
    const logo = document.createElement('img');
    logo.src = this.logoUrl;
    logo.alt = '';
    logo.draggable = false;
    return el(
      'div',
      { class: 'card' },
      el('header', {}, logo, el('h2', {}, title)),
      this.status(view.onDevice),
      ...(count > 0 ? [el('ul', {}, ...view.findings.map((f) => this.findingRow(f)))] : []),
      ...(view.rewrite ? [this.rewriteBox(view.rewrite)] : []),
      this.actions(count > 0),
    );
  }

  private status(onDevice: OnDeviceStatus): HTMLElement {
    const { headline, detail } = ON_DEVICE_STATUS[onDevice];
    return el('div', { class: 'status', data: { tone: onDevice } }, el('span', { class: 'dot' }), el('b', {}, headline), el('span', { class: 'detail' }, detail));
  }

  private findingRow(finding: Finding): HTMLElement {
    return el(
      'li',
      {},
      el('span', { class: 'risk', data: { risk: finding.risk satisfies Risk } }),
      el('span', { class: 'label' }, humanize(finding.label)),
      el('span', { class: 'value' }, finding.value),
      el('span', { class: 'src' }, SOURCE_LABEL[finding.source]),
    );
  }

  private rewriteBox(rewrite: RewriteView): HTMLElement {
    switch (rewrite.state) {
      case 'loading':
        return el('div', { class: 'rewrite' }, el('div', { class: 'source' }, REWRITE_SOURCE.in_cloud), 'Rewriting…');
      case 'failed':
        return el('div', { class: 'rewrite failed' }, `Couldn't rewrite the prompt: ${rewrite.error}`);
      case 'ready':
        return el(
          'div',
          { class: 'rewrite' },
          el('div', { class: 'source' }, REWRITE_SOURCE[rewrite.source]),
          el('pre', {}, rewrite.text),
          el('button', { class: 'primary', onclick: () => this.handlers.useRewrite() }, 'Send this version'),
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
      el('button', { onclick: () => this.handlers.makeSafe() }, 'Make it safe'),
      el('button', { class: 'quiet', onclick: () => this.handlers.sendAnyway() }, 'Send anyway'),
      el('button', { class: 'quiet', onclick: () => this.handlers.edit() }, 'Edit'),
    );
  }
}
