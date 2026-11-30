import type { AiRequest, AiResponseMap, Envelope, Reply } from '../shared/messages';

/** Typed request/response over chrome.runtime messaging to the offscreen AI host. */
export class AiClient {
  async request<K extends AiRequest['kind']>(request: Extract<AiRequest, { kind: K }>): Promise<AiResponseMap[K]> {
    const envelope: Envelope = { target: 'background', request };
    const reply = (await chrome.runtime.sendMessage(envelope)) as Reply<AiResponseMap[K]> | undefined;
    if (!reply) throw new Error('Blackout background did not respond.');
    if (!reply.ok) throw new Error(reply.error);
    return reply.value;
  }
}
