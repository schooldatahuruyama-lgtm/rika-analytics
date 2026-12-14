import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../js/analysis.js';
import { createDemoSource } from '../js/demo/demo-source.js';
import { backLabel, evidenceLines, formatDate, gapLabel, groupTrace, rikaStatus, studentTimeline } from '../js/view-logic.js';

const lastAt = new Date(2026, 1, 3, 23, 59).getTime();

test('端末の日付を年月日でそろえる', () => {
  assert.equal(formatDate(lastAt), '2026/02/03');
});

test('判定の根拠を 1 回目とやり直しに分けて出す', () => {
  const evidence = { count: 6, firstTryCount: 4, firstTryCorrect: 3, retryCount: 2,
    retryCorrect: 1, lastAt, retained: true, hardCount: 3, hardCorrect: 2 };
  assert.deepEqual(evidenceLines({ stage: 'retained', evidence }), [
    '出題 6 回（1 回目 4 回中 3 回正解、やり直し 2 回中 1 回正解）',
    '最後に答えた日 2026/02/03',
    '定着の確認: あり',
    '難しい問題: 3 問中 2 問正解'
  ]);
});

test('未測定なら必要な出題の残りを先に出す', () => {
  const evidence = { count: 1, firstTryCount: 1, firstTryCorrect: 0, retryCount: 0,
    retryCorrect: 0, lastAt, retained: false, hardCount: 0, hardCorrect: 0 };
  const lines = evidenceLines({ stage: 'unmeasured', evidence });
  assert.equal(lines[0], 'データが足りません（あと 2 回の出題が必要です）');
  assert.ok(lines.includes('定着の確認: まだ'));
});

test('同じ前提をまとめ、関係する項目の数、近さ、マップの順に並べる', () => {
  const item = { key: 'light/straight', title: '光の直進', unitTitle: '光の世界', depth: 2, stage: 'unmeasured' };
  const trace = {
    a: [item, { key: 'light/mirror-image', depth: 1 }, { key: 'light/reflect-law', depth: 1 }],
    b: [{ ...item, depth: 1 }]
  };
  const rows = groupTrace(trace, [{ key: 'a', title: '反射' }, { key: 'b', title: '屈折' }]);
  assert.deepEqual(rows.map(r => r.key), ['light/straight', 'light/reflect-law', 'light/mirror-image']);
  assert.deepEqual(rows[0], { ...item, depth: 1, targets: ['反射', '屈折'] });
});

test('自己評価との差の向き', () => {
  assert.equal(gapLabel('over'), '自己評価のほうが高い（自己評価 > 解答からの点）');
  assert.equal(gapLabel('under'), '自己評価のほうが低い（自己評価 < 解答からの点）');
  assert.equal(gapLabel(null), '');
});

test('生徒の読みこみ失敗と未使用を区別する', () => {
  const data = { uidErrors: { s: 'server' } };
  assert.equal(rikaStatus(data, { sid: 's', usesRika: false }), 'unread');
  assert.equal(rikaStatus(data, { sid: 's', usesRika: true }), 'unread');
  assert.equal(rikaStatus(data, { sid: 'constructor', usesRika: false }), 'unused');
  assert.equal(rikaStatus({}, { sid: 'a', usesRika: true }), 'ok');
});

test('生徒の週とクラスの週がそろい、未測定の週も残る', async () => {
  const now = Date.parse('2026-12-11T12:00:00+09:00');
  const source = createDemoSource({ now: () => now });
  const index = await source.loadIndex();
  const classData = await source.loadClass('class1');
  const unitId = 'light';
  const a = analyze({ classData, index, unitId, now });
  const timeline = sid => studentTimeline(a, sid);
  const points = timeline('s99-001');
  assert.deepEqual(points.map(p => p.end), a.weeks.map(w => w.end));
  assert.equal(points.at(-1).score, a.unitScores['s99-001'].score);
  assert.ok(points.some(p => p.score !== null));
  assert.deepEqual(timeline('s99-007'), a.weeks.map(({ end }) => ({ end, score: null })));
});

test('もどる先の画面名は生徒の呼び名とマップの項目名を使う', () => {
  const students = [{ sid: 'a', label: '7番' }];
  for (const [hash, label] of [['#/', 'ホーム'], ['#/student/a', '7番の学習状況'], ['#/student/b', '前の画面'],
    ['#/concept/light/straight', '光の直進'], ['#/growth', '成長と定着'], ['#/map', '学習内容マップ'], ['#/ai', 'AI の案']]) {
    assert.equal(backLabel(hash, students), label);
  }
});
