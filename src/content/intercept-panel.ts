import type { InferenceSource } from 'firebase/ai';
import type { Finding } from '../shared/finding';
import { FindingsTable } from './findings-table';
import { icon, type IconName } from './icons';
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
  /** Called with only the findings the user left ticked. */
  maskAndSend(selected: readonly Finding[]): void;
  makeSafe(selected: readonly Finding[]): void;
  useRewrite(): void;
  sendAnyway(): void;
  edit(): void;
}

const ON_DEVICE_STATUS: Record<OnDeviceStatus, { icon: IconName; headline: string; detail: string }> = {
  scanning: { icon: 'shield', headline: 'Checking on this device…', detail: 'Nothing leaves Chrome.' },
  on: { icon: 'shieldCheck', headline: 'Checked on this device.', detail: 'Your prompt never left Chrome.' },
  off: { icon: 'shieldOff', headline: "Gemini Nano isn't available here.", detail: 'Pattern checks only.' },
};

const REWRITE_SOURCE: Record<InferenceSource, string> = {
  in_cloud: 'Rewritten in the cloud from the masked prompt',
  on_device: 'Rewritten on this device',
};
const REWRITE_PENDING = 'Sending only the masked prompt to the cloud';

const SEND_ORIGINAL_CONFIRM_MS = 3000;

const REWRITE_HINT = 'Masks the details, then has Gemini reword what is left (age, employer, city) so it says less about you. Only the masked text is sent.';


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

  .status { display: flex; align-items: center; gap: 9px; margin: 0 0 14px; padding: 8px 14px 8px 12px; border-radius: 999px;
    border: 1px solid var(--rule); font-size: 13.5px;
    background: radial-gradient(circle, var(--dots) 0.8px, transparent 1.1px) 0 0 / 4px 4px, var(--surface); }
  .status .icon { flex: none; color: var(--accent); }
  .status[data-tone="on"] .icon { color: var(--restored); }
  .status[data-tone="off"] .icon { color: var(--muted); }
  .status b { font-weight: 600; white-space: nowrap; }
  .status .detail { color: var(--muted); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  header, .status, .actions { flex: none; }
  /* The table scrolls inside an outlined frame whose edge fades ease in and out with the scroll position. */
  .list { position: relative; flex: 0 1 auto; min-height: 92px; display: flex; margin: 0 0 14px;
    border: 1px solid var(--rule); border-radius: 10px; overflow: hidden; }
  .list::before, .list::after { content: ""; position: absolute; left: 0; right: 0; height: 18px; z-index: 2;
    pointer-events: none; opacity: 0; }
  /* Fades only ease while the user scrolls; a fresh render (opening, ticking a row) shows them at rest. */
  .list.scrolling::before, .list.scrolling::after { transition: opacity .3s var(--ease); }
  .list::before { top: 27px; background: linear-gradient(var(--paper), transparent); }
  .list::after { bottom: 0; background: linear-gradient(transparent, var(--paper)); }
  .list.fade-top::before, .list.fade-bottom::after { opacity: 1; }
  /* scrollbar-color is inherited from the host page and would override the slim scrollbar below. */
  .scroller { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-color: auto; scrollbar-width: auto; }
  .scroller::-webkit-scrollbar { width: 6px; }
  .scroller::-webkit-scrollbar-track { background: transparent; }
  .scroller::-webkit-scrollbar-thumb { background: var(--rule); border-radius: 999px; }
  .scroller::-webkit-scrollbar-thumb:hover { background: var(--muted); }
  .scroller::-webkit-scrollbar-button { display: none; width: 0; height: 0; }

  /* A plain data table: header row, hairline grid, tight cells. */
  table { width: 100%; border-collapse: collapse; font-size: 13px; line-height: 1.35; }
  th, td { padding: 5px 9px; text-align: left; vertical-align: middle; white-space: nowrap; }
  td + td, th + th { box-shadow: inset 1px 0 0 var(--rule); }
  tbody tr { box-shadow: inset 0 1px 0 var(--rule); }
  thead th { position: sticky; top: 0; z-index: 1; height: 27px; padding-top: 0; padding-bottom: 0;
    background: var(--surface); font-size: 12px; font-weight: 600; color: var(--muted); }
  tbody tr { cursor: pointer; }
  tbody tr:hover td { background: var(--row); }
  th:first-child, td:first-child { width: 14px; padding-right: 7px; }
  td.risk, td.type { width: 1%; }
  td.type { color: var(--muted); }
  td.value { max-width: 0; width: 100%; overflow: hidden; text-overflow: ellipsis; font-weight: 500;
    font-variant-numeric: tabular-nums; }
  tr.unticked td:not(:first-child) { opacity: .45; }
  tr.unticked td.value { text-decoration: line-through; }
  .dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 6px; vertical-align: 1px; }
  .dot[data-risk="high"] { background: var(--error); }
  .dot[data-risk="medium"] { background: var(--accent); }
  .dot[data-risk="low"] { background: var(--muted); }

  /* Square checkbox drawn on a real input, so keyboard and screen readers work unchanged. */
  input[type="checkbox"] { appearance: none; -webkit-appearance: none; display: grid; place-items: center; flex: none;
    width: 14px; height: 14px; margin: 0; border: 1.5px solid var(--muted); border-radius: 3.5px; background: transparent; cursor: pointer; }
  input[type="checkbox"]:checked, input[type="checkbox"]:indeterminate { background: var(--accent-solid); border-color: var(--accent-solid); }
  input[type="checkbox"]:checked::after { content: ""; width: 4px; height: 7px; margin-top: -2px;
    border: solid var(--on-accent); border-width: 0 1.8px 1.8px 0; transform: rotate(45deg); }
  input[type="checkbox"]:indeterminate::after { content: ""; width: 7px; height: 1.8px; background: var(--on-accent); border-radius: 1px; }
  input[type="checkbox"]:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  input[type="checkbox"]:disabled { cursor: not-allowed; opacity: .5; }

  /* The one sortable header: plain text, not a pill. */
  button.sort { padding: 0; gap: 3px; border: 0; border-radius: 3px; background: transparent; box-shadow: none;
    font: inherit; color: var(--ink); }
  button.sort:hover { background: transparent; color: var(--accent); }
  .src { margin-left: 6px; font-size: 11px; font-weight: 500; color: var(--muted); padding: 0 6px; border-radius: 4px; border: 1px solid var(--rule); }

  /* Escape hatch on the left, the real choices on the right with the main action last. */
  .actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; }
  .actions .start { margin-right: auto; }
  button { display: inline-flex; align-items: center; gap: 8px; font: 600 14px/1 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; border-radius: 999px; cursor: pointer;
    padding: 12px 18px; border: 1px solid var(--rule); background: var(--paper); color: var(--ink);
    transition: transform .15s var(--ease), box-shadow .15s var(--ease), background .15s var(--ease); }
  button:hover { background: var(--hover); }
  button:focus-visible { outline: 3px solid var(--rule); outline-offset: 2px; }
  button.primary { background: var(--accent-solid); color: var(--on-accent); border-color: var(--accent-solid);
    box-shadow: 0 6px 18px var(--accent-glow), inset 0 1px 0 rgba(255, 255, 255, .18); }
  button.primary:hover { transform: translateY(-1px); background: var(--accent-solid); box-shadow: 0 10px 24px var(--accent-glow); }
  button.quiet { border-color: transparent; background: transparent; color: var(--muted); padding: 12px 6px; }
  button .icon { flex: none; display: block; }
  /* Declared after the base button rule so nothing there (padding, gap, line-height) can push the icon off centre. */
  button.close { flex: none; width: 32px; height: 32px; padding: 0; gap: 0; line-height: 0; justify-content: center;
    border: 0; background: transparent; color: var(--muted); box-shadow: none; }
  button.close:hover { background: var(--hover); color: var(--ink); }
  button.quiet:hover { color: var(--ink); background: transparent; }
  /* Armed "send original": the second click sends the unmasked prompt. */
  button.quiet.armed, button.quiet.armed:hover { color: var(--error); }
  button:disabled { opacity: .6; cursor: progress; transform: none; }

  /* On short windows the rewrite shares the card's height with the table and scrolls inside; the actions always stay visible. */
  .rewrite { flex: 0 1 auto; min-height: 0; display: flex; flex-direction: column;
    margin: 0 0 16px; padding: 14px; border-radius: 18px; border: 1px solid var(--rule);
    background: radial-gradient(circle, var(--dots) 0.8px, transparent 1.1px) 0 0 / 4px 4px, var(--surface); }
  .rewrite .source { display: flex; align-items: center; gap: 7px; font-size: 12.5px; color: var(--muted); margin-bottom: 8px; }
  .rewrite .source .icon { color: var(--accent); }
  .rewrite pre { flex: 0 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; margin: 0; white-space: pre-wrap; font: 14px/1.55 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; color: var(--ink); }
  .rewrite.failed { flex: none; flex-direction: row; gap: 10px; align-items: flex-start; border-color: var(--error-rule); color: var(--error);
    background: radial-gradient(circle, var(--error-dots) 0.8px, transparent 1.1px) 0 0 / 4px 4px, var(--error-surface); }
  .rewrite.failed .icon { flex: none; color: var(--error); margin-top: 1px; }
  .rewrite.failed span { color: var(--ink); }

  @media (prefers-reduced-motion: reduce) { button, button .icon, .list::before, .list::after { transition: none; } }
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
  private readonly table = new FindingsTable(() => this.view && this.render(this.view));
  private view: PanelView | null = null;
  /** Sending the unmasked prompt takes two clicks; the first one arms it for a few seconds. */
  private sendOriginalArmed = false;
  private disarmTimer: ReturnType<typeof setTimeout> | undefined;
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
    this.view = view;
    const previousScroll = this.root.querySelector('.scroller')?.scrollTop ?? 0;
    this.root.querySelector('.card')?.remove();
    this.root.append(this.card(view));
    if (!this.isOpen) {
      document.body.append(this.host);
      document.addEventListener('keydown', this.onKeyDown, true);
    }
    const wrapper = this.root.querySelector<HTMLElement>('.list');
    if (!wrapper) return;
    // Sorting or ticking re-renders the card; keep the user's place in the list.
    (wrapper.firstElementChild as HTMLElement).scrollTop = previousScroll;
    this.updateFades(wrapper);
  }

  /** Shows each edge fade only while findings are hidden past that edge; CSS eases the change. */
  private updateFades(wrapper: HTMLElement): void {
    const list = wrapper.firstElementChild as HTMLElement;
    const hiddenBelow = list.scrollHeight - list.clientHeight - list.scrollTop;
    wrapper.classList.toggle('fade-top', list.scrollTop > 1);
    wrapper.classList.toggle('fade-bottom', hiddenBelow > 1);
  }

  private findingsList(findings: readonly Finding[], locked: boolean): HTMLElement {
    const scroller = el('div', { class: 'scroller' }, this.table.render(findings, locked));
    const wrapper = el('div', { class: 'list' }, scroller);
    scroller.addEventListener(
      'scroll',
      () => {
        wrapper.classList.add('scrolling');
        this.updateFades(wrapper);
      },
      { passive: true },
    );
    return wrapper;
  }

  close(): void {
    this.view = null;
    this.disarmSendOriginal();
    this.table.reset();
    document.removeEventListener('keydown', this.onKeyDown, true);
    this.host.remove();
  }

  private card(view: PanelView): HTMLElement {
    const count = view.findings.length;
    // The guard only opens the panel when something was found.
    const title = `${count} private detail${count === 1 ? '' : 's'} in this prompt`;
    return el(
      'div',
      { class: 'card' },
      el('header', {}, this.logo(), el('h2', {}, title), el('button', { class: 'close', label: 'Back to editing', title: 'Back to editing (Esc)', onclick: () => this.handlers.edit() }, icon('close', 18))),
      this.status(view.onDevice),
      this.findingsList(view.findings, view.rewrite !== undefined && view.rewrite.state !== 'failed'),
      ...(view.rewrite ? [this.rewriteBox(view.rewrite)] : []),
      this.actions(view),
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
    const status = ON_DEVICE_STATUS[onDevice];
    return el('div', { class: 'status', data: { tone: onDevice } }, icon(status.icon), el('b', {}, status.headline), el('span', { class: 'detail' }, status.detail));
  }

  private rewriteBox(rewrite: RewriteView): HTMLElement {
    switch (rewrite.state) {
      case 'loading':
        return el('div', { class: 'rewrite' }, el('div', { class: 'source' }, icon('pen', 14), REWRITE_PENDING), 'Rewriting…');
      case 'failed':
        return el(
          'div',
          { class: 'rewrite failed' },
          icon('alert'),
          el('span', {}, "Couldn't reach the cloud model, so nothing was sent. You can still mask and send."),
        );
      case 'ready':
        return el('div', { class: 'rewrite' }, el('div', { class: 'source' }, icon('pen', 14), REWRITE_SOURCE[rewrite.source]), el('pre', {}, rewrite.text));
    }
  }

  private sendOriginalButton(): HTMLElement {
    if (this.sendOriginalArmed) {
      return el('button', { class: 'quiet start armed', title: 'Click again to send your prompt without masking', onclick: () => this.handlers.sendAnyway() }, icon('alert', 15), 'Send unmasked?');
    }
    return el('button', { class: 'quiet start', onclick: () => this.armSendOriginal() }, 'Send original');
  }

  /** Swaps only this button, so arming never rebuilds the table, its scroll position or its fades. */
  private armSendOriginal(): void {
    this.sendOriginalArmed = true;
    this.swapSendOriginalButton();
    this.disarmTimer = setTimeout(() => {
      this.disarmSendOriginal();
      this.swapSendOriginalButton();
    }, SEND_ORIGINAL_CONFIRM_MS);
  }

  private swapSendOriginalButton(): void {
    this.root.querySelector('.actions .start')?.replaceWith(this.sendOriginalButton());
  }

  private disarmSendOriginal(): void {
    clearTimeout(this.disarmTimer);
    this.sendOriginalArmed = false;
  }

  /** A quiet escape hatch on the left, the real choices on the right with the main one last. Edit lives in the header (and Esc). */
  private actions(view: PanelView): HTMLElement {
    const { findings, rewrite } = view;
    const selected = this.table.selected(findings);
    if (rewrite?.state === 'ready') {
      return el(
        'div',
        { class: 'actions' },
        el('button', { class: 'quiet start', onclick: () => this.handlers.maskAndSend(selected) }, 'Just mask & send'),
        el('button', { class: 'primary', onclick: () => this.handlers.useRewrite() }, 'Send rewritten version', icon('send')),
      );
    }
    const nothingSelected = selected.length === 0;
    const maskLabel = selected.length === findings.length ? 'Mask & send' : `Mask ${selected.length} & send`;
    return el(
      'div',
      { class: 'actions' },
      this.sendOriginalButton(),
      el('button', { title: REWRITE_HINT, disabled: nothingSelected || rewrite?.state === 'loading', onclick: () => this.handlers.makeSafe(selected) }, icon('pen'), 'Rewrite safely'),
      el('button', { class: 'primary', disabled: nothingSelected, onclick: () => this.handlers.maskAndSend(selected) }, maskLabel, icon('send')),
    );
  }
}
