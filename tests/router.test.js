import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute, routeHash } from '../js/router.js';

test('画面の住所を往復する。ID の中の / も区切りと分ける', () => {
  for (const [name, params, hash] of [
    ['home', {}, '#/'], ['ai', {}, '#/ai'], ['map', {}, '#/map'], ['growth', {}, '#/growth'],
    ['students', {}, '#/students'],
    ['map', { unitId: 'a' }, '#/map/a'], ['map', { unitId: '光/a' }, '#/map/%E5%85%89%2Fa'],
    ['map', { unitId: '光', conceptId: 'a/b' }, '#/map/%E5%85%89/a%2Fb'],
    ['student', { sid: 'a/b' }, '#/student/a%2Fb'],
    ['concept', { unitId: '光', conceptId: 'a#b' }, '#/concept/%E5%85%89/a%23b']
  ]) {
    assert.equal(routeHash(name, params), hash);
    assert.deepEqual(parseRoute(hash), { name, params });
  }
});

test('不明な住所・区切りの過不足・復号できない文字はホーム', () => {
  for (const hash of ['', '#/other', '#/student/', '#/concept/u', '#/map/a/', '#/concept/a/%FF']) {
    assert.deepEqual(parseRoute(hash), { name: 'home', params: {} });
  }
});
