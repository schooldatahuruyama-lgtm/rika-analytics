import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../js/config.js';
import { analyze } from '../js/analysis.js';
import { createDemoSource } from '../js/demo/demo-source.js';
import {
  maskText, studentLabels, buildClassData, buildStudentData, buildAskData,
  evidenceKeys, cleanResult, toStored, evidenceLink
} from '../js/ai-logic.js';

const now = 1796950800000;
const demo = createDemoSource({ now: () => now });
const index = await demo.loadIndex();
const random = () => 0.99;
const numberOf = sid => Number(sid.split('-')[1]);
const limits = overrides => ({ ...CONFIG, ai: { ...CONFIG.ai, ...overrides } });
function input(classData) {
  const analysis = analyze({ classData, index, unitId: 'light', now });
  return { analysis, classData, index, random };
}

test('全角・半角の ID、メール、区切りのある番号を伏せる', () => {
  for (const v of [null, '', 1, {}]) assert.equal(maskText(v), '');
  assert.equal(maskText('s99-001 Ｓ９９－００２ S99-003'), '（ID） （ID） （ID）');
  assert.equal(maskText('例 a+b@example.test ａｂ＠ｅｘ．ｊｐ'), '例 （メール） （メール）');
  assert.equal(maskText('０１２ー３４５６　７８９ です'), '（番号） です');
  assert.equal(maskText('012-345 6789、123456789'), '（番号）、123456789');
});

test('60 人に重ならない呼び名を付け、元の順を変えない', () => {
  const ids = Array.from({ length: 60 }, (_, i) => String(i));
  const { bySid, byLabel } = studentLabels(ids, random);
  assert.equal(new Set(Object.values(bySid)).size, 60);
  assert.equal(bySid[26], '生徒AA');
  assert.equal(bySid[27], '生徒AB');
  for (const sid of ids) assert.equal(byLabel[bySid[sid]], sid);
  assert.notDeepEqual(studentLabels(ids, () => 0).bySid, bySid);
  assert.equal(ids[0], '0');
});

test('クラスの数だけを取り出し、未測定を分け、正答率の低い順に20問を残す', async () => {
  const args = input(await demo.loadClass('class1'));
  const { data } = buildClassData(args);
  assert.doesNotMatch(JSON.stringify(data), /1年1組|class1|\d+番|s99-|demo-uid|"sid"|"number"/);
  assert.equal(data.concepts[0].counts.unmeasured, 2);
  assert.equal(data.concepts[0].counts.none, 6);
  const rates = Object.values(args.analysis.problems).flat().map(p => p.rate).sort((a, b) => a - b);
  assert.deepEqual(data.problems.map(p => p.rate), rates.slice(0, 20));
  assert.match(data.weeks[0].end, /^\d{4}-\d\d-\d\d$/);
  assert.equal(evidenceLink(data.concepts[0].key).type, 'concept');
  assert.ok(evidenceLink(data.problems[0].key).route);
});

test('空の名簿、測定なし、振り返りだけ、測定だけ', async () => {
  assert.equal(buildClassData(input({})), null);
  const d = { members: { a: 1 } };
  assert.equal(buildClassData(input(d)), null);
  assert.equal(buildStudentData({ ...input(d), sid: 'a' }), null);
  d.lessons = { l: { date: '2026-01-01', unitId: 'light' } };
  d.records = { l: { a: { level: 2 } } };
  assert.ok(buildClassData(input(d)));
  assert.ok(buildStudentData({ ...input(d), sid: 'a' }));
  assert.ok(buildClassData(input({ ...await demo.loadClass('class1'), records: {} })));
});

function reflections() {
  return input({
    members: { a: 1, b: 2 },
    lessons: {
      later: { date: '2026-01-03', unitId: 'light', title: 'S99-111' },
      other: { date: '2026-01-02', unitId: 'tools' },
      first: { date: '2026-01-01', unitId: 'light' }
    },
    records: {
      first: { a: { learned: '古い' } }, other: { b: { memo: '別' } },
      later: { b: { learned: 'Ｓ９９－１１１', memo: 'a@example.test', question: '0123456789' } }
    }
  });
}

test('授業を日付順に番号づけ、伏せてから新しい振り返りを優先する', () => {
  const args = reflections();
  const { data, info } = buildClassData({ ...args, config: limits({ reflectionsMaxStudents: 1 }) });
  assert.equal(data.lessons.length, 2);
  assert.equal(data.lessons[1].title, '（ID）');
  assert.equal(data.reflections.length, 1);
  assert.deepEqual(data.reflections[0], {
    key: 'r:生徒B:1', lesson: 1, student: '生徒B', level: null,
    learned: '（ID）', memo: '（メール）', question: '（番号）'
  });
  assert.equal(info.students, 1);
  assert.equal(info.truncated, true);
  assert.equal(data.truncated, true);
  const small = buildClassData({ ...args, config: limits({ reflectionsMaxChars: 5 }) });
  assert.ok(small.info.chars <= 5);
  assert.equal(small.data.reflections[0].lesson, 1);
  assert.equal(small.data.truncated, true);
});

test('UTF-8 の大きさで古い振り返りから減らす', () => {
  const args = reflections();
  const budget = Buffer.byteLength(JSON.stringify(buildClassData(args).data)) - 1;
  const maxBodyBytes = budget + CONFIG.ai.tokenMax + CONFIG.ai.envelopeBytes;
  const { data } = buildClassData({ ...args, config: limits({ maxBodyBytes }) });
  assert.ok(Buffer.byteLength(JSON.stringify(data)) <= budget);
  assert.deepEqual(data.reflections.map(r => r.lesson), [1]);
  assert.equal(data.truncated, true);
});

test('個人には本人の点と誤答だけを入れ、クラス平均との差や ID を送らない', async () => {
  const args = input(await demo.loadClass('class1'));
  const sid = 's99-010';
  const { data } = buildStudentData({ ...args, sid });
  assert.doesNotMatch(JSON.stringify(data), /s99-|demo-uid|生徒A|class1/);
  assert.equal(data.concepts[0].count, args.analysis.cells[sid]['light/straight'].evidence.count);
  assert.ok(data.wrongProblems.length > 0 && data.wrongProblems.length <= 10);
  assert.deepEqual(Object.keys(data.weeks[0]).sort(), ['end', 'key', 'score']);
  assert.match(data.reflections[0].key, /^r:この生徒:/);
});

test('根拠と文を整え、余分な欄と継承した欄を読まない', () => {
  const data = { context: buildClassData(reflections()).data };
  const key = data.context.concepts[0].key;
  assert.ok(evidenceKeys(data).has(key));
  const row = { kind: 'fact', text: '<script>', evidence: ['c:ない'], extra: true };
  const raw = { answer: [null, {}, Object.create(row), row, { ...row, evidence: [key] },
    ...Array(10).fill({ kind: '別', text: '長'.repeat(700) })], extra: true };
  const result = cleanResult('ask', raw, data);
  assert.deepEqual(Object.keys(result), ['answer']);
  assert.deepEqual(result.answer[0], { kind: 'guess', text: '<script>', evidence: [] });
  assert.equal(result.answer[1].kind, 'fact');
  assert.equal(result.answer[2].text.length, 600);
  assert.equal(result.answer.length, 6);
  for (const bad of [null, 1, {}, Object.create(raw), { answer: {} }]) {
    assert.equal(cleanResult('ask', bad, data), null);
  }
});

test('個人の問題の鍵は送った項目だけ', () => {
  const data = buildClassData(reflections()).data;
  const question = { question: 'なぜ', answer: '光', conceptKey: 'c:ない' };

  const tasks = [{ ...question, conceptKey: data.concepts[0].key }];
  const student = { tasks, findings: [], talk: [{ text: ' ' }], feedback: { text: 'よい' } };
  assert.equal(cleanResult('student', { ...student, tasks: [question] }, data).tasks[0].conceptKey, '');
  assert.deepEqual(cleanResult('student', student, data), { ...student, talk: [] });
});

test('保存は長い呼び名も根拠も番号に戻し、知らない呼び名を伏せる', () => {
  const labels = { sent: ['生徒A', '生徒AA'], byLabel: { 生徒A: 's99-003', 生徒AA: 's99-004' } };
  const result = { answer: [{ text: '生徒Aと生徒AAと生徒Z', evidence: ['r:生徒A:2'] }] };
  assert.deepEqual(toStored(result, labels, numberOf).answer[0],
    { text: '3番と4番とある生徒', evidence: ['r:3番:2'] });
  assert.equal(toStored(result), result);
});

test('質問と新しい履歴は今回の呼び名で伏せ、保存した答えを文にまとめる', async () => {
  const classRequest = buildClassData(input(await demo.loadClass('class1')));
  const answer = JSON.stringify({ answer: [{ text: '3番' }, { text: '99番' }] });
  const history = Array.from({ length: 8 }, (_, at) => ({ at, question: at + '：3番', answer }));
  assert.equal(buildAskData({ classRequest, question: '  ', history, numberOf }), null);
  const { data } = buildAskData({ classRequest, question: 's99-001' + '問'.repeat(600), history, numberOf });
  assert.equal(data.question.length, 500);
  assert.match(data.question, /^（ID）/);
  assert.equal(data.history.length, 6);
  assert.equal(data.history[0].question, '7：生徒C');
  assert.match(data.history[0].answer, /生徒C\s*（番）/);
});

test('教材と授業の題も伏せてから文字数を切る', async () => {
  const d = await demo.loadClass('class1');
  const title = 'Ｓ９９－００１' + '題'.repeat(CONFIG.ai.textMax);
  d.lessons.lesson0.title = title;
  const args = input(d);
  args.analysis.unit.title = title;
  args.analysis.concepts[0].title = title;
  for (const p of Object.values(args.analysis.problems).flat()) p.text = title;
  const { data } = buildClassData(args);
  for (const text of [data.unit.title, data.concepts[0].title, data.lessons[0].title, data.problems[0].text]) {
    assert.match(text, /^（ID）/);
    assert.equal(text.length, CONFIG.ai.materialMax);
  }
});

test('質問の分を含めて容量を調整しても元の依頼は変わらない', () => {
  const classRequest = buildClassData(reflections());
  const { data } = classRequest;
  const size = Buffer.byteLength(JSON.stringify(data));
  data.reflections.at(-1).memo += 'a'.repeat(CONFIG.ai.maxBodyBytes - size);
  const request = buildAskData({ classRequest, question: '1番と2番', numberOf: sid => sid === 'a' ? 1 : 2 });
  assert.equal(request.data.question, 'ある生徒と生徒B');
  assert.deepEqual([...request.labels.sent], ['生徒B']);
  assert.equal(classRequest.labels.sent.size, 2);
  assert.equal(data.reflections.length, 2);
  assert.equal(data.truncated, false);
  assert.equal(request.data.context.truncated, true);
  assert.deepEqual(request.data.context.reflections.map(r => r.lesson), [1]);
  assert.ok(Buffer.byteLength(JSON.stringify(request.data)) <= CONFIG.ai.maxBodyBytes);
});

test('結果の配列の継承した要素や壊れた欄で落ちない', () => {
  const data = { concepts: [{ key: 'c:光' }] };
  const refs = new Array(1);
  Object.setPrototypeOf(refs, ['c:光']);
  const answer = [{ text: '光', kind: 'fact', evidence: refs }];
  assert.deepEqual(cleanResult('ask', { answer }, data).answer[0].evidence, []);
  const raw = { get answer() { throw new Error('読めない'); } };
  assert.equal(cleanResult('ask', raw, data), null);
});

function roster(n, learned = '光') {
  const members = {}, later = {};
  for (let i = 1; i <= n; i++) {
    members['s99-' + String(i).padStart(3, '0')] = i;
  }
  for (const sid of Object.keys(members)) later[sid] = { learned };
  return input({ members, lessons: { later: { unitId: 'light', date: '2026-01-03' } }, records: { later } });
}

test('ログの問題 ID と教材にない項目を根拠に使わない', async () => {
  const d = await demo.loadClass('class1');
  const sid = 's99-010';
  d.logs[sid].entries = [{ ...d.logs[sid].entries[0], correct: false, problemId: 'S99-777' }];
  const args = input(d);
  const { analysis: a } = args;
  const key = a.concepts[0].key;
  a.problems[key].find(p => p.problemId === 'S99-777').rate = -1;
  for (const data of [buildClassData(args).data, buildStudentData({ ...args, sid }).data]) {
    assert.doesNotMatch(JSON.stringify(data), /S99-777/);
  }
  a.concepts.push({ key: '未知' });
  a.links.push({ kind: 'prereq', from: '未知', to: key });
  a.trace[sid][key] = [{ key: '未知' }];
  for (const data of [buildClassData(args).data, buildStudentData({ ...args, sid }).data]) {
    assert.doesNotMatch(JSON.stringify(data), /未知/);
  }
});

test('区切りの違い、組、番、既知の表示名だけを伏せる', () => {
  for (const dash of '-‐‑‒–—―−ー－') assert.equal(maskText('Ｓ９９' + dash + '００１'), '（ID）');
  assert.equal(maskText('𐺭Ｓ９９–００１'), '𐺭（ID）');
  assert.equal(maskText('Ｓ９９ － ００１、０９０―１２３４―５６７８'), '（ID）、（番号）');
  assert.equal(maskText('１年２組３番、Ａ 年 b 組、12 組、３　番'), '（組）（番）、（組）、12 組、（番）');
  assert.equal(maskText('2組3番、１ 年 ２ 組、２組', { names: ['2組'] }), '（組）、（組）、（組）');
  assert.equal(maskText('花・星[Ａ]・スーパー', { names: ['花', '星[Ａ]'] }), '花・（組）・スーパー');
});

test('クラスと個人の題・振り返り、質問・履歴に同じ伏せ方を使う', () => {
  const text = '１年２組３番、３　番、Ｓ９９–００１、Ｓ９９ － ００１、０９０―１２３４―５６７８、星の班';
  const args = roster(3, text);
  args.index = { ...index, classes: { x: { name: '星の班' } } };
  args.classData.lessons.later.title = text;
  const classRequest = buildClassData(args);
  const student = buildStudentData({ ...args, sid: 's99-003' }).data;
  const masked = '（組）（番）、（番）、（ID）、（ID）、（番号）、（組）';
  for (const value of [classRequest.data.lessons[0].title, classRequest.data.reflections[0].learned,
    student.reflections[0].title, student.reflections[0].learned]) assert.equal(value, masked);
  const history = [{ question: text, answer: { answer: [{ text }] } }];
  const { data } = buildAskData({ classRequest, question: text, history, numberOf });
  for (const value of [data.question, data.history[0].question, data.history[0].answer]) {
    assert.equal(value, masked.replaceAll('（番）', '生徒C'));
  }
});

test('実験の数量と順番を残し、組と番号の組み合わせは伏せる', () => {
  const question = '電池を2組用意し、3 番目の回路を調べる';
  const classRequest = buildClassData(roster(3));
  const ask = question => buildAskData({ classRequest, question, numberOf }).data.question;
  assert.equal(maskText(question), question);
  assert.equal(ask(question), question);
  assert.equal(maskText('2組3番、3番目'), '（組）、3番目');
  assert.equal(ask('3番目、3番はどう？'), '3番目、生徒Cはどう？');
});

test('質問と履歴で番号の直後の英数字を呼び名につなげない', () => {
  const classRequest = buildClassData(roster(27));
  for (const suffix of ['A', 'ａ', 'Ａ', 'a', '1', '１']) {
    const question = '1 番' + suffix + 'さんの回答';
    const history = [{ question, answer: { answer: [{ text: question }] } }];
    const { data, labels } = buildAskData({ classRequest, question, history, numberOf });
    const expected = '（番）' + suffix + 'さんの回答';
    assert.equal(data.question, expected);
    assert.deepEqual(data.history, [{ question: expected, answer: expected }]);
    const result = cleanResult('ask', { answer: [{ text: data.question }] }, data);
    assert.equal(toStored(result, labels, numberOf).answer[0].text, expected);
  }
});

test('番号と登録名が重なるときも英字の前の番号は伏せる', () => {
  const classRequest = buildClassData(roster(27));
  classRequest.names = ['番A', '番の'];
  const question = '1番Aさん、1番のAさん';
  assert.equal(buildAskData({ classRequest, question, numberOf }).data.question, '（番）さん、（番）Aさん');
});

test('保存時に生徒の人数を呼び名として伏せない', () => {
  const { data, labels } = buildClassData(roster(3));
  const texts = ['生徒3人が正解し、生徒12人が未回答です。', '生徒１人あたりの正答数', '生徒12名'];
  const answer = texts.map(text => ({ text }));
  const saved = toStored(cleanResult('ask', { answer }, data), labels, numberOf);
  assert.deepEqual(saved.answer.map(row => row.text), texts);
});

test('27人の依頼から保存まで、切れた呼び名を別の生徒にしない', () => {
  const classRequest = buildClassData(roster(27));
  const { data, labels } = classRequest;
  assert.equal(data.reflections.length, 27);
  const prefix = 'あ'.repeat(597);
  const answer = ['生徒AA', '生徒AAA', '生徒A1', '生徒A'].map(name => ({ text: prefix + name }));
  answer.push({ text: '生徒AA', evidence: ['r:生徒AA:0'] });
  const saved = toStored(cleanResult('ask', { answer }, data), labels, numberOf);
  assert.deepEqual(saved.answer.map(r => r.text), [prefix, prefix, prefix, prefix + '1番', '27番']);
  assert.deepEqual(saved.answer.at(-1).evidence, ['r:27番:0']);
  const question = 'あ'.repeat(497) + '27番';
  const history = [{ question, answer: { answer: [{ text: 'あ'.repeat(797) + '27番' }] } }];
  const ask = buildAskData({ classRequest, question, history, numberOf }).data;
  assert.equal(ask.question, 'あ'.repeat(497));
  assert.equal(ask.history[0].question, ask.question);
  assert.equal(ask.history[0].answer, 'あ'.repeat(797));
});

test('名簿だけの生徒と不正な呼び名を番号にせず、根拠も捨てる', () => {
  const args = roster(2);
  args.analysis.selfEval['s99-002'].lessons = [];
  const classRequest = buildClassData(args);
  const names = ['生徒B', '生徒A1', '生徒Ａ', '生徒a', '生徒AAA', '生徒A１', '生徒Z'];
  const row = { text: names.join('、'), evidence: names.map(n => 'r:' + n + ':0').concat('r:生徒A:x') };
  const saved = toStored({ answer: [row] }, classRequest.labels, numberOf);
  assert.equal(saved.answer[0].text, names.map(() => 'ある生徒').join('、'));
  assert.deepEqual(saved.answer[0].evidence, []);
  const question = '１ 番と2番';
  assert.equal(buildAskData({ classRequest, question, numberOf }).data.question, '生徒Aとある生徒');
});

test('巨大な不正配列・空白と JSON の __proto__ を読み飛ばす', () => {
  const row = JSON.parse('{"__proto__":{"text":"偽"}}');
  const evidence = new Array(100000);
  evidence[30] = 'c:光';
  const answer = [row, { text: ' '.repeat(2400) + '外' }, { text: '光', evidence }];
  answer[30] = { text: '外' };
  answer.length = 100000;
  assert.deepEqual(cleanResult('ask', { answer }, { concepts: [{ key: 'c:光' }] }).answer,
    [{ kind: 'guess', text: '光', evidence: [] }]);
});

test('壊れた履歴回答を空にし、十分な文字数の後は読まない', () => {
  const classRequest = buildClassData(roster(1));
  const text = '光'.repeat(CONFIG.ai.historyAnswerMax);
  const split = { answer: [{ text: '０９０―１２３４' }, { text: '５６７８' }] };
  const history = [split, '{', '{"answer":{}}', { answer: [{ text }, { get text() { assert.fail(); } }] }]
    .map((answer, i) => ({ at: -i, answer }));
  const { data } = buildAskData({ classRequest, question: '光', history, numberOf });
  assert.deepEqual(data.history.map(t => t.answer), ['（番号）', '', '', text]);
});

test('60人・24000字の前後で送った人数と文字数だけを数える', () => {
  for (const n of [59, 60, 61]) {
    const { info, labels } = buildClassData(roster(n));
    assert.equal(info.students, Math.min(n, 60));
    assert.equal(new Set(labels.sent).size, info.students);
    assert.equal(info.truncated, n > 60);
  }
  for (const delta of [-1, 0, 1]) {
    const args = roster(60, '光'.repeat(400));
    const last = args.analysis.selfEval['s99-060'].lessons[0];
    if (delta < 0) last.learned = last.learned.slice(1);
    if (delta > 0) last.memo = '光';
    const { info } = buildClassData(args);
    assert.equal(info.chars, Math.min(24000, 24000 + delta));
    assert.equal(info.truncated, delta > 0);
  }
});

test('全振り返りを除いても容量超過なら送らない', async () => {
  const args = input(await demo.loadClass('class1'));
  const config = limits({ maxBodyBytes: 1 });
  assert.equal(buildClassData({ ...args, config }), null);
  assert.equal(buildStudentData({ ...args, sid: 's99-010', config }), null);
});

test('全員未測定の割合・前提の人数・個人の段階と点', () => {
  const args = roster(2);
  args.analysis.links.push({ kind: 'prereq', from: 'basics/bas-loupe', to: 'light/straight' });
  const { data } = buildClassData(args);
  assert.ok(data.concepts.every(c => c.understoodRate === null));
  const { counts } = data.prereqs.find(c => c.key === 'c:basics/bas-loupe');
  assert.equal(counts.unmeasured, 2);
  assert.equal(counts.none, 0);
  const student = buildStudentData({ ...args, sid: 's99-001' }).data;
  assert.ok(student.concepts.every(c => c.stage === 'unmeasured' && c.score === null));
});

test('整えた後に中身がなければ失敗、1つでもあれば残す', () => {
  const empty = { question: ' ', answer: '' };
  const group = { summary: [' '], lesson: [], students: [], improvements: [] };
  const person = { findings: [], talk: [], tasks: [empty], feedback: { text: ' ' } };
  assert.equal(cleanResult('class', group, {}), null);
  assert.equal(cleanResult('student', person, {}), null);
  assert.equal(cleanResult('ask', { answer: [{ text: ' ' }] }, {}), null);
  const row = { question: '問い', answer: '答え' };
  assert.equal(cleanResult('class', { ...group, summary: [row.question] }, {}).summary.length, 1);
  assert.equal(cleanResult('student', { ...person, tasks: [row] }, {}).tasks.length, 1);
  assert.equal(cleanResult('student', { ...person, feedback: { text: '光' } }, {}).feedback.text, '光');
});

const memo = {
  v: 2, people: 2, roster: { 1: 'a', 2: 'b' }, plan: '1番と2番目の実験', summary: ['⟦1⟧の疑問'],
  lesson: [{ title: '光', why: '99番', prep: '', steps: [{ minutes: 3, teacher: '⟦1⟧', students: '' }],
    ask: '', check: '', evidence: ['r:1番:0'] }],
  improvements: [{ target: '図', change: '1番', reason: '', evidence: [] }],
  students: [{ student: '1番', sid: 'a', kind: 'support', seen: '99番', action: 'この生徒', evidence: [] }]
};

test('予定を伏せて空白を取り、空なら省き、上限で切る', () => {
  const args = reflections();
  assert.equal(buildClassData({ ...args, plan: ' 1年1組 3番 s99-111 ' }).data.plan, '（組） （番） （ID）');
  assert.equal(buildClassData({ ...args, plan: '１０３番、3番目' }).data.plan, '（番）、3番目');
  assert.ok(!('plan' in buildClassData({ ...args, plan: '  ' }).data));
  assert.equal(buildClassData({ ...args, plan: '光'.repeat(301) }).data.plan.length, 300);
});

test('質問の準備メモは行の生徒だけ今の呼び名に戻し、文と種類だけを送る', () => {
  const classRequest = buildClassData(reflections());
  const ask = memo => buildAskData({ classRequest, question: '例', memo, numberOf: id => id === 'a' ? 1 : 2 }).data;
  const data = ask(memo);
  assert.equal(data.memo.plan, '（番）と2番目の実験');
  assert.equal(data.memo.lesson[0].steps[0].teacher, '⟦1⟧');
  assert.deepEqual(data.memo.students[0], { student: '生徒A', kind: 'support', seen: '（番）', action: 'この生徒' });
  assert.doesNotMatch(JSON.stringify(data.memo), /evidence|people|"v"|roster|"sid"|\d番(?!目)/);
  assert.ok(!('memo' in ask({ ...memo, v: 1 })));
  assert.ok(!('memo' in ask({ ...memo, v: undefined })));
});

test('振り返りを減らす前に個別、改善の順でメモを省く', () => {
  const { maxBodyBytes, tokenMax, envelopeBytes } = CONFIG.ai;
  for (const spare of [900, 500]) {
    const classRequest = buildClassData(reflections());
    const ask = memo => buildAskData({ classRequest, question: '例', memo }).data;
    const size = Buffer.byteLength(JSON.stringify(ask({ ...memo, students: [], improvements: [] })));
    classRequest.data.padding = 'x'.repeat(maxBodyBytes - tokenMax - envelopeBytes - size - spare);
    const data = ask({ ...memo, students: [{ ...memo.students[0], seen: '光'.repeat(600) }],
      improvements: [{ ...memo.improvements[0], change: 'x'.repeat(600) }] });
    assert.equal(data.memo.truncated, true);
    assert.ok(!data.memo.students?.length);
    assert.equal(!!data.memo.improvements?.length, spare === 900);
    assert.equal(data.context.reflections.length, 2);
  }
});

test('準備メモの必須の文、分、本人の振り返り、重複を確かめて保存する', () => {
  const { data, labels } = buildClassData(reflections());
  const evidence = ['r:生徒B:1', 'r:生徒A:0', data.concepts[0].key, 'r:生徒A:9'];
  const student = { student: '生徒A', seen: '例', kind: 'lost', evidence };
  const raw = { summary: [' ', ' 文 ', ...Array(6).fill('長'.repeat(700))],
    lesson: [{ title: '空', steps: [] }, { steps: [{ teacher: '例' }] },
      { title: '図', evidence, steps: [{ teacher: ' ' }, ...[50, 51, -1, 1.2, '1', 3].map(minutes => ({ teacher: '示す', minutes }))] }],
    improvements: [{ target: '図' }, { change: '例' }, { target: '図', change: '色' }],
    students: [{ ...student, student: '生徒Z' }, { ...student, kind: '他' }, { ...student, seen: '' },
      student, { ...student, kind: 'support' }, { ...student, student: '生徒B', kind: 'misconception' }] };
  const result = cleanResult('class', raw, data);
  assert.deepEqual(result.summary.map(s => s.length), [1, 600, 600]);
  assert.equal(result.lesson.length, 1);
  assert.deepEqual(result.lesson[0].steps.map(r => r.minutes), [50, 0, 0, 0, 0]);
  assert.deepEqual(result.lesson[0].evidence, evidence.slice(0, 3));
  assert.deepEqual(result.improvements, [{ target: '図', change: '色', reason: '', evidence: [] }]);
  assert.deepEqual(result.students.map(r => r.kind), ['lost', 'misconception']);
  assert.deepEqual(result.students[0].evidence, ['r:生徒A:0']);
  const stored = toStored(result, labels, id => id === 'a' ? 3 : null);
  assert.deepEqual(stored.students, [{ ...student, sid: 'a', student: '3番', action: '', evidence: ['r:3番:0'] }]);
});

test('準備メモの行と文は上限の倍数までしか読まない', () => {
  const { out, scanRowsFactor, scanTextFactor } = CONFIG.ai;
  const summary = Array(out.summary * scanRowsFactor).fill(' '.repeat(out.textMax * scanTextFactor) + '外');
  Object.defineProperty(summary, summary.length, { get() { throw Error(); } });
  const result = cleanResult('class', { summary, lesson: [], improvements: [{ target: '図', change: '色' }],
    students: [Object.create({ student: '生徒A', kind: 'lost', seen: '例' })] }, buildClassData(reflections()).data);
  assert.deepEqual(result.summary, []);
  assert.deepEqual(result.students, []);
});

test('番号が変わっても文を変えず、行は今回の振り返りの本人だけ送る', () => {
  const classRequest = buildClassData(reflections());
  const stored = { ...memo, roster: { 3: '転出' }, summary: ['⟦3⟧の疑問'],
    students: [{ ...memo.students[0], student: '3番', sid: '転出' }] };
  const ask = memo => buildAskData({ classRequest, question: '例', memo, numberOf: id => id === 'a' ? 3 : 4 }).data.memo;
  for (const value of [stored, { ...stored, roster: undefined, students: [{ ...stored.students[0], sid: undefined }] }]) {
    assert.deepEqual(ask(value).summary, ['⟦3⟧の疑問']);
    assert.deepEqual(ask(value).students, []);
  }
  const moved = { ...stored, roster: { 3: 'b' }, students: [{ ...stored.students[0], sid: 'b' }] };
  assert.equal(ask(moved).students[0].student, '生徒B');
  assert.deepEqual(ask(moved).summary, ['⟦3⟧の疑問']);
  classRequest.data.reflections = classRequest.data.reflections.filter(r => r.student !== '生徒B');
  assert.deepEqual(ask(moved).students, []);
  const saved = toStored({ ...memo, students: [] }, { ...classRequest.labels, sent: new Set(['生徒A']) }, () => 3);
  assert.deepEqual(saved.roster, { 3: 'a' });
});

test('問の数字と出席番号をつなげて別の生徒にしない', () => {
  const classRequest = buildClassData(reflections());
  const numberOf = id => id === 'a' ? 2 : 12;
  const saved = toStored({ summary: ['問1生徒Aの説明'], students: [], lesson: [], improvements: [] }, classRequest.labels, numberOf);
  const history = [{ question: '問1 2番の説明', answer: { answer: [{ text: '問１ ２番目線' }] } }];
  const { data } = buildAskData({ classRequest, numberOf, history, question: '例', memo: { ...saved, v: 2, plan: '2番目の実験' } });
  assert.deepEqual(data.memo.summary, ['問1ある生徒の説明']);
  assert.equal(data.history[0].question, '問（番）の説明');
  assert.equal(data.history[0].answer, '問（番）目線');
  assert.equal(data.memo.plan, '2番目の実験');
});

test('予定から送る文まで、目線・組と番号・出席番号を伏せ、順番と数量は保つ', () => {
  const plan = '3番目線、2組103番、出席番号は12、出席番号 ： １２３、123年123組、3番目、2組用意、生徒3人';
  const expected = '（番）目線、（組）、出席番号は（番）、出席番号 ： （番）、（組）、3番目、2組用意、生徒3人';
  assert.equal(maskText(plan), expected);
  assert.equal(buildClassData({ ...reflections(), plan }).data.plan, expected);
});

test('履歴の質問の全角数字を空白をまたいで結合しない', () => {
  const classRequest = buildClassData(reflections());
  const history = [{ question: '問１ ２番目の図', answer: '' }];
  const { data } = buildAskData({ classRequest, history, question: '例', numberOf: id => id === 'a' ? 2 : 12 });
  assert.equal(data.history[0].question, '問（番）目の図');
});

test('準備メモの各欄から呼び名を除き、本人の行だけ「この生徒」にする', () => {
  const { data, labels } = buildClassData(reflections());
  const text = '生徒A、生徒AA、生徒Ａ、生徒B、生徒A組、生徒A⟦⟧A、生徒A1';
  const expected = 'ある生徒、ある生徒、ある生徒、ある生徒、ある生徒組、ある生徒⟦⟧A、ある生徒';
  const self = 'この生徒、ある生徒、ある生徒、ある生徒、この生徒組、この生徒⟦⟧A、ある生徒';
  const raw = { summary: [text, '生徒A'.repeat(CONFIG.ai.out.textMax / 3)],
    lesson: [{ title: text, why: text, prep: text, ask: text, check: text, steps: [{ teacher: text, students: text }] }],
    improvements: [{ target: text, change: text, reason: text }],
    students: [{ student: '生徒A', kind: 'lost', seen: text, action: text, evidence: ['r:生徒A:0'] }] };
  const saved = toStored(cleanResult('class', raw, data), labels, id => id === 'a' ? 2 : 12);
  const [row] = saved.lesson, [step] = row.steps, [change] = saved.improvements;
  for (const value of [saved.summary[0], row.title, row.why, row.prep, row.ask, row.check,
    step.teacher, step.students, change.target, change.change, change.reason]) assert.equal(value, expected);
  assert.deepEqual(saved.students, [{ student: '2番', sid: 'a', kind: 'lost', seen: self, action: self, evidence: ['r:2番:0'] }]);
  assert.equal(saved.summary[1].length, CONFIG.ai.out.textMax);
  assert.doesNotMatch(JSON.stringify(saved), /生徒[A-Za-zＡ-Ｚａ-ｚ]/);
});

test('予定の括弧を残し、質問の文と予定には通常の伏せだけをかける', () => {
  const plan = '図⟦5⟧';
  const classRequest = buildClassData({ ...reflections(), plan });
  assert.equal(classRequest.data.plan, plan);
  const summary = ['3番目の図、2番目当て、3番、⟦2⟧、⟦⟦2⟧⟧、⟦2⟧B'];
  const { data } = buildAskData({ classRequest, question: '例', memo: { ...memo, summary, plan } });
  assert.equal(data.memo.plan, plan);
  assert.deepEqual(data.memo.summary, [maskText(summary[0])]);
});
