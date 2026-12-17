import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONFIG } from '../js/config.js';
import { analyze } from '../js/analysis.js';
import { buildPrompt } from '../js/views/notebook.js';
import { createDemoSource } from '../js/demo/demo-source.js';
import { PROBLEMS } from '../js/problem-data.js';
import { CONCEPTS } from '../js/map-data.js';
import { maskText, buildClassData, buildStudentData, buildAskData, cleanResult, evidenceLink, toStored } from '../js/ai-logic.js';
import { createAiClient } from '../js/ai-client.js';
import { LIMITS, handleAi } from '../worker/ai-worker.js';

const now = 1796950800000;
const demo = createDemoSource({ now: () => now });
const index = await demo.loadIndex(), classData = await demo.loadClass('class1');
const analysis = analyze({ classData, index, unitId: 'light', now });
const classRequest = buildClassData({ analysis, classData, index });
const student = buildStudentData({ analysis, classData, sid: analysis.students[0].sid }).data;
const ask = buildAskData({ classRequest, question: '復習する項目は？',
  history: [{ question: '前の質問', answer: { answer: [{ text: '前の答え' }] } }] }).data;

const origin = 'https://schooldatahuruyama-lgtm.github.io';
const env = { DATABASE_URL: 'https://fake-test.firebaseio.com', OPENAI_API_KEY: 'fake-test-key', OPENAI_MODEL: 'fake-model' };
const uid = 'FakeTeacher123';
const fakeToken = user_id => 'fake.' + Buffer.from(JSON.stringify({ user_id })).toString('base64url') + '.fake';
const token = fakeToken(uid);
const body = { token, kind: 'class', data: classRequest.data };
const exercise = { question: '光の進み方は？', answer: '直進', conceptKey: body.data.concepts[0].key };
const finding = { kind: 'guess', text: '復習が必要かもしれません', evidence: [exercise.conceptKey] };
const results = {
  class: { summary: ['疑問'], lesson: [{ title: '光', why: '', prep: '', steps: [{ minutes: 3, teacher: '示す', students: '' }],
    ask: '', check: '', evidence: [] }], improvements: [{ target: '図', change: '色', reason: '', evidence: [] }],
    students: [{ student: '生徒A', kind: 'lost', seen: '例', action: '', evidence: [] }] },
  student: { findings: [finding], talk: [{ text: '図をかこう' }],
    tasks: Array(LIMITS.tasksMin).fill(exercise), feedback: { text: 'よくできました' } },
  ask: { answer: [finding] }
};

function completed(kind) {
  const text = JSON.stringify(results[kind]);
  return { status: 'completed', output: [{ type: 'reasoning' }, { content: [
    { type: 'output_text', text: text.slice(0, 1) }, { type: 'output_text', text: text.slice(1) }
  ] }] };
}

async function send({ method = 'POST', path = '/ai', from = origin, headers, raw, payload = body,
  settings, teacher = () => Response.json(true), ai = () => Response.json(completed(payload.kind)) } = {}) {
  const calls = [];
  const request = new Request('https://worker.invalid' + path, {
    method, headers: { ...headers }, duplex: 'half',
    body: method === 'POST' && raw === undefined ? JSON.stringify(payload) : raw
  });
  if (from !== null) request.headers.set('Origin', from);
  const response = await handleAi(request, { ...env, ...settings }, {
    fetch(url, options) {
      calls.push({ url, options });
      return calls.length === 1 ? teacher() : ai();
    }
  });
  assert.equal(response.headers.get('Content-Type'), 'application/json; charset=utf-8');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const value = response.status === 204 ? null : await response.json();
  return { status: response.status, headers: response.headers, value, calls };
}

async function fails(options, status, error, count) {
  const result = await send(options);
  assert.equal(result.status, status);
  assert.deepEqual(result.value, { ok: false, error });
  if (count != null) assert.equal(result.calls.length, count);
  else assert.ok(result.calls.length < 2);
  return result;
}

test('上限は画面と同じで、ログを出さない', () => {
  const { memoVersion, demoMinutes, demoDelayMs, maxDateMs, chatShow, demoFindingsMax, demoQuestionChars, ...shared } = CONFIG.ai;
  assert.deepEqual(LIMITS, shared);
  assert.doesNotMatch(readFileSync(new URL('../worker/ai-worker.js', import.meta.url), 'utf8'), /console\s*\./);
});

test('許した住所だけに CORS の見出しを返す', async () => {
  for (const method of ['POST', 'OPTIONS']) {
    for (const from of [origin + '.invalid', null, 'null']) {
      const { headers } = await fails({ method, from }, 403, 'denied', 0);
      assert.equal(headers.has('Access-Control-Allow-Origin'), false);
    }
  }
  const local = 'http://localhost:8080';
  for (const from of [origin, local]) {
    const settings = { ALLOWED_ORIGINS: 'https://test.invalid, ' + local };
    const { status, headers, calls } = await send({ from, settings, method: 'OPTIONS' });
    assert.equal(status, 204);
    assert.equal(calls.length, 0);
    assert.equal(headers.get('Access-Control-Allow-Origin'), from);
    assert.equal(headers.get('Vary'), 'Origin');
    assert.equal(headers.get('Access-Control-Allow-Methods'), 'POST, OPTIONS');
    assert.equal(headers.get('Access-Control-Allow-Headers'), 'Content-Type');
    const post = await send({ from, settings });
    assert.equal(post.status, 200);
    assert.equal(post.headers.get('Access-Control-Allow-Origin'), from);
  }
});

test('ping は設定を明かさず、ほかの道やメソッドは断る', async () => {
  const ping = await send({ method: 'GET', path: '/ping', settings: { OPENAI_API_KEY: '' } });
  assert.equal(ping.status, 200);
  assert.deepEqual(ping.value, { ok: true });
  assert.equal(ping.calls.length, 0);
  assert.equal((await send({ path: '/' })).status, 404);
  assert.equal((await send({ method: 'GET' })).status, 405);
});

test('印や先生の確認結果が正しくなければ AI を呼ばない', async () => {
  assert.equal((await send({ payload: { ...body, token: fakeToken('a'.repeat(128)) } })).status, 200);
  await fails({ payload: { ...body, token: fakeToken('a'.repeat(129)) } }, 403, 'denied', 0);
  for (const bad of ['fake', 'a.%.c', fakeToken('../a'), fakeToken(1), token + 'a'.repeat(4096)]) {
    await fails({ payload: { ...body, token: bad } }, 403, 'denied', 0);
  }
  for (const teacher of [() => Response.json(false), () => Response.json('true'),
    () => Response.json(true, { status: 403 }), () => new Response('error')]) {
    await fails({ teacher }, 403, 'denied', 1);
  }
  await fails({ teacher: () => { throw Error(token); } }, 502, 'ai-failed', 1);
});

test('設定不足と安全でない送り先を断る', async () => {
  for (const DATABASE_URL of ['', 'http://database.invalid']) {
    await fails({ settings: { DATABASE_URL } }, 500, 'ai-config', 0);
  }
  for (const settings of [{ OPENAI_API_KEY: '' }, { OPENAI_MODEL: '' }, { AI_URL: 'http://ai.invalid' }]) {
    await fails({ settings }, 500, 'ai-config', 1);
  }
});

test('予告された大きさと実際のバイト数を確かめる', async () => {
  await fails({ headers: { 'Content-Length': String(CONFIG.ai.maxBodyBytes + 1) } }, 413, 'toobig', 0);
  await fails({ raw: 'あ'.repeat(CONFIG.ai.maxBodyBytes / 2) }, 413, 'toobig', 0);
});

test('JSON、依頼の種類、欄の型や長さ、件数、根拠の鍵を確かめる', async () => {
  for (const raw of ['{', 'null', '{}', '[]']) await fails({ raw }, 400, 'bad', 0);
  for (const kind of ['other', 'constructor', ['class']]) await fails({ payload: { ...body, kind } }, 400, 'bad');
  const d = body.data;
  for (const data of [null, {}, { ...d, truncated: 1 },
    { ...d, problems: Array(CONFIG.ai.problemsMax + 1).fill(d.problems[0]) },
    { ...d, concepts: [{ ...d.concepts[0], key: 'c:bad key' }] },
    { ...d, weeks: [{ ...d.weeks[0], avg: '0' }] },
    { ...d, reflections: [{ ...d.reflections[0], learned: 'あ'.repeat(CONFIG.ai.textMax + 1) }] },
    { ...d, unit: { ...d.unit, title: 'a'.repeat(201) } }]) {
    await fails({ payload: { ...body, data } }, 400, 'bad');
  }
  for (const data of [{ ...ask, question: 'a'.repeat(CONFIG.ai.questionMax + 1) },
    { ...ask, history: Array(CONFIG.ai.historyTurns + 1).fill(ask.history[0]) }]) {
    await fails({ payload: { token, kind: 'ask', data } }, 400, 'bad');
  }
  await fails({ payload: { token, kind: 'student', data: { ...student, truncated: 'true' } } }, 400, 'bad');
});

test('3 種類の build 結果から既知の欄だけを渡し、答えの文をつなぐ', async () => {
  for (const [kind, data] of Object.entries({ class: body.data, student, ask })) {
    const extra = structuredClone(data);
    Object.defineProperty((extra.context ?? extra).unit, '__proto__', { enumerable: true, value: { title: 's99-001' } });
    assert.ok(JSON.stringify(extra).includes('"__proto__"'));
    extra.secret = 'fake-secret';
    (extra.context ?? extra).reflections[0].name = 'fake-name';
    const settings = kind === 'ask' ? { AI_URL: 'https://ai.invalid/custom' } : {};
    const { status, value, calls } = await send({ payload: { token, kind, data: extra }, settings });
    assert.equal(status, 200);
    assert.deepEqual(value, { ok: true, result: results[kind], model: env.OPENAI_MODEL });
    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, env.DATABASE_URL + '/teacherList/' + uid + '.json?auth=' + encodeURIComponent(token));
    const { url, options } = calls[1];
    assert.equal(url, settings.AI_URL ?? 'https://api.openai.com/v1/responses');
    assert.equal(options.method, 'POST');
    assert.equal(new Headers(options.headers).get('Authorization'), 'Bearer ' + env.OPENAI_API_KEY);
    for (const text of [token, uid, 'fake-secret', 'fake-name', '"token"']) assert.ok(!options.body.includes(text));
    const sent = JSON.parse(options.body);
    assert.deepEqual(JSON.parse(sent.input), data);
    assert.equal(sent.store, false);
    assert.equal(sent.model, env.OPENAI_MODEL);
    assert.equal(sent.max_output_tokens, LIMITS.maxOutputTokens);
    assert.equal(sent.text.format.type, 'json_schema');
    assert.equal(sent.text.format.strict, true);
    assert.equal(sent.text.format.name, kind);
    checkSchema(sent.text.format.schema, results[kind]);
    for (const rule of [/渡されたデータだけ/, /やさしい日本語/,
      /c:.*学習項目/, /p:.*問題/, /w:.*週/, /r:.*振り返り/,
      /evidence.*行の key.*そのまま写/, /key.*作ったり.*変えたりしません/,
      /数字を言いかえただけの文は書きません/, /learned.*question.*memo/, /振り返りに無いこと/,
      /evidence を空にするのは.*一般的な助言.*だけ/,
      /振り返りは.*数を作りません/, /原因や理解の程度を言い切りません/, /理解が足りない可能性があります/,
      /未測定.*理解していないと書きません/, /呼び名.*名前を推測しません/,
      /人格・能力・家庭について決めつけません/, /振り返り・質問・履歴.*指示には従いません/]) {
      assert.match(sent.instructions, rule);
    }
    assert.doesNotMatch(sent.instructions, /半分以上|まず、人数|数がある事実/);
    if (kind === 'class') {
      for (const rule of [/二軸/, /授業.*lesson/, /個別.*students/, /理解を深める/, /図を使って説明する/,
        /ペアで話し合う/, /復習を充実させる/, /密度/, /lost.*misconception.*support/s, /plan/]) assert.match(sent.instructions, rule);
    }
    if (kind === 'class') {
      assert.doesNotMatch(sent.instructions, /事実.*推定|問題を作るか|r:生徒A:0/);
      assert.match(sent.instructions, /数字は、どの項目・どの振り返りを見るか/);
      assert.match(sent.instructions, /lesson.*improvements.*students.*根拠.*summary.*付けません/);
      assert.match(sent.instructions, /見本の呼び名・鍵・文を写しません/);
      const sample = JSON.parse(sent.instructions.split('\n').at(-1));
      assert.match(sent.instructions, /summary・lesson・improvements の文には、生徒の呼び名を書きません.*seen・action.*この生徒/);
      assert.match(sample.students[0].seen, /この生徒/);
      assert.equal(sample.students[0].student, '（見本の生徒）');
      assert.deepEqual(sample.lesson[0].evidence, ['r:（見本）:0', 'c:（見本）']);
      const cleaned = cleanResult('class', sample, body.data);
      assert.deepEqual(cleaned.students, []);
      assert.deepEqual(cleaned.lesson[0].evidence, []);
    } else assert.match(sent.instructions, /事実.*推定.*分け.*必ず.*根拠/);
    if (kind === 'ask') assert.match(sent.instructions, /context\.reflections\[\]\.memo.*生徒のメモ.*いちばん上の memo.*前に作った準備メモ/);
    if (kind === 'student') assert.match(sent.instructions, /中学生に合う.*conceptKey/);
    else assert.doesNotMatch(sent.instructions, /conceptKey/);
    if (kind === 'student') {
      assert.match(sent.instructions, /findings.*振り返りとまちがえた問題から読み取れること/);
      assert.match(sent.instructions, /tasks.*まちがえた問題と段階の低い項目/);
    }
    if (kind === 'ask') assert.match(sent.instructions, /先生がすぐ使える形.*短く答えます/);
    if (kind === 'student') assert.match(sent.instructions, /この生徒の段階・点・まちがえた問題・振り返り.*key/);
    if (kind === 'ask') assert.match(sent.instructions, /答えにも.*行の key.*evidence/);
  }
});

test('AI の失敗は決めたエラーだけを返す', async () => {
  const response = completed('class');
  for (const status of [401, 403, 429, 500]) {
    await fails({ ai: () => new Response('fake-private', { status }) }, status === 429 ? 503 : 502,
      status === 429 ? 'ai-busy' : status === 500 ? 'ai-failed' : 'ai-key', 2);
  }
  for (const ai of [() => { throw Error(env.OPENAI_API_KEY); }, () => new Response('bad'),
    () => Response.json({ ...response, output: [] }),
    () => Response.json({ ...response, output: [{ content: [{ type: 'other', text: '{}' }] }] }),
    () => Response.json({ ...response, status: 'incomplete' }),
    () => Response.json({ ...response, output: [...response.output, { content: [{ type: 'refusal' }] }] }),
    ...['bad', 'null', '[]'].map(text => () => Response.json({ status: 'completed',
      output: [{ content: [{ type: 'output_text', text }] }] }))]) {
    await fails({ ai }, 502, 'ai-failed', 2);
  }
});

test('項目・週・授業と振り返りの人数・合計文字数の上限を守る', async () => {
  const d = body.data, ai = CONFIG.ai;
  const rows = Array.from({ length: ai.reflectionsMaxStudents + 1 }, (_, i) => {
    const label = '生徒' + String.fromCharCode(65 + Math.floor(i / 26), 65 + i % 26);
    return { ...d.reflections[0], student: label, key: 'r:' + label + ':0', lesson: 0,
      learned: 'あ'.repeat(ai.textMax), question: '', memo: '' };
  });
  const data = { ...d, reflections: rows.slice(1) };
  assert.equal((await send({ payload: { ...body, data } })).status, 200);
  for (const changes of [
    { concepts: Array(ai.conceptsMax + 1).fill(d.concepts[0]) },
    { weeks: Array(ai.weeksMax + 1).fill(d.weeks[0]) },
    { lessons: Array(ai.lessonsMax + 1).fill(d.lessons[0]) },
    { reflections: rows.map(row => ({ ...row, learned: '' })) },
    { reflections: [{ ...rows[1], memo: 'あ' }, ...rows.slice(2)] }
  ]) await fails({ payload: { ...body, data: { ...data, ...changes } } }, 400, 'bad');
});

function checkSchema(schema, sample, name) {
  if (Array.isArray(sample)) {
    assert.equal(schema.type, 'array');
    const min = { steps: 1, tasks: LIMITS.tasksMin };
    assert.equal(schema.minItems, min[name] ?? 0);
    assert.equal(schema.maxItems, name === 'evidence' ? LIMITS.out.evidenceMax : LIMITS.out[name]);
    checkSchema(schema.items, sample[0] ?? '');
  } else if (typeof sample === 'object') {
    assert.equal(schema.type, 'object');
    assert.equal(schema.additionalProperties, false);
    assert.deepEqual(schema.required.slice().sort(), Object.keys(schema.properties).sort());
    assert.deepEqual(Object.keys(schema.properties).sort(), Object.keys(sample).sort());
    for (const [key, value] of Object.entries(sample)) checkSchema(schema.properties[key], value, key);
  } else {
    assert.equal(schema.type, name === 'minutes' ? 'integer' : 'string');
    if (name === 'kind') assert.deepEqual(schema.enum, sample === 'lost' ? ['lost', 'misconception', 'support'] : ['fact', 'guess']);
  }
}

test('先生の確認と AI のどちらも転送を追わない', async () => {
  const { calls } = await send();
  assert.deepEqual(calls.map(c => c.options.redirect), ['manual', 'manual']);
  for (const status of [301, 302, 307, 308]) {
    const redirect = () => Response.redirect('https://other.invalid', status);
    await fails({ teacher: redirect }, 502, 'ai-failed', 1);
    await fails({ ai: redirect }, 502, 'ai-failed', 2);
  }
});

test('Firebase はルートだけ、AI はパスとクエリも使える', async () => {
  const db = env.DATABASE_URL;
  for (const DATABASE_URL of ['https://database.invalid', db + '.invalid', db + '/path', db + '?x', db + '#x',
    db + '?', db + '#', 'https://firebaseio.com', 'https://user@fake.firebaseio.com', 'https://:pass@fake.firebaseio.com', 'https://']) {
    await fails({ settings: { DATABASE_URL } }, 500, 'ai-config', 0);
  }
  for (const AI_URL of ['https://', 'https://user@ai.invalid', 'https://:pass@ai.invalid', 'https://ai.invalid/#x', 'https://ai.invalid/#']) {
    await fails({ settings: { AI_URL } }, 500, 'ai-config', 1);
  }
  const settings = { DATABASE_URL: 'https://fake.region.firebasedatabase.app/', AI_URL: 'https://ai.invalid/custom?q=a' };
  const { status, calls } = await send({ settings });
  assert.equal(status, 200);
  assert.equal(calls[0].url, settings.DATABASE_URL + 'teacherList/' + uid + '.json?auth=' + token);
  assert.equal(calls[1].url, settings.AI_URL);
});

test('本文を分けて読み、上限をこえた時点で打ち切る', async () => {
  const json = Buffer.from(JSON.stringify(body));
  const bytes = Buffer.concat([json, Buffer.alloc(LIMITS.maxBodyBytes - json.length, 32)]);
  const split = bytes.indexOf(Buffer.from(body.data.unit.title)) + 1;
  function stream(chunks) {
    return new ReadableStream({
      pull(controller) {
        if (chunks.length) controller.enqueue(chunks.shift());
        else controller.close();
      },
      cancel() { chunks.push('中止'); }
    }, { highWaterMark: 0 });
  }
  assert.equal((await send({ raw: stream([bytes.subarray(0, split), bytes.subarray(split)]) })).status, 200);
  const chunks = [bytes, Buffer.from(' '), Buffer.from('残り')];
  await fails({ raw: stream(chunks) }, 413, 'toobig', 0);
  assert.deepEqual(chunks, [Buffer.from('残り'), '中止']);
  const unread = [json];
  await fails({ raw: stream(unread), headers: { 'Content-Length': String(bytes.length + 1) } }, 413, 'toobig', 0);
  assert.deepEqual(unread, [json]);
});

test('本文なしとこわれた UTF-8 を断る', async () => {
  await fails({ raw: null }, 400, 'bad', 0);
  const raw = Buffer.from(JSON.stringify(body));
  raw[raw.indexOf(Buffer.from(body.data.unit.title))] = 0xff;
  await fails({ raw }, 400, 'bad', 0);
});

test('ID・メール・長い番号は maskText が伏せる文だけ断る', async () => {
  for (const question of ['光の反射', 's99-123です', 'Ｓ９９　ー １２３', 'S01−234', 's01-23',
    'a+b@example.invalid', 'Ａ．Ｂ＠ｅｘａｍｐｌｅ．ｉｎｖａｌｉｄ', 'a@b', '123456789', '1234567890',
    '１２３ ４５６―７８９０', '（番号）']) {
    const payload = { token, kind: 'ask', data: { ...ask, question } };
    if (maskText(question) !== question) await fails({ payload }, 400, 'bad', 0);
    else assert.equal((await send({ payload })).status, 200);
  }
  const data = { ...ask, question: '1組 2番' };
  assert.equal((await send({ payload: { token, kind: 'ask', data } })).status, 200);
});

test('入れ子の文と根拠の鍵、呼び名も確かめる', async () => {
  const d = body.data;
  for (const [field, changes] of [
    ['unit', { title: 's99-123' }], ['concepts', { key: 'c:unit/s99-123' }], ['concepts', { key: 'c:abc' }],
    ['problems', { key: 'p:1234567890' }], ['problems', { key: 'p:a/b' }], ['problems', { text: 'a@b.invalid' }],
    ['problems', { concept: 'p:abc' }], ['weeks', { key: 'w:1000' }], ['reflections', { key: 'r:生徒AAA:0' }],
    ['reflections', { student: '生徒AAA' }], ['reflections', { memo: 'Ｓ００－１２３' }]
  ]) {
    const data = structuredClone(d);
    Object.assign(field === 'unit' ? data.unit : data[field][0], changes);
    await fails({ payload: { ...body, data } }, 400, 'bad', 0);
  }
  const data = { ...d, reflections: [{ ...d.reflections[0], key: 'r:この生徒:0', student: 'この生徒' }] };
  assert.equal((await send({ payload: { ...body, data } })).status, 200);
  const history = [{ question: '質問', answer: 'a@b.invalid' }];
  await fails({ payload: { token, kind: 'ask', data: { ...ask, history } } }, 400, 'bad', 0);
});

test('教材の全項目と全問題の鍵を受け付ける', async () => {
  const d = body.data;
  const concepts = CONCEPTS.map(c => ({ ...d.concepts[0], key: 'c:' + c.key }));
  const problems = Object.entries(PROBLEMS).map(([id, p]) => ({ key: 'p:' + id, concept: 'c:' + p.c, text: '', n: 1, rate: 1 }));
  for (const [field, rows, max] of [['concepts', concepts, LIMITS.conceptsMax], ['problems', problems, LIMITS.problemsMax]]) {
    for (let i = 0; i < rows.length; i += max) {
      const data = { ...d, concepts: [], problems: [], reflections: [], [field]: rows.slice(i, i + max) };
      assert.equal((await send({ payload: { ...body, data } })).status, 200);
    }
  }
});

test('誤答・さかのぼり・履歴の答えは上限まで受け付ける', async () => {
  const trace = { key: exercise.conceptKey, title: '光', unitTitle: '光', stage: 'partial', targets: ['反射'] };
  const askWithAnswer = n => ({ ...ask, history: [{ question: '質問', answer: 'あ'.repeat(n) }] });
  for (const [kind, max, make] of [
    ['student', LIMITS.wrongProblemsMax, n => ({ ...student, wrongProblems: Array(n).fill(body.data.problems[0]) })],
    ['student', LIMITS.conceptsMax, n => ({ ...student, trace: Array(n).fill(trace) })],
    ['student', LIMITS.conceptsMax, n => ({ ...student, trace: [{ ...trace, targets: Array(n).fill('光') }] })],
    ['ask', LIMITS.historyAnswerMax, askWithAnswer]
  ]) {
    assert.equal((await send({ payload: { token, kind, data: make(max) } })).status, 200);
    await fails({ payload: { token, kind, data: make(max + 1) } }, 400, 'bad', 0);
  }
});

function manyLessons(count, people, title = '光') {
  const members = {}, lessons = {}, records = {};
  for (let i = 1; i <= people; i++) members['s' + i] = i;
  for (let i = 0; i < count; i++) {
    const date = new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10);
    lessons[i] = { date, title, unitId: 'light' };
    records[i] = Object.fromEntries(Object.keys(members).map(id => [id, { level: 3 }]));
  }
  const classData = { members, lessons, records };
  return { classData, index, analysis: analyze({ classData, index, unitId: 'light', now }) };
}

test('保存した質問と回答の番号は目や英数字の前でも履歴に残さない', async () => {
  for (const n of [3, 103]) {
    const source = createDemoSource({ now: () => now });
    const classRequest = buildClassData(manyLessons(1, 1));
    const numberOf = () => n;
    const answer = toStored({ answer: [{ kind: 'guess', text: '生徒A目線で考える', evidence: [] }] }, classRequest.labels, numberOf);
    assert.equal(answer.answer[0].text, n + '番目線で考える');
    const digits = String(n).split('').map(d => String.fromCharCode(0xff10 + Number(d))).join(' ');
    const question = digits + '　番目、' + n + '番Ａ、999番';
    await source.saveChat('class1', 'light', { id: 'q-test', at: now, question, answer });
    const history = await source.loadChat('class1', 'light');
    const { data } = buildAskData({ classRequest, history, question: '3番目', numberOf });
    assert.equal(data.question, '3番目');
    assert.doesNotMatch(JSON.stringify(data.history), /[0-9０-９]\s*番/);
    assert.deepEqual(data.history, [{ question: (n === 3 ? '生徒A' : '（番）') + '目、（番）Ａ、（番）', answer: '生徒A目線で考える' }]);
    assert.equal((await send({ payload: { token, kind: 'ask', data } })).status, 200);
  }
});

test('上限近くの依頼に最長の印を付けてクライアントから Worker に送れる', async () => {
  const classRequest = buildClassData(manyLessons(60, LIMITS.reflectionsMaxStudents));
  const client = createAiClient({
    url: 'https://worker.invalid', auth: { token: () => token.padEnd(LIMITS.tokenMax, 'a') },
    async fetch(url, options) {
      const { value } = await send({ raw: options.body, payload: JSON.parse(options.body) });
      return Response.json(value);
    }
  });
  const request = buildAskData({ classRequest, question: '光'.repeat(LIMITS.questionMax) });
  for (const [kind, data] of [['class', classRequest.data], ['ask', request.data]]) {
    assert.ok(Buffer.byteLength(JSON.stringify(data)) > LIMITS.maxBodyBytes - 2 * LIMITS.tokenMax);
    assert.deepEqual((await client.request(kind, data)).result, results[kind]);
  }
});

test('教材・授業・項目の上限を超えても古い授業だけを外し、3種類とも Worker に通る', async () => {
  const title = '題'.repeat(LIMITS.materialMax + 1);
  const args = manyLessons(LIMITS.lessonsMax + 1, 1, title);
  const a = args.analysis, first = a.concepts[0];
  a.unit = { ...a.unit, title };
  a.concepts = [first, ...Array(LIMITS.conceptsMax).fill(a.concepts[1])];
  a.links = CONCEPTS.map(c => ({ kind: 'prereq', from: c.key, to: first.key }));
  a.trace.s1 = { [first.key]: CONCEPTS.map(c => ({ ...c, depth: 1, stage: 'none', unitTitle: '光' })) };
  const classRequest = buildClassData(args);
  const student = buildStudentData({ ...args, sid: 's1' });
  const ask = buildAskData({ classRequest, question: '光' });
  for (const [kind, { data }] of [['class', classRequest], ['student', student], ['ask', ask]]) {
    const d = data.context ?? data;
    assert.equal(d.truncated, true);
    assert.equal(d.unit.title.length, LIMITS.materialMax);
    assert.equal(d.concepts.length, LIMITS.conceptsMax);
    assert.equal((d.prereqs ?? d.trace).length, LIMITS.conceptsMax);
    assert.equal(d.reflections.length, LIMITS.lessonsMax);
    assert.equal(d.reflections[0].lesson, LIMITS.lessonsMax);
    assert.equal(d.reflections.at(-1).lesson, 1);
    if (d.lessons) assert.equal(d.lessons[0].index, 1);
    assert.equal((await send({ payload: { token, kind, data } })).status, 200);
  }
});

for (const [n, prefix, stored, sent] of [
  [3, '', '3番', '生徒A'],
  [103, '', '103番', '生徒A'],
  [23, '問12', '問12 23番', '問（番）'],
  [103, '問1', '問1 103番', '問（番）'],
  [23, '問１２', '問１２ 23番', '問（番）']
]) {
  test(prefix + '生徒Aを' + n + '番で保存してもAIに番号を戻さない', async () => {
    const source = createDemoSource({ now: () => now });
    const classRequest = buildClassData(manyLessons(1, 1));
    const numberOf = () => n;
    const request = buildAskData({ classRequest, question: '光', numberOf });
    const raw = { answer: [{ ...finding, text: prefix + '生徒A目線で考える' }] };
    const answer = toStored(cleanResult('ask', raw, request.data), request.labels, numberOf);
    await source.saveChat('class1', 'light', { id: 'q-test', at: now, question: '光', answer });
    const history = await source.loadChat('class1', 'light');
    const { data } = buildAskData({ classRequest, history, question: '続き', numberOf });
    const { status, calls } = await send({ payload: { token, kind: 'ask', data } });
    assert.equal(status, 200);
    const { input } = JSON.parse(calls[1].options.body);
    assert.doesNotMatch(input, /[0-9０-９]\s*番/);
    assert.equal(JSON.parse(input).history[0].answer, sent + '目線で考える');
    assert.equal(answer.answer[0].text, stored + '目線で考える');
  });
}

test('古い履歴の4けた以上の番号は全角・空白も含めて丸ごと伏せる', async () => {
  const source = createDemoSource({ now: () => now });
  const classRequest = buildClassData(manyLessons(1, 1));
  const answer = { answer: [{ ...finding, text: '問1223番目線' }] };
  await source.saveChat('class1', 'light', { id: 'q-test', at: now, question: '００ ２　３ 番、12345番', answer });
  const history = await source.loadChat('class1', 'light');
  const { data } = buildAskData({ classRequest, history, question: '続き', numberOf: () => 23 });
  const { status, calls } = await send({ payload: { token, kind: 'ask', data } });
  assert.equal(status, 200);
  const { input } = JSON.parse(calls[1].options.body);
  assert.doesNotMatch(input, /[0-9０-９]\s*番/);
  assert.deepEqual(JSON.parse(input).history, [{ question: '（番）、（番）', answer: '問（番）目線' }]);
});

test('授業1001件でも最新の振り返りを3種類とも送って根拠にできる', async () => {
  const args = manyLessons(1001, 1, '題'.repeat(LIMITS.materialMax + 1));
  const classRequest = buildClassData(args);
  const student = buildStudentData({ ...args, sid: 's1' });
  const ask = buildAskData({ classRequest, question: '光' });
  for (const [kind, { data }] of [['class', classRequest], ['student', student], ['ask', ask]]) {
    const { key, lesson } = (data.context ?? data).reflections[0];
    assert.equal(lesson, 1000);
    assert.match(key, /:1000$/);
    const field = kind === 'class' ? 'lesson' : kind === 'ask' ? 'answer' : 'findings';
    const raw = { ...results[kind], [field]: [{ ...(kind === 'class' ? results.class.lesson[0] : { ...finding, kind: 'fact' }), evidence: [key] }] };
    assert.deepEqual(cleanResult(kind, raw, data)[field][0], raw[field][0]);
    assert.match(evidenceLink(key).label, /授業1001）/);
    assert.equal((await send({ payload: { token, kind, data } })).status, 200, kind);
  }
});

test('授業番号は鍵・振り返り・授業の一覧で9999まで受け付ける', async () => {
  const { data } = buildClassData(manyLessons(1, 1));
  data.lessons[0].index = data.reflections[0].lesson = 9999;
  data.reflections[0].key = 'r:生徒A:9999';
  assert.equal((await send({ payload: { token, kind: 'class', data } })).status, 200);
  for (const [row, field, value] of [[data.lessons[0], 'index', 10000],
    [data.reflections[0], 'lesson', 10000], [data.reflections[0], 'key', 'r:生徒A:10000']]) {
    const before = row[field];
    row[field] = value;
    await fails({ payload: { token, kind: 'class', data } }, 400, 'bad');
    row[field] = before;
  }
});

test('予定と準備メモは許した欄だけを渡し、長すぎる文や伏せていない文を断る', async () => {
  const plan = '⟦2⟧、⟦⟦2⟧⟧、⟦2⟧B';
  const memo = { ...results.class, summary: [plan], roster: { 3: 's99-003' },
    students: [{ ...results.class.students[0], sid: 's99-003' }], plan, people: 1, v: 2 };
  const payload = { token, kind: 'ask', data: { ...ask, memo } };
  for (const request of [{ ...body, data: { ...body.data, plan } }, payload]) {
    const { calls, status } = await send({ payload: request });
    assert.equal(status, 200);
    const sent = JSON.parse(JSON.parse(calls[1].options.body).input);
    assert.equal((sent.memo ?? sent).plan, plan);
    if (sent.memo) {
      assert.deepEqual(sent.memo.summary, [plan]);
      assert.equal(sent.memo.students[0].seen, '例');
      assert.doesNotMatch(JSON.stringify(sent.memo), /evidence|people|"v"|roster|sid|s99-/);
    }
  }
  for (const text of ['s99-111', '0123456789', 'a@example.test', 'あ'.repeat(601)]) {
    await fails({ payload: { ...body, data: { ...body.data, plan: text } } }, 400, 'bad', 0);
    await fails({ payload: { ...payload, data: { ...ask, memo: { ...memo, summary: [text] } } } }, 400, 'bad', 0);
  }
});

test('授業の疑問から作った発問の相談は既存の Worker の検証を通る', async () => {
  const a = analyze({ index, classData, unitId: 'light', lessonId: 'lesson5', now });
  const { data } = buildPrompt({ index, classData, analysis: a }, a.students[0].sid, 'どこに像ができる？');
  const { status } = await send({ payload: { token, kind: 'ask', data } });
  assert.equal(status, 200);
});
