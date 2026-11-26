// A lesson's overview page and its four practice steps: listen, read, speak, write.
import { h, sleep, marked, add, set } from '../util.js';
import { state } from '../store.js';
import { addCard, removeCard, hasCard } from '../srs.js';
import {
  getLesson, prog, session, openLesson, restart, markStep, pick, removeCustom,
  sentAudio, termAudio, wordAudio, STEPS, STEP_NAME, TRACK_LONG,
} from '../lessons.js';
import { WORD_RE, wordKey, normTokens, diffTokens, badRanges } from '../text.js';
import { lookup } from '../dict.js';
import * as audio from '../audio.js';
import { go, icon, toast, playBtn, topbar, openSheet, addToggle } from '../ui.js';

const STEP_INTRO = {
  listen: '听写：不看原文，把听到的写下来',
  read: '阅读：读懂全文，点任意单词查释义',
  speak: '跟读：听原声，录下自己的声音对比',
  write: '回译：看中文，写出英文，再和原句对照',
};

const termCard = (lesson, k) => {
  const term = lesson.terms[k];
  const ctx = lesson.sents.find((s) => s.t.some((span) => span[2] === k));
  return {
    id: `t:${term.t.toLowerCase()}`, k: 't', en: term.t, zh: term.zh, au: termAudio(term).src,
    cx: ctx ? ctx.en : '', cz: ctx ? ctx.zh : '', ls: lesson.id,
  };
};
const sentCard = (lesson, i) => ({
  id: `s:${lesson.id}:${i}`, k: 's', en: lesson.sents[i].en, zh: lesson.sents[i].zh,
  au: sentAudio(lesson, i).src, ls: lesson.id,
});

function missing(root) {
  add(root, h('div', { class: 'page' },
    h('p', { class: 'notice warn' }, '没有找到这篇课文。'),
    h('a', { class: 'btn', href: '#/lessons' }, '回到课文列表')));
}

export function lessonHome(root, id) {
  const lesson = getLesson(id);
  if (!lesson) return missing(root);
  const p = prog(id);
  const del = h('button', { class: 'btn danger', type: 'button' }, '删除这篇材料');
  del.addEventListener('click', () => {
    if (del.dataset.sure) { removeCustom(id); go('/lessons'); return; }
    del.dataset.sure = '1';
    del.textContent = '再点一次确认删除';
  });
  add(root, 
    topbar(TRACK_LONG[lesson.cat], '#/lessons'),
    h('div', { class: 'page' },
      h('section', { class: 'card lesson-card' },
        lesson.cat !== 'my' && h('p', { class: 'eyebrow' }, lesson.kind),
        h('h2', { lang: 'en' }, lesson.title),
        lesson.titleZh && h('p', { class: 'title-zh' }, lesson.titleZh),
        lesson.scene && h('p', { class: 'muted' }, lesson.scene),
        h('p', { class: 'muted small' }, `${lesson.sents.length} 句`,
          lesson.terms.length ? ` · ${lesson.terms.length} 个术语` : '',
          p.done.length ? ` · 已学完 ${p.done.length} 遍` : '')),
      h('section', { class: 'steps' }, STEPS.map((step) =>
        h('a', { class: `step ${p.cur[step] && !p.cur.closed ? 'done' : ''}`, href: `#/lesson/${id}/${step}` },
          h('span', { class: 'step-mark' }, p.cur[step] && !p.cur.closed ? icon('check') : STEP_NAME[step]),
          h('span', { class: 'step-text' }, STEP_INTRO[step])))),
      p.cur.closed && h('button', { class: 'btn block', onclick: () => { restart(id); go(`/lesson/${id}/listen`); } }, '从头再学一遍'),
      lesson.cat === 'my' && del));
}

export function lessonStep(root, id, step) {
  const lesson = getLesson(id);
  if (!lesson) return missing(root);
  openLesson(id);
  const isToday = session().lesson === id;
  const body = h('div', { class: 'page stage' });
  const counter = h('span', { class: 'counter' });
  add(root, topbar(`${STEP_NAME[step]} · ${lesson.title}`, isToday ? '#/' : `#/lesson/${id}`, counter), body);

  const ctx = {
    lesson, body, alive: true, onLeave: null,
    count: (n, total) => { counter.textContent = total ? `${n} / ${total}` : ''; },
    // Shown when a step is finished: records it and offers the next step.
    finish(summary) {
      ctx.count(0, 0);
      const lessonDone = markStep(id, step);
      const cur = prog(id).cur;
      const next = STEPS.find((s) => !cur[s]);
      set(body, 
        h('div', { class: 'done-box' },
          h('p', { class: 'done-title' }, icon('check'), lessonDone ? '这篇课文学完了' : `「${STEP_NAME[step]}」完成`),
          summary,
          lessonDone && h('p', { class: 'muted' }, '加进复习本的词句，明天开始会按时提醒你复习。')),
        next
          ? h('button', { class: 'btn primary block', onclick: () => go(`/lesson/${id}/${next}`) }, `下一步：${STEP_NAME[next]}`)
          : h('button', { class: 'btn primary block', onclick: () => go(isToday ? '/' : `/lesson/${id}`) }, '完成'),
        next && h('a', { class: 'btn block ghost', href: isToday ? '#/' : `#/lesson/${id}` }, '先到这里'));
      window.scrollTo(0, 0);
    },
  };
  ({ listen, read, speak, write })[step](ctx);
  return () => {
    ctx.alive = false;
    if (ctx.onLeave) ctx.onLeave();
  };
}

function textInput(placeholder) {
  return h('textarea', {
    class: 'answer', rows: 3, lang: 'en', placeholder,
    autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false',
  });
}

// The reference sentence and the learner's attempt, with the differing words marked in each.
function compare(sent, typed) {
  const ref = normTokens(sent.en);
  const inp = normTokens(typed);
  const d = diffTokens(ref, inp);
  return {
    score: d.score,
    nodes: [
      h('div', { class: 'cmp' },
        h('span', { class: 'cmp-label' }, '原句'),
        h('p', { class: 'en', lang: 'en' }, marked(sent.en, badRanges(ref, d.refOk), 'miss'))),
      typed.trim() && h('div', { class: 'cmp' },
        h('span', { class: 'cmp-label' }, '你写的'),
        h('p', { class: 'en', lang: 'en' }, marked(typed, badRanges(inp, d.inpOk), 'extra'))),
    ],
  };
}

/* ---------- listen ---------- */

function listen(ctx) {
  const { lesson, body } = ctx;
  const idx = pick(lesson, 'listen');
  if (lesson.cat === 'my' && !ctx.voicesChecked) {
    ctx.voicesChecked = true;
    audio.voicesReady().then(() => { if (ctx.alive) listen(ctx); });
    return;
  }
  if (!audio.canSay(sentAudio(lesson, idx[0]))) {
    add(body, 
      h('p', { class: 'notice warn' }, '这篇是你自己添加的材料，没有录好的音频，而这台设备的浏览器不带英文朗读功能，所以没法听写。'),
      h('button', { class: 'btn primary block', onclick: () => ctx.finish(h('p', { class: 'muted' }, '已跳过听写。')) }, '跳过这一步'));
    return;
  }
  audio.preload(idx.map((i) => sentAudio(lesson, i).src));
  const scores = [];
  let n = 0;
  show();

  function show() {
    const sent = lesson.sents[idx[n]];
    const item = sentAudio(lesson, idx[n]);
    ctx.count(n + 1, idx.length);
    const input = textInput('把听到的句子写在这里');
    const result = h('div', { class: 'result' });
    const checkBtn = h('button', { class: 'btn primary block', type: 'button', onclick: check }, '对答案');
    set(body, 
      h('p', { class: 'hint' }, sent.sp ? `${lesson.roles[sent.sp]}说：` : '', '听录音，写下听到的句子。可以反复听，拼不出的词先空着。'),
      h('div', { class: 'players' },
        playBtn(item, { label: '播放', cls: 'big' }),
        playBtn(item, { label: '慢速', cls: 'big', rate: 0.7 })),
      input, checkBtn, result);
    window.scrollTo(0, 0);
    if (state.settings.autoplay) audio.say(item);

    function check() {
      const c = compare(sent, input.value);
      scores.push(c.score);
      input.hidden = true;
      checkBtn.hidden = true;
      set(result, 
        h('p', { class: 'score' }, `听对了 ${Math.round(c.score * 100)}%`),
        c.nodes,
        sent.zh && h('p', { class: 'zh' }, sent.zh),
        c.score < 1 && h('p', { class: 'legend' }, h('mark', { class: 'miss' }, '漏掉或听错的词'), input.value.trim() && h('mark', { class: 'extra' }, '多写或写错的词')),
        h('div', { class: 'row' },
          playBtn(item, { label: '再听一遍' }),
          h('button', { class: 'btn primary grow', type: 'button', onclick: next }, n + 1 < idx.length ? '下一句' : '完成')));
    }
  }

  function next() {
    audio.stop();
    if (++n < idx.length) return show();
    const avg = Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100);
    prog(lesson.id).acc = avg;
    ctx.finish(h('p', { class: 'muted' }, `听写 ${idx.length} 句，平均听对 ${avg}%。接下来看原文，把没听出来的地方弄懂。`));
  }
}

/* ---------- read ---------- */

function sentenceNode(sent, i) {
  const p = h('p', { class: 'en', lang: 'en' });
  const words = (text, termIdx) => {
    const out = [];
    let pos = 0;
    for (const m of text.matchAll(WORD_RE)) {
      if (m.index > pos) out.push(text.slice(pos, m.index));
      const span = h('span', { class: 'w', dataset: { s: i } }, m[0]);
      if (termIdx != null) span.dataset.t = termIdx;
      out.push(span);
      pos = m.index + m[0].length;
    }
    if (pos < text.length) out.push(text.slice(pos));
    return out;
  };
  let pos = 0;
  for (const [a, b, k] of sent.t) {
    if (a > pos) p.append(...words(sent.en.slice(pos, a)));
    p.append(h('span', { class: 'term' }, words(sent.en.slice(a, b), k)));
    pos = b;
  }
  if (pos < sent.en.length) p.append(...words(sent.en.slice(pos)));
  return p;
}

function wordSheet(lesson, token, sentIdx, termIdx, repaintTerms) {
  const sent = lesson.sents[sentIdx];
  const box = h('div', { class: 'lookup' });
  if (termIdx != null) {
    const term = lesson.terms[termIdx];
    const card = termCard(lesson, termIdx);
    add(box, h('section', { class: 'entry' },
      h('p', { class: 'eyebrow' }, '本课术语'),
      h('div', { class: 'entry-head' }, h('b', { lang: 'en' }, term.t), playBtn(termAudio(term))),
      h('p', { class: 'tr' }, term.zh),
      addToggle(() => hasCard(card.id), () => { addCard(card); repaintTerms(); }, () => { removeCard(card.id); repaintTerms(); })));
  }
  const key = wordKey(token);
  const dictBox = h('section', { class: 'entry' },
    h('div', { class: 'entry-head' }, h('b', { lang: 'en' }, key), playBtn(wordAudio(token))),
    h('p', { class: 'muted' }, '正在查词典…'));
  // A one-word term is already explained above; the dictionary entry is only extra detail then.
  const single = termIdx != null && lesson.terms[termIdx].t.toLowerCase() === key.toLowerCase();
  add(box, dictBox);
  lookup(token).then((e) => {
    const status = dictBox.querySelector('.muted');
    if (!e) { status.textContent = termIdx != null ? '' : '词典里没有这个词。'; return; }
    status.remove();
    const zh = e.base ? `${e.tr ? e.tr + '\n' : ''}${e.base.word}：${e.base.tr}` : e.tr;
    const ph = e.ph || (e.base && e.base.word === key ? e.base.ph : '');
    const card = { id: `w:${key.toLowerCase()}`, k: 'w', en: key, ph, zh, au: wordAudio(token).src, cx: sent.en, cz: sent.zh, ls: lesson.id };
    add(dictBox, 
      ph && h('p', { class: 'ph' }, `/${ph}/`),
      e.tr && h('p', { class: 'tr' }, e.tr),
      e.base && h('p', { class: 'tr base' }, h('b', { lang: 'en' }, e.base.word), e.base.ph ? ` /${e.base.ph}/` : '', '\n', e.base.tr),
      !single && addToggle(() => hasCard(card.id), () => addCard(card), () => removeCard(card.id)));
  }, () => {
    dictBox.querySelector('.muted').textContent = '词典没能加载，请检查网络。';
  });
  return box;
}

function read(ctx) {
  const { lesson, body } = ctx;
  const speakers = lesson.roles ? Object.keys(lesson.roles) : [];
  audio.preload(lesson.sents.slice(0, 3).map((_, i) => sentAudio(lesson, i).src));

  const zhNodes = [];
  const rows = lesson.sents.map((sent, i) => {
    const zh = sent.zh ? h('p', { class: 'zh', hidden: true }, sent.zh) : null;
    if (zh) zhNodes.push(zh);
    return h('div', { class: `sent ${sent.sp ? (speakers.indexOf(sent.sp) === 0 ? 'sp-a' : 'sp-b') : ''}`, dataset: { i } },
      sent.sp && h('span', { class: 'who' }, lesson.roles[sent.sp]),
      sentenceNode(sent, i),
      zh,
      h('div', { class: 'sent-tools' },
        playBtn(sentAudio(lesson, i)),
        zh && h('button', { class: 'link', type: 'button', onclick: () => { zh.hidden = !zh.hidden; } }, '译文')));
  });

  // Plays the whole text sentence by sentence, highlighting the current one.
  let playing = false;
  const playAll = h('button', { class: 'btn small', type: 'button' }, '连续播放');
  playAll.addEventListener('click', async () => {
    if (playing) { playing = false; audio.stop(); return; }
    playing = true;
    playAll.textContent = '停止';
    for (let i = 0; i < rows.length && playing && ctx.alive; i++) {
      rows[i].classList.add('now');
      rows[i].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      const r = await audio.say(sentAudio(lesson, i));
      rows[i].classList.remove('now');
      if (r === 'error' || r === 'none') { toast(audio.failText(r)); break; }
      if (r !== 'done') break;
      await sleep(350);
    }
    playing = false;
    playAll.textContent = '连续播放';
  });
  const zhAll = h('button', { class: 'btn small', type: 'button' }, '显示全部译文');
  zhAll.addEventListener('click', () => {
    const show = zhNodes.some((z) => z.hidden);
    for (const z of zhNodes) z.hidden = !show;
    zhAll.textContent = show ? '隐藏全部译文' : '显示全部译文';
  });

  const termRows = lesson.terms.map((term, k) => {
    const card = termCard(lesson, k);
    return h('li', null,
      playBtn(termAudio(term)),
      h('span', { class: 'term-text' }, h('b', { lang: 'en' }, term.t), h('span', null, term.zh)),
      addToggle(() => hasCard(card.id), () => { addCard(card); paintCount(); }, () => { removeCard(card.id); paintCount(); }, { small: true }));
  });
  const termCount = h('span', { class: 'muted small' });
  const addAll = h('button', { class: 'btn small', type: 'button' }, '全部加入');
  const inBook = () => lesson.terms.filter((_, k) => hasCard(termCard(lesson, k).id)).length;
  function paintCount() {
    const n = inBook();
    termCount.textContent = `已加入复习本 ${n} / ${lesson.terms.length}`;
    addAll.hidden = n === lesson.terms.length;
  }
  const repaintTerms = () => {
    for (const li of termRows) li.querySelector('.add').repaint();
    paintCount();
  };
  addAll.addEventListener('click', () => {
    lesson.terms.forEach((_, k) => addCard(termCard(lesson, k)));
    repaintTerms();
  });

  const text = h('div', { class: 'text' }, rows);
  text.addEventListener('click', (e) => {
    const w = e.target.closest('.w');
    if (!w) return;
    for (const old of text.querySelectorAll('.w.sel')) old.classList.remove('sel');
    w.classList.add('sel');
    openSheet(wordSheet(lesson, w.textContent, Number(w.dataset.s), w.dataset.t != null ? Number(w.dataset.t) : null, repaintTerms));
  });

  add(body, 
    lesson.scene && h('p', { class: 'hint' }, lesson.scene),
    h('p', { class: 'hint' }, '点任意单词查释义。', lesson.terms.length ? '带下划线的是本课术语。' : ''),
    h('div', { class: 'row wrap' }, audio.canSay(sentAudio(lesson, 0)) && playAll, zhNodes.length > 0 && zhAll),
    text,
    lesson.terms.length > 0 && h('section', { class: 'terms' },
      h('div', { class: 'terms-head' }, h('h3', null, '本课术语'), termCount, addAll),
      h('ul', null, termRows)),
    h('button', {
      class: 'btn primary block', type: 'button',
      onclick: () => {
        const n = inBook();
        ctx.finish(lesson.terms.length
          ? h('p', { class: 'muted' }, n ? `本课 ${lesson.terms.length} 个术语，你把 ${n} 个加进了复习本。` : '这次没有把术语加进复习本。没加的词以后不会提醒复习，需要的话可以回到课文再加。')
          : null);
      },
    }, '读完了'));
  if (lesson.terms.length) paintCount();
  ctx.onLeave = () => { playing = false; };
}

/* ---------- speak ---------- */

function speak(ctx) {
  const { lesson, body } = ctx;
  const idx = pick(lesson, 'speak');
  audio.preload(idx.map((i) => sentAudio(lesson, i).src));
  let n = 0;
  let rec = null;
  let myUrl = null;
  ctx.onLeave = () => { if (rec) rec.stop(); };
  show();

  function show() {
    const sent = lesson.sents[idx[n]];
    const item = sentAudio(lesson, idx[n]);
    const hasModel = audio.canSay(item);
    ctx.count(n + 1, idx.length);
    if (myUrl) { URL.revokeObjectURL(myUrl); myUrl = null; }

    const note = h('p', { class: 'hint' });
    const recBtn = h('button', { class: 'btn rec big', type: 'button' }, icon('mic'), h('span', null, '开始录音'));
    const mine = h('button', { class: 'btn', type: 'button', hidden: true }, '听我的');
    const both = h('button', { class: 'btn', type: 'button', hidden: true }, '原声 + 我的');
    const setRec = (on, label) => {
      recBtn.classList.toggle('on', on);
      set(recBtn, icon(on ? 'stop' : 'mic'), h('span', null, label));
    };
    recBtn.addEventListener('click', async () => {
      if (rec) {
        const r = rec;
        rec = null;
        setRec(false, '重新录');
        myUrl = await r.stop();
        note.textContent = '录好了。先听自己的，再和原声对比。';
        mine.hidden = false;
        both.hidden = !hasModel;
        return;
      }
      try {
        recBtn.disabled = true;
        rec = await audio.startRec();
        if (!ctx.alive) { rec.stop(); rec = null; return; }
        setRec(true, '停止');
        note.textContent = '正在录音，读完点「停止」。';
      } catch {
        note.textContent = '没能打开麦克风。请在浏览器里允许这个网页使用麦克风，然后再试。也可以不录音，直接跟读。';
      } finally {
        recBtn.disabled = false;
      }
    });
    mine.addEventListener('click', () => audio.playRecording(myUrl));
    both.addEventListener('click', async () => {
      if ((await audio.say(item)) !== 'done') return;
      await sleep(300);
      if (ctx.alive && myUrl) audio.playRecording(myUrl);
    });
    if (!audio.recSupported()) {
      recBtn.hidden = true;
      note.textContent = location.protocol === 'https:' || location.hostname === 'localhost'
        ? '这个浏览器不支持录音。听原声后大声跟读两三遍，再进入下一句。'
        : '现在不能录音：浏览器只允许通过 https 打开的网页使用麦克风。听原声后大声跟读两三遍即可。';
    }

    set(body, 
      h('p', { class: 'hint' }, '先听原声，再模仿它的停顿和重音读出来。录下来和原声对比，自己听差别。'),
      h('div', { class: 'card speak-card' },
        sent.sp && h('span', { class: 'who' }, lesson.roles[sent.sp]),
        h('p', { class: 'en big', lang: 'en' }, sent.en),
        sent.zh && h('p', { class: 'zh' }, sent.zh)),
      hasModel && h('div', { class: 'players' },
        playBtn(item, { label: '听原声', cls: 'big' }),
        playBtn(item, { label: '慢速', cls: 'big', rate: 0.7 })),
      h('div', { class: 'players' }, recBtn),
      h('div', { class: 'row wrap center' }, mine, both),
      note,
      h('button', { class: 'btn primary block', type: 'button', onclick: next }, n + 1 < idx.length ? '下一句' : '完成'));
    window.scrollTo(0, 0);
    if (hasModel && state.settings.autoplay) audio.say(item);
  }

  function next() {
    audio.stop();
    if (rec) { rec.stop(); rec = null; }
    if (++n < idx.length) return show();
    if (myUrl) URL.revokeObjectURL(myUrl);
    ctx.finish(h('p', { class: 'muted' }, `跟读了 ${idx.length} 句。`));
  }
}

/* ---------- write ---------- */

function write(ctx) {
  const { lesson, body } = ctx;
  const idx = pick(lesson, 'write');
  audio.preload(idx.map((i) => sentAudio(lesson, i).src));
  const scores = [];
  let n = 0;
  show();

  function show() {
    const i = idx[n];
    const sent = lesson.sents[i];
    const item = sentAudio(lesson, i);
    ctx.count(n + 1, idx.length);
    const input = textInput('写出英文');
    const result = h('div', { class: 'result' });
    const checkBtn = h('button', { class: 'btn primary block', type: 'button', onclick: check }, '对照原句');
    const terms = [...new Set(sent.t.map((span) => lesson.terms[span[2]]))];
    const hintBtn = h('button', { class: 'link', type: 'button' }, '提示关键词');
    const hintBox = h('p', { class: 'hint-words', lang: 'en', hidden: true }, terms.map((t) => t.t).join(' · '));
    hintBtn.addEventListener('click', () => { hintBox.hidden = false; hintBtn.hidden = true; });

    if (sent.zh) {
      set(body, 
        h('p', { class: 'hint' }, '把这句中文译成英文。写完和原句对照，原句就是参考答案。'),
        h('div', { class: 'card prompt' }, sent.sp && h('span', { class: 'who' }, lesson.roles[sent.sp]), h('p', { class: 'zh big' }, sent.zh)),
        terms.length > 0 && hintBtn, hintBox, input, checkBtn, result);
    } else {
      // No translation to work from: read the sentence, cover it, and write it from memory.
      const shown = h('div', { class: 'card prompt' }, h('p', { class: 'en big', lang: 'en' }, sent.en));
      const cover = h('button', { class: 'btn primary block', type: 'button' }, '记住了，盖住默写');
      input.hidden = true;
      checkBtn.hidden = true;
      cover.addEventListener('click', () => {
        shown.hidden = true;
        cover.hidden = true;
        input.hidden = false;
        checkBtn.hidden = false;
        input.focus();
      });
      set(body, 
        h('p', { class: 'hint' }, '这篇材料没有中文译文，所以改成默写：先把句子读熟，盖住后凭记忆写出来。'),
        shown, cover, input, checkBtn, result);
    }
    window.scrollTo(0, 0);

    function check() {
      const c = compare(sent, input.value);
      scores.push(c.score);
      input.hidden = true;
      checkBtn.hidden = true;
      hintBtn.hidden = true;
      const card = sentCard(lesson, i);
      set(result, 
        c.nodes,
        c.score < 1 && h('p', { class: 'legend' },
          h('mark', { class: 'miss' }, '原句里你没用到的词'), input.value.trim() && h('mark', { class: 'extra' }, '你用了而原句没有的词')),
        sent.zh && c.score < 1 && h('p', { class: 'hint' }, '翻译没有唯一答案，和原句不同不一定是错。重点看原句的说法和你的有什么不一样。'),
        h('div', { class: 'row wrap' },
          audio.canSay(item) && playBtn(item, { label: '听原句' }),
          sent.zh && addToggle(() => hasCard(card.id), () => addCard(card), () => removeCard(card.id))),
        h('button', { class: 'btn primary block', type: 'button', onclick: next }, n + 1 < idx.length ? '下一句' : '完成'));
    }
  }

  function next() {
    audio.stop();
    if (++n < idx.length) return show();
    const avg = Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100);
    ctx.finish(h('p', { class: 'muted' }, `写了 ${idx.length} 句，和原句的重合度平均 ${avg}%。`));
  }
}
