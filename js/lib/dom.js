const svgTags = new Set(['svg', 'path', 'rect', 'polyline', 'circle', 'text', 'line', 'g']);

export function el(tag, attrs, ...children) {
  const node = svgTags.has(tag)
    ? document.createElementNS('http://www.w3.org/2000/svg', tag)
    : document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value == null) continue;
    if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (typeof value === 'boolean' && !key.startsWith('aria-')) node.toggleAttribute(key, value);
    else node.setAttribute(key, value);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    if (child instanceof Node) node.append(child);
    else {
      const text = document.createTextNode('');
      text.textContent = String(child);
      node.append(text);
    }
  }
  return node;
}

export function clear(node) {
  node.replaceChildren();
}
