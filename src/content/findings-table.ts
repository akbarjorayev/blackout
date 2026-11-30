import type { Finding, Risk } from '../shared/finding';
import { icon } from './icons';

type SortKey = 'type' | 'value' | 'risk';
type SortDirection = 'asc' | 'desc';

const RISK_RANK: Record<Risk, number> = { high: 3, medium: 2, low: 1 };
const RISK_LABEL: Record<Risk, string> = { high: 'High', medium: 'Medium', low: 'Low' };
const NANO_TAG = 'Gemini Nano';
/** Matches the switch's CSS transition in the panel styles. */
const TOGGLE_SLIDE_MS = 200;
const ACRONYMS = new Set(['API', 'URL', 'IBAN', 'SSN', 'PIN', 'CVV', 'JWT', 'IP', 'MAC', 'SWIFT', 'ID']);

/** "PERSON_NAME" -> "Person name", "API_KEY" -> "API key": sentence case reads as UI, not as a log line. */
export const humanize = (label: string): string =>
  label
    .split('_')
    .map((word, i) => (ACRONYMS.has(word) ? word : i === 0 ? word.charAt(0) + word.slice(1).toLowerCase() : word.toLowerCase()))
    .join(' ');

const COLUMNS: readonly { key: SortKey; title: string }[] = [
  { key: 'type', title: 'Type' },
  { key: 'value', title: 'Value' },
  { key: 'risk', title: 'Risk' },
];

const compareBy: Record<SortKey, (a: Finding, b: Finding) => number> = {
  type: (a, b) => humanize(a.label).localeCompare(humanize(b.label)),
  value: (a, b) => a.value.localeCompare(b.value, undefined, { numeric: true }),
  risk: (a, b) => RISK_RANK[a.risk] - RISK_RANK[b.risk],
};

/** A finding's identity across re-renders (e.g. when Nano's results arrive after the regex ones). */
const keyOf = (f: Finding): string => `${f.start}:${f.end}`;

/**
 * The findings as a sortable, selectable table. Owns only view state: the sort order and which rows
 * the user unticked. Everything starts ticked; new findings arriving later start ticked too.
 */
export class FindingsTable {
  private sort: { key: SortKey; direction: SortDirection } | null = null;
  private readonly unticked = new Set<string>();

  /** `onChange` re-renders the panel after a sort or selection change. */
  constructor(private readonly onChange: () => void) {}

  selected(findings: readonly Finding[]): Finding[] {
    return findings.filter((f) => !this.unticked.has(keyOf(f)));
  }

  reset(): void {
    this.sort = null;
    this.unticked.clear();
  }

  /** `locked` freezes the selection, e.g. while a rewrite of the current selection is shown. */
  render(findings: readonly Finding[], locked: boolean): HTMLTableElement {
    const table = document.createElement('table');
    table.append(this.head(findings, locked), this.body(this.sorted(findings), locked));
    return table;
  }

  private sorted(findings: readonly Finding[]): Finding[] {
    const rows = [...findings];
    if (!this.sort) return rows;
    const { key, direction } = this.sort;
    const sign = direction === 'asc' ? 1 : -1;
    return rows.sort((a, b) => sign * compareBy[key](a, b) || a.start - b.start);
  }

  private toggleSort(key: SortKey): void {
    const flipped = this.sort?.key === key && this.sort.direction === 'asc' ? 'desc' : 'asc';
    this.sort = { key, direction: flipped };
    this.onChange();
  }

  private setTicked(findings: readonly Finding[], ticked: boolean): void {
    for (const f of findings) {
      if (ticked) this.unticked.delete(keyOf(f));
      else this.unticked.add(keyOf(f));
    }
    // A re-render replaces the switch, so let its slide finish first.
    setTimeout(this.onChange, TOGGLE_SLIDE_MS);
  }

  private head(findings: readonly Finding[], locked: boolean): HTMLTableSectionElement {
    const selectedCount = this.selected(findings).length;
    const all = checkbox(`Select all ${findings.length} details`, selectedCount === findings.length, locked, (on) => this.setTicked(findings, on));
    all.indeterminate = selectedCount > 0 && selectedCount < findings.length;

    const row = document.createElement('tr');
    row.append(cell('th', all));
    for (const column of COLUMNS) {
      const active = this.sort?.key === column.key ? this.sort.direction : null;
      const button = document.createElement('button');
      button.className = 'sort';
      button.type = 'button';
      button.append(column.title, icon(active === 'desc' ? 'chevronDown' : 'chevronUp', 13));
      button.addEventListener('click', () => this.toggleSort(column.key));
      const header = cell('th', button);
      header.setAttribute('aria-sort', active === 'asc' ? 'ascending' : active === 'desc' ? 'descending' : 'none');
      if (active) header.classList.add('sorted');
      row.append(header);
    }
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

      const type = cell('td', humanize(f.label));
      if (f.source === 'on-device') type.append(tag(NANO_TAG));
      const value = cell('td', f.value);
      value.className = 'value';
      const risk = cell('td', dot(f.risk), RISK_LABEL[f.risk]);
      risk.className = 'risk';

      row.append(cell('td', checkbox(`Mask ${humanize(f.label)}`, ticked, locked, (on) => this.setTicked([f], on))), type, value, risk);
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
