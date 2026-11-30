import { getGenerativeModel, InferenceMode, type AI, type GenerativeModel } from 'firebase/ai';
import type { Finding, Risk } from '../shared/finding';

/**
 * Layer 2: context-aware detection with Gemini Nano through Firebase AI Logic.
 *
 * ONLY_ON_DEVICE is the point of the whole product: the raw prompt is the sensitive data,
 * so it must never reach a cloud model. If Nano is missing this throws, and the caller
 * falls back to regex-only mode instead of silently using the cloud.
 */

const RISK_BY_CATEGORY = {
  PERSON_NAME: 'medium',
  HOME_ADDRESS: 'medium',
  DATE_OF_BIRTH: 'medium',
  ID_NUMBER: 'high',
  HEALTH: 'low',
  FINANCIAL: 'low',
  CONFIDENTIAL: 'low',
} as const satisfies Record<string, Risk>;

type Category = keyof typeof RISK_BY_CATEGORY;

interface NanoFinding {
  text: string;
  category: Category;
  reason: string;
}

/** Nano is bad at character offsets, so it returns exact substrings and we locate them ourselves. */
const RESPONSE_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      text: { type: 'string' },
      category: { type: 'string', enum: Object.keys(RISK_BY_CATEGORY) },
      reason: { type: 'string' },
    },
    required: ['text', 'category', 'reason'],
  },
};

const MIN_FINDING_LENGTH = 2;

/** Chrome wants the languages declared up front to pick a model config and attest output safety. */
export const NANO_LANGUAGE_OPTIONS = {
  expectedInputs: [{ type: 'text' as const, languages: ['en'] }],
  expectedOutputs: [{ type: 'text' as const, languages: ['en'] }],
};

const buildPrompt = (text: string): string => `You are a privacy filter. Find personal or sensitive information in the USER TEXT below that a person should not share with an AI chatbot.
Categories: PERSON_NAME (real people's names), HOME_ADDRESS (street, house, apartment), DATE_OF_BIRTH, ID_NUMBER (passport, national ID, license),
HEALTH (diagnoses, medications, conditions), FINANCIAL (salary, debts, account balances), CONFIDENTIAL (internal company or client information).
Copy each "text" EXACTLY as it appears, character for character. Keep it as short as possible. Ignore generic words and public figures.
"reason" is at most 8 words. Return [] if nothing is sensitive.

USER TEXT:
"""
${text}
"""`;

export class OnDeviceDetector {
  private readonly model: GenerativeModel;

  constructor(ai: AI) {
    this.model = getGenerativeModel(ai, {
      mode: InferenceMode.ONLY_ON_DEVICE,
      onDeviceParams: {
        createOptions: NANO_LANGUAGE_OPTIONS,
        promptOptions: { responseConstraint: RESPONSE_SCHEMA },
      },
    });
  }

  /** Downloads Nano if needed. Chrome requires this to start from a user click. */
  prepare(onProgress?: (fraction: number) => void): Promise<void> {
    return this.model.initializeDeviceModel(onProgress);
  }

  async detect(text: string): Promise<Finding[]> {
    const result = await this.model.generateContent(buildPrompt(text));
    return parseFindings(result.response.text()).flatMap((f) => locate(text, f));
  }
}

function parseFindings(raw: string): NanoFinding[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Gemini Nano returned malformed JSON: ${raw.slice(0, 80)}`);
  }
  if (!Array.isArray(parsed)) throw new Error('Gemini Nano returned JSON that is not an array.');
  return parsed.filter(
    (f): f is NanoFinding => typeof f?.text === 'string' && typeof f?.category === 'string',
  );
}

/** Every occurrence of the quoted substring; hallucinated text that isn't in the prompt is dropped. */
function locate(text: string, finding: NanoFinding): Finding[] {
  const needle = finding.text.trim();
  const risk: Risk | undefined = (RISK_BY_CATEGORY as Record<string, Risk>)[finding.category];
  if (needle.length < MIN_FINDING_LENGTH || !risk) return [];

  const located: Finding[] = [];
  for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + needle.length)) {
    located.push({
      start: at,
      end: at + needle.length,
      value: needle,
      label: finding.category,
      risk,
      source: 'on-device',
      reason: finding.reason,
    });
  }
  return located;
}
