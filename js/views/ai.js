import { CONFIG } from '../config.js';
import { buildClassData, buildStudentData, buildAskData, cleanResult, toStored } from '../ai-logic.js';
import { el } from '../lib/dom.js';
import { aiMessage, confirmSend, renderResult } from './ai-box.js';

// ログインごとに別の箱を使う。同じ先生が入り直しても前の通信は引き継がない。
const pages = new WeakMap();
export function clearSession(store) {
  pages.delete(store);
}

const readError = '保存した結果を読めませんでした。';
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
  const session = pages.get(store);
  const current = () => pages.get(store) === session && source.uid?.() === uid;
  const { boxes } = session;
  const page = boxes.get(key) ?? { loadState: 'idle', question: '', history: [], drafts: new Map() };
  boxes.set(key, page);
  const shown = () => current() && page.panel?.isConnected;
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
  const retry = el('div');
  panel.append(start, status, alert, retry, output);

  function controls() {
    const failed = !ask && page.loadState === 'failed';
    if (failed) retry.replaceChildren(el('button', { onClick: load }, '読み直す'));
    else retry.replaceChildren();
    start.disabled = failed || !available || !!page.busy || (ask && !page.question.trim());
    start.textContent = page.stored ? '作り直す' : buttons[kind];
    if (ask) {
      question.disabled = !!page.busy && page.busy !== 'load';
      if (question.value !== page.question) question.value = page.question;
    }
    status.textContent = page.busy === 'send' ? 'AI に聞いています…（1 分ほどかかることがあります）'
      : page.busy === 'save' ? '保存中…' : page.busy === 'load' ? '読みこみ中…' : '';
    alert.textContent = page.error ?? '';
  }

  function resultBox(stored, options) {
    try {
      return renderResult(kind, stored, options);
    } catch {
      return el('p', { role: 'alert' }, '保存した結果を出せませんでした。作り直してください。');
    }
  }

  function update(focus, closed = false) {
    controls();
    const options = { students: analysis.students, sid, onReview, drafts: page.drafts, disabled: !!page.busy || !!page.unsaved };
    if (ask) {
      output.replaceChildren(...page.history.map(entry => el('div', { class: 'lesson' },
        el('strong', {}, '先生: ', entry.question, entry.unsaved && '（保存できていません）'), el('div', {}, 'AI: ',
          resultBox({ id: entry.id, result: entry.answer }, options)))));
    } else if (page.stored) {
      const open = new Set([...output.querySelectorAll('details')].filter(d => d.open).map(d => d.getAttribute('data-open-key')));
      output.replaceChildren(resultBox(page.stored, options));
      for (const d of output.querySelectorAll('details')) d.open = open.has(d.getAttribute('data-open-key'));
    } else output.replaceChildren();
    if (focus && (closed || document.activeElement === document.body)) {
      const target = [...panel.querySelectorAll('[data-focus-key]')].find(n => n.dataset.focusKey === focus);
      target?.focus({ preventScroll: true });
    }
  }

  // 通信中だけ、描き直した先の箱を更新できるようにする。
  function begin(action) {
    if (action !== 'load') page.focus = document.activeElement?.dataset.focusKey;
    page.busy = action;
    page.panel = panel;
    page.update = update;
    update();
  }
  function end() {
    const closed = page.busy === 'confirm';
    page.busy = null;
    if (shown()) page.update(page.focus, closed);
    page.panel = null;
    page.focus = null;
    page.update = null;
  }

  function replaceResult(stored) {
    if (!stored || page.unsaved || stored.createdAt !== page.stored?.createdAt) page.drafts.clear();
    page.stored = stored;
    page.unsaved = false;
    page.loadState = stored ? 'found' : 'empty';
  }

  async function load() {
    if (page.busy || !current()) return;
    page.loadState = 'loading';
    page.error = '';
    begin('load');
    try {
      if (ask) {
        page.history = await source.loadChat(classId, unitId);
        page.loadState = page.history.length ? 'found' : 'empty';
      } else replaceResult(await source.loadAi(kind, id, unitId));
    } catch {
      page.loadState = 'failed';
      page.error = ask ? '保存した質問を読めませんでした。' : readError;
    } finally {
      end();
    }
  }

  async function onReview(key, value) {
    if (page.busy || page.unsaved || !current()) return;
    begin('save');
    try {
      const latest = await source.loadAi(kind, id, unitId);
      if (!current()) return;
      if (!latest || latest.createdAt !== page.stored.createdAt) {
        replaceResult(latest);
        page.error = 'ほかの所で作り直されていました。新しい結果を出しました。';
        return;
      }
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
    if (start.disabled || page.busy || !current()) return;
    const createdAt = page.stored?.createdAt;
    begin(ask ? 'confirm' : 'load');
    page.focus = start.dataset.focusKey;
    try {
      if (!ask) {
        const latest = await source.loadAi(kind, id, unitId);
        if (!shown()) return;
        if (latest?.createdAt !== createdAt || page.unsaved) {
          replaceResult(latest);
          page.error = 'ほかの所で作られた案がありました。それを出しました。作り直すときは、もう一度押してください。';
          return;
        }
        if (latest && !confirm('今の結果と、採用・却下の印が消えます。作り直しますか？')) return;
        page.busy = 'confirm';
        page.update();
      }
      const base = build();
      const request = ask ? buildAskData({ classRequest: base, question: page.question, history: page.history, numberOf }) : base;
      if (!request) {
        page.error = 'データが足りません';
        return;
      }
      const { data, labels } = request;
      const info = {
        students: sid ? 1 : analysis.students.length,
        chars: JSON.stringify(data).length,
        truncated: (data.context ?? data).truncated
      };
      if (!shown() || !await (ctx.confirmSend ?? confirmSend)(data, info)) return;
      if (!shown()) return;
      page.error = '';
      page.busy = 'send';
      page.update();
      const { result, model } = await source.ai.request(kind, data);
      if (!current()) return;
      const clean = cleanResult(kind, result, data);
      if (!clean) {
        page.error = aiMessage('ai-failed');
        return;
      }
      const answer = toStored(clean, labels, numberOf);
      const at = Date.now();
      if (ask) {
        page.busy = 'save';
        const question = toStored(data.question, labels, numberOf);
        const entry = { at, id: 'q-' + crypto.randomUUID().replaceAll('-', ''), question, answer };
        page.loadState = 'found';
        page.history = [entry, ...page.history].slice(0, CONFIG.ai.chatKeep);
        page.question = '';
        page.update();
        try {
          await source.saveChat(classId, unitId, entry);
        } catch (error) {
          entry.unsaved = true;
          throw error;
        }
      } else {
        replaceResult({ createdAt: at, result: answer, model });
        page.unsaved = true;
        page.busy = 'load';
        page.update();
        const latest = await source.loadAi(kind, id, unitId);
        if (!current()) return;
        if (latest?.createdAt !== createdAt) {
          page.error = 'ほかの所で案が作られていたので、この案は保存していません。保存するときは、作り直してください。';
          return;
        }
        page.busy = 'save';
        page.update();
        await source.saveAi(kind, id, unitId, page.stored);
        page.unsaved = false;
      }
    } catch (error) {
      if (page.busy === 'load') {
        page.loadState = 'failed';
        page.error = readError;
      } else page.error = page.busy === 'save' ? saveError : aiMessage(error?.kind);
    } finally {
      end();
    }
  }

  if (page.busy) {
    page.panel = panel;
    page.update = update;
  }
  if (page.loadState === 'idle') load();
  else update();
  return panel;
}

export function studentBox(ctx, sid) {
  return box(ctx, 'student', sid);
}

export function render(root, ctx) {
  const { index, classId, analysis } = ctx.state;
  const analysisBox = box(ctx, 'class');
  const ask = box(ctx, 'ask');
  const jump = el('button', { 'data-focus-key': 'ai:jump-ask', onClick: () => {
    ask.scrollIntoView({ block: 'start' });
    const question = ask.querySelector('textarea');
    if (question && !question.disabled) question.focus({ preventScroll: true });
  } }, '質問へ進む');
  root.replaceChildren(el('div', { class: 'dashboard' },
    el('h2', {}, 'AI の案（', index.classes[classId].name, '・', analysis.unit.title, '）'),
    jump, analysisBox, ask));
}
