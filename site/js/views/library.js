// The list of lessons, and the form for pasting in your own material.
import { h, add } from '../util.js';
import { state } from '../store.js';
import { builtin, prog, addCustom, STEPS, TRACK_LONG } from '../lessons.js';
import { splitSentences } from '../text.js';
import * as audio from '../audio.js';
import { go, topbar } from '../ui.js';

function status(id) {
  const p = prog(id);
  if (p.done.length && (p.cur.closed || !STEPS.some((s) => p.cur[s]))) return ['done', p.done.length > 1 ? `学完 ${p.done.length} 遍` : '已学完'];
  if (STEPS.some((s) => p.cur[s])) return ['doing', '学习中'];
  return ['', ''];
}

function item(lesson, n) {
  const [cls, label] = status(lesson.id);
  return h('a', { class: 'list-item', href: `#/lesson/${lesson.id}` },
    h('span', { class: 'num' }, n),
    h('span', { class: 'list-text' },
      h('b', { lang: 'en' }, lesson.title),
      h('span', null, lesson.titleZh || `${lesson.sents.length} 句`)),
    label && h('span', { class: `tag ${cls}` }, label));
}

export function library(root) {
  const group = (cat, lessons, note) => h('section', { class: 'group' },
    h('h2', null, TRACK_LONG[cat]),
    note && h('p', { class: 'muted small' }, note),
    h('div', { class: 'list' }, lessons.map((l, i) => item(l, i + 1))));

  add(root, h('div', { class: 'page' },
    h('header', { class: 'home-head' }, h('h1', null, '课文')),
    group('elv', builtin('elv'), '从勘察、布线、安装调试，到验收和日常维护。'),
    group('trd', builtin('trd'), '一笔安防设备出口订单：从询盘到售后。'),
    h('section', { class: 'group' },
      h('h2', null, TRACK_LONG.my),
      h('p', { class: 'muted small' }, '把工作里遇到的英文（邮件、说明书、规格书）贴进来，同样可以点词查义、听写和默写。'),
      state.custom.length > 0 && h('div', { class: 'list' }, state.custom.map((l, i) => item(l, i + 1))),
      h('a', { class: 'btn block', href: '#/add' }, '添加材料'))));
}

export function addMaterial(root) {
  const title = h('input', { class: 'field', type: 'text', maxlength: 60, placeholder: '标题，例如：交换机说明书第 3 节' });
  const text = h('textarea', { class: 'answer tall', rows: 10, lang: 'en', placeholder: '把英文粘贴到这里', spellcheck: 'false' });
  const info = h('p', { class: 'hint' });
  const saveBtn = h('button', { class: 'btn primary block', type: 'button', disabled: true }, '保存');
  const MAX = 40;

  const sentences = () => splitSentences(text.value).filter((s) => /[A-Za-z]{2,}.*\s.*[A-Za-z]{2,}/.test(s));
  text.addEventListener('input', () => {
    const n = sentences().length;
    saveBtn.disabled = n === 0;
    info.textContent = !text.value.trim() ? ''
      : n === 0 ? '没有识别出英文句子。'
      : n > MAX ? `共 ${n} 句，一篇太长不好练，只会保存前 ${MAX} 句。可以把后面的另存一篇。`
      : `共 ${n} 句。`;
  });
  saveBtn.addEventListener('click', () => {
    const list = sentences().slice(0, MAX);
    const id = addCustom(title.value.trim() || list[0].split(/\s+/).slice(0, 6).join(' '), list);
    go(`/lesson/${id}`);
  });

  const voiceNote = h('p', { class: 'notice', hidden: true }, '这台设备的浏览器没有英文朗读功能，所以自己添加的材料不能听，只能读和默写。内置课文不受影响。');
  audio.voicesReady().then(() => { voiceNote.hidden = audio.canTTS(); });

  add(root, 
    topbar('添加材料', '#/lessons'),
    h('div', { class: 'page' },
      h('p', { class: 'hint' }, '自己添加的材料没有中文译文和术语表，朗读用的是这台设备自带的声音。内容只保存在这台设备上。'),
      voiceNote, title, text, info, saveBtn));
}
