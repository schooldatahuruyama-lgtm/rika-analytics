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
    assert.doesNotMatch(JSON.stringify(result), /理解以上の割合が/);
    if (result.findings) {
      const keys = data.reflections.map(r => r.key);
      assert.ok(result.findings.every(f => f.evidence.length && f.evidence.every(k => keys.includes(k))));
    } else if (kind === 'ask') assert.ok(result.answer[0].evidence.length);
    if (kind === 'class') {
      assert.equal(result.summary.length, 2);
      assert.equal(new Set(result.summary).size, 2);
      assert.deepEqual(result.lesson[0].steps.map(s => s.minutes), [2, 3, 3]);
      assert.deepEqual(result.lesson[0].evidence, ['c:light/refract-dir']);
      assert.ok(result.students.length);
      for (const row of result.students) assert.ok(data.reflections.some(r => r.student === row.student && r.key === row.evidence[0]));
    }
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('練習のまとめは疑問がある振り返りから 2 件まで引用し、振り返りがなければ空', async () => {
  const source = createDemoSource({ now, demoDelayMs: 0 });
  const concepts = [{ key: 'c:a', title: '光', score: 50, understoodRate: 50 }];
  const reflections = ['', 'なぜ曲がる？', '光'.repeat(40), 'ほかの疑問'].map((question, i) =>
    ({ key: 'r:生徒A:' + i, question }));
  const { result } = await source.ai.request('student', { concepts, reflections });
  assert.deepEqual(result.findings.filter(f => f.kind === 'fact'), [
    { kind: 'fact', evidence: [reflections[1].key], text: '『なぜ曲がる？』という疑問が書かれています。' },
    { kind: 'fact', evidence: [reflections[2].key], text: '『' + '光'.repeat(30) + '』という疑問が書かれています。' }
  ]);
  assert.deepEqual((await source.ai.request('student', { concepts, reflections: [] })).result.findings, []);
});

test('練習の案・質問は作り直した source に残らない', async () => {
  const source = createDemoSource({ now });
  const args = ['student', 'a', 'u'];
  const draft = { createdAt: now(), model: '見本', result: { tasks: [] } };
  assert.equal(source.saveReview, undefined);
  const entry = { id: 'q-1', at: now(), question: '問', answer: { answer: [] } };
  await source.saveAi(...args, draft);
  await source.saveChat('c', 'u', entry);
  assert.deepEqual(await source.loadAi(...args), draft);
  assert.deepEqual(await source.loadChat('c', 'u'), [entry]);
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
  for (const data of [student.data, { concepts: [concept], wrongProblems: [] },
    { concepts: [concept], wrongProblems: Array(8).fill(problem) }, { concepts: [] }]) {
    const { result } = await source.ai.request('student', data);
    const rows = result.tasks;
    assert.ok(rows.length >= CONFIG.ai.tasksMin && rows.length <= CONFIG.ai.out.tasks);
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

test('練習の予定と質問に準備メモが反映され、他単元は弱い項目と疑問を使う', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw Error(); });
  const { ai } = createDemoSource({ now, demoDelayMs: 0 });
  const concepts = [{ key: 'c:a', title: '重さ', understoodRate: 80 }, { key: 'c:b', title: '体積', understoodRate: 20 }];
  const reflections = [{ key: 'r:生徒A:0', student: '生徒A', question: '水を使う？' },
    { key: 'r:生徒B:0', student: '生徒B', learned: '', level: 1 }];
  const { result } = await ai.request('class', { concepts, reflections, plan: '実験' });
  assert.match(result.lesson[0].why, /^先生の予定に合わせました。/);
  assert.match(JSON.stringify(result.lesson), /体積/);
  assert.match(JSON.stringify(result.lesson), /水を使う？/);
  assert.deepEqual(result.students.map(r => r.kind).sort(), ['lost', 'support']);
  for (const row of result.students) assert.match(row.seen, /この生徒/);
  const answer = await ai.request('ask', { context: { concepts }, memo: result });
  assert.equal(answer.result.answer[0].text.split('\n')[0], '準備メモの『' + result.lesson[0].title + '』をもとに答えます。');
  const empty = (await ai.request('class', { concepts })).result;
  assert.deepEqual(empty.summary, []);
  assert.deepEqual(empty.students, []);
  assert.equal(fetch.mock.callCount(), 0);
});
