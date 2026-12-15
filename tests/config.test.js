import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG, STAGES, stageInfo } from '../js/config.js';
import { FIREBASE } from '../js/firebase-config.js';

test('STAGES は 6 段階でこの順', () => {
  assert.deepEqual(STAGES.map(s => s.id), ['applied', 'retained', 'understood', 'partial', 'none', 'unmeasured']);
});

test('stageInfo は段階の情報を返す', () => {
  assert.equal(stageInfo('unmeasured').mark, '・');
  assert.equal(stageInfo('applied').label, '応用');
  assert.equal(stageInfo('nothing'), undefined);
});

test('CONFIG の主な値', () => {
  assert.equal(CONFIG.score.halfLifeDays, 30);
  assert.equal(CONFIG.score.partialFrom, 40);
  assert.equal(CONFIG.score.understoodFrom, 70);
  assert.deepEqual(CONFIG.excludedPhases, ['warmup', 'live']);
  assert.equal(CONFIG.log.minYear, 2020);
  assert.equal(CONFIG.refreshMs, 60000);
  assert.equal(CONFIG.auth.key, 'jugyolog:auth');
  assert.equal(CONFIG.auth.refreshBeforeMs, 60000);
  assert.equal(CONFIG.cache.version, 1);
  assert.equal(CONFIG.trace.maxDepth, 3);
});

test('CONFIG の分析まわりの値', () => {
  assert.equal(CONFIG.insight.weakMinMeasured, 3);
  assert.equal(CONFIG.insight.lowSelfEvalLevel, 2);
  assert.deepEqual(CONFIG.selfEval, { min: 1, max: 4 });
  assert.deepEqual(CONFIG.weeks, { max: 12 });
  assert.deepEqual(CONFIG.detail, { maxAnswers: 300 });
  assert.deepEqual(CONFIG.view, { backMax: 20, answerFirst: 5, answerPageSize: 30, supportTop: 5, weakTop: 3, foldLength: 120, reflectionFirst: 5,
    map: { inset: 0.07, overviewWeights: [2, 7] } });
});

test('FIREBASE は授業ログと同じ公開値', () => {
  assert.equal(FIREBASE.databaseURL, 'https://jyugyolog-default-rtdb.firebaseio.com');
  assert.ok(FIREBASE.apiKey.startsWith('AIza'));
});
