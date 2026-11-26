// Home screen: today's plan and one button for whatever comes next.
import { h, add } from '../util.js';
import { state, streak, storageOk, dayActive } from '../store.js';
import { dueCount, dueOn } from '../srs.js';
import { session, getLesson, prog, nextStep, pick, another, STEPS, STEP_NAME, TRACK } from '../lessons.js';
import { go, icon } from '../ui.js';

const STEP_DESC = {
  listen: (n) => `听写 ${n} 句`,
  read: () => '读全文，点词查义，生词进复习本',
  speak: (n) => `跟读录音 ${n} 句`,
  write: (n) => `中译英 ${n} 句`,
};

export default function today(root) {
  const s = session();
  const lesson = getLesson(s.lesson);
  const cur = prog(s.lesson).cur;
  const due = dueCount();
  const next = nextStep();
  const days = streak();
  const firstTime = !Object.keys(state.log).some(dayActive);

  const row = (key, name, desc, done, href) =>
    h('a', { class: `step ${done ? 'done' : ''} ${next === key ? 'next' : ''}`, href },
      h('span', { class: 'step-mark' }, done ? icon('check') : name),
      h('span', { class: 'step-text' }, desc),
      next === key && h('span', { class: 'step-go' }, '下一步'));

  const reviewDesc = s.review
    ? `已复习 ${s.reviewed} 个`
    : due > 0 ? `${due} 个词句到期` : '今天没有到期的词句';
  const rows = [row('review', '复习', reviewDesc, s.review || due === 0, due > 0 ? '#/review' : '#/cards')];
  for (const step of STEPS) {
    const desc = lesson.cat === 'my' && step === 'write'
      ? `默写 ${pick(lesson, step).length} 句`
      : STEP_DESC[step](pick(lesson, step).length);
    rows.push(row(step, STEP_NAME[step], desc, Boolean(cur[step]), `#/lesson/${lesson.id}/${step}`));
  }

  let action;
  if (next) {
    const started = s.review || STEPS.some((x) => cur[x]);
    const href = next === 'review' ? '/review' : `/lesson/${lesson.id}/${next}`;
    action = h('button', { class: 'btn primary block', type: 'button', onclick: () => go(href) }, `${started ? '继续' : '开始'}：${STEP_NAME[next]}`);
  } else {
    const tomorrow = dueOn(1);
    action = h('div', { class: 'done-box' },
      h('p', { class: 'done-title' }, icon('check'), '今天的练习完成了'),
      h('p', { class: 'muted' }, tomorrow ? `明天有 ${tomorrow} 个词句要复习。` : '明天见。'),
      h('button', { class: 'btn block', onclick: () => { another(); go('/'); } }, '还有时间，再学一篇'));
  }

  const backupDue = Object.keys(state.cards).length >= 20 && Date.now() - Math.max(state.backupAt || 0, state.since || 0) > 14 * 86400000;

  add(root, h('div', { class: 'page' },
    h('header', { class: 'home-head' },
      h('h1', null, '英语一刻'),
      days > 0 && h('span', { class: 'chip' }, `连续 ${days} 天`)),
    !storageOk && h('p', { class: 'notice warn' }, '这个浏览器现在无法保存学习记录（可能是无痕模式或存储已满），关闭页面后进度会丢失。'),
    firstTime && h('div', { class: 'notice' },
      h('b', null, '怎么用'),
      h('p', null, '每天一篇短文，用四种方式各练一遍：先听写，再读懂，然后跟读，最后把中文译回英文。读的时候把生词加进复习本，之后每天开头先复习到期的词。')),
    h('section', { class: 'card lesson-card' },
      h('p', { class: 'eyebrow' }, `今日课文 · ${TRACK[lesson.cat]}${lesson.kind && lesson.cat !== 'my' ? ' · ' + lesson.kind : ''}`),
      h('h2', { lang: 'en' }, lesson.title),
      lesson.titleZh && h('p', { class: 'title-zh' }, lesson.titleZh),
      lesson.scene && h('p', { class: 'muted' }, lesson.scene)),
    h('section', { class: 'steps' }, rows),
    action,
    backupDue && h('p', { class: 'notice' }, '学习记录只存在这台设备的浏览器里。',
      h('a', { href: '#/me' }, '去备份一下'), '，换手机或清理浏览器数据时不会丢。')));
}
