import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../js/config.js';
import { AuthError, createAuth } from '../js/auth.js';

function setup(saved, status = 200, settings = CONFIG.auth) {
  let time = 0;
  const calls = [], writes = [];
  const storage = {
    getItem(key) { assert.equal(key, CONFIG.auth.key); return saved; },
    setItem() { writes.push('set'); },
    removeItem() { writes.push('remove'); }
  };
  const fetch = async (url, options) => {
    calls.push({ url, ...options });
    return new Response(JSON.stringify({ user_id: 'u', id_token: 'token', expires_in: '3600' }), { status });
  };
  const auth = createAuth({ storage, fetch, config: { ...CONFIG, auth: settings }, apiKey: 'key', now: () => time });
  return { auth, calls, writes, setTime(t) { time = t; } };
}

const saved = JSON.stringify({ uid: 'u', refreshToken: 'a+b&c' });

test('保存が無い・壊れていると signed-out', async () => {
  for (const value of [null, '{', '{}', '{"uid":"u","refreshToken":5}']) {
    const { auth, calls, writes } = setup(value);
    assert.equal(auth.signedIn(), false);
    assert.equal(auth.uid(), null);
    await assert.rejects(auth.token(), e => e instanceof AuthError && e.kind === 'signed-out');
    assert.deepEqual([calls, writes], [[], []]);
  }
});

test('取り直しを拒まれたら expired。保存は消さない', async () => {
  for (const status of [400, 401, 403]) {
    const { auth, writes } = setup(saved, status);
    await assert.rejects(auth.token(), { kind: 'expired' });
    assert.deepEqual(writes, []);
  }
});

test('期限の 60 秒前に取り直す。保存は変えない', async () => {
  const { auth, calls, writes, setTime } = setup(saved);
  assert.equal(auth.uid(), 'u');
  assert.equal(auth.signedIn(), true);
  assert.equal(await auth.token(), 'token');
  setTime(3539999);
  assert.equal(await auth.token(), 'token');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, CONFIG.auth.tokenUrl + '?key=key');
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].body, 'grant_type=refresh_token&refresh_token=a%2Bb%26c');
  setTime(3540000);
  await Promise.all([auth.token(), auth.token()]);
  assert.equal(calls.length, 2);
  assert.deepEqual(writes, []);
});

test('通信例外に含まれる更新用の通行証を外に出さない', async () => {
  const auth = createAuth({
    storage: { getItem: () => saved }, now: () => 0,
    fetch: async (url, options) => { throw new Error(options.body); }
  });
  await assert.rejects(auth.token(), e => e instanceof AuthError && e.message === 'offline');
});

test('更新の余裕は設定に従う', async () => {
  const { auth, calls, setTime } = setup(saved, 200, { ...CONFIG.auth, refreshBeforeMs: 0 });
  await auth.token();
  setTime(3540000);
  await auth.token();
  assert.equal(calls.length, 1);
});
