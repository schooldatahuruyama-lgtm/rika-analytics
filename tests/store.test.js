import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../js/config.js';
import { UNITS } from '../js/map-data.js';
import { SourceError } from '../js/repo.js';
import { createStore, gradeOfClassName } from '../js/store.js';

function setup(analyze = ({ unitId, classData }) => ({ unitId, classData })) {
  const index = {
    classes: {
      old: { year: 2025, name: '３年1組' },
      b: { year: 2026, name: '2年10組' },
      a: { year: 2026, name: '2年2組' }
    },
    classUnit: { a: 'sound' }
  };
  const clock = { time: Date.now() }, reads = [];
  const source = {
    async loadIndex() { return index; },
    async loadClass(classId) {
      reads.push(classId);
      const entries = ['reflect-law', 'reflect-law', 'ohm'].map(conceptId => ({
        conceptId, at: new Date(clock.time).toISOString(), problemId: 'p', correct: true
      }));
      return { classId, logs: classId === 'old' ? {} : { s: { entries } } };
    }
  };
  const store = createStore({
    source, analyze,
    now: () => clock.time, config: CONFIG,
    setInterval(fn, ms) { clock.tick = fn; clock.ms = ms; return fn; },
    clearInterval(id) { if (id === clock.tick) clock.tick = null; }
  });
  return { store, state: store.state, clock, source, reads };
}

test('クラス名の最初の数字を読む', () => {
  for (const [name, grade] of [['1年2組', 1], ['中２年', 2], ['３組', 3], ['4年1組', null], ['特別', null]]) {
    assert.equal(gradeOfClassName(name), grade);
  }
});

test('最新の年度・名前順・指定単元 → 解答の多い単元 → 学年の先頭', async () => {
  const { store, state, reads } = setup();
  await store.start();
  assert.equal(state.status, 'ready');
  assert.deepEqual(state.years, [2026, 2025]);
  assert.deepEqual([state.year, state.classId, state.unitId], [2026, 'a', 'sound']);
  await store.selectClass('b');
  assert.equal(state.unitId, 'light');
  store.selectUnit('force');
  assert.equal(state.analysis.unitId, 'force');
  assert.equal(state.analysis.classData, state.classData);
  await store.selectYear(2025);
  assert.equal(state.unitId, UNITS.find(u => u.grade === 3).id);
  assert.deepEqual(reads, ['a', 'b', 'old']);
});

test('自動更新を重ねず、手で選んだ単元を保ち、停止できる', async () => {
  const { store, state, clock, reads } = setup();
  await store.start();
  assert.equal(clock.ms, CONFIG.refreshMs);
  store.selectUnit('light');
  clock.time += clock.ms;
  const pending = clock.tick();
  assert.equal(state.refreshing, true);
  await store.refresh();
  await pending;
  assert.equal(state.refreshing, false);
  assert.equal(state.loadedAt, clock.time);
  assert.equal(state.unitId, 'light');
  assert.deepEqual(reads, ['a', 'a']);
  store.stop();
  assert.equal(clock.tick, null);
});

test('更新の通信失敗では結果と時刻を保ち、復帰したら案内を消す', async () => {
  const { store, state, source, clock } = setup();
  await store.start();
  const { analysis, loadedAt } = state;
  const loadClass = source.loadClass;
  source.loadClass = async () => { throw new SourceError('offline'); };
  clock.time += clock.ms;
  await store.refresh();
  assert.equal(state.analysis, analysis);
  assert.equal(state.loadedAt, loadedAt);
  assert.equal(state.status, 'ready');
  assert.ok(state.notices.length);
  source.loadClass = loadClass;
  await store.refresh();
  assert.deepEqual(state.notices, []);
});

for (const kind of ['signed-out', 'expired', 'not-teacher']) {
  test(kind + ' ではクラスを読まない', async () => {
    const { store, state, source, reads } = setup();
    source.loadIndex = async () => { throw new SourceError(kind); };
    await store.start();
    assert.equal(state.status, kind === 'expired' ? 'signed-out' : kind);
    assert.deepEqual(reads, []);
  });
}

test('更新時にログアウトが分かったら前のクラスを残さない', async () => {
  const { store, state, source } = setup();
  await store.start();
  source.loadIndex = async () => { throw new SourceError('signed-out'); };
  await store.refresh();
  assert.equal(state.status, 'signed-out');
  assert.equal(state.analysis, null);
  assert.equal(state.classData, null);
});

test('A → B → C は重ねずに読み、B を表示せず最後の単元を使う', async () => {
  const { store, source, state, reads } = setup();
  (await source.loadIndex()).classes.c = { year: 2026, name: '2年11組' };
  await store.start();
  const shown = [];
  store.subscribe(s => shown.push(s.classId));
  const first = store.selectClass('b');
  store.selectYear(2025);
  store.selectClass('c');
  store.selectUnit('force');
  assert.deepEqual(reads, ['a', 'b']);
  await first;
  assert.deepEqual(reads, ['a', 'b', 'c']);
  assert.ok(!shown.includes('b'));
  assert.deepEqual([state.classId, state.analysis.unitId], ['c', 'force']);
});

test('自動更新中も最後のクラスや年度の選択を受け付ける', async () => {
  const { store, state } = setup();
  await store.start();
  const refresh = store.refresh();
  store.selectClass('b');
  await refresh;
  assert.equal(state.classId, 'b');
  const next = store.refresh();
  store.selectYear(2025);
  await next;
  assert.equal(state.classId, 'old');
});

for (const method of ['loadIndex', 'loadClass']) {
  test(method + ' の拒否で前の分析を隠す', async () => {
    const { store, source, state } = setup();
    await store.start();
    source[method] = async () => { throw new SourceError('denied'); };
    await store.refresh();
    assert.equal(state.status, method === 'loadIndex' ? 'not-teacher' : 'error');
    assert.equal(state.analysis, null);
    assert.equal(state.classData, null);
    if (method === 'loadClass') assert.equal(state.error, 'このクラスの記録を読む許可がありません。');
  });
}

test('ログアウト時は消去前に分析を隠し、消去失敗を知らせる', async () => {
  const { store, source, state } = setup();
  await store.start();
  let hidden;
  source.loadIndex = async () => { throw new SourceError('signed-out'); };
  source.clearLocal = async () => {
    hidden = state.status === 'signed-out' && !state.analysis && !state.classData;
    throw new SourceError('local');
  };
  await store.refresh();
  assert.equal(hidden, true);
  assert.deepEqual(state.notices, ['この端末に取り置いた記録を消せませんでした。ブラウザの設定から、このサイトのデータを消してください。']);
});

test('クラスの拒否後に次の選択が待っていても前の分析を残さない', async () => {
  const { store, state, source } = setup();
  await store.start();
  let hidden;
  source.loadClass = async id => {
    if (id === 'a') throw new SourceError('denied');
    hidden = !state.analysis && !state.classData;
    return { classId: id };
  };
  const loading = store.refresh();
  store.selectClass('b');
  await loading;
  assert.equal(hidden, true);
  assert.equal(state.classId, 'b');
});

test('更新や組の変更の通信失敗では前の組で最後に選んだ単元を出す', async () => {
  for (const method of ['loadIndex', 'loadClass']) {
    const { store, source, state } = setup();
    await store.start();
    const { classData } = state;
    source[method] = async () => { throw new SourceError(method === 'loadIndex' ? 'offline' : 'server'); };
    const loading = method === 'loadIndex' ? store.refresh() : store.selectClass('b');
    store.selectUnit('force');
    await loading;
    assert.deepEqual([state.classId, state.unitId, state.analysis.unitId], ['a', 'force', 'force']);
    assert.equal(state.analysis.classData, classData);
    assert.deepEqual(state.notices, ['読みこめなかったため、前の結果を出しています。']);
    assert.equal(state.refreshing, false);
  }
});

test('通信失敗後の再分析に失敗したら前の結果を保ち、次の更新に単元の選択を持ち越さない', async () => {
  let fail = false;
  const { store, state, source, reads } = setup(({ unitId }) => {
    if (fail) throw new Error('分析失敗');
    return { unitId };
  });
  await store.start();
  const { analysis } = state;
  const loadClass = source.loadClass;
  source.loadClass = async () => { throw new SourceError('offline'); };
  fail = true;
  const loading = store.refresh();
  store.selectUnit('force');
  await loading;
  assert.equal(state.refreshing, false);
  assert.equal(state.unitId, 'sound');
  assert.equal(state.analysis, analysis);
  fail = false;
  source.loadClass = loadClass;
  store.selectUnit('sound');
  assert.notEqual(state.analysis, analysis);
  await store.refresh();
  assert.deepEqual(reads, ['a', 'a']);
  assert.deepEqual([state.unitId, state.analysis.unitId], ['sound', 'sound']);
});

test('最初の描画に失敗しても他の購読先と次の更新が動く', async t => {
  const { store, reads } = setup();
  const errors = [], seen = [];
  t.mock.method(console, 'error', (...args) => errors.push(args));
  store.subscribe(() => { if (!reads.length) throw new TypeError('表示しない文'); });
  store.subscribe(s => seen.push(s.status));
  await store.start();
  await store.refresh();
  assert.deepEqual(reads, ['a', 'a']);
  assert.equal(seen[0], 'loading');
  assert.deepEqual(errors, [['TypeError']]);
});

test('一覧と途中で選んだ組の成否を分けて返す', async () => {
  const { store, source } = setup();
  assert.deepEqual(await store.refresh(), { indexOk: true, classOk: true });
  source.loadIndex = async () => { throw new SourceError('offline'); };
  const loading = store.refresh();
  store.selectClass('b');
  assert.deepEqual(await loading, { indexOk: false, classOk: true });
});

test('別の uid の先生確認が通信エラーでも、通信前に前の分析と名簿を消す', async () => {
  const { store, state, source } = setup();
  let uid = 'teacher';
  source.uid = () => uid;
  await store.start();
  const order = [];
  source.clearLocal = async () => { order.push(['clear', state.analysis, state.classData]); };
  uid = 'other';
  source.loadIndex = async () => { order.push('read'); throw new SourceError('offline'); };
  await store.refresh();
  assert.deepEqual(order, [['clear', null, null], 'read']);
  assert.equal(state.status, 'error');
  assert.equal(state.index, null);
  assert.equal(state.analysis, null);
  assert.equal(state.classData, null);
});

test('更新中のログアウト後に古い応答が届いても結果を戻さない', async () => {
  const { store, state, source } = setup();
  source.uid = () => 'teacher';
  await store.start();
  const pending = Promise.withResolvers();
  source.loadClass = () => pending.promise;
  const loading = store.selectClass('b');
  source.uid = () => null;
  source.loadIndex = async () => { throw new SourceError('signed-out'); };
  await store.refresh();
  pending.resolve({ classId: 'b' });
  await loading;
  assert.equal(state.status, 'signed-out');
  assert.equal(state.classData, null);
});

test('取り置きの消去結果を知らせ、練習では消去しない', async () => {
  const { store, state, source } = setup();
  await store.start();
  let calls = 0;
  source.clearLocal = async () => { if (++calls > 1) throw new Error(); };
  await store.clearLocal();
  assert.ok(state.notices.includes('この端末に取り置いた記録を消しました。'));
  await store.clearLocal();
  assert.match(state.notices.join(''), /消せませんでした/);
  source.demo = true;
  await store.clearLocal();
  assert.ok(state.notices.includes('練習モードでは、端末に記録を取り置いていません。'));
  assert.equal(calls, 2);
});

test('一覧の世代は更新中に選んだ組まで引きつぎ、その後の切り替えには使わない', async () => {
  const { store, source } = setup();
  const index = await source.loadIndex();
  Object.defineProperty(index, 'generation', { value: 0 });
  const generations = [];
  const loadClass = source.loadClass;
  source.loadClass = (id, options) => {
    generations.push(options.generation);
    return loadClass(id);
  };
  const loading = store.refresh();
  store.selectClass('b');
  await loading;
  await store.selectClass('a');
  assert.deepEqual(generations, [0, 0, undefined]);
});
