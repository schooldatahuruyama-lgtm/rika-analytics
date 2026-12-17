import { CONFIG } from '../config.js';
import { buildClassData, buildAskData, cleanResult } from '../ai-logic.js';
import { decisions, outcomes } from '../notebook.js';
import { el } from '../lib/dom.js';
import { lessonLabel } from '../lesson-logic.js';
import { routeHash } from '../router.js';
import { aiMessage, confirmSend } from './ai-box.js';
import { icon } from '../lib/icons.js';

const button = (key, label, onClick, cls = 'secondary') => el('button', {
  class: cls, 'data-focus-key': 'note:' + key, onClick
}, label);
const storageHint = note => note.persistent
  ? 'このタブ内だけに記録します。閉じる前に必要な文をコピーしてください。'
  : 'この端末では再読み込みで入力が消えます。必要な文をコピーしてください。';

function copyButton(key, value, status) {
  return button(key, [icon('copy'), '問いをコピー'], async () => {
    const text = value();
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = '問いをコピーしました。';
    } catch {
      const field = el('textarea', { readonly: '', 'aria-label': 'コピーする問い' });
      field.value = text;
      status.replaceChildren('自動でコピーできませんでした。この文を選択してコピーしてください。', field);
      field.select();
    }
  });
}

// 選んだ授業・生徒の疑問だけを添える。既存の質問履歴、先生の実施記録は含めない。
export function buildPrompt(state, sid, draft) {
  const { analysis, classData, index } = state;
  if (!analysis.lesson || !analysis.students.some(s => s.sid === sid)) return null;
  const request = buildClassData({ analysis, classData, index, reflectionSid: sid });
  if (!request?.data.reflections[0]?.question?.trim()) return null;
  for (const row of request.data.reflections) {
    row.learned = '';
    row.memo = '';
  }
  const question = 'この疑問から、次の授業の冒頭で生徒に投げかける短い問いを２案考えてください。' +
    '各案は１つずつ別の回答欄に、発問だけを書いてください。生徒の呼び名は入れません。' +
    (draft.trim() ? '\n先生の下書き：' + draft : '');
  const ask = buildAskData({ classRequest: request, question, index });
  return ask?.data.context.reflections.length ? ask : null;
}

// 自動更新では送信確認中・返答待ちの相談と表示中の案を引き継ぐ。
const consultations = new WeakMap();
function consultation(ctx, sid, draft, change, restore) {
  const { state, source, confirmSend: preview = confirmSend } = ctx;
  const question = state.analysis.selfEval[sid]?.lessons[0]?.question;
  const previous = restore && consultations.get(ctx.previousPrompt);
  if (previous && previous.sid === sid && previous.question === question) {
    previous.attach(draft, change);
    return previous;
  }
  const uid = source?.uid?.();
  const status = el('div', { class: 'prompt-results', role: 'status' });
  const start = button('ask', [icon('spark'), 'AIに相談する'], ask, 'text-action');
  const current = () => start.isConnected && source.uid?.() === uid;
  async function ask() {
    if (start.disabled || !current()) return;
    const request = buildPrompt(state, sid, draft.value);
    if (!request) {
      status.textContent = 'この疑問を読み取れませんでした。授業を読み直してください。';
      return;
    }
    const { data } = request;
    start.disabled = true;
    try {
      const ok = await preview(data, {
        students: state.analysis.students.length, chars: JSON.stringify(data).length, truncated: data.context.truncated
      });
      if (!ok || !current()) return;
      status.replaceChildren(el('p', {}, 'AI に聞いています…'));
      const { result } = await source.ai.request('ask', data);
      if (!current()) return;
      const answer = cleanResult('ask', result, data)?.answer;
      if (!answer?.length) throw new Error();
      status.replaceChildren(el('strong', {}, source.demo ? '練習用の発問例（外部送信なし）' : 'AI の案・内容をご確認ください'),
        ...answer.map(({ text }, i) => el('div', { class: 'example' }, el('p', { class: 'note' }, text),
          text.length > CONFIG.ai.planMax ? '長い案です。必要な部分を選んでください。' :
            button('use:' + i, 'この例を使う', () => {
              if (draft.value && draft.value !== text && !confirm('下書きをこの例に置き換えますか？ 保存した問いは変わりません。')) return;
              draft.value = text;
              change();
              draft.focus();
            }))));
    } catch (error) {
      if (current()) status.textContent = aiMessage(error?.kind);
    } finally {
      start.disabled = false;
    }
  }
  const panel = { start, status, sid, question, attach(field, input) { draft = field; change = input; } };
  consultations.set(status, panel);
  return panel;
}

// 元の疑問へのリンクは表示中のアプリ内だけで使い、生徒の識別情報は端末に書き出さない。
const sources = new WeakMap();

// ホーム上では１つの入力欄を選んだ疑問の直下に移す。準備メモ画面でも同じ下書きを編集する。
export function questionComposer(ctx) {
  const record = ctx.notebook?.forLesson(ctx.state);
  if (!record) return null;
  const { entry } = record;
  if (!sources.has(entry)) sources.set(entry, {});
  const refs = sources.get(entry);
  const actions = new Map();
  const student = sid => ctx.state.analysis.students.find(st => st.sid === sid
    && ctx.state.analysis.selfEval[sid]?.lessons[0]?.question?.trim());
  let activeSid;
  const panel = el('section', { class: 'teacher-question' });
  const editor = el('div', { class: 'prompt-editor' });
  const saved = el('div');
  const status = el('div', { role: 'status', class: 'form-feedback' });
  const hint = el('small');
  const draft = el('textarea', {
    'data-focus-key': 'note:draft', 'aria-label': '次の授業の問い', maxlength: CONFIG.ai.planMax,
    placeholder: '授業の冒頭で、何を問いかけますか？', onInput: change
  });
  draft.value = entry.draft;
  const save = button('save', [icon('check'), '準備メモに保存'], () => {
    if (entry.saved && entry.saved !== entry.draft && !confirm('この授業の保存した問いを更新しますか？')) return;
    if (!record.update({ saved: draft.value })) return;
    refs.saved = refs.draft;
    for (const paint of actions.values()) paint();
    showSaved();
    controls();
    status.textContent = record.persistent ? 'このタブの準備メモに保存しました。' : storageHint(record);
  }, 'save-question');
  const copy = copyButton('copy', () => draft.value, status);
  const opener = button('edit', [icon('edit'), '問いを書く'], () => open(panel, null, opener));
  panel.append(el('h2', {}, icon('book'), '次の授業の問い'), saved, opener);
  let trigger;
  function showSaved() {
    const message = el('div', { role: 'status', class: 'form-feedback' });
    const original = student(refs.saved);
    saved.replaceChildren(entry.saved ? el('div', {}, el('p', { class: 'note saved-text' }, entry.saved),
      el('div', { class: 'actions' }, copyButton('saved-copy', () => entry.saved, message),
        original && el('a', { href: routeHash('student', original), 'data-focus-key': 'note:source' },
          original.label, 'の原文を見る', icon('right'))), message) :
      el('p', { class: 'panel-description' }, '疑問から問いを作るか、ここで直接書けます。'));
  }
  function controls() {
    save.disabled = copy.disabled = !draft.value.trim();
    hint.textContent = (entry.draft === entry.saved ? '' : '下書き・未反映　') + storageHint(record);
    opener.textContent = entry.draft ? '下書きを開く' : '問いを書く';
  }
  function change() {
    if (!record.update({ draft: draft.value })) return;
    refs.draft = activeSid;
    status.replaceChildren();
    controls();
  }
  function close() {
    trigger?.setAttribute('aria-expanded', 'false');
    editor.remove();
    opener.hidden = false;
    trigger?.focus();
    trigger = null;
  }
  function open(parent, sid, target, focus = true) {
    if (target === trigger) return close();
    trigger?.setAttribute('aria-expanded', 'false');
    trigger = target;
    trigger.setAttribute('aria-expanded', 'true');
    opener.hidden = parent === panel;
    const original = parent === panel && student(refs.draft);
    activeSid = sid ?? original?.sid;
    const ai = activeSid && ctx.source?.ai?.configured && consultation(ctx, activeSid, draft, change, !focus);
    const head = el('div', { class: 'panel-heading' }, el('strong', {}, '次の授業の問い'));
    if (ai) head.append(ai.start);
    status.replaceChildren();
    editor.replaceChildren(head);
    if (original) editor.append(el('p', { class: 'note' }, original.label, 'の疑問　',
      ctx.state.analysis.selfEval[activeSid].lessons[0].question));
    editor.append(el('small', {}, 'この授業で共通の下書きです。名前は入力しないでください。'),
      draft, hint, el('div', { class: 'actions' }, save, copy, button('close', '閉じる', close, 'text-action')), status);
    if (ai) editor.append(ai.status);
    parent.append(editor);
    if (focus) draft.focus();
  }
  function compose(row, st) {
    const key = 'compose:' + st.sid;
    const action = button(key, [], () => open(row, st.sid, action), 'compose');
    function paint() {
      const marked = refs.saved === st.sid;
      action.replaceChildren(icon(marked ? 'check' : 'edit'), el('span', {}, marked ? '保存済み' : '問いを作る'));
      action.setAttribute('aria-label', st.label + 'の疑問から' + (marked ? '作った問いを編集' : '問いを作る'));
    }
    actions.set(st.sid, paint);
    paint();
    action.setAttribute('aria-expanded', 'false');
    row.append(action);
    if (ctx.restore?.editing === action.dataset.focusKey) open(row, st.sid, action, false);
  }
  showSaved();
  controls();
  if (ctx.restore?.editing === opener.dataset.focusKey) open(panel, null, opener, false);
  return { panel, compose };
}

export function notebookSnapshot(root) {
  const editor = root.querySelector('.prompt-editor');
  return { editing: editor?.parentNode?.querySelector('.compose')?.dataset.focusKey ?? (editor ? 'note:edit' : null) };
}

function choices(values, key, record, previousId, update) {
  const items = values.map((value, i) => button(key + i, value, () => {
    record.update({ previousId, [key]: record.entry[key] === value ? '' : value });
    paint();
    update();
  }));
  function paint() {
    items.forEach((item, i) => item.setAttribute('aria-pressed', String(record.entry[key] === values[i])));
  }
  paint();
  return el('div', { class: 'choices', role: 'group',
    'aria-label': key === 'outcome' ? '前回の手立てを実施しましたか' : '次の授業の進め方' }, items);
}

export function reviewCard(ctx) {
  const { state, source, notebook } = ctx;
  const { analysis: a, lessonId, classId, unitId } = state;
  const record = notebook?.forLesson(state);
  if (!record || !a.lesson) return null;
  const pos = a.lessons.findIndex(l => l.id === lessonId);
  const previous = a.lessons[pos - 1];
  if (!previous) return null;
  const { entry } = record;
  const title = el('h2', {}, icon('history'), '前回の手立て');
  const panel = el('section', { class: 'review-card' }, title);
  if (entry.previousId && entry.previousId !== previous.id) {
    panel.append(el('p', {}, '前回の授業が変更されました。以前の記録は別の授業についてのものです。'),
      el('p', { class: 'note' }, entry.outcome, '　', entry.review, '　', entry.next));
    return panel;
  }
  const prior = notebook.forLesson(state, previous.id)?.entry.saved;
  const summary = el('div', { class: 'prior-plan' });
  const feedback = el('small', { role: 'status' });
  const field = el('textarea', { 'data-focus-key': 'note:review', maxlength: CONFIG.ai.planMax,
    rows: 2, placeholder: '実施した内容や気づき（氏名は書かない）', onInput: () => {
      record.update({ review: field.value, previousId: previous.id });
      refresh();
    } });
  field.value = entry.review;
  const detail = el('div', { class: 'review-detail' }, el('label', {}, '今回の記録（任意）', field),
    choices(decisions, 'next', record, previous.id, refresh), feedback,
    el('details', { 'data-open-key': 'review:compare' },
      el('summary', { 'data-focus-key': 'note:compare' }, '今回の振り返りと見比べる'),
      el('p', { class: 'panel-description' }, '記述だけで手立ての効果は判断できません。'),
      a.students.map(st => {
        const row = a.selfEval[st.sid].lessons[0];
        if (!row) return null;
        return el('div', { class: 'comparison-record' },
          el('a', { href: routeHash('student', { sid: st.sid }), 'data-focus-key': 'review:' + st.sid }, st.label, 'の原文 →'),
          row.question?.trim() && el('p', { class: 'note' }, '疑問　', row.question),
          row.learned?.trim() && el('p', { class: 'note' }, '分かったこと　', row.learned));
      }),
      !a.students.some(st => a.selfEval[st.sid].lessons.length) && el('p', {}, '振り返りの記録はまだありません。')));
  function refresh() {
    detail.hidden = !(entry.outcome || entry.next || entry.review);
    feedback.textContent = storageHint(record);
  }
  panel.append(el('p', { class: 'scope-label' }, lessonLabel(previous)), summary,
    choices(outcomes, 'outcome', record, previous.id, refresh), detail);
  if (ctx.route?.name === 'ai') panel.append(button('previous', '前回の準備メモを開く',
    () => ctx.store.selectLesson(previous.id), 'text-action'));
  refresh();
  if (prior) summary.append(el('p', { class: 'note' }, '前回の問い　', prior));
  if (!prior && source?.loadAi) {
    const uid = source.uid?.();
    summary.textContent = '準備メモを確認中…';
    async function load() {
      try {
        const memo = await source.loadAi('class', classId, unitId, undefined, previous.id);
        if (!panel.isConnected || source.uid?.() !== uid) return;
        const activity = memo?.result?.lesson?.[0]?.title || memo?.result?.plan;
        const sample = source.demo && source.activityExample?.(previous.title);
        summary.textContent = activity ? '前回のAI案　' + activity
          : sample || '前回の準備メモはありません。実際に試したことを記録できます。';
      } catch {
        summary.replaceChildren('前回の案を読めませんでした。', button('reload', '再試行', load));
      }
    }
    load();
  }
  return panel;
}
