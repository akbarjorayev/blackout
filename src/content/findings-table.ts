import type { Finding, Risk } from '../shared/finding';
import { icon } from './icons';

type SortDirection = 'asc' | 'desc';

const RISK_RANK: Record<Risk, number> = { high: 3, medium: 2, low: 1 };
const RISK_LABEL: Record<Risk, string> = { high: 'High', medium: 'Medium', low: 'Low' };
const NANO_TAG = 'Gemini Nano';
const ACRONYMS = new Set(['API', 'URL', 'IBAN', 'SSN', 'PIN', 'CVV', 'JWT', 'IP', 'MAC', 'SWIFT', 'ID']);

/** "PERSON_NAME" -> "Person name", "API_KEY" -> "API key": sentence case reads as UI, not as a log line. */
export const humanize = (label: string): string =>
  label
    .split('_')
    .map((word, i) => (ACRONYMS.has(word) ? word : i === 0 ? word.charAt(0) + word.slice(1).toLowerCase() : word.toLowerCase()))
    .join(' ');

/** A finding's identity across re-renders (e.g. when Nano's results arrive after the regex ones). */
const keyOf = (f: Finding): string => `${f.start}:${f.end}`;

/**
 * The findings as a compact table: Risk | Type | Value, sortable by risk only (high first by default).
 * Owns only view state: the risk sort direction and which rows the user unticked.
 * Everything starts ticked; findings that arrive later start ticked too.
 */
export class FindingsTable {
  private direction: SortDirection = 'desc';
  private readonly unticked = new Set<string>();

  /** `onChange` re-renders the panel after a sort or selection change. */
  constructor(private readonly onChange: () => void) {}

  selected(findings: readonly Finding[]): Finding[] {
    return findings.filter((f) => !this.unticked.has(keyOf(f)));
  }

  reset(): void {
    this.direction = 'desc';
    this.unticked.clear();
  }

  /** `locked` freezes the selection, e.g. while a rewrite of the current selection is shown. */
  render(findings: readonly Finding[], locked: boolean): HTMLTableElement {
    const table = document.createElement('table');
    table.append(this.head(findings, locked), this.body(this.sorted(findings), locked));
    return table;
  }

  /** Risk order, then position in the prompt, so rows of equal risk read top to bottom. */
  private sorted(findings: readonly Finding[]): Finding[] {
    const sign = this.direction === 'asc' ? 1 : -1;
    return [...findings].sort((a, b) => sign * (RISK_RANK[a.risk] - RISK_RANK[b.risk]) || a.start - b.start);
  }

  private toggleSort(): void {
    this.direction = this.direction === 'desc' ? 'asc' : 'desc';
    this.onChange();
  }

  private setTicked(findings: readonly Finding[], ticked: boolean): void {
    for (const f of findings) {
      if (ticked) this.unticked.delete(keyOf(f));
      else this.unticked.add(keyOf(f));
    }
    this.onChange();
  }

  private head(findings: readonly Finding[], locked: boolean): HTMLTableSectionElement {
    const selectedCount = this.selected(findings).length;
    const all = checkbox(`Select all ${findings.length} details`, selectedCount === findings.length, locked, (on) => this.setTicked(findings, on));
    all.indeterminate = selectedCount > 0 && selectedCount < findings.length;

    const sort = document.createElement('button');
    sort.type = 'button';
    sort.className = 'sort';
    sort.title = this.direction === 'desc' ? 'Highest risk first' : 'Lowest risk first';
    sort.append('Risk', icon(this.direction === 'desc' ? 'chevronDown' : 'chevronUp', 12));
    sort.addEventListener('click', () => this.toggleSort());
    const riskHeader = cell('th', sort);
    riskHeader.setAttribute('aria-sort', this.direction === 'desc' ? 'descending' : 'ascending');

    const row = document.createElement('tr');
    row.append(cell('th', all), riskHeader, cell('th', 'Type'), cell('th', 'Value'));
    const head = document.createElement('thead');
    head.append(row);
    return head;
  }

  private body(findings: readonly Finding[], locked: boolean): HTMLTableSectionElement {
    const body = document.createElement('tbody');
    for (const f of findings) {
      const ticked = !this.unticked.has(keyOf(f));
      const row = document.createElement('tr');
      if (!ticked) row.classList.add('unticked');

      const risk = cell('td', dot(f.risk), RISK_LABEL[f.risk]);
      risk.className = 'risk';
      const type = cell('td', humanize(f.label));
      type.className = 'type';
      if (f.source === 'on-device') type.append(tag(NANO_TAG));
      const value = cell('td', f.value);
      value.className = 'value';
      value.title = f.value;

      row.append(cell('td', checkbox(`Mask ${humanize(f.label)}`, ticked, locked, (on) => this.setTicked([f], on))), risk, type, value);
      // The whole row is the hit target; clicks on the checkbox itself are already handled by its change event.
      row.addEventListener('click', (e) => {
        if (locked || e.target instanceof HTMLInputElement) return;
        this.setTicked([f], !ticked);
      });
      body.append(row);
    }
    return body;
  }
}

function cell(tag: 'td' | 'th', ...children: (Node | string)[]): HTMLTableCellElement {
  const node = document.createElement(tag);
  node.append(...children);
  return node;
}

function checkbox(label: string, checked: boolean, disabled: boolean, onToggle: (checked: boolean) => void): HTMLInputElement {
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = checked;
  input.disabled = disabled;
  input.setAttribute('aria-label', label);
  input.addEventListener('change', () => onToggle(input.checked));
  return input;
}

function dot(risk: Risk): HTMLElement {
  const node = document.createElement('span');
  node.className = 'dot';
  node.dataset.risk = risk;
  return node;
}

function tag(text: string): HTMLElement {
  const node = document.createElement('span');
  node.className = 'src';
  node.textContent = text;
  return node;
}
