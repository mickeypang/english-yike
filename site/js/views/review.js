// Flashcard review of whatever is due today.
import { h, intervalLabel, add, set } from '../util.js';
import { state } from '../store.js';
import { dueCards, grade, schedule, GRADES } from '../srs.js';
import { reviewDone } from '../lessons.js';
import * as audio from '../audio.js';
import { go, icon, playBtn, topbar } from '../ui.js';

const BATCH = 30;

export default function review(root) {
  const body = h('div', { class: 'page stage' });
  const counter = h('span', { class: 'counter' });
  add(root, topbar('复习', '#/', counter), body);

  let queue = dueCards().slice(0, BATCH);
  let done = 0;
  if (!queue.length) {
    add(body, 
      h('div', { class: 'done-box' },
        h('p', { class: 'done-title' }, icon('check'), '今天没有要复习的词句'),
        h('p', { class: 'muted' }, Object.keys(state.cards).length
          ? '加进复习本的词句会在该复习的那天出现在这里。'
          : '复习本还是空的。学课文时把生词和术语加进来，第二天就会在这里提醒你。')),
      h('a', { class: 'btn primary block', href: '#/' }, '回到今日'));
    return;
  }
  show();

  function show() {
    const card = queue[0];
    counter.textContent = `还剩 ${queue.length}`;
    const item = { src: card.au, text: card.en };
    // Sentences, and terms already recalled twice, are asked from Chinese into English.
    const produce = card.k === 's' || (card.k === 't' && card.reps >= 2);
    const back = h('div', { class: 'flash-back', hidden: true });
    const reveal = h('button', { class: 'btn primary block', type: 'button' }, '看答案');

    const front = produce
      ? h('div', { class: 'flash-front' },
          h('p', { class: 'eyebrow' }, '用英文怎么说？'),
          h('p', { class: `zh ${card.k === 's' ? '' : 'big'}` }, card.zh))
      : h('div', { class: 'flash-front' },
          h('p', { class: 'eyebrow' }, '这是什么意思？'),
          h('div', { class: 'flash-word' }, h('p', { class: 'en big', lang: 'en' }, card.en), audio.canSay(item) && playBtn(item)));

    reveal.addEventListener('click', () => {
      reveal.hidden = true;
      back.hidden = false;
      if (produce && state.settings.autoplay) audio.say(item);
    });

    add(back, 
      produce
        ? h('div', { class: 'flash-word' }, h('p', { class: `en ${card.k === 's' ? '' : 'big'}`, lang: 'en' }, card.en), audio.canSay(item) && playBtn(item))
        : h('div', null, card.ph && h('p', { class: 'ph' }, `/${card.ph}/`), h('p', { class: 'tr' }, card.zh)),
      card.cx && h('div', { class: 'ctx' },
        h('p', { class: 'en', lang: 'en' }, card.cx),
        card.cz && h('p', { class: 'zh' }, card.cz)),
      h('p', { class: 'hint center' }, '记得怎么样？'),
      h('div', { class: 'grades' }, GRADES.map(({ g, label, cls }) =>
        h('button', { class: `grade ${cls}`, type: 'button', onclick: () => answer(card, g) },
          h('b', null, label),
          h('span', null, intervalLabel(schedule(card, g).ivl))))));

    set(body, h('div', { class: 'card flash' }, front, back), reveal);
    window.scrollTo(0, 0);
    if (!produce && state.settings.autoplay) audio.say(item);
  }

  function answer(card, g) {
    audio.stop();
    grade(card, g);
    queue.shift();
    // A forgotten card comes round again before the session ends.
    if (g === 0) queue.push(card);
    else done++;
    if (queue.length) return show();
    finish();
  }

  function finish() {
    counter.textContent = '';
    reviewDone(done);
    const left = dueCards().length;
    set(body, 
      h('div', { class: 'done-box' },
        h('p', { class: 'done-title' }, icon('check'), `复习了 ${done} 个词句`),
        left > 0 && h('p', { class: 'muted' }, `今天还有 ${left} 个到期。可以现在继续，也可以先学课文。`)),
      left > 0 && h('button', { class: 'btn block', type: 'button', onclick: () => { queue = dueCards().slice(0, BATCH); done = 0; show(); } }, '再复习一组'),
      h('button', { class: 'btn primary block', type: 'button', onclick: () => go('/') }, '继续今天的课文'));
  }
}
