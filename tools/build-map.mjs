// 理科クエストの教材から、学習内容マップの表を作る道具。
// 使い方: node tools/build-map.mjs <Rika_app のフォルダ>
//   js/map-data.js（単元・項目）と js/problem-data.js（問題 → 項目）を書き出し、
//   項目の basic（前提の conceptId）から作った前提のつながりを標準出力に JSON で出す。
// 同じ入力なら同じ出力になる（並びは理科クエストの順に固定）。
// 教材が増えたら作り直す。出力の 2 つの表は手で直さない。
import { createRequire } from 'node:module';
import { existsSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = process.argv[2];
if (!src) {
  console.error('使い方: node tools/build-map.mjs <Rika_app のフォルダ>');
  process.exit(1);
}
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
// 単元の教材ではないファイル
const NOT_UNIT = new Set(['curriculum', 'tutor-boards', 'readings']);

const curriculum = require(join(src, 'content', 'curriculum.js'));
const unitRows = curriculum.units();

const units = [];
const concepts = [];
const problems = {};
const basicLinks = [];
const keyOfId = {}; // conceptId → 項目の鍵（理科クエストでは conceptId は単元をまたいで重ならない）

// 問題文の先頭 40 文字（空白は 1 つにまとめる）
function head(p) {
  const s = String(p.prompt ?? p.text ?? '').replace(/\s+/g, ' ').trim();
  return [...s].slice(0, 40).join('');
}

for (const row of unitRows) {
  const file = join(src, 'content', row.id + '.js');
  const has = !NOT_UNIT.has(row.id) && existsSync(file);
  units.push({ id: row.id, title: row.title, grade: row.grade, field: row.field, hasContent: has });
  if (!has) continue;
  const unit = require(file).unit;
  unit.concepts.forEach((c, i) => {
    const key = row.id + '/' + c.id;
    if (keyOfId[c.id]) throw new Error('conceptId が重なっています: ' + c.id);
    keyOfId[c.id] = key;
    concepts.push({ key, unitId: row.id, conceptId: c.id, title: c.title, order: i });
  });
  const add = p => {
    if (!p) return;
    if (problems[p.id]) throw new Error('問題 id が重なっています: ' + p.id);
    problems[p.id] = { c: row.id + '/' + p.concept, t: head(p) };
  };
  for (const a of unit.areas) {
    for (const s of a.stages) {
      add(s.warmup);
      (s.problems || []).forEach(add);
      (s.retryPool || []).forEach(add);
    }
  }
  for (const c of unit.concepts) (c.checkPool || []).forEach(add);
  // basic は前提の conceptId（文字列。配列でも読む）
  for (const c of unit.concepts) {
    const basics = c.basic == null ? [] : [].concat(c.basic);
    for (const b of basics) basicLinks.push({ from: b, to: c.id });
  }
}

// conceptId → 鍵。マップに無い前提は警告して除く
const links = [];
for (const l of basicLinks) {
  const from = keyOfId[l.from];
  const to = keyOfId[l.to];
  if (!from || !to) {
    console.error('basic が見つかりません: ' + l.from + ' → ' + l.to);
    continue;
  }
  links.push({ from, to, kind: 'prereq' });
}

for (const [key, p] of Object.entries(problems)) {
  if (!concepts.some(c => c.key === p.c)) console.error('項目に無い問題: ' + key + ' ' + p.c);
}

const HEADER = '// 理科クエストの教材から tools/build-map.mjs が作った表。手で直さない（教材が増えたら作り直す）。\n';

writeFileSync(join(root, 'js', 'map-data.js'),
  HEADER +
  'export const UNITS = ' + JSON.stringify(units, null, 2) + ';\n\n' +
  'export const CONCEPTS = ' + JSON.stringify(concepts, null, 2) + ';\n\n' +
  `const UNIT_BY_ID = new Map(UNITS.map(u => [u.id, u]));
const CONCEPT_BY_KEY = new Map(CONCEPTS.map(c => [c.key, c]));
const KEY_BY_CONCEPT_ID = new Map(CONCEPTS.map(c => [c.conceptId, c.key]));

export function unitById(id) {
  return UNIT_BY_ID.get(id);
}

export function conceptByKey(key) {
  return CONCEPT_BY_KEY.get(key);
}

export function conceptsOfUnit(unitId) {
  return CONCEPTS.filter(c => c.unitId === unitId);
}

// 授業ログの記録の conceptId から項目の鍵へ。マップに無ければ unknown/ を付ける
export function keyOfConceptId(conceptId) {
  return KEY_BY_CONCEPT_ID.get(conceptId) ?? 'unknown/' + conceptId;
}
`);

writeFileSync(join(root, 'js', 'problem-data.js'),
  HEADER + '// 問題の id → { c: 項目の鍵, t: 問題文の先頭 40 文字 }\n' +
  'export const PROBLEMS = ' + JSON.stringify(problems, null, 1) + ';\n');

process.stdout.write(JSON.stringify(links, null, 1) + '\n');
console.error(`単元 ${units.length}・項目 ${concepts.length}・問題 ${Object.keys(problems).length}・basic 由来 ${links.length}`);
