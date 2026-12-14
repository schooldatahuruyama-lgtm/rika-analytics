import { CONFIG, stageInfo } from '../config.js';
import { evidenceLink } from '../ai-logic.js';
import { routeHash } from '../router.js';
import { formatDate, gapLabel } from '../view-logic.js';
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
  question: '先生の質問', history: 'これまでのやりとり'
};
const labels = {
  title: '名前', grade: '教材の学年', key: '根拠の鍵', counts: '段階ごとの人数', understoodRate: '理解以上の割合',
  concept: '項目の鍵', text: '問題文', n: '解答人数', rate: '正答率', end: '週の終わり', avg: '平均点',
  unitTitle: '単元名', index: '授業の番号', date: '日付', student: '呼び名', lesson: '授業の番号',
  level: '自己評価', learned: '分かったこと', question: '疑問', memo: 'メモ', stage: '段階', score: '点',
  count: '出題数', firstTryCount: '初回の数', firstTryCorrect: '初回の正答数', retryCount: 'やり直しの数',
  retryCorrect: 'やり直しの正答数', retained: '定着の確認', targets: '関係する項目', gap: '実際とのずれ', answer: '答え'
};

function valueOf(field, value) {
  if (value == null) return '—（データなし）';
  if (typeof value === 'boolean') return value ? 'あり' : 'なし';
  if (field === 'counts') return Object.entries(value).map(([id, n]) => stageInfo(id).label + ' ' + n + ' 人').join('、');
  if (field === 'stage') return stageInfo(value).label;
  if (field === 'gap') return gapLabel(value) || value;
  if (field === 'understoodRate' || field === 'rate') return value + '%';
  if (Array.isArray(value)) return value.join('、') || 'なし';
  return value === '' ? '（空欄）' : value;
}

// 送る物の全欄をたどる。呼び名と生徒 ID の対応表は受け取らない。
function preview(data) {
  return Object.entries(data).flatMap(([name, value]) => {
    if (name === 'context') return preview(value);
    const title = name === 'concepts' && data.selfEval ? '学習項目と段階' : sections[name];
    const rows = Array.isArray(value) ? value : [value];
    return [el('h3', {}, title ?? name), !rows.length ? 'なし' : el('ul', {}, rows.map(row => {
      if (typeof row !== 'object') return el('li', {}, valueOf(name, row));
      return el('li', {}, el('table', { class: 'records' }, el('tbody', {},
        Object.entries(row).map(([key, v]) => el('tr', {},
          el('th', { scope: 'row' }, name === 'history' && key === 'question' ? '質問' : labels[key] ?? key),
          el('td', {}, valueOf(key, v)))))));
    }))];
  });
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
      onKeydown: event => { if (event.key === 'Enter') event.preventDefault(); },
      onClose: () => {
        dialog.remove?.();
        resolve(send);
      }
    },
    el('div', { class: 'ai-preview-body' }, title,
      el('p', {}, '生徒は『生徒A』などの呼び名で送ります。クラス名・出席番号・生徒 ID は送りません。振り返りの文の中に名前が書かれていると、そのまま送られます。下で確かめてください。'),
      el('p', {}, people, '・送る内容は約 ', info.chars, ' 字'),
      info.truncated && el('p', { class: 'notices' }, '多いので、新しいものだけを送ります'),
      preview(data)),
    el('div', { class: 'items' },
      el('button', { onClick: () => { send = true; dialog.close(); } }, '送る'),
      el('button', { onClick: () => dialog.close() }, 'やめる')));
    document.body.append(dialog);
    dialog.showModal();
    title.focus();
  });
}

const titles = {
  findings: 'つまずきの見立て', nextLesson: '次の授業の案', reviewQuestions: 'クラス全体の復習問題',
  improvements: '教材・授業方法の改善案', talk: '声かけの案', tasks: '個別の課題', feedback: 'フィードバックの下書き'
};
const groups = {
  class: ['findings', 'nextLesson', 'reviewQuestions', 'improvements'],
  student: ['findings', 'talk', 'tasks', 'feedback'], ask: ['answer']
};
const time = new Intl.DateTimeFormat('ja-JP', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function evidence(row, focus, { students = [], sid }) {
  const refs = row.conceptKey ? [row.conceptKey] : row.evidence;
  const keys = Array.isArray(refs) ? refs.filter(k => typeof k === 'string') : [];
  return el('div', {}, '根拠: ', !keys.length && 'なし（AI の考え）', keys.flatMap((key, i) => {
    const link = evidenceLink(key);
    if (link.type === 'reflection') {
      const [, label, lesson] = key.split(':');
      const id = label === 'この生徒' ? sid : students.find(s => s.label === label)?.sid;
      if (id) link.route = routeHash('student', { sid: id });
      link.label = label + 'の振り返り（' + (Number(lesson) + 1) + ' 回目の授業）';
    }
    return [i ? ' ／ ' : '', link.route ? el('a', {
      href: link.route, 'data-focus-key': focus + ':ref:' + i
    }, link.label) : link.label];
  }));
}

function reviewButtons(key, review, { onReview, drafts = new Map(), disabled = false }) {
  let note;
  function mark(state, label) {
    const pressed = review?.state === state;
    const button = el('button', { 'aria-pressed': pressed, 'data-focus-key': 'ai:' + state + ':' + key,
      onClick: () => onReview(key, pressed ? null : { state, note: note?.value ?? '' }) }, label);
    button.disabled = disabled;
    return button;
  }
  const controls = el('div', { class: 'items ai-review' }, mark('adopted', '採用'), mark('rejected', '却下'));
  if (!review) return controls;
  note = el('input', { maxlength: CONFIG.ai.noteMax, 'data-focus-key': 'ai:note:' + key,
    value: drafts.get(key) ?? review.note ?? '', onInput: () => {
      drafts.set(key, note.value);
      update();
    } });
  const save = el('button', { 'data-focus-key': 'ai:save:' + key,
    onClick: () => onReview(key, { state: review.state, note: note.value }) }, 'メモを保存');
  function update() {
    note.disabled = disabled;
    save.disabled = disabled || note.value === (review.note ?? '');
  }
  update();
  controls.append(el('label', {}, 'メモ ', note), save);
  return controls;
}

export function renderResult(kind, stored, options) {
  const { createdAt, model, result, review } = stored;
  const ask = kind === 'ask';
  return el('div', {}, !ask && el('p', {}, formatDate(createdAt), ' ', time.format(createdAt), ' に作成（', model, '）'),
    groups[kind].map(group => {
      const items = group === 'feedback' ? [result.feedback] : result[group];
      const rows = Array.isArray(items) && items.map((row, i) => {
        if (!row || typeof row !== 'object') return null;
        const key = group.toLowerCase() + '-' + i;
        const focus = 'ai:' + (stored.id ?? kind) + ':' + key;
        const fact = group === 'findings' || ask;
        return el('div', { class: 'lesson' },
          row.question ? el('div', {}, '問い: ', row.question, el('details', { 'data-open-key': focus },
            el('summary', { 'data-focus-key': focus }, '答えを見る'), '答え: ', row.answer))
            : el('div', { class: 'note' }, fact && (row.kind === 'fact' ? '［事実］' : '［推定］'), row.text),
          evidence(row, focus, options),
          !ask && reviewButtons(key, review?.[key], options));
      });
      if (group === 'reviewQuestions' && rows) {
        const key = 'ai:class:reviewquestions';
        return el('details', { 'data-open-key': key },
          el('summary', { 'data-focus-key': key }, `${titles[group]}（${rows.length} 問）`), rows);
      }
      return el('div', {}, !ask && el('h3', {}, titles[group]), rows);
    }));
}
