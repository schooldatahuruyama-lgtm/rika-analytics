import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../js/config.js';
import { UNITS } from '../js/map-data.js';
import { SourceError } from '../js/repo.js';
import { createStore, gradeOfClassName } from '../js/store.js';

function setup() {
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
    source, analyze: ({ unitId, classData }) => ({ unitId, classData }),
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
