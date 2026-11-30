/**
 * The quiet alternative to the review panel: a small "Checking…" pill shown while the on-device
 * scan finishes, for prompts where nothing was found instantly. Appears only if the wait is noticeable.
 */
const SHOW_AFTER_MS = 150;

const STYLES = `
  :host { all: initial; }
  .pill {
    --paper: #ffffff; --ink: #17123d; --rule: #dcd9ee; --accent: #2e2391;
    position: fixed; left: 50%; bottom: 120px; transform: translateX(-50%); z-index: 2147483647;
    display: flex; align-items: center; gap: 8px; padding: 8px 14px 8px 12px; border-radius: 999px;
    background: var(--paper); color: var(--ink); border: 1px solid var(--rule);
    box-shadow: 0 8px 24px rgba(23, 18, 61, .18); font: 600 13px/1 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;
    user-select: none; -webkit-user-select: none; pointer-events: none;
  }
  @media (prefers-color-scheme: dark) {
    .pill { --paper: #15122b; --ink: #eceaf8; --rule: #2c2850; --accent: #a49cff; box-shadow: 0 8px 24px rgba(0, 0, 0, .5); }
  }
  .spinner { width: 12px; height: 12px; border-radius: 50%; border: 2px solid var(--rule); border-top-color: var(--accent);
    animation: spin .7s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .spinner { animation: none; border-color: var(--accent); } }
`;

export class ScanIndicator {
  private readonly host = document.createElement('blackout-scan');
  private showTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const root = this.host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = STYLES;
    const pill = document.createElement('div');
    pill.className = 'pill';
    pill.setAttribute('role', 'status');
    const spinner = document.createElement('span');
    spinner.className = 'spinner';
    pill.append(spinner, 'Checking for private details…');
    root.append(style, pill);
  }

  show(): void {
    clearTimeout(this.showTimer);
    this.showTimer = setTimeout(() => document.body.append(this.host), SHOW_AFTER_MS);
  }

  hide(): void {
    clearTimeout(this.showTimer);
    this.host.remove();
  }
}
