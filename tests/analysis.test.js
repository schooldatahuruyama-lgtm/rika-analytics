import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, conceptSummary, studentDetail } from '../js/analysis.js';
import { CONFIG } from '../js/config.js';

const NOW = Date.parse('2026-12-13T09:00:00+09:00');
const DAY = 86400000;
let eid = 0;
// 履歴の記録を作る（daysAgo 日前）
const ent = (conceptId, correct, daysAgo = 1, o = {}) => ({
  eid: 'e' + eid++, at: new Date(NOW - daysAgo * DAY).toISOString(),
  problemId: o.problemId ?? 'straight-1-p1', conceptId, correct, phase: o.phase ?? 'main'
});
// 1 項目に oks（true/false の並び）で解答を作る
const run = (conceptId, oks, daysAgo = 1) => oks.map((ok, i) => ent(conceptId, ok, daysAgo, { problemId: `${conceptId}-${i}` }));
const logs = (...lists) => ({ entries: lists.flat(Infinity), bad: 0 });

const base = () => ({
  classId: 'c1', loadedAt: NOW,
  members: { s1: 1, s2: 2, s3: 3, s4: 4, s5: 5, s6: 6 },
  uids: { s1: 'u1', s2: 'u2', s3: null, s4: 'u4', s5: 'u5', s6: 'u6' },
  lessons: {
    L1: { date: '2026-12-01', title: '反射', unitId: 'lu1' },
    L2: { date: '2026-12-08', title: '像', unitId: 'lu1' },
    L3: { date: '2026-12-09', title: '電気', unitId: 'lu9' }
  },
  records: {
    L1: { s4: { level: 4 }, s5: { level: 4 }, s9: { level: 1 } },
    L2: { s4: { level: 4 }, s5: { level: 4, memo: 'めも' } }
  },
  logs: {}, problems: []
});
const index = () => ({
  classes: { c1: { year: 2026, name: '1組' } },
  units: { lu1: { year: 2026, name: '光の世界', order: 1 }, lu9: { year: 2026, name: '電気のひみつ', order: 2 } },
  classUnit: { c1: 'lu1' }, cloudMap: { links: {}, removed: {}, unitOf: {} }, mapWritable: true
});
const run1 = (cd, unitId = 'light') => analyze({ classData: cd, index: index(), unitId, now: NOW, config: CONFIG });

function sample() {
  const cd = base();
  // s1: 未理解 2 つ + 理解 3 つ（測定ずみ 5 / 8）
  cd.logs.s1 = logs(run('reflect-law', [false, false, false]), run('mirror-image', [false, false, false]),
    ...['focus', 'lens-image', 'total-reflect'].map(c => run(c, [true, true, true])));
  // s4: 5 項目で 2/4 正解（点 50）
  cd.logs.s4 = logs(...['straight', 'reflect-law', 'mirror-image', 'refract-dir', 'refract-view'].map(c => run(c, [true, true, false, false])));
  cd.logs.s5 = logs(run('straight', [true, true, true]));
  cd.logs.s6 = { entries: run('straight', [true, true, true]), bad: 2 };
  cd.logs.s6.entries.push({ at: 'x' }); // toOpps でも 1 件読めない
  return cd;
}

test('空のクラス: 例外なし・rate は null', () => {
  const a = run1({ ...base(), members: {}, uids: {}, records: {}, logs: {} });
  assert.deepEqual(a.students, []);
  assert.equal(a.overview.rate, null);
  assert.equal(a.overview.firstTryRate, null);
  assert.deepEqual(a.weeks, []);
  assert.deepEqual(a.weak, []);
});

test('教材の無い単元・知らない単元', () => {
  const a = run1(sample(), 'no-such-unit');
  assert.equal(a.unit, null);
  assert.deepEqual(a.concepts, []);
  assert.deepEqual(a.support, []);
  assert.deepEqual(a.unmeasuredMany, []);
  assert.deepEqual(a.weeks, []);
  assert.deepEqual(a.weak, []);
  assert.deepEqual(a.distribution, {});
  assert.deepEqual(a.selfEval, {});
  assert.deepEqual(a.problems, {});
  for (const { sid } of a.students) {
    assert.deepEqual(a.cells[sid], {});
    assert.deepEqual(a.trace[sid], {});
    assert.deepEqual(a.unitScores[sid], { score: null, measured: 0, total: 0 });
  }
  assert.deepEqual(a.overview, { rate: null, firstTryRate: null, measured: 0, total: 6 });
  const b = run1(base(), 'light');
  assert.equal(b.unit.hasContent, true);
  assert.equal(b.concepts.length, 8);
  assert.equal(b.students.map(s => s.label).join(), '1番,2番,3番,4番,5番,6番');
});

test('あとから難しい問題になっても、要支援の理由は週ごとの点と同じ 18 点の低下', () => {
  const cd = base();
  delete cd.members.s3;
  const cs = ['straight', 'reflect-law', 'mirror-image', 'refract-dir', 'refract-view', 'focus', 'lens-image', 'total-reflect'];
  cd.logs.s1 = logs(cs.map(c => run(c, [false, false, true, true, true, true, true], 15)),
    cs.map(c => ent(c, false, 1, { problemId: c + '-new' })));
  for (const sid of ['s2', 's4', 's5', 's6']) cd.logs[sid] = logs(cs.map(c => run(c, [false, false])));
  const a = run1(cd);
  assert.equal(a.weeks.at(-3).scores.s1, 71);
  assert.equal(a.weeks.at(-1).scores.s1, 53);
  assert.deepEqual(a.support.find(s => s.sid === 's1')?.reasons, ['この 2 週間で点が 18 下がりました']);
});

test('未理解 2 項目の生徒は support に入り、理由の文が合う', () => {
  const a = run1(sample());
  const s1 = a.support.find(s => s.sid === 's1');
  assert.deepEqual(s1.reasons, ['未理解の項目が 2 つあります']);
  assert.equal(s1.label, '1番');
  assert.ok(!a.unmeasuredMany.some(s => s.sid === 's1'));
});

test('未理解 2 項目なら未測定が半分以上でも support に入り、unmeasuredMany には入らない', () => {
  const cd = base();
  cd.logs.s1 = logs(run('reflect-law', [false, false, false]), run('mirror-image', [false, false, false]));
  const a = run1(cd); // 8 項目中 6 が未測定
  assert.deepEqual(a.support.find(s => s.sid === 's1').reasons, ['未理解の項目が 2 つあります']);
  assert.ok(!a.unmeasuredMany.some(s => s.sid === 's1'));
});

test('未測定が多い生徒は unmeasuredMany（support には入らない）', () => {
  const a = run1(sample());
  const m = a.unmeasuredMany.map(s => s.sid);
  assert.deepEqual(m, ['s2', 's3', 's5', 's6']);
  assert.ok(!a.support.some(s => m.includes(s.sid)));
  assert.equal(a.unmeasuredMany[0].measured, 0);
  assert.equal(a.unmeasuredMany[2].measured, 1);
  assert.equal(a.unmeasuredMany[2].total, 8);
});

test('未理解 2 項目で未測定が少ない生徒は support', () => {
  const cd = sample();
  const cs = ['straight', 'reflect-law', 'mirror-image', 'refract-dir', 'refract-view'];
  cd.logs.s2 = logs(cs.map((c, i) => run(c, i < 2 ? [false, false, false] : [true, true, true])));
  const a = run1(cd);
  assert.deepEqual(a.support.find(s => s.sid === 's2').reasons, ['未理解の項目が 2 つあります']);
});

test('自己評価 100 と点 50 → over、自己評価だけなら null', () => {
  const a = run1(sample());
  assert.equal(a.unitScores.s4.score, 50);
  assert.equal(a.selfEval.s4.avg, 100);
  assert.equal(a.selfEval.s4.count, 2);
  assert.equal(a.selfEval.s4.gap, 'over');
  assert.equal(a.selfEval.s5.avg, 100);
  assert.equal(a.selfEval.s5.gap, null);
  assert.deepEqual(a.selfEval.s4.lessons.map(l => l.lessonId), ['L1', 'L2']); // 電気の授業は入らない
  assert.equal(a.selfEval.s5.lessons[1].memo, 'めも');
  assert.equal(a.selfEval.s9, undefined); // 名簿外
});

test('点が自己評価より 25 以上高いと under', () => {
  const cd = sample();
  cd.records.L1.s4.level = 1; cd.records.L2.s4.level = 1; // avg 0
  assert.equal(run1(cd).selfEval.s4.gap, 'under');
});

test('点の下がりと自己評価の続けて低い回', () => {
  const cd = base();
  const cs = ['straight', 'reflect-law', 'mirror-image', 'refract-dir', 'refract-view'];
  // 20 日前は全部正解、最近は全部まちがい
  cd.logs.s1 = logs(cs.map(c => [...run(c, [true, true, true, true], 20), ...run(c, [false, false, false, false], 1)]));
  cd.records = { L1: { s1: { level: 2 } }, L2: { s1: { level: 1 } } };
  const a = run1(cd);
  const r = a.support.find(s => s.sid === 's1').reasons;
  assert.ok(r.some(t => /^この 2 週間で点が \d+ 下がりました$/.test(t)), r.join());
  assert.ok(r.includes('自己評価が 2 回続けて低くなっています'));
  // 古い順 level 4, 1 なら新しい 2 回が低くない
  cd.records = { L1: { s1: { level: 1 } }, L2: { s1: { level: 4 } } };
  assert.ok(!run1(cd).support.find(s => s.sid === 's1').reasons.includes('自己評価が 2 回続けて低くなっています'));
});

test('uids が null の生徒は記録があっても使わない', () => {
  const cd = sample();
  const without = run1(cd);
  cd.logs.s3 = { entries: run('straight', [true, true, true, true, true], 1), bad: 4 };
  cd.logs.s3.entries.push({ at: 'x' });
  const a = run1(cd);
  assert.ok(Object.values(a.cells.s3).every(r => r.stage === 'unmeasured'));
  assert.deepEqual(a.all.s3, {});
  assert.equal(a.overview.measured, without.overview.measured);
  assert.equal(a.overview.rate, without.overview.rate);
  assert.deepEqual(a.problems, without.problems);
  assert.deepEqual(a.badLogs, without.badLogs);
  assert.deepEqual(studentDetail(a, cd, 's3'), { answers: [] });
});

test('uids が null → usesRika false・全項目未測定', () => {
  const a = run1(sample());
  assert.equal(a.students.find(s => s.sid === 's3').usesRika, false);
  assert.equal(a.students.find(s => s.sid === 's4').usesRika, true);
  assert.ok(Object.values(a.cells.s3).every(r => r.stage === 'unmeasured'));
  assert.equal(Object.keys(a.cells.s3).length, 8);
});

test('unknown/ の項目と bad の件数', () => {
  const cd = sample();
  cd.logs.s5.entries.push(...run('zzz-new', [true]));
  const a = run1(cd);
  assert.deepEqual(a.unknownConcepts, ['unknown/zzz-new']);
  assert.ok(a.all.s5['unknown/zzz-new']);
  assert.ok(!('unknown/zzz-new' in a.cells.s5));
  assert.deepEqual(a.badLogs, [{ sid: 's6', label: '6番', count: 3 }]);
});

test('前提が未測定の項目が trace に depth 1 で出る', () => {
  const a = run1(sample());
  // s1: mirror-image は none。前提の reflect-law も none、さらに straight は未測定
  const t = a.trace.s1['light/mirror-image'];
  assert.deepEqual(t.map(x => [x.key, x.depth, x.stage]), [['light/reflect-law', 1, 'none'], ['light/straight', 2, 'unmeasured']]);
  assert.equal(t[1].unitTitle, '光の世界');
  assert.ok(t[0].title);
  // s4: refract-dir は partial。前提 straight は測定ずみで理解以上でも partial でもない → 出ない
  assert.ok(Array.isArray(a.trace.s4['light/refract-dir']));
  assert.deepEqual(a.trace.s4['light/refract-dir'], [
    { key: 'light/straight', title: t[1].title, unitTitle: '光の世界', depth: 1, stage: 'partial' }
  ]);
});

test('weeks: 日曜 23:59:59 と月曜 0:00 は別の週', () => {
  const cd = base();
  const sun = new Date(2026, 10, 29, 23, 59, 59).getTime(); // 2026-11-29（日）
  const mon = new Date(2026, 10, 30, 0, 0, 0).getTime();
  const mk = (at, i, c = 'straight') => ({ eid: 'w' + i, at: new Date(at).toISOString(), problemId: 'p' + i, conceptId: c, correct: true, phase: 'main' });
  cd.logs.s1 = { entries: [mk(sun, 0), mk(sun, 1), mk(sun, 2), mk(mon, 3, 'reflect-law'), mk(mon, 4, 'reflect-law'), mk(mon, 5, 'reflect-law')], bad: 0 };
  const a = run1(cd);
  assert.equal(a.weeks.length, 3); // 11/29 の週・12/6 の週・12/13 の週
  const d = new Date(a.weeks[0].end);
  assert.equal(d.getDay(), 0);
  assert.deepEqual([d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()], [23, 59, 59, 999]);
  assert.equal(d.getDate(), 29);
  // 最初の週は日曜の 3 件（straight だけ測定ずみ）、月曜の reflect-law は次の週から
  assert.equal(a.weeks[0].counts.unmeasured, 8 * 6 - 1);
  assert.equal(a.weeks[1].counts.unmeasured, 8 * 6 - 2);
});

test('weeks: 12 以下・古い順、週の終わりは日曜', () => {
  const cd = sample();
  cd.logs.s4.entries.push(...run('straight', [true], 200)); // 200 日前（12 週より前）
  const a = run1(cd);
  assert.equal(a.weeks.length, 12);
  for (let i = 1; i < a.weeks.length; i++) assert.ok(a.weeks[i].end > a.weeks[i - 1].end);
  assert.equal(new Date(a.weeks[0].end).getDay(), 0);
  const none = Object.values(a.cells).flatMap(c => Object.values(c)).filter(r => r.stage === 'none').length;
  assert.ok(none > 0);
  assert.equal(a.weeks.at(-1).counts.none, none); // 最後の週はいまの結果と同じ
});

test('overview・distribution・weak・problems', () => {
  const a = run1(sample());
  assert.equal(a.overview.total, 6);
  assert.equal(a.overview.measured, 2); // s1, s4（s5・s6 は測定ずみ 1/8 で単元の点なし）
  assert.equal(typeof a.overview.rate, 'number');
  assert.equal(a.distribution['light/straight'].unmeasured, 3); // s1, s2, s3
  assert.equal(a.distribution['light/straight'].understood, 2); // s5, s6
  assert.equal(a.weak.length, 1); // 測定ずみ 3 人以上は straight(s4,s5,s6) だけ
  assert.equal(a.weak[0].key, 'light/straight');
  assert.equal(a.weak[0].understoodRate, 67);
  const ps = a.problems['light/straight'];
  assert.ok(ps.length > 0 && ps.every(p => p.n >= 1 && Number.isInteger(p.rate) && p.rate <= 100));
  for (let i = 1; i < ps.length; i++) assert.ok(ps[i].rate >= ps[i - 1].rate);
});

test('problems: 3 人中 2 人が 1 回目で正解すると 67%', () => {
  const cd = base();
  cd.logs.s1 = logs(ent('straight', true));
  cd.logs.s2 = logs(ent('straight', true));
  cd.logs.s4 = logs(ent('straight', false));
  const p = run1(cd).problems['light/straight'].find(p => p.problemId === 'straight-1-p1');
  assert.equal(p.n, 3);
  assert.equal(p.rate, 67);
});

test('problems: now より後の解答は人数にも正答率にも入らない', () => {
  const cd = base();
  cd.logs.s1 = logs(ent('straight', true, 0));
  cd.logs.s2 = logs(ent('straight', false, -1), ent('straight', true, -1, { problemId: 'future' }));
  const ps = run1(cd).problems['light/straight'];
  assert.deepEqual(ps.map(p => [p.problemId, p.n, p.rate]), [['straight-1-p1', 1, 100]]);
});

test('授業ログの単元が結べないとき unmappedLessonUnits', () => {
  const a = run1(sample());
  assert.deepEqual(a.unmappedLessonUnits, [{ unitId: 'lu9', name: '電気のひみつ' }]);
});

test('overview は now より後の出題を数えない', () => {
  const cd = base();
  cd.logs.s1 = logs(run('straight', [true, true, true]), run('straight', [false, false], -2));
  assert.equal(run1(cd).overview.rate, 100);
});

test('範囲外の自己評価は無いものとして扱う', () => {
  const cd = base();
  cd.records.L1.s4 = { level: 9 }; cd.records.L2.s4 = { level: 3 };
  const a = run1(cd);
  assert.equal(a.selfEval.s4.count, 1);
  assert.equal(a.selfEval.s4.avg, 67);
});

test('index が無くても動く', () => {
  const a = analyze({ classData: sample(), unitId: 'light', now: NOW });
  assert.equal(a.students.length, 6);
  assert.equal(a.unmappedLessonUnits.length, 2);
});

test('studentDetail: 名簿外の sid は空', () => {
  const cd = sample();
  cd.uids.zz = 'uz';
  cd.logs.zz = logs(run('straight', [true]));
  assert.deepEqual(studentDetail(run1(cd), cd, 'zz'), { answers: [] });
});

test('studentDetail: 名簿にない constructor は uid と履歴があっても空', () => {
  const cd = base();
  cd.uids.constructor = 'u';
  cd.logs.constructor = logs(ent('straight', true));
  assert.deepEqual(studentDetail(run1(cd), cd, 'constructor'), { answers: [] });
});

test('名簿にある __proto__ も生徒ごとの結果に含める', () => {
  const cd = base();
  cd.members = { ['__proto__']: 1 };
  cd.uids = { ['__proto__']: 'u' };
  cd.logs = { ['__proto__']: logs(ent('straight', true)) };
  const a = run1(cd);
  assert.equal(a.problems['light/straight'][0].n, 1);
  for (const table of [a.cells, a.all, a.unitScores, a.trace, a.selfEval, a.weeks[0].scores]) {
    assert.ok(Object.hasOwn(table, '__proto__'));
  }
});

test('継承した uid・履歴・授業ごとの記録は使わない', () => {
  const cd = base();
  cd.members.constructor = 7;
  cd.logs = Object.create({ s1: logs(ent('straight', true)) });
  cd.logs.constructor = logs(ent('straight', true));
  cd.records = Object.create({ L1: { s1: { level: 4 } } });
  cd.records.L2 = Object.create({ s1: { level: 4 } });
  const a = run1(cd);
  assert.equal(a.students.find(s => s.sid === 'constructor').usesRika, false);
  assert.deepEqual(studentDetail(a, cd, 'constructor'), { answers: [] });
  assert.deepEqual(studentDetail(a, cd, 's1'), { answers: [] });
  assert.deepEqual(a.all.s1, {});
  assert.deepEqual(a.selfEval.s1.lessons, []);
});

test('studentDetail: 新しい順・最大 300 件', () => {
  const cd = sample();
  cd.logs.s5.entries = Array.from({ length: 350 }, (_, i) => ent('straight', true, 1 + i / 1000, { problemId: 'straight-1-p1' }));
  const d = studentDetail(run1(cd), cd, 's5', undefined);
  assert.equal(d.answers.length, 300);
  assert.ok(d.answers[0].at >= d.answers[1].at);
  assert.equal(d.answers[0].conceptKey, 'light/straight');
  assert.equal(d.answers[0].conceptTitle.length > 0, true);
  assert.equal(d.answers[0].correct, true);
  assert.ok(d.answers[0].text.length > 0);
});

test('速さ: 40 人 × 全項目 × 12 週', () => {
  const cd = base();
  cd.members = {}; cd.uids = {}; cd.records = {};
  const ids = ['straight', 'reflect-law', 'mirror-image', 'refract-dir', 'refract-view', 'total-reflect', 'focus', 'lens-image'];
  for (let i = 0; i < 40; i++) {
    cd.members['p' + i] = i + 1; cd.uids['p' + i] = 'u' + i;
    cd.logs['p' + i] = logs(ids.map(c => Array.from({ length: 12 }, (_, w) => run(c, [true, i % 2 === 0, true], 1 + w * 7)).flat()));
  }
  const t = performance.now();
  const a = run1(cd);
  assert.equal(a.weeks.length, 12);
  assert.ok(performance.now() - t < 1000);
});

test('各週の点は、その週末の難易度で分析した単元の点と同じ', () => {
  const classData = base();
  classData.logs.s1 = logs(['straight', 'reflect-law', 'mirror-image', 'focus']
    .map(id => run(id, [true, false, false], 10)));
  for (const sid of ['s2', 's4', 's5', 's6']) classData.logs[sid] = logs(run('straight', [false]));
  const a = run1(classData);
  for (const { end, scores } of a.weeks) {
    const then = analyze({ classData, unitId: 'light', now: Math.min(end, NOW) });
    for (const { sid } of a.students) assert.equal(scores[sid], then.unitScores[sid].score);
  }
});

test('別単元の分布・問題と段階別の生徒を取り出す', () => {
  const cd = sample();
  const key = 'light/reflect-law';
  const expected = run1(cd);
  const result = conceptSummary(run1(cd, 'force'), key);
  assert.deepEqual(result.distribution, expected.distribution[key]);
  assert.deepEqual(result.problems, expected.problems[key]);
  assert.deepEqual(result.byStage.none, [{ sid: 's1', label: '1番' }]);
  assert.deepEqual(result.byStage.unmeasured.map(s => s.sid), ['s2', 's3', 's5', 's6']);
});
