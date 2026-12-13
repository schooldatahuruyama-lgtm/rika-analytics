import { CONFIG } from './config.js';
import { createAuth } from './auth.js';
import { createNet } from './net.js';
import { createCache } from './cache.js';
import { createRepo } from './repo.js';
import { analyze } from './analysis.js';
import { createStore } from './store.js';
import { parseRoute, routeHash } from './router.js';
import { clear } from './lib/dom.js';
import * as shell from './views/shell.js';
import * as login from './views/login.js';
import * as home from './views/home.js';
import * as student from './views/student.js';
import * as concept from './views/concept.js';
import * as growth from './views/growth.js';
import * as map from './views/map.js';

const now = Date.now;
async function createSource() {
  if (new URLSearchParams(location.search).get('demo') === '1') {
    const { createDemoSource } = await import('./demo/demo-source.js');
    return createDemoSource({ now });
  }
  const auth = createAuth({ storage: localStorage, fetch, now });
  const net = createNet({ fetch, auth });
  const cache = createCache({ indexedDB });
  return createRepo({ net, cache, auth, now });
}

const source = await createSource();
const store = createStore({ source, analyze, config: CONFIG, now, setInterval, clearInterval });
const root = document.getElementById('app');
const views = { home, student, concept, growth, map };
const go = (name, params) => { location.hash = routeHash(name, params); };
let previous;

function draw() {
  const state = store.state;
  const route = parseRoute(location.hash);
  const ctx = { state, store, route, go, source };
  const { status, analysis, classId, unitId } = state;
  const samePage = previous?.hash === location.hash && previous.status === status
    && previous.classId === classId && previous.unitId === unitId;
  const focusKey = document.activeElement?.dataset.focusKey;
  const top = window.scrollY;
  const main = shell.render(root, ctx);
  if (samePage && previous.analysis === analysis && status === 'ready') return;

  if (!samePage) clear(main);
  if (status === 'ready') views[route.name].render(main, ctx);
  else login.render(main, ctx);
  previous = { hash: location.hash, status, classId, unitId, analysis };
  if (focusKey) {
    const target = [...root.querySelectorAll('[data-focus-key]')].find(n => n.dataset.focusKey === focusKey);
    target?.focus({ preventScroll: true });
  }
  window.scrollTo(0, samePage ? top : 0);
}

store.subscribe(draw);
window.addEventListener('hashchange', draw);
store.start();
