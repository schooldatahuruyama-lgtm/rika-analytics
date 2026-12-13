import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONFIG } from '../js/config.js';
import { analyze } from '../js/analysis.js';
import { createDemoSource } from '../js/demo/demo-source.js';
import { buildClassData, buildStudentData, buildAskData } from '../js/ai-logic.js';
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
const env = { DATABASE_URL: 'https://database.invalid', OPENAI_API_KEY: 'fake-test-key', OPENAI_MODEL: 'fake-model' };
const uid = 'FakeTeacher123';
const fakeToken = user_id => 'fake.' + Buffer.from(JSON.stringify({ user_id })).toString('base64url') + '.fake';
const token = fakeToken(uid);
const body = { token, kind: 'class', data: classRequest.data };
const completed = { status: 'completed', output: [{ type: 'reasoning' }, { content: [
  { type: 'output_text', text: '{"findings":' }, { type: 'output_text', text: '[]}' }
] }] };

async function send({ method = 'POST', path = '/ai', from = origin, headers, raw, payload = body,
  settings, teacher = () => Response.json(true), ai = () => Response.json(completed) } = {}) {
  const calls = [];
  const request = new Request('https://worker.invalid' + path, {
    method, headers: { Origin: from, ...headers }, body: method === 'POST' ? raw ?? JSON.stringify(payload) : undefined
  });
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
  assert.deepEqual(LIMITS, CONFIG.ai);
  assert.doesNotMatch(readFileSync(new URL('../worker/ai-worker.js', import.meta.url), 'utf8'), /console\s*\./);
});

test('許した住所だけに CORS の見出しを返す', async () => {
  for (const method of ['POST', 'OPTIONS']) {
    const { headers } = await fails({ method, from: origin + '.invalid' }, 403, 'denied', 0);
    assert.equal(headers.has('Access-Control-Allow-Origin'), false);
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
    extra.secret = 'fake-secret';
    (extra.context ?? extra).reflections[0].name = 'fake-name';
    const settings = kind === 'ask' ? { AI_URL: 'https://ai.invalid/custom' } : {};
    const { status, value, calls } = await send({ payload: { token, kind, data: extra }, settings });
    assert.equal(status, 200);
    assert.deepEqual(value, { ok: true, result: { findings: [] }, model: env.OPENAI_MODEL });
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
    assert.ok(sent.max_output_tokens > 0);
    assert.equal(sent.text.format.type, 'json_schema');
    assert.equal(sent.text.format.strict, true);
    assert.equal(sent.text.format.schema.additionalProperties, false);
    assert.match(sent.instructions, /未測定/);
  }
});

test('AI の失敗は決めたエラーだけを返す', async () => {
  for (const status of [401, 403, 429, 500]) {
    await fails({ ai: () => new Response('fake-private', { status }) }, status === 429 ? 503 : 502,
      status === 429 ? 'ai-busy' : status === 500 ? 'ai-failed' : 'ai-key', 2);
  }
  for (const ai of [() => { throw Error(env.OPENAI_API_KEY); }, () => new Response('bad'),
    () => Response.json({ ...completed, status: 'incomplete' }),
    () => Response.json({ ...completed, output: [...completed.output, { content: [{ type: 'refusal' }] }] }),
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
