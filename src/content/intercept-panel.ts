import type { InferenceSource } from 'firebase/ai';
import type { Finding, Risk } from '../shared/finding';
import type { OnDeviceStatus } from './prompt-scanner';

export type RewriteView =
  | { readonly state: 'loading' }
  | { readonly state: 'ready'; readonly text: string; readonly source: InferenceSource }
  | { readonly state: 'failed' };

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
  scanning: { headline: 'Checking on this device…', detail: 'Nothing leaves Chrome.' },
  on: { headline: 'Checked on this device.', detail: 'Your prompt never left Chrome.' },
  off: { headline: "Gemini Nano isn't available here.", detail: 'Pattern checks only.' },
};

const REWRITE_SOURCE: Record<InferenceSource, string> = {
  in_cloud: 'Rewritten in the cloud from the masked prompt',
  on_device: 'Rewritten on this device',
};

const REWRITE_HINT = 'Masks the details, then has Gemini reword what is left (age, employer, city) so it says less about you. Only the masked text is sent.';

const NANO_TAG = 'Gemini Nano';

const ACRONYMS = new Set(['API', 'URL', 'IBAN', 'SSN', 'PIN', 'CVV', 'JWT', 'IP', 'MAC', 'SWIFT', 'ID']);

/** "PERSON_NAME" -> "Person name", "API_KEY" -> "API key": sentence case reads as UI, not as a log line. */
const humanize = (label: string): string =>
  label
    .split('_')
    .map((word, i) => (ACRONYMS.has(word) ? word : i === 0 ? word.charAt(0) + word.slice(1).toLowerCase() : word.toLowerCase()))
    .join(' ');

/**
 * Same design tokens as the setup page, so every Blackout surface looks like one product.
 * The theme follows the user's system setting, not the host site's theme.
 */
const STYLES = `
  :host { all: initial; }
  .card {
    --paper: #ffffff; --ink: #17123d; --muted: #6e6a8c; --rule: #dcd9ee;
    --accent: #2e2391; --accent-solid: #2e2391; --on-accent: #ffffff; --accent-glow: rgba(46, 35, 145, .25);
    --restored: #1e7f55; --error: #a3301c; --row: #f7f6fc; --hover: #f4f3fb; --chip: #ffffff;
    --surface: #fbfaff; --dots: rgba(46, 35, 145, .11); --error-surface: #fff6f4; --error-rule: #efc4ba; --error-dots: rgba(163, 48, 28, .12);
    --shadow: 0 24px 60px rgba(23, 18, 61, .28), 0 2px 6px rgba(23, 18, 61, .08); --logo-filter: none;
    --ease: cubic-bezier(.4, 0, .2, 1);
    color-scheme: light;

    position: fixed; left: 50%; bottom: 120px; transform: translateX(-50%); z-index: 2147483647;
    width: min(540px, calc(100vw - 32px)); max-height: min(72vh, 640px); box-sizing: border-box;
    /* Header, status and actions stay put; only the findings list scrolls. */
    display: flex; flex-direction: column; overflow: hidden;
    background: var(--paper); color: var(--ink); border: 1px solid var(--rule); border-radius: 24px; padding: 18px 20px 18px;
    font: 14.5px/1.5 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; box-shadow: var(--shadow);
  }
  @media (prefers-color-scheme: dark) {
    .card {
      --paper: #15122b; --ink: #eceaf8; --muted: #a19dbf; --rule: #2c2850;
      --accent: #a49cff; --accent-solid: #4b3fd6; --on-accent: #ffffff; --accent-glow: rgba(75, 63, 214, .4);
      --restored: #5fd39a; --error: #ff8f78; --row: #1c1937; --hover: #221f40; --chip: #15122b;
      --surface: #1a1733; --dots: rgba(164, 156, 255, .15); --error-surface: #26110d; --error-rule: #6b2a1f; --error-dots: rgba(255, 143, 120, .15);
      --shadow: 0 24px 60px rgba(0, 0, 0, .6), 0 0 0 1px rgba(255, 255, 255, .04); --logo-filter: brightness(1.9) saturate(1.1);
      color-scheme: dark;
    }
  }
  .card, .card * { user-select: none; -webkit-user-select: none; }
  .value, pre { user-select: text; -webkit-user-select: text; }

  header { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
  header img { width: 26px; height: 26px; flex: none; filter: var(--logo-filter); -webkit-user-drag: none; }
  h2 { flex: 1; margin: 0; font: 650 17px/1.3 "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif; letter-spacing: -0.01em; }
  button.close { width: 32px; height: 32px; padding: 0; display: grid; place-items: center; border: 0; background: transparent;
    color: var(--muted); font-size: 20px; line-height: 1; box-shadow: none; }
  button.close:hover { background: var(--hover); color: var(--ink); }

  .status { display: flex; align-items: center; gap: 9px; margin: 0 0 14px; padding: 8px 14px 8px 12px; border-radius: 999px;
    border: 1px solid var(--rule); font-size: 13.5px;
    background: radial-gradient(circle, var(--dots) 0.8px, transparent 1.1px) 0 0 / 4px 4px, var(--surface); }
  .status .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--accent); }
  .status[data-tone="on"] .dot { background: var(--restored); }
  .status[data-tone="off"] .dot { background: transparent; box-shadow: inset 0 0 0 2px var(--muted); }
  .status b { font-weight: 600; white-space: nowrap; }
  .status .detail { color: var(--muted); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  header, .status, .rewrite, .actions { flex: none; }
  ul { list-style: none; margin: 0 -6px 14px 0; padding: 0 6px 0 0; display: grid; gap: 4px; align-content: start;
    flex: 0 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain;
    scrollbar-width: thin; scrollbar-color: var(--rule) transparent; }
  ul.overflowing { mask-image: linear-gradient(to bottom, #000 calc(100% - 28px), transparent); }
  ul.overflowing.at-end { mask-image: none; }
  li { display: grid; grid-template-columns: 8px auto 1fr auto; align-items: center; gap: 10px; padding: 7px 12px; border-radius: 12px; background: var(--row); }
  .risk { width: 8px; height: 8px; border-radius: 50%; }
  .risk[data-risk="high"] { background: var(--error); }
  .risk[data-risk="medium"] { background: var(--accent); }
  .risk[data-risk="low"] { background: var(--muted); }
  .label { font-weight: 600; font-size: 13px; color: var(--muted); }
  .value { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
  .src { font-size: 12px; color: var(--muted); padding: 2px 9px; border-radius: 999px; border: 1px solid var(--rule); background: var(--chip); }

  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .actions .push { margin-left: auto; }
  button { font: 600 14px/1 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; border-radius: 999px; cursor: pointer;
    padding: 12px 18px; border: 1px solid var(--rule); background: var(--paper); color: var(--ink);
    transition: transform .15s var(--ease), box-shadow .15s var(--ease), background .15s var(--ease); }
  button:hover { background: var(--hover); }
  button:focus-visible { outline: 3px solid var(--rule); outline-offset: 2px; }
  button.primary { background: var(--accent-solid); color: var(--on-accent); border-color: var(--accent-solid);
    box-shadow: 0 6px 18px var(--accent-glow), inset 0 1px 0 rgba(255, 255, 255, .18); }
  button.primary:hover { transform: translateY(-1px); background: var(--accent-solid); box-shadow: 0 10px 24px var(--accent-glow); }
  button.quiet { border-color: transparent; background: transparent; color: var(--muted); padding: 12px 8px; }
  button.quiet:hover { color: var(--ink); background: transparent; }
  button:disabled { opacity: .6; cursor: progress; transform: none; }

  .rewrite { margin: 0 0 16px; padding: 14px; border-radius: 18px; border: 1px solid var(--rule);
    background: radial-gradient(circle, var(--dots) 0.8px, transparent 1.1px) 0 0 / 4px 4px, var(--surface); }
  .rewrite .source { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--muted); margin-bottom: 8px; }
  .rewrite .source::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--accent); }
  .rewrite pre { margin: 0 0 12px; white-space: pre-wrap; font: 14px/1.55 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; color: var(--ink); }
  .rewrite.failed { display: flex; gap: 10px; align-items: flex-start; border-color: var(--error-rule); color: var(--error);
    background: radial-gradient(circle, var(--error-dots) 0.8px, transparent 1.1px) 0 0 / 4px 4px, var(--error-surface); }
  .rewrite.failed .badge { flex: none; width: 18px; height: 18px; border-radius: 50%; display: grid; place-items: center;
    background: var(--error); color: var(--paper); font-size: 12px; font-weight: 800; }
  .rewrite.failed span:last-child { color: var(--ink); }

  @media (prefers-reduced-motion: reduce) { button { transition: none; } }
`;

type Child = Node | string;

interface ElementProps {
  readonly class?: string;
  readonly data?: Record<string, string>;
  readonly title?: string;
  readonly label?: string;
  readonly disabled?: boolean;
  readonly onclick?: () => void;
}

function el(tag: string, props: ElementProps = {}, ...children: Child[]): HTMLElement {
  const node = document.createElement(tag);
  if (props.class) node.className = props.class;
  for (const [key, value] of Object.entries(props.data ?? {})) node.dataset[key] = value;
  if (props.title) node.title = props.title;
  if (props.label) node.setAttribute('aria-label', props.label);
  if (props.disabled) node.setAttribute('disabled', '');
  if (props.onclick) node.addEventListener('click', props.onclick);
  node.append(...children);
  return node;
}

/** The send-time review card. Pure view: renders a PanelView, reports clicks, owns no decisions. */
export class InterceptPanel {
  private readonly host = document.createElement('blackout-panel');
  private readonly root = this.host.attachShadow({ mode: 'closed' });
  private readonly logoUrl = chrome.runtime.getURL('icons/icon-32.png');
  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    this.handlers.edit();
  };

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
    if (!this.isOpen) {
      document.body.append(this.host);
      document.addEventListener('keydown', this.onKeyDown, true);
    }
    const list = this.root.querySelector<HTMLElement>('ul');
    if (list) this.updateFade(list);
  }

  /** Fades the list's bottom edge only while more findings are hidden below. */
  private updateFade(list: HTMLElement): void {
    const overflowing = list.scrollHeight > list.clientHeight + 1;
    list.classList.toggle('overflowing', overflowing);
    list.classList.toggle('at-end', list.scrollTop + list.clientHeight >= list.scrollHeight - 1);
  }

  private findingsList(findings: readonly Finding[]): HTMLElement {
    const list = el('ul', {}, ...findings.map((f) => this.findingRow(f)));
    list.addEventListener('scroll', () => this.updateFade(list), { passive: true });
    return list;
  }

  close(): void {
    document.removeEventListener('keydown', this.onKeyDown, true);
    this.host.remove();
  }

  private card(view: PanelView): HTMLElement {
    const count = view.findings.length;
    const title = count > 0 ? `${count} private detail${count === 1 ? '' : 's'} in this prompt` : 'Checking your prompt…';
    return el(
      'div',
      { class: 'card' },
      el('header', {}, this.logo(), el('h2', {}, title), el('button', { class: 'close', label: 'Back to editing', title: 'Back to editing (Esc)', onclick: () => this.handlers.edit() }, '×')),
      this.status(view.onDevice),
      ...(count > 0 ? [this.findingsList(view.findings)] : []),
      ...(view.rewrite ? [this.rewriteBox(view.rewrite)] : []),
      this.actions(count > 0, view.rewrite),
    );
  }

  private logo(): HTMLImageElement {
    const logo = document.createElement('img');
    logo.src = this.logoUrl;
    logo.alt = '';
    logo.draggable = false;
    return logo;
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
      // Pattern matches are already explained by the status line; only Nano findings earn a tag.
      finding.source === 'on-device' ? el('span', { class: 'src' }, NANO_TAG) : '',
    );
  }

  private rewriteBox(rewrite: RewriteView): HTMLElement {
    switch (rewrite.state) {
      case 'loading':
        return el('div', { class: 'rewrite' }, el('div', { class: 'source' }, REWRITE_SOURCE.in_cloud), 'Rewriting…');
      case 'failed':
        return el(
          'div',
          { class: 'rewrite failed' },
          el('span', { class: 'badge' }, '!'),
          el('span', {}, "Couldn't reach the cloud model, so nothing was sent. You can still mask and send."),
        );
      case 'ready':
        return el('div', { class: 'rewrite' }, el('div', { class: 'source' }, REWRITE_SOURCE[rewrite.source]), el('pre', {}, rewrite.text));
    }
  }

  /** Two real choices plus a quiet escape hatch; Edit lives in the header's close button and on Esc. */
  private actions(hasFindings: boolean, rewrite: RewriteView | undefined): HTMLElement {
    if (!hasFindings) {
      return el('div', { class: 'actions' }, el('button', { class: 'push quiet', onclick: () => this.handlers.sendAnyway() }, 'Send without waiting'));
    }
    if (rewrite?.state === 'ready') {
      return el(
        'div',
        { class: 'actions' },
        el('button', { class: 'primary', onclick: () => this.handlers.useRewrite() }, 'Send rewritten version'),
        el('button', { onclick: () => this.handlers.maskAndSend() }, 'Just mask & send'),
      );
    }
    return el(
      'div',
      { class: 'actions' },
      el('button', { class: 'primary', onclick: () => this.handlers.maskAndSend() }, 'Mask & send'),
      el('button', { title: REWRITE_HINT, disabled: rewrite?.state === 'loading', onclick: () => this.handlers.makeSafe() }, 'Rewrite safely'),
      el('button', { class: 'push quiet', onclick: () => this.handlers.sendAnyway() }, 'Send original'),
    );
  }
}
