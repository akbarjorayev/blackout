import type { Finding, Risk } from '../shared/finding';

/**
 * Layer 1: instant, offline, deterministic. Runs in the content script before every send.
 *
 * Two kinds of rules:
 *  - Format rules match values that are unambiguous on their own (keys, cards, IBANs, emails).
 *  - Keyword rules match values that only look sensitive in context ("password: hunter2", "my PIN is 4821").
 *    They mask only the value (`secretGroup`), never the keyword, so the prompt still reads naturally.
 */
interface Rule {
  readonly label: string;
  readonly risk: Risk;
  /** Needs the `g` flag, plus `d` when `secretGroup` is set. */
  readonly pattern: RegExp;
  /** Capture group holding the sensitive part; defaults to the whole match. */
  readonly secretGroup?: number;
  /** Extra check for patterns that over-match on their own (checksums, digit counts). */
  readonly isValid?: (match: string) => boolean;
}

const MIN_PHONE_DIGITS = 8;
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

const isPlausiblePhone = (m: string): boolean => {
  const count = digitsOf(m).length;
  return count >= MIN_PHONE_DIGITS && count <= MAX_PHONE_DIGITS;
};

/** Rejects 0.0.0.0-style and version-number lookalikes; every octet must be 0..255. */
const isIpv4 = (m: string): boolean => m.split('.').every((octet) => Number(octet) <= 255) && !/^0\./.test(m);

/** "is", ":", "=", "-" or nothing between a keyword and its value: "my pin is 1234", "ssn 123-45-6789". */
const SEP = String.raw`\s*(?:is|was|:|=|-|→)?\s*`;
/** Words common in prose ("pass the salt", "password reset") need an explicit separator before the value. */
const STRICT_SEP = String.raw`\s*(?:is|was|:|=|→)\s*`;
/** Lookahead: an ID-like value must contain a digit, so "passport number please" never masks "please". */
const HAS_DIGIT = String.raw`(?=[A-Za-z0-9_./+=-]*\d)`;

const FORMAT_RULES: readonly Rule[] = [
  // Secrets and credentials
  { label: 'PRIVATE_KEY', risk: 'high', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  {
    label: 'API_KEY',
    risk: 'high',
    pattern: new RegExp(
      [
        String.raw`sk-ant-[A-Za-z0-9_-]{20,}`, // Anthropic
        String.raw`sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}`, // OpenAI
        String.raw`(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}`, // GitHub tokens
        String.raw`github_pat_[A-Za-z0-9_]{22,}`,
        String.raw`(?:AKIA|ASIA)[0-9A-Z]{16}`, // AWS access key IDs
        String.raw`AIza[0-9A-Za-z_-]{35}`, // Google API keys
        String.raw`xox[abposr]-[A-Za-z0-9-]{10,}`, // Slack
        String.raw`(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}`, // Stripe secret / restricted
        String.raw`glpat-[A-Za-z0-9_-]{20,}`, // GitLab
        String.raw`npm_[A-Za-z0-9]{36}`, // npm
        String.raw`hf_[A-Za-z0-9]{30,}`, // Hugging Face
      ].map((p) => `\\b${p}`).join('|'),
      'g',
    ),
  },
  { label: 'JWT', risk: 'high', pattern: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g },
  {
    label: 'CONNECTION_STRING',
    risk: 'high',
    pattern: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqp|mssql|sqlserver):\/\/[^\s'"`<>]+/gi,
  },
  /** Credentials embedded in any URL: https://user:pass@host */
  { label: 'URL_CREDENTIALS', risk: 'high', pattern: /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@'"]+:([^\s@'"]+)@/gdi, secretGroup: 1 },

  // Money
  { label: 'CARD', risk: 'high', pattern: /\b\d(?:[ -]?\d){12,18}\b/g, isValid: passesLuhn },
  { label: 'IBAN', risk: 'high', pattern: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}\b/g, isValid: passesIbanChecksum },
  { label: 'CRYPTO_WALLET', risk: 'medium', pattern: /\b(?:0x[a-fA-F0-9]{40}|bc1[a-z0-9]{25,59}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})\b/g },

  // Government IDs
  { label: 'SSN', risk: 'high', pattern: /\b\d{3}-\d{2}-\d{4}\b/g },
  { label: 'PASSPORT', risk: 'high', pattern: /\b[A-Z]{2}\d{7}\b/g },
  { label: 'NATIONAL_ID', risk: 'high', pattern: /\b[1-6]\d{13}\b/g }, // e.g. Uzbek PINFL
  { label: 'NATIONAL_ID', risk: 'high', pattern: /\b[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z] ?\d{2} ?\d{2} ?\d{2} ?[A-D]\b/g }, // UK NI number

  // Contact
  { label: 'EMAIL', risk: 'medium', pattern: /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g },
  {
    label: 'PHONE',
    risk: 'medium',
    pattern: /(?:\+\d{1,3}[\s.-]?)?\(?\d{2,4}\)?[\s.-]?\d{3}[\s.-]?\d{2,4}(?:[\s.-]?\d{2,4})?\b/g,
    isValid: isPlausiblePhone,
  },
  {
    label: 'STREET_ADDRESS',
    risk: 'medium',
    pattern: /\b\d{1,5}[A-Z]?\s+(?:[A-Z][a-z]+\.?\s){1,3}(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Ln|Lane|Dr|Drive|Ct|Court|Way|Pl|Place|Terrace|Sq|Square|Hwy|Highway)\b\.?(?:,?\s*(?:Apt|Apartment|Unit|Suite|#)\s*\w+)?/g,
  },

  // Network identifiers
  { label: 'IP_ADDRESS', risk: 'low', pattern: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g, isValid: isIpv4 },
  { label: 'MAC_ADDRESS', risk: 'low', pattern: /\b(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\b/g },
];

/** Builds a case-insensitive keyword rule whose value is capture group 1. */
const keyword = (label: string, risk: Risk, keywords: string, value: string, separator = SEP): Rule => ({
  label,
  risk,
  pattern: new RegExp(String.raw`\b(?:${keywords})${separator}(${value})`, 'gdi'),
  secretGroup: 1,
});

const KEYWORD_RULES: readonly Rule[] = [
  keyword('PASSWORD', 'high', String.raw`password|passwd|passcode|pass\s?phrase|pwd|pass|parol|пароль|contraseña|mot de passe`, String.raw`[^\s,;'"]{3,}`, STRICT_SEP),
  keyword('PIN', 'high', String.raw`pin(?:\s?code)?|pin\s?number`, String.raw`\d{4,8}`),
  keyword('CVV', 'high', String.raw`cvv2?|cvc2?|security\s+code|card\s+code`, String.raw`\d{3,4}`),
  keyword('CARD_EXPIRY', 'medium', String.raw`exp(?:iry|iration)?(?:\s+date)?|valid\s+thru`, String.raw`(?:0[1-9]|1[0-2])\s?/\s?(?:\d{2}|\d{4})`),
  keyword('SECRET', 'high', String.raw`api[\s_-]?key|secret(?:[\s_-]?key)?|access[\s_-]?token|auth[\s_-]?token|bearer|token|client[\s_-]?secret`, String.raw`${HAS_DIGIT}[A-Za-z0-9_\-./+=]{12,}`),
  keyword('ACCOUNT_NUMBER', 'high', String.raw`account\s*(?:number|no\.?|#)|acct\s*(?:no\.?|#)?|routing\s*(?:number|no\.?)?|sort\s*code`, String.raw`\d(?:[ -]?\d){4,33}`),
  keyword('SWIFT_CODE', 'medium', String.raw`swift(?:\s*code)?|bic|bik`, String.raw`[A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?\b`, STRICT_SEP),
  keyword('PASSPORT', 'high', String.raw`passport(?:\s*(?:number|no\.?|#))?`, String.raw`${HAS_DIGIT}[A-Z0-9]{6,10}\b`),
  keyword('DRIVER_LICENSE', 'high', String.raw`driver'?s?\s*licen[cs]e(?:\s*(?:number|no\.?|#))?|DL\s*(?:number|no\.?|#)`, String.raw`${HAS_DIGIT}[A-Z0-9-]{5,20}\b`),
  keyword('SSN', 'high', String.raw`ssn|social\s+security(?:\s+number)?`, String.raw`\d{3}[ -]?\d{2}[ -]?\d{4}`),
  keyword('TAX_ID', 'high', String.raw`tax\s*id|tin|ein|vat\s*(?:number|no\.?)?|inn|itin`, String.raw`[A-Z]{0,3}\d[\d -]{6,14}\d`),
  keyword('DATE_OF_BIRTH', 'medium', String.raw`dob|d\.o\.b\.?|date\s+of\s+birth|birth\s*date|birthday|born(?:\s+on)?`, String.raw`\d{1,4}[./-]\d{1,2}[./-]\d{1,4}|\d{1,2}\s+[A-Z][a-z]+\s+\d{4}|[A-Z][a-z]+\s+\d{1,2},?\s+\d{4}`),
  keyword('SALARY', 'low', String.raw`salary|income|earn(?:ing)?s?|i\s+make|paid|wage`, String.raw`[$€£¥₹]\s?\d(?:[\d,.]*\d)?(?:\s?[kKmM]\b)?|\d(?:[\d,.]*\d)?\s?(?:USD|EUR|GBP|UZS|so'?m|dollars|euros)`),
  keyword('MEDICAL_ID', 'high', String.raw`medical\s+record(?:\s+number)?|mrn|patient\s+id|insurance\s+(?:id|number|no\.?)|policy\s+(?:number|no\.?)`, String.raw`${HAS_DIGIT}[A-Z0-9-]{5,20}\b`),
];

const RULES: readonly Rule[] = [...FORMAT_RULES, ...KEYWORD_RULES];

export class RegexDetector {
  detect(text: string): Finding[] {
    return RULES.flatMap((rule) => this.matchRule(rule, text));
  }

  private matchRule(rule: Rule, text: string): Finding[] {
    const findings: Finding[] = [];
    for (const m of text.matchAll(rule.pattern)) {
      const span = this.secretSpan(rule, m);
      if (!span) continue;
      const value = text.slice(span.start, span.end);
      if (rule.isValid && !rule.isValid(value)) continue;
      findings.push({ ...span, value, label: rule.label, risk: rule.risk, source: 'regex' });
    }
    return findings;
  }

  private secretSpan(rule: Rule, m: RegExpExecArray | RegExpMatchArray): { start: number; end: number } | null {
    if (rule.secretGroup === undefined) return { start: m.index!, end: m.index! + m[0].length };
    const indices = m.indices?.[rule.secretGroup];
    return indices ? { start: indices[0], end: indices[1] } : null;
  }
}
