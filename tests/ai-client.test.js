import test from 'node:test';
import assert from 'node:assert/strict';
import { AiError, createAiClient } from '../js/ai-client.js';
import { AuthError } from '../js/auth.js';
import { CONFIG } from '../js/config.js';

const url = 'https://example.invalid/';
const auth = { token: async () => '印' };
const failure = kind => e => e instanceof AiError && e.kind === kind;

test('未設定・印なし・期限切れ・本文のバイト数超過では送らない', async () => {
  let calls = 0;
  const fetch = () => { calls++; };
  for (const address of ['', 'http://example.invalid', null, [url]]) {
    const ai = createAiClient({ url: address, fetch, auth: { token() { calls++; } } });
    assert.equal(ai.configured, false);
    await assert.rejects(ai.request('class', {}), failure('ai-config'));
  }
  for (const kind of ['signed-out', 'expired', 'offline']) {
    const token = async () => { throw new AuthError(kind); };
    const ai = createAiClient({ url, fetch, auth: { token } });
    await assert.rejects(ai.request('class', {}), failure(kind === 'offline' ? kind : 'denied'));
  }
  const ai = createAiClient({ url, fetch, auth });
  await assert.rejects(ai.request('ask', { question: 'あ'.repeat(CONFIG.ai.maxBodyBytes / 2) }), failure('toobig'));
  assert.equal(calls, 0);
});

test('中つぎに印・種類・データだけを送り、結果とモデルを受け取る', async () => {
  let sent;
  const data = { unit: { title: '光' } };
  const reply = { result: { findings: [] }, model: '見本' };
  const ai = createAiClient({ url, auth, fetch: async (...args) => {
    sent = args;
    return Response.json({ ok: true, ...reply });
  } });
  assert.equal(ai.configured, true);
  assert.deepEqual(await ai.request('class', data), reply);
  const [address, options] = sent;
  assert.equal(address, url + 'ai');
  assert.equal(options.method, 'POST');
  assert.equal(options.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(options.body), { token: '印', kind: 'class', data });
});

test('中つぎの失敗の名前を残し、知らない失敗と読めない答えは ai-failed', async () => {
  for (const error of ['ai-config', 'ai-key', 'ai-busy', 'ai-failed', 'denied', 'bad', 'toobig', 'unknown']) {
    const fetch = async () => Response.json({ ok: false, error }, { status: 403 });
    await assert.rejects(createAiClient({ url, auth, fetch }).request('ask', {}),
      failure(error === 'unknown' ? 'ai-failed' : error));
  }
  for (const response of [new Response('{'), ...[null, [], '文'].map(result => Response.json({ ok: true, result }))]) {
    const ai = createAiClient({ url, auth, fetch: async () => response });
    await assert.rejects(ai.request('ask', {}), failure('ai-failed'));
  }
});

test('通信切れと時間切れは offline で、やり直さない', async () => {
  for (const wait of [true, false]) {
    let calls = 0;
    const fetch = async (_, { signal }) => {
      calls++;
      if (!wait) throw new TypeError();
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    };
    const config = { ai: { ...CONFIG.ai, timeoutMs: 5 } };
    await assert.rejects(createAiClient({ url, auth, fetch, config }).request('student', {}), failure('offline'));
    assert.equal(calls, 1);
  }
});

test('本文の途中で時間切れなら offline。成功・失敗ともタイマーを解除する', async t => {
  const timers = new Set();
  t.mock.method(globalThis, 'setTimeout', fn => { timers.add(fn); return fn; });
  t.mock.method(globalThis, 'clearTimeout', fn => timers.delete(fn));
  for (const timeout of [false, true]) {
    const fetch = async (_, { signal }) => ({
      async json() {
        assert.equal(timers.size, 1);
        if (timeout) {
          const [abort] = timers;
          abort();
          signal.throwIfAborted();
        }
        return { ok: true, result: {} };
      }
    });
    const pending = createAiClient({ url, auth, fetch }).request('class', {});
    if (timeout) await assert.rejects(pending, failure('offline'));
    else await pending;
    assert.equal(timers.size, 0);
  }
});
