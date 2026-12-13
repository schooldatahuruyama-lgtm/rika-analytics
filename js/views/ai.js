import { CONFIG } from '../config.js';
import { buildClassData, buildStudentData, buildAskData, cleanResult, toStored } from '../ai-logic.js';
import { el } from '../lib/dom.js';
import { aiMessage, confirmSend, renderResult } from './ai-box.js';

const pages = new WeakMap();
const saveError = '保存できませんでした（規則の追加がまだかもしれません。docs/setup/rules.md）';
const buttons = { class: 'クラスの分析を作る', student: 'この生徒の AI の案を作る', ask: '送る内容を見る' };
const headings = { class: 'クラスの分析', student: 'AI の案', ask: '質問する' };

// ストアの state は切り替え時に書き換わるので、依頼先と名簿を先に取り出す。
function box(ctx, kind, sid) {
  const { source, store, state } = ctx;
  const { analysis, classId, unitId, classData, index } = state;
  const id = sid ?? classId;
  const ask = kind === 'ask';
  const title = el('h2', {}, headings[kind]);
  const panel = el('section', { class: 'ai-box' }, title,
    el('p', {}, 'これは AI の案です。まちがいがあることがあります。元の記録も確かめてください。'),
    source?.demo && el('p', { class: 'demo' }, '練習モードの見本です。外へは送っていません。'));
  const start = el('button', { 'data-focus-key': 'ai:' + kind, onClick: send }, buttons[kind]);
  if (!source?.ai?.configured) {
    start.disabled = true;
    panel.append(el('p', {}, 'AI の設定がまだです。手順は docs/setup/ai.md にあります。'), start);
    return panel;
  }

  const uid = source.uid?.();
  const key = JSON.stringify([kind, classId, unitId, sid]);
  if (!pages.has(store) || pages.get(store).uid !== uid) pages.set(store, { uid, boxes: new Map() });
  const boxes = pages.get(store).boxes;
  const page = boxes.get(key) ?? { question: '', history: [], drafts: new Map() };
  boxes.set(key, page);
  const numberOf = student => analysis.students.find(s => s.sid === student)?.number;
  const build = () => sid ? buildStudentData({ analysis, classData, index, sid })
    : buildClassData({ analysis, classData, index });
  const available = !!build();
  const status = el('div', { role: 'status' });
  const alert = el('div', { class: 'notices', role: 'alert' });
  const output = el('div');
  const question = ask && el('textarea', {
    maxlength: CONFIG.ai.questionMax, 'aria-label': '質問', 'data-focus-key': 'ai:question',
    onInput: () => { page.question = question.value; controls(); }
  });
  if (ask) panel.append(question, el('p', {}, '生徒の名前を書かないでください。『3番』と書くと、呼び名に直して送ります。'));
  if (!available) panel.append(el('p', {}, 'データが足りません'));
  panel.append(start, status, alert, output);

  function controls() {
    start.disabled = !available || !!page.busy || (ask && !page.question.trim());
    start.textContent = page.stored ? '作り直す' : buttons[kind];
    if (ask) {
      question.disabled = !!page.busy && page.busy !== 'load';
      if (question.value !== page.question) question.value = page.question;
    }
    status.textContent = page.busy === 'send' ? 'AI に聞いています…（1 分ほどかかることがあります）'
      : page.busy === 'save' ? '保存中…' : page.busy === 'load' ? '読みこみ中…' : '';
    alert.textContent = page.error ?? '';
  }

  function update(focus) {
    controls();
    const options = { students: analysis.students, sid, onReview, drafts: page.drafts, disabled: !!page.busy || !!page.unsaved };
    if (ask) {
      output.replaceChildren(...page.history.map(entry => el('div', { class: 'lesson' },
        el('strong', {}, '先生: ', entry.question), el('div', {}, 'AI: ',
          renderResult(kind, { id: entry.id, result: entry.answer }, options)))));
    } else if (page.stored) {
      const open = new Set([...output.querySelectorAll('details')].filter(d => d.open).map(d => d.getAttribute('data-open-key')));
      output.replaceChildren(renderResult(kind, page.stored, options));
      for (const d of output.querySelectorAll('details')) d.open = open.has(d.getAttribute('data-open-key'));
    }
    if (focus && document.activeElement === document.body) {
      const target = [...panel.querySelectorAll('[data-focus-key]')].find(n => n.dataset.focusKey === focus);
      target?.focus({ preventScroll: true });
    }
  }

  // 通信中だけ、描き直した先の箱を更新できるようにする。
  function begin(action) {
    if (action !== 'load') page.focus = document.activeElement?.dataset.focusKey;
    page.busy = action;
    page.update = update;
    update();
  }
  function end() {
    page.busy = null;
    page.update(page.focus);
    page.focus = null;
    page.update = null;
  }

  async function load() {
    begin('load');
    try {
      if (ask) page.history = await source.loadChat(classId, unitId);
      else page.stored = await source.loadAi(kind, id, unitId);
      page.loaded = true;
      page.error = '';
    } catch {
      page.error = '保存した結果を読みこめませんでした。通信と規則を確かめてください（docs/setup/rules.md）。';
    } finally {
      end();
    }
  }

  async function onReview(key, value) {
    if (page.busy || page.unsaved || source.uid?.() !== uid) return;
    begin('save');
    try {
      await source.saveReview(kind, id, unitId, key, value);
      page.stored.review ??= {};
      if (value) page.stored.review[key] = value;
      else delete page.stored.review[key];
      page.drafts.delete(key);
      page.error = '';
    } catch {
      page.error = saveError;
    } finally {
      end();
    }
  }

  async function send() {
    if (start.disabled || page.busy || source.uid?.() !== uid) return;
    if (page.stored && !confirm('今の結果と、採用・却下の印が消えます。作り直しますか？')) return;
    const base = build();
    const request = ask ? buildAskData({ classRequest: base, question: page.question, history: page.history, numberOf }) : base;
    if (!request) {
      page.error = 'データが足りません';
      controls();
      return;
    }
    const { data, labels } = request;
    const info = {
      students: sid ? 1 : analysis.students.length,
      chars: JSON.stringify(data).length,
      truncated: (data.context ?? data).truncated
    };
    begin('confirm');
    try {
      if (!await (ctx.confirmSend ?? confirmSend)(data, info) || source.uid?.() !== uid) return;
      page.error = '';
      page.busy = 'send';
      page.update();
      const { result, model } = await source.ai.request(kind, data);
      if (source.uid?.() !== uid) return;
      const clean = cleanResult(kind, result, data);
      if (!clean) {
        page.error = aiMessage('ai-failed');
        return;
      }
      const answer = toStored(clean, labels, numberOf);
      const at = Date.now();
      page.loaded = true;
      page.busy = 'save';
      if (ask) {
        const entry = { at, id: 'q-' + crypto.randomUUID().replaceAll('-', ''), question: page.question, answer };
        page.history = [entry, ...page.history].slice(0, CONFIG.ai.chatKeep);
        page.question = '';
        page.update();
        await source.saveChat(classId, unitId, entry);
      } else {
        page.drafts.clear();
        page.stored = { createdAt: at, result: answer, model };
        page.unsaved = true;
        page.update();
        await source.saveAi(kind, id, unitId, page.stored);
        page.unsaved = false;
      }
    } catch (error) {
      page.error = page.busy === 'save' ? saveError : aiMessage(error?.kind);
    } finally {
      end();
    }
  }

  if (page.busy) page.update = update;
  if (!page.loaded && !page.busy) load();
  else update();
  return panel;
}

export function studentBox(ctx, sid) {
  return box(ctx, 'student', sid);
}

export function render(root, ctx) {
  const { index, classId, analysis } = ctx.state;
  root.replaceChildren(el('div', { class: 'dashboard' },
    el('h2', {}, 'AI の案（', index.classes[classId].name, '・', analysis.unit.title, '）'),
    box(ctx, 'class'), box(ctx, 'ask')));
}
