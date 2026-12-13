import test from 'node:test';
import assert from 'node:assert/strict';
import { createNet, NetError } from '../js/net.js';

const net = (fetch, timeoutMs = 500) => createNet({
  fetch, auth: { token: async () => 'a+b' }, databaseURL: 'https://db/', timeoutMs
});

test('各部分と通行証を符号化し、浅い読み取り・保存・削除を行う', async () => {
  const calls = [];
  const db = net(async (url, options) => {
    calls.push([url, options.method, options.body]);
    return new Response('true');
  });
  assert.equal(await db.get('a b/光?', { shallow: true }), true);
  await db.put('a', { x: true });
  await db.remove('a');
  assert.deepEqual(calls, [
    ['https://db/a%20b/%E5%85%89%3F.json?auth=a%2Bb&shallow=true', 'GET', undefined],
    ['https://db/a.json?auth=a%2Bb', 'PUT', '{"x":true}'],
    ['https://db/a.json?auth=a%2Bb', 'DELETE', undefined]
  ]);
});

test('拒否・サーバーの異常・通信切れ・時間切れを区別する', async () => {
  for (const status of [401, 403, 500]) {
    await assert.rejects(net(async () => new Response(null, { status })).get('a'),
      e => e instanceof NetError && e.kind === (status === 500 ? 'server' : 'denied'));
  }
  await assert.rejects(net(async () => { throw new Error(); }).get('a'), { kind: 'offline' });
  await assert.rejects(net((url, { signal }) => new Promise((resolve, reject) =>
    signal.addEventListener('abort', reject)), 1).get('a'), { kind: 'offline' });
});

test('通行証入りの URL を含む通信例外を外に出さない', async () => {
  const db = net(async url => { throw new Error(url); });
  await assert.rejects(db.get('a'), e => e instanceof NetError && e.message === 'offline');
});
