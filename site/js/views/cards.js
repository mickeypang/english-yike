// The review book: every saved word, term and sentence, and when each is due.
import { h, dueLabel, dayNum, add, set } from '../util.js';
import { state } from '../store.js';
import { dueCount, removeCard, isMature } from '../srs.js';
import { getLesson } from '../lessons.js';
import { go, playBtn, openSheet, closeSheet } from '../ui.js';

const KIND = { w: '单词', t: '术语', s: '句子' };

function detail(card, onRemove) {
  const lesson = card.ls && getLesson(card.ls);
  const del = h('button', { class: 'btn danger block', type: 'button' }, '移出复习本');
  del.addEventListener('click', () => {
    removeCard(card.id);
    closeSheet();
    onRemove();
  });
  return h('div', { class: 'lookup' },
    h('section', { class: 'entry' },
      h('p', { class: 'eyebrow' }, KIND[card.k]),
      h('div', { class: 'entry-head' }, h('b', { lang: 'en' }, card.en), playBtn({ src: card.au, text: card.en })),
      card.ph && h('p', { class: 'ph' }, `/${card.ph}/`),
      h('p', { class: 'tr' }, card.zh),
      card.cx && h('div', { class: 'ctx' }, h('p', { class: 'en', lang: 'en' }, card.cx), card.cz && h('p', { class: 'zh' }, card.cz)),
      h('p', { class: 'muted small' },
        card.reps ? `已复习 ${card.reps} 次，下次复习：${dueLabel(card.due)}` : `还没复习过，${card.due <= dayNum() ? '今天' : dueLabel(card.due)}第一次复习`,
        card.lapses ? `，忘过 ${card.lapses} 次` : '',
        lesson ? `。来自《${lesson.title}》` : ''),
      del));
}

export default function cards(root) {
  const listBox = h('div', { class: 'list' });
  const summary = h('p', { class: 'muted small' });
  const search = h('input', { class: 'field', type: 'search', placeholder: '搜索英文或中文' });
  const head = h('div', { class: 'cards-head' });
  let filter = 'all';
  const tabs = h('div', { class: 'seg' }, [['all', '全部'], ['w', '单词'], ['t', '术语'], ['s', '句子']].map(([key, label]) =>
    h('button', { type: 'button', dataset: { key }, onclick: () => { filter = key; paint(); } }, label)));

  function paint() {
    const all = Object.values(state.cards);
    const due = dueCount();
    set(head, due > 0
      ? h('button', { class: 'btn primary block', type: 'button', onclick: () => go('/review') }, `开始复习（${due} 个到期）`)
      : all.length > 0 && h('p', { class: 'notice' }, '今天没有到期的词句。'));
    summary.textContent = all.length ? `共 ${all.length} 个，其中 ${all.filter(isMature).length} 个已掌握（复习间隔达到 3 周）。` : '';
    for (const b of tabs.children) b.classList.toggle('on', b.dataset.key === filter);

    const q = search.value.trim().toLowerCase();
    const shown = all
      .filter((c) => (filter === 'all' || c.k === filter) && (!q || c.en.toLowerCase().includes(q) || c.zh.includes(q)))
      .sort((a, b) => a.due - b.due || a.en.localeCompare(b.en));
    set(listBox, ...shown.map((card) =>
      h('button', { class: 'list-item card-row', type: 'button', onclick: () => openSheet(detail(card, paint)) },
        h('span', { class: 'list-text' },
          h('b', { lang: 'en' }, card.en),
          h('span', null, card.zh.split('\n')[0])),
        h('span', { class: `tag ${card.due <= dayNum() ? 'doing' : ''}` }, dueLabel(card.due)))));
    if (!shown.length) {
      add(listBox, h('p', { class: 'empty' }, all.length
        ? '没有符合条件的词句。'
        : '复习本还是空的。学课文时，点单词或术语旁边的「加入复习本」，它们就会出现在这里，并按记忆规律安排复习。'));
    }
  }
  search.addEventListener('input', paint);

  add(root, h('div', { class: 'page' },
    h('header', { class: 'home-head' }, h('h1', null, '复习本')),
    head, summary,
    Object.keys(state.cards).length > 0 && h('div', { class: 'filters' }, search, tabs),
    listBox));
  paint();
}
