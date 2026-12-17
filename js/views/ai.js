import { questionComposer, reviewCard, notebookSnapshot } from './notebook.js';
import { CONFIG } from '../config.js';
import { buildClassData, buildStudentData, buildAskData, cleanResult, toStored } from '../ai-logic.js';
import { el } from '../lib/dom.js';
import { aiMessage, confirmSend, renderResult } from './ai-box.js';
import { lessonLabel } from '../lesson-logic.js';
import { historyPanel, historySnapshot } from './lesson-history.js';

// ログインごとに別の箱を使う。同じ先生が入り直しても前の通信は引き継がない。
const pages = new WeakMap();
export function clearSession(store) {
  pages.delete(store);
}

const invalidResult = '保存した結果を出せませんでした。作り直してください。';
const readError = '保存した結果を読めませんでした。';
const saveError = '保存できませんでした（規則の追加がまだかもしれません。docs/setup/rules.md）';
const buttons = { class: '準備メモを作る', student: 'この生徒の課題と振り返りのまとめを作る', ask: '送る内容を見る' };
const headings = { class: '次の授業の準備メモ', student: 'AI の案', ask: 'この案について質問する' };

// ストアの state は切り替え時に書き換わるので、依頼先と名簿を先に取り出す。
function box(ctx, kind, sid) {
  const { source, store, state } = ctx;
  const { analysis, classId, unitId, lessonId, classData, index } = state;
  const id = sid ?? classId;
  const locationKey = ctx.route?.name ?? 'ai';
  const ask = kind === 'ask';
  const title = el('h2', {}, headings[kind]);
  const panel = el('section', { class: 'ai-box' }, title,
    el('p', { class: 'scope-label' }, '対象：', lessonLabel(analysis.lesson)),
    ask && el('p', {}, '例: これを 5 分に縮めて／実験なしでやるには？／3番にはどう声をかける？'),
    el('p', {}, 'これは AI の案です。まちがいがあることがあります。元の記録も確かめてください。'),
    source?.demo && el('p', { class: 'demo' }, '練習モードの見本です。外へは送っていません。'));
  const start = el('button', { 'data-focus-key': 'ai:' + kind, onClick: send }, buttons[kind]);
  if (!source?.ai?.configured) {
    start.disabled = true;
    panel.append(el('p', {}, 'AI の設定がまだです。手順は docs/setup/ai.md にあります。'), start);
    return panel;
  }

  const uid = source.uid?.();
  const boxKey = name => JSON.stringify([name, classId, unitId, lessonId, sid]);
  const key = boxKey(kind);
  if (!pages.has(store) || pages.get(store).uid !== uid) pages.set(store, { uid, boxes: new Map() });
  const session = pages.get(store);
  const current = () => pages.get(store) === session && source.uid?.() === uid;
  const { boxes } = session;
  const page = boxes.get(key) ?? { loadState: 'idle', plan: '', question: '', history: [] };
  boxes.set(key, page);
  const shown = () => current() && page.panel?.isConnected && page.locationKey === locationKey;
  const numberOf = student => analysis.students.find(s => s.sid === student)?.number;
  const build = () => sid ? buildStudentData({ analysis, classData, index, sid })
    : buildClassData({ analysis, classData, index, plan: kind === 'class' ? page.plan : undefined });
  const available = !!build();
  const status = el('div', { role: 'status' });
  const alert = el('div', { class: 'notices', role: 'alert' });
  const output = el('div');
  const planLabel = '次の授業の予定（書かなくてもよい）';
  const plan = kind === 'class' && el('textarea', {
    maxlength: CONFIG.ai.planMax, 'aria-label': planLabel, 'data-focus-key': 'ai:plan',
    onInput: () => { page.plan = plan.value; }
  });
  if (plan) panel.append(el('label', {}, planLabel, plan),
    el('p', {}, el('small', {}, '例: 次は全反射に進む。最初の 10 分で屈折を確かめたい。実験はできない。',
      el('br'), '生徒の名前を書かないでください。')));
  const question = ask && el('textarea', {
    maxlength: CONFIG.ai.questionMax, 'aria-label': '質問', 'data-focus-key': 'ai:question',
    onInput: () => { page.question = question.value; controls(); }
  });
  if (ask) panel.append(question, el('p', {}, '生徒の名前を書かないでください。『3番』と書くと、呼び名に直して送ります。'));
  if (!available) panel.append(el('p', {}, lessonId
    ? 'この授業の振り返りがまだありません。単元全体の解答をもとに考えるときは、上の「授業」で「単元全体」を選んでください。'
    : 'データが足りません'));
  const retry = el('div');
  panel.append(start, status, alert, retry, output);

  function controls() {
    const failed = !ask && page.loadState === 'failed';
    if (failed) retry.replaceChildren(el('button', { onClick: load }, '読み直す'));
    else retry.replaceChildren();
    start.disabled = failed || !available || !!page.busy || (ask && !page.question.trim());
    start.textContent = page.stored ? '作り直す' : buttons[kind];
    if (plan) {
      plan.disabled = !!page.busy;
      if (plan.value !== page.plan) plan.value = page.plan;
    }
    if (ask) {
      question.disabled = !!page.busy && page.busy !== 'load';
      if (question.value !== page.question) question.value = page.question;
    }
    status.textContent = page.busy === 'send' ? 'AI に聞いています…（1 分ほどかかることがあります）'
      : page.busy === 'save' ? '保存中…' : page.busy === 'load' ? '読みこみ中…' : '';
    alert.textContent = page.error ?? '';
  }

  function resultBox(stored) {
    try {
      return renderResult(kind, stored, { students: analysis.students, sid });
    } catch {
      return el('p', { role: 'alert' }, invalidResult);
    }
  }

  function update(focus, closed = false) {
    controls();
    const open = new Set([...output.querySelectorAll('details')].filter(d => d.open).map(d => d.getAttribute('data-open-key')));
    if (ask) {
      const rows = page.history.map(entry => el('div', { class: 'lesson' },
        el('strong', {}, '先生: ', entry.question, entry.unsaved && '（保存できていません）'), el('div', {}, 'AI: ',
          resultBox({ id: entry.id, result: entry.answer }))));
      const older = rows.splice(CONFIG.ai.chatShow);
      const key = 'ai:ask:older';
      if (older.length) rows.push(el('details', { 'data-open-key': key },
        el('summary', { 'data-focus-key': key }, '前の質問を見る（', older.length, ' 件）'), older));
      output.replaceChildren(...rows);
    } else if (page.stored) output.replaceChildren(resultBox(page.stored));
    else output.replaceChildren();
    for (const d of output.querySelectorAll('details')) d.open = open.has(d.getAttribute('data-open-key'));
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
    page.locationKey = locationKey;
    page.update = update;
    update();
  }
  function end() {
    const closed = page.busy === 'confirm';
    page.busy = null;
    if (current() && page.panel?.isConnected) page.update(page.focus, closed);
    page.panel = null;
    page.focus = null;
    page.update = null;
  }

  // 保存に失敗して画面にだけ残した案は、次の質問に添えない。
  function rememberMemo() {
    const result = page.stored?.result;
    if (kind === 'class') page.memo = result?.v === CONFIG.ai.memoVersion ? result : undefined;
  }

  function replaceResult(stored) {
    page.stored = stored;
    rememberMemo();
    page.unsaved = false;
    page.loadState = stored ? 'found' : 'empty';
    if (kind === 'class' && !page.plan && stored?.result?.plan) page.plan = stored.result.plan;
  }

  function load() {
    if (page.busy || !current()) return;
    page.loading = readSaved();
    return page.loading;
  }

  async function readSaved() {
    page.loadState = 'loading';
    page.error = '';
    begin('load');
    try {
      if (ask) {
        page.history = await source.loadChat(classId, unitId, lessonId);
        page.loadState = page.history.length ? 'found' : 'empty';
      } else replaceResult(await source.loadAi(kind, id, unitId, () => { page.error = invalidResult; }, lessonId));
    } catch {
      page.loadState = 'failed';
      page.error = ask ? '保存した質問を読めませんでした。' : readError;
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
        const latest = await source.loadAi(kind, id, unitId, undefined, lessonId);
        if (!shown()) return;
        if (latest?.createdAt !== createdAt || page.unsaved) {
          replaceResult(latest);
          page.error = 'ほかの所で作られた案がありました。それを出しました。作り直すときは、もう一度押してください。';
          return;
        }
        if (latest && !confirm(lessonId ? 'この授業の結果を置き換えます。他の授業のメモは残ります。作り直しますか？'
          : '今の結果が消えます。作り直しますか？')) return;
        page.busy = 'confirm';
        page.update();
      }
      let request;
      if (ask) {
        const group = boxes.get(boxKey('class'));
        if (group.loadState === 'loading') await group.loading;
        if (!shown()) return;
        request = buildAskData({
          classRequest: build(), question: page.question, history: page.history, numberOf, memo: group.memo
        });
      } else request = build();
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
          await source.saveChat(classId, unitId, entry, lessonId);
        } catch (error) {
          entry.unsaved = true;
          throw error;
        }
      } else {
        if (kind === 'class') Object.assign(answer, {
          v: CONFIG.ai.memoVersion, plan: data.plan ?? '', people: request.info.students, truncated: data.truncated
        });
        page.stored = { createdAt: at, result: answer, model };
        page.loadState = 'found';
        page.unsaved = true;
        page.busy = 'load';
        page.update();
        const latest = await source.loadAi(kind, id, unitId, undefined, lessonId);
        if (!current()) return;
        if (latest?.createdAt !== createdAt) {
          page.error = 'ほかの所で案が作られていたので、この案は保存していません。保存するときは、作り直してください。';
          return;
        }
        page.busy = 'save';
        page.update();
        await source.saveAi(kind, id, unitId, page.stored, lessonId);
        page.unsaved = false;
        rememberMemo();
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
    page.locationKey = locationKey;
    page.update = update;
  }
  if (page.loadState === 'idle') load();
  else update();
  return panel;
}

export function studentBox(ctx, sid) {
  return box(ctx, 'student', sid);
}

export function dashboardBoxes(ctx) {
  return el('div', { class: 'dashboard-ai' }, box(ctx, 'class'), box(ctx, 'ask'));
}

export function snapshot(root) {
  return { ...historySnapshot(root), ...notebookSnapshot(root) };
}

export function render(root, ctx) {
  const { index, classId, analysis } = ctx.state;
  root.replaceChildren(el('div', { class: 'dashboard' },
    analysis.lesson && ctx.notebook && el('div', { class: 'lesson-columns' }, questionComposer(ctx)?.panel, reviewCard(ctx)),
    el('h2', {}, 'AI の案（', index.classes[classId].name, '・', analysis.unit.title, '）'),
    dashboardBoxes(ctx), historyPanel(ctx)));
}
