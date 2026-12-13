import { readFile } from 'node:fs/promises';
import { cleanResult, buildClassData, buildStudentData, buildAskData } from '../js/ai-logic.js';
import { buildDemoFileText } from '../tools/dummy/make-demo.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../js/analysis.js';
import { CONFIG, STAGES } from '../js/config.js';
import { PROBLEMS } from '../js/problem-data.js';
import { createDemoSource } from '../js/demo/demo-source.js';
import { DEMO } from '../js/demo/demo-data.js';

const now = () => Date.parse('2026-12-11T12:00:00+09:00');

test('練習用の 2 クラスを分析でき、すべての例がある', async () => {
  const source = createDemoSource({ now });
  assert.equal(DEMO.baseDate, '2026-12-11');
  assert.equal(source.demo, true);
  const index = await source.loadIndex();
  assert.equal(index.mapWritable, true);
  const cases = [];
  for (const [classId, { name, year }] of Object.entries(index.classes)) {
    const classData = await source.loadClass(classId);
    assert.deepEqual(classData.uidErrors, {});
    const unitId = index.classUnit[classId];
    const a = analyze({ classData, index, unitId, now: now() });
    cases.push(a);
    assert.equal(year, 2026);
    assert.deepEqual([name, a.students.length], unitId === 'light' ? ['1年1組', 16] : ['2年1組', 14]);
    assert.deepEqual(new Set(Object.values(a.cells).flatMap(row => Object.values(row).map(r => r.stage))),
      new Set(STAGES.map(s => s.id)));
    const evaluations = Object.values(a.selfEval);
    for (const gap of ['over', 'under']) assert.ok(evaluations.some(e => e.gap === gap));
    assert.ok(evaluations.some(e => e.lessons.some(l => l.learned && l.question)));
    assert.ok(a.support.length >= 2);
    assert.ok(a.unmeasuredMany.length >= 1);
    for (const s of a.students) {
      assert.match(s.sid, /^s99-\d{3}$/);
      if (s.usesRika) assert.equal(classData.uids[s.sid], 'demo-uid-' + s.sid.slice(-3));
    }
    for (const log of Object.values(classData.logs)) {
      for (const e of log.entries) assert.ok(Object.hasOwn(PROBLEMS, e.problemId));
    }
  }
  assert.deepEqual(cases.map(a => a.unitId).sort(), ['electricity', 'light']);
  assert.equal(cases.flatMap(a => a.students).filter(s => !s.usesRika).length, 1);
  assert.equal(cases.flatMap(a => a.badLogs).reduce((n, b) => n + b.count, 0), 1);
  assert.equal(cases.flatMap(a => a.unknownConcepts).length, 1);
  assert.equal(cases.flatMap(a => a.unmappedLessonUnits).length, 1);
});

test('授業・振り返り・履歴を同じ日数ずらし、マップの変更はその場だけ', async () => {
  const day = 86400000;
  const source = createDemoSource({ now: () => now() + day });
  const original = createDemoSource({ now });
  const index = await source.loadIndex();
  const id = Object.keys(index.classes)[0];
  const before = await original.loadClass(id);
  const after = await source.loadClass(id);
  const first = table => Object.values(table)[0];
  assert.equal(Date.parse(first(after.lessons).date) - Date.parse(first(before.lessons).date), day);
  assert.equal(first(first(after.records)).updatedAt - first(first(before.records)).updatedAt, day);
  assert.equal(Date.parse(first(after.logs).entries[0].at) - Date.parse(first(before.logs).entries[0].at), day);
  const key = await source.saveLink({ id: 'c-demo', from: 'a', to: 'b', kind: 'related' });
  await source.removeLink('builtin', true);
  await source.setUnitOf('u', 'light');
  const map = (await source.loadIndex()).cloudMap;
  assert.equal(map.links[key].by, 'teacher');
  assert.equal(map.removed.builtin, true);
  assert.equal(map.unitOf.u, 'light');
  await source.removeLink(key, false);
  await source.setUnitOf('u', null);
  assert.deepEqual((await source.loadIndex()).cloudMap.links, {});
  assert.deepEqual((await original.loadIndex()).cloudMap, index.cloudMap);
});

test('練習データは何度作っても収録版と同じで 400000 バイト以下', async () => {
  const file = await readFile(new URL('../js/demo/demo-data.js', import.meta.url), 'utf8');
  const text = buildDemoFileText();
  assert.ok(Buffer.byteLength(text) <= 400000);
  assert.ok(text === file);
  assert.ok(buildDemoFileText() === file);
});

test('各組に確認・復習と不正解後の類題があり、正答率に差が出る', async () => {
  const source = createDemoSource({ now });
  const index = await source.loadIndex();
  for (const [id, unitId] of Object.entries(index.classUnit)) {
    const classData = await source.loadClass(id);
    const phases = new Set();
    const extra = new Set();
    for (const { entries } of Object.values(classData.logs)) {
      const counts = new Map();
      for (const [i, e] of entries.entries()) {
        phases.add(e.phase);
        if (e.phase !== 'retry') {
          const n = (counts.get(e.conceptId) ?? 0) + 1;
          counts.set(e.conceptId, n);
          if (n > 4) extra.add(e.phase);
          continue;
        }
        const prev = entries[i - 1];
        assert.equal(prev.correct, false);
        assert.equal(prev.conceptId, e.conceptId);
        assert.equal(PROBLEMS[e.problemId].c, unitId + '/' + e.conceptId);
        assert.notEqual(prev.problemId, e.problemId);
        assert.match(e.problemId, /-r\d+$/);
        assert.ok(e.at > prev.at);
      }
    }
    assert.deepEqual(phases, new Set(['main', 'check', 'review', 'retry']));
    assert.deepEqual(extra, new Set(['check', 'review']));
    const { overview } = analyze({ classData, index, unitId, now: now() });
    assert.notEqual(overview.rate, overview.firstTryRate);
  }
});

test('練習の AI は送信せず、3 種類とも渡した根拠だけを使う', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw new Error(); });
  const source = createDemoSource({ now, demoDelayMs: 0 });
  assert.equal(source.ai.configured, true);
  const index = await source.loadIndex();
  const [id, unitId] = Object.entries(index.classUnit)[0];
  const classData = await source.loadClass(id);
  const analysis = analyze({ classData, index, unitId, now: now() });
  const classRequest = buildClassData({ analysis, index, classData });
  const student = buildStudentData({ analysis, index, classData, sid: analysis.students[0].sid });
  const ask = buildAskData({ classRequest, question: '復習は？' });
  for (const [kind, { data }] of Object.entries({ class: classRequest, student, ask })) {
    const { result, model } = await source.ai.request(kind, data);
    assert.ok(model && result);
    assert.deepEqual(cleanResult(kind, result, data), result);
    assert.ok((result.findings ?? result.answer)[0].evidence.length);
    if (kind === 'class') {
      assert.deepEqual(result.findings.map(f => f.kind), ['fact', 'fact', 'guess']);
      assert.equal(result.reviewQuestions[0].conceptKey, data.problems[0].concept);
    }
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('練習の案・判断・質問は作り直した source に残らない', async () => {
  const source = createDemoSource({ now });
  const args = ['student', 'a', 'u'];
  const draft = { createdAt: now(), model: '見本', result: { tasks: [] } };
  const value = { state: 'adopted', note: '次回' };
  const entry = { id: 'q-1', at: now(), question: '問', answer: { answer: [] } };
  await source.saveAi(...args, draft);
  await source.saveReview(...args, 'tasks-0', value);
  await source.saveChat('c', 'u', entry);
  assert.deepEqual(await source.loadAi(...args), { ...draft, review: { 'tasks-0': value } });
  assert.deepEqual(await source.loadChat('c', 'u'), [entry]);
  await source.saveAi(...args, draft);
  assert.deepEqual((await source.loadAi(...args)).review, {});
  const next = createDemoSource({ now });
  assert.equal(await next.loadAi(...args), null);
  assert.deepEqual(await next.loadChat('c', 'u'), []);
});

test('練習の見本は設定の時間だけ待つ。テストでは待たずに返せる', async t => {
  let finish, delay;
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => { finish = fn; delay = ms; });
  const pending = createDemoSource({ now }).ai.request('class', {});
  assert.equal(delay, 300);
  assert.equal(delay, CONFIG.ai.demoDelayMs);
  finish();
  await pending;
  await createDemoSource({ now, demoDelayMs: 0 }).ai.request('class', {});
});

test('まちがいなしの生徒や項目が少ない単元でも異なる問いを必要な数だけ作る', async () => {
  const source = createDemoSource({ now, demoDelayMs: 0 });
  const index = await source.loadIndex();
  const classData = await source.loadClass('class1');
  const analysis = analyze({ classData, index, unitId: 'light', now: now() });
  const student = analysis.students.map(({ sid }) => buildStudentData({ analysis, classData, sid }))
    .find(r => r?.data.wrongProblems.length === 0);
  assert.ok(student);
  const concept = student.data.concepts[0];
  const problem = { concept: concept.key, text: '例' };
  for (const [kind, data] of [['student', student.data], ['class', { concepts: [concept], problems: [] }],
    ['class', { concepts: [concept], problems: Array(8).fill(problem) }], ['class', { concepts: [] }]]) {
    const { result } = await source.ai.request(kind, data);
    const key = kind === 'student' ? 'tasks' : 'reviewQuestions';
    const rows = result[key];
    assert.ok(rows.length >= CONFIG.ai[key + 'Min'] && rows.length <= CONFIG.ai.out[key]);
    assert.equal(new Set(rows.map(r => r.question)).size, rows.length);
    if (data.concepts.length) assert.ok(rows.every(r => data.concepts.some(c => c.key === r.conceptKey)));
  }
});

test('練習の特殊な鍵は別の保存先と混ざらず、不正な作成日時は読まない', async () => {
  const source = createDemoSource({ now });
  const args = ['class', 'constructor', '__proto__'];
  for (const createdAt of [0, 8.64e15, -1, 0.1, 8.64e15 + 1]) {
    await source.saveAi(...args, { createdAt, model: '見本', result: {} });
    assert.equal(await source.loadAi('class', '__proto__', 'constructor'), null);
    assert.equal((await source.loadAi(...args))?.createdAt ?? null, [0, 8.64e15].includes(createdAt) ? createdAt : null);
  }
});
