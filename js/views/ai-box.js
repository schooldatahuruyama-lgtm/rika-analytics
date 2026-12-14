import { CONFIG, stageInfo } from '../config.js';
import { evidenceLink, mapMemoText, replaceMemoMarks } from '../ai-logic.js';
import { routeHash } from '../router.js';
import { axisText, formatDate, gapLabel, lessonLines } from '../view-logic.js';
import { el } from '../lib/dom.js';

const messages = {
  'ai-config': 'AI の設定がまだ終わっていません（docs/setup/ai.md）。',
  'ai-key': 'AI の鍵が使えませんでした。鍵を確かめてください（docs/setup/ai.md）。',
  'ai-busy': 'AI が混んでいます。少し待ってから、もう一度押してください。',
  'ai-failed': 'AI から答えをもらえませんでした。もう一度押してください。',
  offline: 'AI に届きませんでした。あとで「作り直す」を押してください。',
  denied: '先生として確かめられませんでした。授業ログに先生としてログインし直してください。',
  bad: '送る内容が大きすぎるか、形が合いませんでした。'
};

export function aiMessage(kind) {
  if (kind === 'toobig') return messages.bad;
  return Object.hasOwn(messages, kind) ? messages[kind] : messages['ai-failed'];
}

const sections = {
  unit: '単元', concepts: '学習項目と人数', problems: '問題と正答率', weeks: '週ごと',
  prereqs: '前提', lessons: '授業', reflections: '振り返り', truncated: '振り返りの省略',
  wrongProblems: 'まちがえた問題', trace: 'さかのぼりの候補', selfEval: '自己評価',
  plan: '次の授業の予定', memo: '前に作った準備メモ', question: '先生の質問', history: 'これまでのやりとり'
};
const labels = {
  title: '名前', grade: '教材の学年', key: '項目の記号', counts: '段階ごとの人数', understoodRate: '理解以上の割合',
  concept: '項目の記号', text: '問題文', n: '解答人数', rate: '正答率', end: '週の終わり', avg: '平均点',
  unitTitle: '単元名', index: '授業の番号', date: '日付', student: '呼び名', lesson: '授業の番号',
  level: '自己評価', learned: '分かったこと', question: '疑問', memo: 'メモ', stage: '段階', score: '点',
  count: '出題数', firstTryCount: '初回の数', firstTryCorrect: '初回の正答数', retryCount: 'やり直しの数',
  retryCorrect: 'やり直しの正答数', retained: '定着の確認', targets: '関係する項目', gap: '実際とのずれ', answer: '答え'
};

function valueOf(field, value) {
  if (value == null) return '—（データなし）';
  if (typeof value === 'boolean') return value ? 'あり' : 'なし';
  if (field === 'lesson' || field === 'index') return `${value + 1} 回目の授業（送る番号 ${value}）`;
  if (field === 'counts') return Object.entries(value).map(([id, n]) => stageInfo(id).label + ' ' + n + ' 人').join('、');
  if (field === 'stage') return stageInfo(value).label;
  if (field === 'gap') return gapLabel(value) || value;
  if (field === 'understoodRate' || field === 'rate') return value + '%';
  if (Array.isArray(value)) return value.join('、') || 'なし';
  return value === '' ? '（空欄）' : value;
}

function reflection(row) {
  const { student, lesson, level, ...fields } = row;
  const text = ['learned', 'question', 'memo'];
  const entries = Object.entries(fields);
  return el('li', { class: 'lesson' },
    el('strong', {}, student ?? 'この生徒',
      lesson != null && '・' + valueOf('lesson', lesson), '・自己評価 ', valueOf('level', level)),
    entries.filter(([key]) => text.includes(key)).map(([key, value]) =>
      el('div', {}, labels[key], '　', valueOf(key, value))),
    entries.filter(([key]) => !text.includes(key)).map(([key, value]) =>
      el('div', {}, el('small', {}, labels[key] ?? key, '　', valueOf(key, value)))));
}

function previewRows(name, rows) {
  if (!rows.length) return 'なし';
  return el('ul', {}, rows.map(row => {
    if (name === 'reflections') return reflection(row);
    if (typeof row !== 'object') return el('li', {}, valueOf(name, row));
    return el('li', {}, el('table', { class: 'records' }, el('tbody', {},
      Object.entries(row).map(([key, v]) => el('tr', {},
        el('th', { scope: 'row' }, name === 'history' && key === 'question' ? '質問' : labels[key] ?? key),
        el('td', {}, valueOf(key, v)))))));
  }));
}

function overview(context) {
  const names = { concepts: '学習項目', problems: '問題', wrongProblems: 'まちがえた問題',
    weeks: '週', prereqs: '前提', trace: 'さかのぼりの候補', lessons: '授業', reflections: '振り返り' };
  return Object.entries(names).filter(([name]) => Array.isArray(context[name]))
    .map(([name, label]) => label + ' ' + context[name].length).join('・');
}

const studentKinds = {
  lost: '分かっていない可能性がある', misconception: 'まちがって覚えている可能性がある', support: '手立てがあるとよい'
};

function previewMemo(memo) {
  const names = {
    plan: sections.plan, summary: 'クラスのようす', lesson: '次の授業に入れること', title: '見出し',
    why: 'なぜ', prep: '準備', steps: '進め方', teacher: '先生', students: '生徒', ask: '問いかけ',
    check: '見届けること', improvements: '教材・教え方の改善', target: '変える物', change: '変え方',
    reason: 'なぜ', kind: '種類', seen: '見えること', action: '手立て', truncated: '準備メモの一部を省略'
  };
  function show(value, field) {
    if (Array.isArray(value)) return value.length ? el('ul', {}, value.map(row => el('li', {}, show(row)))) : 'なし';
    if (value && typeof value === 'object') return el('div', {}, Object.entries(value).map(([key, item]) =>
      el('div', {}, el('strong', {}, names[key] ?? labels[key] ?? key, '　'), show(item, key))));
    if (field === 'kind') return studentKinds[value] + '（' + value + '）';
    return valueOf(field, value);
  }
  const key = 'ai-preview:memo';
  const details = el('details', { 'data-open-key': key },
    el('summary', { 'data-focus-key': key }, sections.memo), show(memo));
  details.open = true;
  return details;
}

// 質問の中のクラスのデータも含め、閉じた欄もすべて作る。呼び名の対応表は受け取らない。
function preview(data) {
  const { context, ...other } = data;
  const fields = { ...context, ...other };
  const first = ['plan', 'question', 'memo', 'history', 'reflections', 'truncated'];
  const nodes = [el('h3', {}, 'ここを確かめてください（生徒や先生が書いた文）')];
  for (const name of first) {
    if (!Object.hasOwn(fields, name)) continue;
    const value = fields[name];
    if (name === 'memo') nodes.push(previewMemo(value));
    else nodes.push(el('h4', {}, sections[name]), previewRows(name, Array.isArray(value) ? value : [value]));
  }
  nodes.push(el('h3', {}, '数や教材の文（名前は入りません）'));
  for (const [name, value] of Object.entries(fields)) {
    if (first.includes(name)) continue;
    const title = name === 'concepts' && data.selfEval ? '学習項目と段階' : sections[name] ?? name;
    const rows = Array.isArray(value) ? value : [value];
    const key = 'ai-preview:' + name;
    nodes.push(el('details', { 'data-open-key': key },
      el('summary', { 'data-focus-key': key }, title, '（', rows.length, ' 件）'), previewRows(name, rows)));
  }
  return nodes;
}

export function confirmSend(data, info) {
  const context = data.context ?? data;
  const count = new Set(context.reflections.map(r => r.student)).size;
  const people = data.selfEval ? 'この生徒 1 人分' : '集計 ' + info.students + ' 人・振り返り ' + count + ' 人分';
  return new Promise(resolve => {
    let send = false;
    const title = el('h2', { id: 'ai-title', tabindex: '-1', autofocus: '' }, 'AI に送る内容');
    const dialog = el('dialog', {
      class: 'ai-preview', 'aria-labelledby': 'ai-title', closedby: 'closerequest',
      onKeydown: event => { if (event.key === 'Enter' && event.target?.localName !== 'summary') event.preventDefault(); },
      onClose: () => {
        dialog.remove?.();
        resolve(send);
      }
    },
    el('div', { class: 'ai-preview-body' }, title,
      el('p', {}, '生徒は『生徒A』などの呼び名で送ります。クラス名・出席番号・生徒 ID は送りません。振り返りの文の中に名前が書かれていると、そのまま送られます。下で確かめてください。'),
      el('p', {}, people, '・送る内容は約 ', info.chars, ' 字'),
      el('p', {}, overview(context), context.plan && '・予定あり', data.memo && '・準備メモあり'),
      info.truncated && el('p', { class: 'notices' }, '多いので、新しいものだけを送ります'),
      preview(data)),
    el('div', { class: 'items' },
      el('button', { onClick: () => { send = true; dialog.close(); } }, '送る'),
      el('button', { class: 'secondary', onClick: () => dialog.close() }, 'やめる')));
    document.body.append(dialog);
    dialog.showModal();
    title.focus();
  });
}

const titles = {
  findings: '振り返りから読み取れること', nextLesson: '次の授業の案', reviewQuestions: 'クラス全体の復習問題',
  improvements: '教材・授業方法の改善案', talk: '声かけの案', tasks: '個別の課題', feedback: 'フィードバックの下書き'
};
const groups = {
  class: ['reviewQuestions', 'findings', 'nextLesson', 'improvements'],
  student: ['tasks', 'findings', 'talk', 'feedback']
};
const time = new Intl.DateTimeFormat('ja-JP', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function links(keys, focus, { students = [], sid, roster }) {
  return keys.flatMap((key, i) => {
    const link = evidenceLink(key);
    if (link.type === 'reflection') {
      const [, label, lesson] = key.split(':');
      const id = label === 'この生徒' ? sid : students.find(s => s.label === label)?.sid;
      if (roster && (!id || roster[label.slice(0, -1)] !== id)) {
        return [i ? ' ／ ' : '', '（番号が変わった生徒）の振り返り'];
      }
      if (id) link.route = routeHash('student', { sid: id });
      link.label = label + 'の振り返り（' + (Number(lesson) + 1) + ' 回目の授業）';
    }
    return [i ? ' ／ ' : '', link.route ? el('a', {
      href: link.route, 'data-focus-key': focus + ':ref:' + i
    }, link.label) : link.label];
  });
}

function evidence(row, focus, options) {
  const refs = row.conceptKey ? [row.conceptKey] : row.evidence;
  const keys = Array.isArray(refs) ? refs.filter(k => typeof k === 'string') : [];
  return el('div', {}, '根拠: ', !keys.length && 'なし（AI の考え）', links(keys, focus, options));
}

function folded(key, title, body) {
  return el('details', { 'data-open-key': key }, el('summary', { 'data-focus-key': key }, title), body);
}

function references(rows, key, options) {
  const keys = [...new Set(rows.flatMap(row => row.evidence ?? []).filter(k => typeof k === 'string'))];
  return keys.length ? folded(key, `参考にした記録（${keys.length} 件）`, links(keys, key, options)) : null;
}

function activity(row, i) {
  const { title, before, steps, ask, check } = lessonLines(row);
  const body = el('div', { class: 'lesson' }, el('h4', {}, title), before.map(line => el('p', {}, line)),
    el('strong', {}, '進め方'), el('ol', {}, steps.map(step => el('li', {}, step))),
    ask && el('p', { class: 'prompt' }, ask), check && el('p', {}, check));
  return i ? folded('ai:class:lesson-' + i, 'ほかに入れること: ' + title, body) : body;
}

function copyButton(result) {
  const status = el('span', { role: 'status' });
  async function copy() {
    try {
      await navigator.clipboard.writeText(axisText(result));
      status.textContent = 'コピーしました';
    } catch {
      status.textContent = 'コピーできませんでした。文を長押しして選んでください。';
    }
  }
  return el('div', { class: 'items' },
    el('button', { 'data-focus-key': 'ai:copy', onClick: copy }, '軸 1 をコピー'), status);
}

function studentRow(row, students) {
  const student = students.find(s => s.sid === row.sid);
  return el('div', { class: 'lesson' },
    student ? el('a', { href: routeHash('student', { sid: student.sid }), 'data-focus-key': 'ai:student:' + student.sid },
      student.label) : '（今はこのクラスにいない生徒）',
    row.seen && el('div', {}, '見えること: ', row.seen), row.action && el('div', {}, '手立て: ', row.action));
}

function memoBody(result, options) {
  const roster = result.roster ?? {};
  function label(number) {
    if (!result.roster) return 'ある生徒';
    const student = options.students.find(s => s.label === number + '番' && s.sid === roster[number]);
    return student ? student.label : '（番号が変わった生徒）';
  }
  const { plan, people, truncated, summary, lesson, improvements, students } =
    mapMemoText(result, text => replaceMemoMarks(text, label));
  const changed = Object.entries(roster).some(([number, sid]) =>
    !options.students.some(s => s.label === number + '番' && s.sid === sid));
  return el('div', {},
    changed && el('p', { role: 'alert' }, 'この準備メモを作ったあとで、出席番号が変わった生徒がいます。文の中の番号は、今の生徒とちがうことがあります。作り直してください。'),
    plan && el('p', {}, '予定: ', plan),
    el('section', { class: 'axis' },
      el('h3', {}, '軸 1　次の授業に入れること'),
      el('h4', {}, `クラスのようす（振り返り ${people} 人分から）`),
      truncated && el('small', {}, '（一部の振り返りを使っています）'),
      summary.length ? summary.map(text => el('p', {}, text)) : el('p', {}, '振り返りからは、まだ読み取れませんでした。'),
      lesson.length ? lesson.map(activity) : el('p', {}, '次の授業に入れる案は、まだ作れませんでした。'),
      copyButton(result),
      !!improvements.length && el('h4', {}, '教材・教え方の改善'),
      improvements.map(row => el('p', {}, row.target, ': ', row.change,
        row.reason && el('small', {}, el('br'), 'なぜ: ', row.reason)))),
    el('section', { class: 'axis' },
      el('h3', {}, '軸 2　個別に見ておきたい生徒'),
      el('p', {}, '振り返りの文から AI が読み取った見立てです。決めつけず、生徒の画面で元の振り返りを確かめてください。'),
      Object.entries(studentKinds).flatMap(([kind, title]) => {
        const rows = students.filter(row => row.kind === kind);
        return rows.length ? [el('h4', {}, `${title}（${rows.length} 人）`), ...rows.map(row => studentRow(row, options.students))] : [];
      }),
      !students.length && el('p', {}, '振り返りからは、特に見ておきたい生徒は読み取れませんでした。')),
    references([...lesson, ...improvements, ...students], 'ai:class:refs', { ...options, roster }));
}

export function renderResult(kind, stored, options) {
  const { createdAt, model, result } = stored;
  if (kind === 'ask') return el('div', {}, result.answer.map((row, i) => el('div', {},
    el('p', {}, row.text), references([row], `ai:${stored.id}:answer-${i}:refs`, options))));
  const date = el('p', {}, formatDate(createdAt), ' ', time.format(createdAt), ' に作成（', model, '）');
  if (kind === 'class' && result.v === CONFIG.ai.memoVersion) return el('div', {}, date, memoBody(result, options));
  return el('div', {}, kind === 'class' && el('p', {}, '以前の形式で作った案です。『作り直す』を押すと、新しい形（次の授業の準備メモ）になります。'), date,
    groups[kind].map(group => {
      const items = group === 'feedback' ? [result.feedback] : result[group];
      const rows = (Array.isArray(items) ? items : []).map((row, i) => {
        if (!row || typeof row !== 'object') return null;
        const key = group.toLowerCase() + '-' + i;
        const focus = 'ai:' + (stored.id ?? kind) + ':' + key;
        const fact = group === 'findings';
        return el('div', { class: 'lesson' },
          row.question ? el('div', {}, '問い: ', row.question, el('details', { 'data-open-key': focus },
            el('summary', { 'data-focus-key': focus }, '答えを見る'), '答え: ', row.answer))
            : el('div', { class: 'note' }, fact && (row.kind === 'fact' ? '［事実］' : '［推定］'), row.text),
          evidence(row, focus, options));
      });
      if (group === 'findings' && !rows.length) {
        return el('div', {}, el('h3', {}, titles[group]), el('p', {}, '振り返りからは、まだ読み取れませんでした。'));
      }
      if (group === 'reviewQuestions' || group === 'nextLesson' || group === 'improvements') {
        const key = 'ai:class:' + group;
        return folded(key, `${titles[group]}（${rows.length} 件）`, rows);
      }
      return el('div', {}, el('h3', {}, titles[group]), rows);
    }));
}
