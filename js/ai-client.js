import { AI } from './ai-config.js';
import { CONFIG } from './config.js';

export class AiError extends Error {
  constructor(kind) {
    super(kind);
    this.kind = kind;
  }
}

const errors = ['ai-config', 'ai-key', 'ai-busy', 'ai-failed', 'denied', 'bad', 'toobig'];

export function createAiClient({ fetch, auth, url = AI.url, config = CONFIG }) {
  const configured = typeof url === 'string' && /^https:\/\//.test(url);

  async function request(kind, data) {
    if (!configured) throw new AiError('ai-config');
    let token;
    try {
      token = await auth.token();
    } catch (e) {
      throw new AiError(['signed-out', 'expired', 'denied'].includes(e.kind) ? 'denied' : 'offline');
    }
    if (typeof token !== 'string' || !token.trim()) throw new AiError('denied');
    const body = JSON.stringify({ token, kind, data });
    if (new TextEncoder().encode(body).length > config.ai.maxBodyBytes) throw new AiError('toobig');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.ai.timeoutMs);
    try {
      const response = await fetch(url.replace(/\/+$/, '') + '/ai', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body, signal: controller.signal, redirect: 'error'
      });
      const reply = await response.json();
      if (reply?.ok === false && errors.includes(reply.error)) throw new AiError(reply.error);
      const result = reply?.result;
      if (reply?.ok !== true || !result || typeof result !== 'object' || Array.isArray(result)) {
        throw new AiError('ai-failed');
      }
      return { result, model: reply.model };
    } catch (e) {
      if (e instanceof AiError) throw e;
      throw new AiError(e instanceof SyntaxError ? 'ai-failed' : 'offline');
    } finally {
      clearTimeout(timer);
    }
  }

  return { configured, request };
}
