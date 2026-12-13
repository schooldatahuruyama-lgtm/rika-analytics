import test from 'node:test';
import assert from 'node:assert/strict';
import { problemDifficulty, scoreConcept, scoreUnit, stageCounts } from '../js/score-logic.js';
import { CONFIG } from '../js/config.js';

const DAY = 86400000;
const NOW = Date.parse('2026-12-13T00:00:00Z');
let seq = 0;
// 出題を作る（daysAgo 日前）
const opp = (daysAgo, correct, o = {}) => {
  const retry = !!o.retry;
  return {
    at: NOW - daysAgo * DAY, conceptKey: 'light/reflect-law',
    problemId: o.problemId ?? `p${seq++}`, phase: retry ? 'retry' : 'main', retry,
    value: correct ? (retry ? 0.5 : 1) : 0
  };
};
const hardDiff = (...ids) => Object.fromEntries(ids.map(id => [id, { n: 5, rate: 0.2, hard: true }]));

test('problemDifficulty: 継承プロパティと同じ問題 ID も数える', () => {
  const ids = ['constructor', '__proto__', 'toString'];
  const by = {};
  for (let i = 0; i < 5; i++) by['s' + i] = ids.map(problemId => opp(0, i === 0, { problemId }));
  const d = problemDifficulty(by, CONFIG);
  for (const id of ids) {
    assert.ok(Object.hasOwn(d, id));
    assert.deepEqual(d[id], { n: 5, rate: 0.2, hard: true });
  }
});

test('problemDifficulty: 4 人では hard にならない', () => {
  const by = {};
  for (let i = 0; i < 4; i++) by['s' + i] = [opp(0, i === 0, { problemId: 'q' })];
  const d = problemDifficulty(by, CONFIG);
  assert.equal(d.q.n, 4);
  assert.equal(d.q.rate, 0.25);
  assert.equal(d.q.hard, false);
});

test('problemDifficulty: 5 人中 2 人で hard、3 人で hard ではない', () => {
  const mk = k => {
    const by = {};
    for (let i = 0; i < 5; i++) by['s' + i] = [opp(0, i < k, { problemId: 'q' })];
    return problemDifficulty(by, CONFIG).q;
  };
  assert.equal(mk(2).hard, true);
  assert.equal(mk(2).rate, 0.4);
  assert.equal(mk(3).hard, false);
});

test('problemDifficulty: 6 人中 3 人正解なら hard ではない', () => {
  const by = {};
  for (let i = 0; i < 6; i++) by['s' + i] = [opp(0, i < 3, { problemId: 'q' })];
  assert.deepEqual(problemDifficulty(by, CONFIG).q, { n: 6, rate: 0.5, hard: false });
});

test('problemDifficulty: now までを数え、省略時はすべて数える', () => {
  const by = { a: [opp(0, true, { problemId: 'q' })], b: [opp(-1, false, { problemId: 'q' })] };
  assert.deepEqual(problemDifficulty(by, CONFIG, NOW).q, { n: 1, rate: 1, hard: false });
  assert.deepEqual(problemDifficulty(by, CONFIG).q, { n: 2, rate: 0.5, hard: false });
});

test('problemDifficulty: retry は数えず、同じ生徒は最初の解答で 1 人', () => {
  const by = {};
  for (let i = 0; i < 5; i++) by['s' + i] = [opp(0, false, { problemId: 'q' })];
  // s0 は後から正解しても最初は不正解のまま
  by.s0.push(opp(-1, true, { problemId: 'q' }));
  by.s1.push(opp(-2, true, { problemId: 'q', retry: true }));
  by.s5 = [opp(0, true, { problemId: 'q', retry: true })];
  const q = problemDifficulty(by, CONFIG).q;
  assert.equal(q.n, 5);
  assert.equal(q.rate, 0);
  // retry だけの問題は出てこない
  assert.equal(problemDifficulty({ a: [opp(0, true, { problemId: 'r', retry: true })] }, CONFIG).r, undefined);
});

test('scoreConcept: 2 回では未測定、根拠は出す', () => {
  const r = scoreConcept([opp(0, true), opp(0, true)], {}, NOW, CONFIG);
  assert.equal(r.score, null);
  assert.equal(r.stage, 'unmeasured');
  assert.equal(r.evidence.count, 2);
  assert.equal(r.evidence.firstTryCount, 2);
});

test('scoreConcept: 出題 0 件', () => {
  const r = scoreConcept([], {}, NOW, CONFIG);
  assert.equal(r.score, null);
  assert.equal(r.stage, 'unmeasured');
  assert.equal(r.evidence.lastAt, null);
  assert.equal(r.evidence.count, 0);
});

test('scoreConcept: 3 問正解は 100・理解（定着ではない）', () => {
  const r = scoreConcept([opp(0, true), opp(0, true), opp(0, true)], {}, NOW, CONFIG);
  assert.equal(r.score, 100);
  assert.equal(r.stage, 'understood');
  assert.equal(r.evidence.retained, false);
  assert.equal(r.evidence.lastAt, NOW);
});

test('scoreConcept: 3 問不正解は 0・未理解', () => {
  const r = scoreConcept([opp(0, false), opp(0, false), opp(0, false)], {}, NOW, CONFIG);
  assert.equal(r.score, 0);
  assert.equal(r.stage, 'none');
});

test('scoreConcept: 正解・不正解・retry 正解は 50・部分理解', () => {
  const r = scoreConcept([opp(0, true), opp(0, false), opp(0, true, { retry: true })], {}, NOW, CONFIG);
  assert.equal(r.score, 50);
  assert.equal(r.stage, 'partial');
  assert.equal(r.evidence.firstTryCount, 2);
  assert.equal(r.evidence.firstTryCorrect, 1);
  assert.equal(r.evidence.retryCount, 1);
  assert.equal(r.evidence.retryCorrect, 1);
});

test('scoreConcept: 境目 40 は部分理解、39 は未理解', () => {
  const cfg = { ...CONFIG, score: { ...CONFIG.score, minOpps: 1 } };
  const at = (v) => ({ ...opp(0, false), value: v });
  assert.equal(scoreConcept([at(0.4)], {}, NOW, cfg).stage, 'partial');
  assert.equal(scoreConcept([at(0.39)], {}, NOW, cfg).stage, 'none');
  assert.equal(scoreConcept([at(0.7)], {}, NOW, cfg).stage, 'understood');
});

test('scoreConcept: 重みを付けて 69 点は部分理解、70 点は理解', () => {
  // 今日の正解 2 問と過去の不正解 1 問。不正解の重みは 4 日前で約 0.912、7 日前で約 0.851
  const result = days => scoreConcept([opp(days, false), opp(0, true), opp(0, true)], {}, NOW, CONFIG);
  const a = result(4), b = result(7);
  assert.equal(a.score, 69);
  assert.equal(a.stage, 'partial');
  assert.equal(b.score, 70);
  assert.equal(b.stage, 'understood');
});

test('scoreConcept: ちょうど 7 日後なら定着、1 ミリ秒足りないと未定着', () => {
  const first = opp(CONFIG.score.retainAfterDays, true);
  const retained = at => scoreConcept([first, opp(1, false), { ...opp(0, true), at }], {}, NOW, CONFIG).evidence.retained;
  assert.equal(retained(NOW), true);
  assert.equal(retained(NOW - 1), false);
});

test('scoreConcept: 8 日前の正解のあと今日も正解で定着', () => {
  const r = scoreConcept([opp(8, true), opp(0, true), opp(0, true)], {}, NOW, CONFIG);
  assert.equal(r.evidence.retained, true);
  assert.equal(r.stage, 'retained');
});

test('scoreConcept: 6 日後では定着しない', () => {
  const r = scoreConcept([opp(6, true), opp(0, true), opp(0, true)], {}, NOW, CONFIG);
  assert.equal(r.evidence.retained, false);
  assert.equal(r.stage, 'understood');
});

test('scoreConcept: retry の正解だけでは定着しない', () => {
  const r = scoreConcept([opp(8, true), opp(0, true, { retry: true }), opp(0, true, { retry: true })], {}, NOW, CONFIG);
  assert.equal(r.evidence.retained, false);
});

test('scoreConcept: 難しい問題に 1 回目で 2 問正解で応用', () => {
  const d = hardDiff('h1', 'h2');
  const base = [opp(8, true), opp(0, true)];
  const r = scoreConcept([...base, opp(0, true, { problemId: 'h1' }), opp(0, true, { problemId: 'h2' })], d, NOW, CONFIG);
  assert.equal(r.stage, 'applied');
  assert.equal(r.evidence.hardCorrect, 2);
  assert.equal(r.evidence.hardCount, 2);
});

test('scoreConcept: 難しい問題の retry 正解だけでは応用にならない', () => {
  const d = hardDiff('h1', 'h2');
  const base = [opp(8, true), opp(0, true), opp(0, true), opp(0, true)];
  const r = scoreConcept([...base, opp(0, true, { problemId: 'h1', retry: true }), opp(0, true, { problemId: 'h2', retry: true })], d, NOW, CONFIG);
  assert.equal(r.stage, 'retained');
});

test('scoreConcept: 同じ難しい問題は 1 問と数える', () => {
  const d = hardDiff('h1');
  const base = [opp(8, true), opp(0, true)];
  const r = scoreConcept([...base, opp(0, true, { problemId: 'h1' }), opp(0, true, { problemId: 'h1' })], d, NOW, CONFIG);
  assert.equal(r.stage, 'retained');
  assert.equal(r.evidence.hardCorrect, 1);
});

test('scoreConcept: 定着でなければ応用にならない', () => {
  const d = hardDiff('h1', 'h2');
  const r = scoreConcept([opp(0, true), opp(0, true, { problemId: 'h1' }), opp(0, true, { problemId: 'h2' })], d, NOW, CONFIG);
  assert.equal(r.stage, 'understood');
});

test('scoreConcept: 難しい問題は重く数える', () => {
  const d = hardDiff('h1');
  // 難しい問題の不正解 1.5 と 通常の正解 2 → 2 / 3.5 = 57
  const r = scoreConcept([opp(0, false, { problemId: 'h1' }), opp(0, true), opp(0, true)], d, NOW, CONFIG);
  assert.equal(r.score, 57);
});

test('scoreConcept: 古い不正解は軽い（60 日前で重み 0.25）', () => {
  const r = scoreConcept([opp(60, false), opp(0, true), opp(0, true)], {}, NOW, CONFIG);
  assert.equal(r.score, Math.round(2 / 2.25 * 100));
  assert.ok(r.score >= 70);
});

test('scoreConcept: now より後の出題は数えない', () => {
  const r = scoreConcept([opp(0, true), opp(0, true), opp(-1, false), opp(-2, false)], {}, NOW, CONFIG);
  assert.equal(r.evidence.count, 2);
  assert.equal(r.stage, 'unmeasured');
});

test('scoreConcept: 順序が逆でも同じ結果', () => {
  const list = [opp(8, true), opp(3, false), opp(0, true), opp(0, true)];
  const a = scoreConcept(list, {}, NOW, CONFIG);
  const b = scoreConcept([...list].reverse(), {}, NOW, CONFIG);
  assert.deepEqual(a, b);
});

test('scoreUnit: 測定ずみの平均', () => {
  const r = scoreUnit([{ score: 100, stage: 'understood' }, { score: 51, stage: 'partial' }, { score: null, stage: 'unmeasured' }], CONFIG);
  assert.deepEqual(r, { score: 76, measured: 2, total: 3 });
});

test('scoreUnit: 測定ずみが半分未満は null、ちょうど半分は出す', () => {
  const m = { score: 80, stage: 'understood' };
  const u = { score: null, stage: 'unmeasured' };
  assert.deepEqual(scoreUnit([m, u, u, u], CONFIG), { score: null, measured: 1, total: 4 });
  assert.equal(scoreUnit([m, m, u, u], CONFIG).score, 80);
});

test('scoreUnit: 空', () => {
  assert.deepEqual(scoreUnit([], CONFIG), { score: null, measured: 0, total: 0 });
});

test('stageCounts: 段階ごとの数', () => {
  const r = stageCounts([{ stage: 'applied' }, { stage: 'none' }, { stage: 'none' }, { stage: 'unmeasured' }]);
  assert.deepEqual(r, { applied: 1, retained: 0, understood: 0, partial: 0, none: 2, unmeasured: 1 });
  assert.deepEqual(stageCounts([]), { applied: 0, retained: 0, understood: 0, partial: 0, none: 0, unmeasured: 0 });
});

test('重みの合計が 0 か有限でない場合は未測定', () => {
  for (const hardWeight of [0, Infinity]) {
    const config = { ...CONFIG, score: { ...CONFIG.score, hardWeight } };
    const result = scoreConcept(Array(CONFIG.score.minOpps).fill(opp(1, false, { problemId: 'p' })), hardDiff('p'), NOW, config);
    assert.equal(result.score, null);
    assert.equal(result.stage, 'unmeasured');
  }
});
