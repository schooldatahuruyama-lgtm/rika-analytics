import { test } from 'node:test';
import { AI } from '../js/ai-config.js';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';

const root = new URL('../', import.meta.url);
function files(dir) {
  return readdirSync(new URL(dir, root), { withFileTypes: true }).flatMap(entry => {
    const path = dir + entry.name;
    return entry.isDirectory() ? files(path + '/') : [path];
  });
}

const scripts = files('js/');
const app = ['index.html', ...scripts];
const sources = new Map([...app, ...files('css/')].map(path =>
  [path, readFileSync(new URL(path, root), 'utf8')]));
const settings = ['js/firebase-config.js', 'js/config.js', 'js/ai-config.js'];
const hosts = ['jyugyolog-default-rtdb.firebaseio.com', 'securetoken.googleapis.com', 'schooldatahuruyama-lgtm.github.io'];
const namespaces = ['http://www.w3.org/2000/svg', 'http://www.w3.org/1999/xhtml'];
const addresses = /https?:\/\/[^\s"'`<>)]*/gi;

test('設定以外に外の住所を書かない（名前空間だけは除く）', () => {
  for (const [path, source] of sources) {
    if (settings.includes(path)) continue;
    for (const [url] of source.matchAll(addresses)) {
      assert.ok(namespaces.includes(url), path + ': ' + url);
    }
  }
});

test('設定の通信先と授業ログのリンクは許可した host だけ', () => {
  for (const path of settings) {
    for (const [url] of sources.get(path).matchAll(addresses)) {
      if (path === 'js/ai-config.js') { assert.equal(url, AI.url); continue; }
      const { host } = new URL(url);
      assert.ok(hosts.includes(host), path + ': ' + host);
    }
  }
});

function resources(source) {
  const refs = [];
  for (const [tag, name] of source.matchAll(/<(script|link|img)\b[^>]*>/gi)) {
    const attribute = name.toLowerCase() === 'link' ? /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i
      : /\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
    const match = tag.match(attribute);
    if (match) refs.push(match[1] ?? match[2] ?? match[3]);
  }
  return refs;
}

test('import（動的も含む）と script・link の相対の先がファイルとしてある', () => {
  const imports = /\bimport\s*(?:\(\s*|[^;'"()`]*?\bfrom\s*)?['"`]([^'"`]+)['"`]/g;
  for (const path of app) {
    const source = sources.get(path);
    const refs = [...source.matchAll(imports)].map(match => match[1]);
    for (const ref of [...refs, ...resources(source)]) {
      if (/^(?:[a-z][\w+.-]*:|\/\/)/i.test(ref)) continue;
      const url = new URL(ref, new URL(path, root));
      assert.ok(url.href.startsWith(root.href) && statSync(url, { throwIfNoEntry: false })?.isFile(),
        path + ' → ' + ref);
    }
  }
});

function forbid(paths, pattern) {
  for (const path of paths) assert.equal(sources.get(path).match(pattern)?.[0], undefined, path);
}

test('HTML の直接の書きこみと文字列からのコード実行をしない', () => {
  forbid(app, /innerHTML|outerHTML|insertAdjacentHTML|document\s*\.\s*write|\beval\s*\(|\bnew\s+Function\b/);
});

test('localStorage は読むだけ', () => {
  forbid(scripts, /localStorage\s*\.\s*(?:setItem|removeItem|clear)\b/);
});

test('console.log を残さない', () => {
  forbid(scripts, /console\s*\.\s*log\b/);
});

test('index.html は外のスクリプト・リンク・画像・フォントを読みこまない', () => {
  const html = sources.get('index.html');
  const base = new URL('https://example.invalid/');
  for (const ref of resources(html)) {
    if (!ref.startsWith('data:')) assert.equal(new URL(ref, base).origin, base.origin, ref);
  }
  assert.doesNotMatch(html, /(?:@import\s+(?:url\(\s*)?|url\(\s*)["']?(?:https?:)?\/\/|\bsrcset\s*=\s*["'][^"']*\/\//i);
});

test('中つぎの住所は空か Workers のみで、AI の鍵を置かない', () => {
  assert.ok(AI.url === '' || /^https:\/\/[a-z0-9.-]+\.workers\.dev$/.test(AI.url));
  const key = /\bsk-[a-zA-Z0-9_-]{16,}/;
  for (const path of scripts) {
    assert.ok(!/api\.openai\.com/i.test(sources.get(path)) && !key.test(sources.get(path)), path);
  }
  assert.ok(!key.test(readFileSync(new URL('worker/ai-worker.js', root), 'utf8')));
});
