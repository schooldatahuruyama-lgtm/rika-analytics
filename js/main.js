import { createNotebook } from './notebook.js';
import { CONFIG } from './config.js';
import { createAuth } from './auth.js';
import { createNet } from './net.js';
import { createCache } from './cache.js';
import { createRepo } from './repo.js';
import { analyze } from './analysis.js';
import { createStore } from './store.js';
import { createTrail } from './trail.js';
import { backLabel } from './view-logic.js';
import { parseRoute, routeHash } from './router.js';
import { clear } from './lib/dom.js';
import * as shell from './views/shell.js';
import * as login from './views/login.js';
import * as home from './views/home.js';
import * as student from './views/student.js';
import * as students from './views/students.js';
import * as concept from './views/concept.js';
import * as growth from './views/growth.js';
import * as map from './views/map.js';
import * as ai from './views/ai.js';

const now = Date.now;
async function createSource() {
  if (new URLSearchParams(location.search).get('demo') === '1') {
    const { createDemoSource } = await import('./demo/demo-source.js');
    return createDemoSource({ now });
  }
  const auth = createAuth({ storage: localStorage, fetch, now });
  const net = createNet({ fetch, auth });
  const cache = createCache({ indexedDB });
  return createRepo({ net, cache, auth, now, fetch });
}

const source = await createSource();
const notebook = createNotebook(source);
const store = createStore({ source, analyze, config: CONFIG, now, setInterval, clearInterval });
const root = document.getElementById('app');
const views = { home, student, students, concept, growth, map, ai };
const trail = createTrail();
let previous, navHash;
if (window.history) window.history.scrollRestoration = 'manual';

function navigate(hash, event) {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
  trail.clear();
  navHash = hash;
  if (hash === location.hash) {
    navHash = null;
    window.scrollTo(0, 0);
  }
}

function opened() {
  const keys = new Set();
  for (const node of root.querySelectorAll('details')) {
    const key = node.getAttribute('data-open-key');
    if (node.open && key) keys.add(key);
  }
  return keys;
}

function draw() {
  const state = store.state;
  const hash = location.hash || routeHash('home');
  const route = parseRoute(hash);
  const { status, analysis, year, classId, unitId, lessonId } = state;
  if (status !== 'ready') ai.clearSession(store);
  if (status === 'signed-out' || status === 'not-teacher') notebook.clear();
  const sameGroup = previous && previous.status === status && previous.year === year
    && previous.classId === classId && previous.unitId === unitId && previous.lessonId === lessonId;
  const sameHash = previous?.hash === hash;
  const samePage = sameHash && sameGroup && navHash !== hash;
  const mapUnit = route.name === 'map' ? route.params.unitId : undefined;
  const sameMap = sameGroup && mapUnit && previous.mapUnit === mapUnit && navHash !== hash;
  const top = window.scrollY;
  let restored;
  if (!sameGroup || status !== 'ready' || navHash === hash) trail.clear();
  else if (!sameHash) {
    const view = views[previous.name].snapshot?.(root);
    restored = trail.move({ hash: previous.hash, y: top, open: opened(), view }, hash);
  }
  if (!samePage) {
    navHash = null;
    document.body?.querySelector('.ai-preview')?.close();
  }
  const last = trail.last();
  const back = last && { hash: last.hash, label: backLabel(last.hash, analysis.students) };
  const previousPrompt = samePage && root.querySelector('.prompt-results');
  const ctx = { state, store, route, source, back, navigate, notebook, previousPrompt,
    clearNotebook() {
      notebook.clear();
      previous = null;
      draw();
    },
    restore: restored?.view ?? (samePage ? views[route.name].snapshot?.(root) : undefined) };
  const active = document.activeElement;
  const focusKey = active?.dataset.focusKey;
  const selection = samePage && active?.localName === 'textarea' && [active.selectionStart, active.selectionEnd];
  const openKeys = samePage || sameMap ? opened() : restored?.open;
  const main = shell.render(root, ctx);
  if (samePage && previous.analysis === analysis && status === 'ready') return;

  if (!samePage) clear(main);
  if (status === 'ready') views[route.name].render(main, ctx);
  else login.render(main, ctx);
  // 更新で相談の対象が消えたら、古い疑問のまま送れないようにする。
  if (previousPrompt && !previousPrompt.isConnected) document.body?.querySelector('.ai-preview')?.close();
  previous = { hash, name: route.name, status, year, classId, unitId, lessonId, mapUnit, analysis };
  for (const node of root.querySelectorAll('details')) {
    if (openKeys?.has(node.getAttribute('data-open-key'))) node.open = true;
  }
  if (focusKey) {
    const target = [...root.querySelectorAll('[data-focus-key]')].find(n => n.dataset.focusKey === focusKey);
    target?.focus({ preventScroll: true });
    if (selection) target?.setSelectionRange?.(...selection);
  }
  window.scrollTo(0, samePage || sameMap ? top : restored?.y ?? 0);
}

store.subscribe(draw);
window.addEventListener('hashchange', draw);
window.addEventListener('storage', event => {
  if (event.key !== CONFIG.auth.key && event.key !== null) return;
  // 削除の通知が届く前に同じ先生が入り直している場合もある。
  if (!source.demo && event.newValue === null) {
    ai.clearSession(store);
    notebook.clear();
    previous = null;
  }
  store.refresh();
});
store.start();
