import { conceptsOfUnit } from './map-data.js';

// 通し番号は親から、半行の位置は葉から決める。
export function layoutTree(roots, childrenOf) {
  const place = new Map();
  let cols = 0, rows = 0;
  function visit(id, col, parent) {
    if (place.has(id)) return;
    const index = place.size;
    const box = { col, row: 0, index, up: parent ? index - parent.index : 0 };
    place.set(id, box);
    cols = Math.max(cols, col + 1);
    const children = childrenOf(id).map(child => visit(child, col + 1, box)).filter(Boolean);
    if (children.length) box.row = Math.floor((children[0].row + children.at(-1).row) / 2);
    else {
      box.row = rows;
      rows += 2;
    }
    return box;
  }
  for (const id of roots) visit(id, 0);
  return { place, cols, rows, count: place.size };
}

export function unitTree(links, unitId) {
  const items = conceptsOfUnit(unitId).sort((a, b) => a.order - b.order);
  const order = new Map(items.map(c => [c.key, c.order]));
  const parents = new Map(items.map(c => [c.key, []]));
  const children = new Map(items.map(c => [c.key, []]));
  for (const { from, to, kind } of links) {
    if (kind === 'prereq' && order.has(from) && order.has(to)) parents.get(to).push(from);
  }

  // たどりかけの項目に戻る線は、木に入れず点線に残す。
  const depths = new Map();
  const visiting = new Set();
  function depth(key) {
    if (depths.has(key)) return depths.get(key);
    visiting.add(key);
    let level = 0;
    for (const from of parents.get(key)) {
      if (!visiting.has(from)) level = Math.max(level, depth(from) + 1);
    }
    visiting.delete(key);
    depths.set(key, level);
    return level;
  }
  for (const { key } of items) depth(key);

  const roots = [], extra = [];
  for (const { key } of items) {
    const list = parents.get(key);
    list.sort((a, b) => depth(b) - depth(a) || order.get(a) - order.get(b));
    const main = list.find(from => depth(from) < depth(key));
    if (main) {
      children.get(main).push(key);
      list.unshift(...list.splice(list.indexOf(main), 1));
    } else roots.push(key);
    for (const from of list) {
      if (from !== main) extra.push({ from, to: key });
    }
  }
  return { roots, childrenOf: key => children.get(key) ?? [], extra, prereqOf: key => parents.get(key) ?? [] };
}

export function columnEdges(weights, inset) {
  const total = weights.reduce((sum, w) => sum + w, 0);
  let start = 0;
  return weights.map(w => {
    const width = w / total * 100;
    const left = start + width * inset;
    start += width;
    return { left, right: start - width * inset };
  });
}

export function edgePath(a, b, edges) {
  const x1 = edges[a.col].right, x2 = edges[b.col].left;
  const y1 = a.row + 1, y2 = b.row + 1;
  const m = (x1 + x2) / 2;
  return `M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}`;
}
