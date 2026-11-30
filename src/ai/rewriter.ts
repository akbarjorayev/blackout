import { getGenerativeModel, InferenceMode, type AI, type GenerativeModel, type InferenceSource } from 'firebase/ai';

export interface Rewrite {
  readonly text: string;
  readonly source: InferenceSource;
}

const REWRITE_TIMEOUT_MS = 20_000;

const buildPrompt =(maskedPrompt: string): string => `Rewrite the prompt below so it still gets a great answer from an AI assistant but reveals less about the person.
Generalize specifics that aren't needed (exact ages, dates, employers, small towns) into broader descriptions.
Keep every placeholder like [PERSON_NAME_1] or [PHONE_1] exactly as written; the user's app fills them in later.
Return only the rewritten prompt, nothing else.

PROMPT:
"""
${maskedPrompt}
"""`;

/**
 * "Make it safe": the cloud half of the hybrid story. Routing is driven by data sensitivity:
 * this model only ever receives text that has already been masked on-device, so cloud
 * quality is used where it can't leak anything. PREFER_IN_CLOUD falls back to Nano offline.
 */
export class CloudRewriter {
  private readonly model: GenerativeModel;

  constructor(ai: AI, cloudModel: string) {
    // The SDK's default timeout is minutes long; a stuck model should fail fast so the panel can say so.
    this.model = getGenerativeModel(
      ai,
      { mode: InferenceMode.PREFER_IN_CLOUD, inCloudParams: { model: cloudModel } },
      { timeout: REWRITE_TIMEOUT_MS },
    );
  }

  async rewrite(maskedPrompt: string): Promise<Rewrite> {
    const result = await this.model.generateContent(buildPrompt(maskedPrompt));
    return {
      text: result.response.text().trim(),
      source: result.response.inferenceSource ?? 'in_cloud',
    };
  }
}
