import { conceptByKey } from './map-data.js';
import { linksOf, traceBack } from './map-logic.js';

export function validKey(text) {
  return typeof text === 'string' && /^[^.$#\[\]\/\p{Cc}]{1,100}$/u.test(text);
}

export function validateNewLink(links, { from, to, kind }) {
  if (!conceptByKey(from) || !conceptByKey(to)) return { ok: false, message: '項目を選んでください' };
  if (from === to) return { ok: false, message: '同じ項目どうしは結べません' };
  const prereq = kind === 'prereq';
  const groups = linksOf(links, prereq ? to : from);
  if (!Object.hasOwn(groups, kind)) return { ok: false, message: '種類を選んでください' };
  if (groups[kind].includes(prereq ? from : to)) {
    return { ok: false, message: 'このつながりは、もうあります' };
  }
  // 候補を出すときの段数に限らず、前提を最後までたどる
  if (prereq && traceBack(links, from, links.length).some(x => x.key === to)) {
    return { ok: false, message: '前提が輪になるので結べません' };
  }
  return { ok: true };
}

export function treeOf(units, concepts) {
  const grades = [];
  for (const unit of units) {
    let group = grades.find(g => g.grade === unit.grade);
    if (!group) {
      group = { grade: unit.grade, fields: [] };
      grades.push(group);
    }
    let field = group.fields.find(f => f.field === unit.field);
    if (!field) {
      field = { field: unit.field, units: [] };
      group.fields.push(field);
    }
    field.units.push({ unit, concepts: concepts.filter(c => c.unitId === unit.id).sort((a, b) => a.order - b.order) });
  }
  return grades.sort((a, b) => a.grade - b.grade);
}

export function newLinkId(now, random) {
  const time = new Date(now).toISOString().replace(/\D/g, '');
  return 'c-' + time + String(random).replace(/[^a-z0-9]/g, '');
}
