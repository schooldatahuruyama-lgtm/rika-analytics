// 画面テストで使う要素と、タグ・id・クラス・属性の検索だけを扱う
class Element {
  constructor(tag) {
    this.tag = tag;
    this.localName = tag;
    this.attrs = new Map();
    this.dataset = {};
    this.children = [];
    this.events = {};
  }
  setAttribute(key, value) {
    this.attrs.set(key, String(value));
    if (key === 'value') this.value = String(value);
    if (key === 'href' && value.startsWith('#')) this.hash = value;
    if (key === 'data-focus-key') this.dataset.focusKey = value;
  }
  getAttribute(key) { return this.attrs.get(key); }
  removeAttribute(key) { this.attrs.delete(key); }
  addEventListener(name, fn) { this.events[name] = fn; }
  get isConnected() {
    return this === document.getElementById('app') || this === document.body || !!this.parentNode?.isConnected;
  }
  remove() {
    if (this.parentNode) this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1);
    this.parentNode = null;
  }
  append(...nodes) {
    for (const node of nodes) {
      node.remove();
      node.parentNode = this;
      this.children.push(node);
    }
  }
  replaceChildren(...nodes) {
    for (const node of this.children) node.parentNode = null;
    this.children = [];
    this.append(...nodes);
    if (this.tag === 'select') Object.assign(this, nodes, { length: nodes.length });
  }
  get childElementCount() { return this.children.filter(n => n.tag !== '#text').length; }
  get textContent() { return this.text ?? this.children.map(n => n.textContent).join(''); }
  set textContent(value) { this.text = value; }
  querySelectorAll(selector) {
    const [part, ...rest] = selector.split(' ');
    return this.children.flatMap(n => {
      const match = part === n.tag || part === '#' + n.getAttribute('id')
        || n.getAttribute('class')?.split(' ').some(c => part === '.' + c)
        || (part === '[data-focus-key]' && n.dataset.focusKey);
      if (!match) return n.querySelectorAll(selector);
      return rest.length ? n.querySelectorAll(rest.join(' ')) : [n, ...n.querySelectorAll(selector)];
    });
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0]; }
  focus(options) { document.activeElement = this; this.options = options; }
  showModal() { this.open = true; this.querySelector('button').focus(); }
  close() { this.open = false; this.events.close?.(); }
}

export function setupDom() {
  const root = new Element('div');
  globalThis.Node = Element;
  globalThis.document = {
    getElementById: () => root, createElement: tag => new Element(tag),
    createElementNS: (_, tag) => new Element(tag), createTextNode: () => new Element('#text')
  };
  return root;
}

export async function waitFor(check) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error('画面の更新が完了しませんでした');
}
