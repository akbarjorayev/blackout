import type { Finding, Risk } from '../shared/finding';

interface Rule {
  readonly label: string;
  readonly risk: Risk;
  readonly pattern: RegExp;
  /** Extra check for patterns that over-match on their own (checksums, digit counts). */
  readonly isValid?: (match: string) => boolean;
}

const MIN_PHONE_DIGITS = 9;
const MAX_PHONE_DIGITS = 15;

const digitsOf = (value: string): string => value.replace(/\D/g, '');

/** Luhn checksum, used by every payment card network. */
export function passesLuhn(value: string): boolean {
  const digits = digitsOf(value);
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return digits.length >= 13 && sum % 10 === 0;
}

/** ISO 13616 mod-97 check: move the first 4 chars to the end, letters become 10..35. */
export function passesIbanChecksum(value: string): boolean {
  const compact = value.replace(/\s/g, '').toUpperCase();
  const rearranged = compact.slice(4) + compact.slice(0, 4);
  let remainder = 0;
  for (const ch of rearranged) {
    const code = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch;
    for (const digit of code) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

const RULES: readonly Rule[] = [
  { label: 'API_KEY', risk: 'high', pattern: /\b(?:sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{36}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35})\b/g },
  { label: 'CARD', risk: 'high', pattern: /\b\d(?:[ -]?\d){12,18}\b/g, isValid: passesLuhn },
  { label: 'IBAN', risk: 'high', pattern: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}\b/g, isValid: passesIbanChecksum },
  { label: 'SSN', risk: 'high', pattern: /\b\d{3}-\d{2}-\d{4}\b/g },
  { label: 'PASSPORT', risk: 'high', pattern: /\b[A-Z]{2}\d{7}\b/g },
  { label: 'PINFL', risk: 'high', pattern: /\b[1-6]\d{13}\b/g },
  { label: 'EMAIL', risk: 'medium', pattern: /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g },
  {
    label: 'PHONE',
    risk: 'medium',
    pattern: /(?:\+\d{1,3}[\s-]?)?\(?\d{2,3}\)?[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2,4}\b/g,
    isValid: (m) => digitsOf(m).length >= MIN_PHONE_DIGITS && digitsOf(m).length <= MAX_PHONE_DIGITS,
  },
];

/** Layer 1: instant, offline, deterministic. Runs in the content script on every keystroke batch. */
export class RegexDetector {
  detect(text: string): Finding[] {
    return RULES.flatMap((rule) => this.matchRule(rule, text));
  }

  private matchRule(rule: Rule, text: string): Finding[] {
    return [...text.matchAll(rule.pattern)]
      .filter((m) => !rule.isValid || rule.isValid(m[0]))
      .map((m) => ({
        start: m.index,
        end: m.index + m[0].length,
        value: m[0],
        label: rule.label,
        risk: rule.risk,
        source: 'regex' as const,
      }));
  }
}
