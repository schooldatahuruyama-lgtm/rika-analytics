import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../js/config.js';
import { analyze } from '../js/analysis.js';
import { createDemoSource } from '../js/demo/demo-source.js';
import { evidenceLines, formatDate, gapLabel, rikaStatus, studentTimeline, traceSentence } from '../js/view-logic.js';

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

test('前提の候補は言い切らない', () => {
  assert.equal(traceSentence({ unitTitle: '光の世界', title: '光の直進' }, '反射'),
    '「反射」のつまずきは、光の世界の「光の直進」が関係している可能性があります。再確認してみてください。');
});

test('自己評価との差の向き', () => {
  assert.equal(gapLabel('over'), '自信が高い（自己評価 > 実際）');
  assert.equal(gapLabel('under'), '自信が低い（自己評価 < 実際）');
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
  const timeline = sid => studentTimeline(classData, index, sid, unitId, now, CONFIG);
  const points = timeline('s99-001');
  assert.deepEqual(points.map(p => p.end), a.weeks.map(w => w.end));
  assert.equal(points.at(-1).score, a.unitScores['s99-001'].score);
  assert.ok(points.some(p => p.score !== null));
  assert.deepEqual(timeline('s99-007'), a.weeks.map(({ end }) => ({ end, score: null })));
});
