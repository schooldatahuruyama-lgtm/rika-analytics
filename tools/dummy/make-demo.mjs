// 固定の種と架空の出席番号で練習用の記録を作る
// ここの数は、判定の基準ではなく、架空のデータの中身
import { pathToFileURL } from 'node:url';
import { writeFile } from 'node:fs/promises';
import { conceptsOfUnit, unitById } from '../../js/map-data.js';
import { CONFIG } from '../../js/config.js';
import { PROBLEMS } from '../../js/problem-data.js';

const baseDate = '2026-12-11';
const year = 2026;
const day = 86400000;
const base = Date.parse(baseDate + 'T10:00:00+09:00');
const lightReflections = {
  lesson4: {
    2: { learned: '水面ではね返る光の道筋を観察した。', question: '水面が波打つとどうなるんだろう。' },
    5: { learned: '光を当てる角度を変えると、空気側の光が消えた。', question: '水から空気に出るときだけ全反射が起こるの？' },
    8: { learned: 'ある角度から光が全部はね返った。', question: '全反射が始まる角度はどの物質でも同じですか？' },
    11: { learned: '光を閉じ込められることが分かった。', question: '光ファイバーの中で光はどう進んでいますか？' },
    14: { learned: '水面の上が見えなくなる向きがあった。', question: '水の中から見上げると、水面が鏡のように見えるのはなぜ？' }
  },
  lesson5: {
    1: { learned: 'スクリーンに上下が逆の像が映った。', question: '物を近づけると急に映らなくなるのはなぜ？' },
    4: { learned: '虫眼鏡で見たときと違って、矢印が逆向きになった。', question: 'どうしてスクリーンに映る像は上下左右が逆になるの？' },
    7: { learned: 'レンズを通る光が集まるところがあった。', question: 'レンズの上半分を隠したら、像も半分になるのかな？' },
    10: { learned: 'レンズによって像が映る場所が変わっていた。', question: '焦点距離はレンズの厚さで変わりますか？' },
    13: { learned: '物体を遠ざけると、映る像は小さくなった。', question: '像が物体と同じ大きさになる場所はどこですか？' },
    16: { learned: '近くの文字を虫眼鏡で見ると大きく見えた。', question: '虫眼鏡で大きく見える像をスクリーンに映せますか？' }
  },
};

const notes = {
  light: [
    ['光の進み方', '穴を一直線にしたときだけ光が見えた。', '霧の日はどうして光の道が見えるのかな。'],
    ['鏡での反射', '角度は鏡からじゃなくて垂直な線から測ると分かった。', 'でこぼこの面でも反射の法則は同じ？'],
    ['鏡の中の像', '鏡の奥にも同じ距離だけ離れて像ができた。', '鏡を半分隠すとどこまで見えるのかな。'],
    ['水と光', '水に入れたストローが曲がって見えるのは屈折のせいだった。', '油に入れても同じ角度に曲がる？'],
    ['全反射', '水の中から当てると光が全部はね返る角度があった。', '水面が波打つとどうなるんだろう。'],
    ['凸レンズの実験', 'スクリーンに上下が逆の像が映った。', '物を近づけると急に映らなくなるのはなぜ？']
  ],
  electricity: [
    ['回路を作る', '電流計は直列で電圧計は並列につないだ。', '電圧計の中にも電流が流れている？'],
    ['枝分かれする回路', '分かれた電流を足すと元の電流とほぼ同じになった。', '豆電球が違うと分かれ方も変わる？'],
    ['電圧と電流', '電圧を倍にすると電流もほぼ倍になった。', '電熱線が熱くなっても比例するのかな。'],
    ['電力と発熱', '同じ時間なら電力が大きい方が水温が上がった。', '水の量を倍にしたら温度の上がり方は半分？'],
    ['磁石とコイル', '磁石を動かす向きを変えると針が逆に振れた。', 'コイルをもっと巻くと針は大きく振れる？'],
    ['放射線の利用', '物を通り抜ける性質を検査に使うと分かった。', '種類によって通り抜けやすい物も違う？']
  ]
};

function makeLessons(unitId, extra) {
  const lessons = {};
  for (const [i, [title]] of notes[unitId].entries()) {
    const date = new Date(base - (5 - i) * 7 * day).toISOString().split('T')[0];
    lessons['lesson' + i] = { date, title, unitId };
  }
  if (extra) lessons.extra = { date: baseDate, title: '身近な道具を調べる', unitId: 'tools' };
  return lessons;
}

export function buildDemoFileText() {
  let seed = 99;
  function random() {
    seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
    return seed / 2 ** 32;
  }

  const index = {
    classes: {}, units: {}, classUnit: {},
    cloudMap: { links: {}, removed: {}, unitOf: {} }, mapWritable: true
  };
  const classes = {};
  // 先頭の項目は初めの 2 問を難しくする。ほかの項目は人と項目で正答率を変える
  function answers(number, i) {
    if (number <= 3) return [true, true, true, true];
    if (number === 4) return [false, false, true, true];
    if (number <= 6) return [false, false, false, false];
    if (number === 7) return [true];
    const rate = random();
    return Array.from({ length: 4 }, (_, j) => (i !== 0 || j >= 2) && random() < rate);
  }

  function makeLog(sid, number, groups) {
    const h = [];
    const { retryRate, retryCorrectRate, retryDelayMs, extraRate, extraDelayMs } = CONFIG.demo;
    for (const [i, { conceptId, ids, retryPool, checks }] of groups.entries()) {
      const start = 39 - Math.round(i * 24 / (groups.length - 1));
      const days = number === 3 ? [3, 2, 1, 0] : [start, start - 1, start - 8, start - 15];
      const results = answers(number, i);
      const phases = ['main', 'main', 'review', 'review'];
      if (results.length === days.length && random() < extraRate) {
        phases.push(i % 2 ? 'check' : 'review');
        results.push(results.at(-1));
      }
      for (const [j, correct] of results.entries()) {
        const unknown = sid === 's99-009' && !h.length;
        const phase = phases[j];
        const pool = phase === 'check' ? checks : ids;
        const problemId = pool[j % pool.length];
        const ago = days[j] ?? days.at(-1);
        const at = base - ago * day + i * 60000 + (j === days.length ? extraDelayMs : 0);
        const entry = {
          eid: sid + '-' + h.length, at: new Date(at).toISOString(),
          sessionId: sid + '-' + ago, attempt: 1, stageId: phase === 'review' ? '' : problemId.split('-').slice(0, -1).join('-'),
          problemId, conceptId: unknown ? 'demo-extra' : conceptId, correct, phase
        };
        h.push(entry);
        if (!correct && !unknown && random() < retryRate) {
          h.push({
            ...entry, eid: sid + '-' + h.length, at: new Date(at + retryDelayMs).toISOString(),
            problemId: retryPool[j % retryPool.length], correct: random() < retryCorrectRate, phase: 'retry'
          });
        }
      }
    }
    const texts = [JSON.stringify({ h, x: [] })];
    if (sid === 's99-008') texts.push('{');
    return texts;
  }

  let serial = 0;
  function makeClass(classId, name, unitId, count) {
    index.classes[classId] = { year, name };
    index.units[unitId] = { year, name: unitById(unitId).title, order: 1 };
    index.classUnit[classId] = unitId;
    const groups = conceptsOfUnit(unitId).map(c => {
      const ids = Object.keys(PROBLEMS).filter(id => PROBLEMS[id].c === c.key);
      return {
        conceptId: c.conceptId, ids: ids.filter(id => /-p\d+$/.test(id)),
        retryPool: ids.filter(id => /-r\d+$/.test(id)), checks: ids.filter(id => /-k\d+$/.test(id))
      };
    });
    const lessons = makeLessons(unitId, unitId === 'light');
    const members = {}, uids = {}, records = {}, logs = {};
    for (let number = 1; number <= count; number++) {
      const suffix = String(++serial).padStart(3, '0');
      const sid = 's99-' + suffix;
      members[sid] = number;
      uids[sid] = number === 16 ? null : 'demo-uid-' + suffix;
      if (uids[sid]) logs[sid] = makeLog(sid, number, groups);
      for (const [i, [, learned, question]] of notes[unitId].entries()) {
        const id = 'lesson' + i;
        const level = number === 1 ? 2 : number === 5 ? 4 : number === 7 ? 3 : 2 + Math.floor(random() * 3);
        const updatedAt = Date.parse(lessons[id].date + 'T11:00:00+09:00');
        const row = (records[id] ??= {});
        row[sid] = { level, updatedAt };
        if ((number + i) % 3 === 0) {
          const sample = unitId === 'light' && lightReflections[id]?.[number];
          Object.assign(row[sid], sample || { learned, question });
        }
      }
    }
    classes[classId] = { classId, loadedAt: base, members, uids, lessons, records, logs, problems: [] };
  }

  makeClass('class1', '1年1組', 'light', 16);
  makeClass('class2', '2年1組', 'electricity', 14);
  index.units.tools = { year, name: '暮らしの中の道具', order: 2 };
  const data = JSON.stringify({ index, classes, baseDate }, null, 2);
  return '// tools/dummy/make-demo.mjs が作った練習用の記録。手で直さない。\nexport const DEMO = ' + data + ';\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await writeFile(new URL('../../js/demo/demo-data.js', import.meta.url), buildDemoFileText());
}
