import type { Finding } from './finding';
import type { Rewrite } from '../ai/rewriter';

/** Content script -> background -> offscreen document (where Firebase AI Logic and Nano live). */
export type AiRequest =
  | { readonly kind: 'detect'; readonly text: string }
  | { readonly kind: 'rewrite'; readonly maskedPrompt: string };

export type OnDeviceDetection =
  | { readonly available: true; readonly findings: Finding[] }
  | { readonly available: false; readonly error: string };

export interface AiResponseMap {
  detect: OnDeviceDetection;
  rewrite: Rewrite;
}

export type Envelope = { readonly target: 'background' | 'offscreen'; readonly request: AiRequest };

export type Reply<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };

export const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));
