/** red = government ID / card / secret, orange = contact or identity, yellow = personal context. */
export type Risk = 'high' | 'medium' | 'low';

export type FindingSource = 'regex' | 'on-device';

/** A sensitive substring of the prompt, located by character offsets. */
export interface Finding {
  readonly start: number;
  readonly end: number;
  readonly value: string;
  /** Placeholder stem, e.g. PHONE -> [PHONE_1]. Uppercase letters and underscores only. */
  readonly label: string;
  readonly risk: Risk;
  readonly source: FindingSource;
  readonly reason?: string;
}

const RISK_RANK: Record<Risk, number> = { high: 3, medium: 2, low: 1 };

/**
 * Resolves overlaps between findings from all detectors: the riskier one wins,
 * then the longer one, so "AA1234567" inside a longer address keeps its ID label.
 */
export function mergeFindings(findings: readonly Finding[]): Finding[] {
  const ranked = [...findings].sort(
    (a, b) => RISK_RANK[b.risk] - RISK_RANK[a.risk] || (b.end - b.start) - (a.end - a.start),
  );
  const kept: Finding[] = [];
  for (const candidate of ranked) {
    const overlaps = kept.some((k) => candidate.start < k.end && k.start < candidate.end);
    if (!overlaps) kept.push(candidate);
  }
  return kept.sort((a, b) => a.start - b.start);
}
