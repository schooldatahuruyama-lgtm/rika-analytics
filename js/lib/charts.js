import { STAGES, stageInfo } from '../config.js';
import { el } from './dom.js';

export function stackedBarParts(counts, order) {
  const total = order.reduce((sum, id) => sum + (counts[id] ?? 0), 0);
  let used = 0, end = 0;
  return order.map(id => {
    const x = end;
    used += counts[id] ?? 0;
    end = total ? used / total * 100 : 0;
    return { id, x, width: end - x };
  });
}

export function stackedBar(counts, { unit = '人' } = {}) {
  const label = STAGES.map(s => `${s.label} ${counts[s.id] ?? 0} ${unit}`).join('、');
  const parts = stackedBarParts(counts, STAGES.map(s => s.id));
  // 未測定の部分には背景のしまを見せる
  return el('svg', { class: counts.unmeasured ? 'bar stage-unmeasured' : 'bar', role: 'img', 'aria-label': label },
    parts.map(({ id, x, width }) => el('rect', {
      x: x + '%', width: width + '%', height: '100%', fill: id === 'unmeasured' ? 'none' : 'var(--stage-' + id + ')'
    })));
}

// 改行で線を分ける。未測定の週も横軸の位置は残す
export function linePoints(values, width, height) {
  const step = width / Math.max(1, values.length - 1);
  const lines = [];
  let line = [];
  for (const [i, v] of values.entries()) {
    if (v == null) {
      if (line.length) lines.push(line.join(' '));
      line = [];
    } else line.push(`${i * step},${height * (100 - v) / 100}`);
  }
  if (line.length) lines.push(line.join(' '));
  return lines.join('\n');
}

// series は点の配列、または { label, values, color } の配列
export function lineChart(series, labels) {
  const rows = Array.isArray(series[0]?.values) ? series : [{ values: series }];
  const width = 600, height = 180;
  const svg = el('svg', { class: 'line-chart', viewBox: '-50 -30 680 248', role: 'img',
    'aria-label': rows.map(r => (r.label ?? '') + labels.map((l, i) => l + ' ' + (r.values[i] ?? '未測定')).join('、')).join('。') });
  for (const value of [0, 50, 100]) {
    const y = height * (100 - value) / 100;
    svg.append(el('line', { x1: 0, x2: width, y1: y, y2: y, stroke: 'var(--border)' }),
      el('text', { x: -18, y, 'text-anchor': 'end', 'dominant-baseline': 'middle' }, value));
  }
  for (const { values, color } of rows) {
    const name = color === 'sub' || stageInfo(color) ? color : 'main';
    const paint = name === 'main' ? 'currentColor' : name === 'sub' ? 'var(--stage-none)' : 'var(--stage-' + name + ')';
    const lineClass = 'line-' + name;
    const measured = values.filter(v => v != null);
    let i = 0;
    for (const points of linePoints(values, width, height).split('\n')) {
      if (!points) continue;
      svg.append(el('polyline', { points, class: lineClass, stroke: paint, fill: 'none' }));
      for (const pair of points.split(' ')) {
        const [cx, cy] = pair.split(',');
        svg.append(el('circle', { cx, cy, r: 3, class: lineClass, fill: paint }),
          el('text', { x: cx, y: cy, dy: '-.7em', 'text-anchor': 'middle', class: 'point-value' }, measured[i++]));
      }
    }
  }
  labels.forEach((label, i) => svg.append(el('text', {
    x: width * i / Math.max(1, labels.length - 1), y: height + 22, 'text-anchor': 'middle'
  }, label)));
  return svg;
}

export function stageCell(result, { onClick, title, focusKey } = {}) {
  const stage = stageInfo(result.stage);
  const label = [title, stage.label].filter(Boolean).join('　');
  return el(onClick ? 'button' : 'span', {
    'data-focus-key': focusKey, class: 'stage-cell stage-' + stage.id, title: label, 'aria-label': label, onClick
  }, stage.mark);
}
