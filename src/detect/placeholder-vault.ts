import type { Finding } from '../shared/finding';

const PLACEHOLDER_PATTERN = /\[([A-Z_]+_\d+)\]/g;

/**
 * Maps placeholders like [PHONE_1] to the real values, for one tab only.
 * Lives in content-script memory: never persisted, never sent anywhere, gone when the tab closes.
 */
export class PlaceholderVault {
  private readonly valueByToken = new Map<string, string>();
  private readonly tokenByValue = new Map<string, string>();
  private readonly countByLabel = new Map<string, number>();

  /** Replaces each finding with a placeholder. The same value always gets the same placeholder. */
  mask(text: string, findings: readonly Finding[]): string {
    let masked = '';
    let cursor = 0;
    for (const finding of [...findings].sort((a, b) => a.start - b.start)) {
      masked += text.slice(cursor, finding.start) + this.placeholderFor(finding);
      cursor = finding.end;
    }
    return masked + text.slice(cursor);
  }

  /** Puts the real values back. Unknown placeholders (ones the AI invented) are left as they are. */
  unmask(text: string): string {
    return this.unmaskWithSpans(text).text;
  }

  /** Like unmask, plus where each restored value sits in the result (for highlighting it). */
  unmaskWithSpans(text: string): { text: string; restoredSpans: { start: number; end: number }[] } {
    const restoredSpans: { start: number; end: number }[] = [];
    let result = '';
    let cursor = 0;
    for (const match of text.matchAll(PLACEHOLDER_PATTERN)) {
      const value = this.valueByToken.get(match[1]);
      if (value === undefined) continue;
      result += text.slice(cursor, match.index);
      restoredSpans.push({ start: result.length, end: result.length + value.length });
      result += value;
      cursor = match.index + match[0].length;
    }
    return { text: result + text.slice(cursor), restoredSpans };
  }

  containsPlaceholder(text: string): boolean {
    return text.includes('[') && this.unmask(text) !== text;
  }

  private placeholderFor(finding: Finding): string {
    const existing = this.tokenByValue.get(finding.value);
    if (existing) return `[${existing}]`;

    const count = (this.countByLabel.get(finding.label) ?? 0) + 1;
    this.countByLabel.set(finding.label, count);
    const token = `${finding.label}_${count}`;
    this.valueByToken.set(token, finding.value);
    this.tokenByValue.set(finding.value, token);
    return `[${token}]`;
  }
}
