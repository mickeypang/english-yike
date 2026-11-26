// DOM and date helpers.

export function add(el, ...kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false || k === '') continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}

// Replaces an element's children; unlike the native method it skips null/false and flattens arrays.
export function set(el, ...kids) {
  el.replaceChildren();
  return add(el, kids);
}

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (typeof v !== 'string' && k in el) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  return add(el, kids);
}

export const pad = (n) => String(n).padStart(2, '0');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// Whole days since 1970 in local time; cards are scheduled in these.
export const dayNum = (d = new Date()) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);

export function daysAgoKey(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return dayKey(d);
}

export function dueLabel(due) {
  const d = due - dayNum();
  if (d <= 0) return '今天';
  if (d === 1) return '明天';
  if (d < 30) return `${d} 天后`;
  if (d < 365) return `${Math.round(d / 30)} 个月后`;
  return '1 年后';
}

export function intervalLabel(days) {
  if (days <= 0) return '稍后再问';
  if (days < 30) return `${days} 天`;
  if (days < 365) return `${Math.round(days / 30)} 个月`;
  return '1 年';
}

// Fragment of `text` with the given character ranges wrapped in <mark class=cls>.
export function marked(text, ranges, cls) {
  const frag = document.createDocumentFragment();
  let pos = 0;
  for (const [a, b] of ranges) {
    if (a > pos) frag.append(text.slice(pos, a));
    frag.append(h('mark', { class: cls }, text.slice(a, b)));
    pos = b;
  }
  if (pos < text.length) frag.append(text.slice(pos));
  return frag;
}
