// Entry point: loads the lessons, then shows the view that matches the address after "#".
import { h } from './util.js';
import { save, logDay } from './store.js';
import { loadLessons } from './lessons.js';
import * as audio from './audio.js';
import { closeSheet, initSheet, setRenderer } from './ui.js';
import today from './views/today.js';
import review from './views/review.js';
import { lessonHome, lessonStep } from './views/lesson.js';
import { library, addMaterial } from './views/library.js';
import cards from './views/cards.js';
import me from './views/me.js';

const main = document.getElementById('main');
const nav = document.getElementById('nav');
let cleanup = null;

// [pattern, view, tab]; views without a tab are full-screen practice with no bottom bar.
const routes = [
  [/^\/$/, today, 'today'],
  [/^\/review$/, review, null],
  [/^\/lessons$/, library, 'lessons'],
  [/^\/add$/, addMaterial, null],
  [/^\/lesson\/([\w-]+)$/, lessonHome, null],
  [/^\/lesson\/([\w-]+)\/(listen|read|speak|write)$/, lessonStep, null],
  [/^\/cards$/, cards, 'cards'],
  [/^\/me$/, me, 'me'],
];

function render() {
  const path = location.hash.replace(/^#/, '') || '/';
  audio.stop();
  closeSheet();
  if (cleanup) {
    try { cleanup(); } catch { /* a view's cleanup must never block navigation */ }
    cleanup = null;
  }
  for (const [re, view, tab] of routes) {
    const m = re.exec(path);
    if (!m) continue;
    main.replaceChildren();
    window.scrollTo(0, 0);
    nav.hidden = !tab;
    for (const a of nav.querySelectorAll('a')) a.classList.toggle('on', a.dataset.tab === tab);
    cleanup = view(main, ...m.slice(1)) || null;
    return;
  }
  location.replace('#/');
}

// Phones only allow sound that starts from a tap, so the first tap anywhere unlocks playback.
let lastActive = Date.now();
for (const ev of ['click', 'touchend', 'keydown']) {
  window.addEventListener(ev, () => {
    lastActive = Date.now();
    audio.unlock();
  }, { capture: true, passive: true });
}
// Study time: counted while the page is visible and was touched in the last minute and a half.
setInterval(() => {
  if (!document.hidden && Date.now() - lastActive < 90000) {
    logDay().sec += 10;
    save();
  }
}, 10000);

initSheet();
setRenderer(render);
window.addEventListener('hashchange', render);

loadLessons().then(render, () => {
  main.replaceChildren(
    h('div', { class: 'page' },
      h('p', { class: 'notice warn' }, '课文没能加载。请检查网络后重试。'),
      h('button', { class: 'btn primary', onclick: () => location.reload() }, '重新加载')));
});

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
