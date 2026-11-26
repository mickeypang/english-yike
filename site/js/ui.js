// Small pieces of interface shared by the views.
import { h } from './util.js';
import * as audio from './audio.js';

const SVG = 'http://www.w3.org/2000/svg';
const STROKE = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
const ICONS = {
  play: '<path d="M8 5.5v13l11-6.5z"/>',
  back: `<path d="M15 5l-7 7 7 7" ${STROKE}/>`,
  check: `<path d="M5 12.5l4.5 4.5L19 7.5" ${STROKE}/>`,
  plus: `<path d="M12 5v14M5 12h14" ${STROKE}/>`,
  mic: `<rect x="9" y="3" width="6" height="11" rx="3" ${STROKE}/><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21" ${STROKE}/>`,
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>',
  close: `<path d="M6 6l12 12M18 6L6 18" ${STROKE}/>`,
};

export function icon(name) {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', 'ic');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[name];
  return s;
}

let rerender = () => {};
export const setRenderer = (fn) => { rerender = fn; };
export function go(path) {
  if (location.hash === '#' + path) rerender();
  else location.hash = path;
}

let toastTimer = 0;
export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

// A button that speaks `item` ({src, text}, or a function returning one).
export function playBtn(item, { label = '', rate, cls = '' } = {}) {
  const b = h('button', { class: `play ${cls}`, type: 'button', 'aria-label': label || '播放' }, icon('play'), label && h('span', null, label));
  b.addEventListener('click', async (e) => {
    e.stopPropagation();
    b.classList.add('on');
    const r = await audio.say(typeof item === 'function' ? item() : item, rate);
    b.classList.remove('on');
    if (r === 'error' || r === 'none') toast(audio.failText(r));
  });
  return b;
}

export function topbar(title, backHref, right) {
  return h('header', { class: 'topbar' },
    h('a', { class: 'back', href: backHref, 'aria-label': '返回' }, icon('back')),
    h('h1', null, title),
    h('span', { class: 'topbar-right' }, right));
}

const sheet = () => document.getElementById('sheet');
export function openSheet(content) {
  const el = sheet();
  el.querySelector('.sheet-body').replaceChildren(content);
  el.hidden = false;
}
export function closeSheet() {
  const el = sheet();
  if (el.hidden) return;
  el.hidden = true;
  el.querySelector('.sheet-body').replaceChildren();
}
export function initSheet() {
  const el = sheet();
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.closest('.sheet-close')) closeSheet();
  });
  el.querySelector('.sheet-close').append(icon('close'));
}

// A toggle that puts a card into the review book and shows whether it is already there.
export function addToggle(isIn, onAdd, onRemove, { small = false } = {}) {
  const b = h('button', { type: 'button', class: `add ${small ? 'small' : ''}` });
  const paint = () => {
    const inBook = isIn();
    b.classList.toggle('in', inBook);
    b.replaceChildren(icon(inBook ? 'check' : 'plus'), h('span', null, inBook ? '已在复习本' : '加入复习本'));
  };
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isIn()) onRemove();
    else onAdd();
    paint();
  });
  paint();
  b.repaint = paint;
  return b;
}
