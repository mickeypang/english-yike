// Lessons (built-in and pasted-in), today's session, and per-lesson progress.
import { state, save, logDay } from './store.js';
import { dayKey, pad } from './util.js';
import { wordKey, wordFile } from './text.js';
import { dueCount } from './srs.js';

export const STEPS = ['listen', 'read', 'speak', 'write'];
export const STEP_NAME = { review: '复习', listen: '听', read: '读', speak: '说', write: '写' };
export const TRACK = { elv: '弱电', trd: '外贸', my: '我的材料' };
export const TRACK_LONG = { elv: '弱电施工与维护', trd: '外贸', my: '我的材料' };

let data = { order: { elv: [], trd: [] }, lessons: [] };
let byId = new Map();
let words = {};

export async function loadLessons() {
  const [lessons, wordList] = await Promise.all([
    fetch('data/lessons.json').then((r) => r.json()),
    fetch('data/words.json').then((r) => r.json()).catch(() => ({})),
  ]);
  data = lessons;
  byId = new Map(data.lessons.map((l) => [l.id, l]));
  words = wordList;
}

export const builtin = (cat) => data.lessons.filter((l) => l.cat === cat);
export const getLesson = (id) => byId.get(id) || state.custom.find((l) => l.id === id) || null;

export function prog(id) {
  return state.progress[id] || (state.progress[id] = { cur: {}, done: [] });
}

// The study order: the two tracks alternate, unless the user chose only one.
export function studyOrder() {
  const { elv, trd } = data.order;
  const track = state.settings.track;
  if (track === 'elv') return [...elv];
  if (track === 'trd') return [...trd];
  const out = [];
  for (let i = 0; i < Math.max(elv.length, trd.length); i++) {
    if (elv[i]) out.push(elv[i]);
    if (trd[i]) out.push(trd[i]);
  }
  return out;
}

function nextLessonId() {
  const order = studyOrder();
  const unseen = order.find((id) => prog(id).done.length === 0);
  if (unseen) return unseen;
  // Everything has been studied once: go round again, least recently studied first.
  const last = (id) => prog(id).done[prog(id).done.length - 1] || '';
  return [...order].sort((a, b) => last(a).localeCompare(last(b)))[0];
}

export function session() {
  const today = dayKey();
  let s = state.session;
  if (!s || s.date !== today || !getLesson(s.lesson)) {
    // A lesson left unfinished yesterday stays the lesson of the day.
    const carry = s && getLesson(s.lesson) && !prog(s.lesson).cur.closed ? s.lesson : null;
    const lesson = carry || nextLessonId();
    if (prog(lesson).cur.closed) prog(lesson).cur = {};
    s = state.session = { date: today, lesson, review: false, reviewed: 0 };
    save();
  }
  return s;
}

// Opening a lesson makes it today's lesson, unless today's lesson is already finished.
export function openLesson(id) {
  const s = session();
  if (s.lesson !== id && !prog(s.lesson).cur.closed) {
    s.lesson = id;
    save();
  }
}

export function restart(id) {
  prog(id).cur = {};
  const s = session();
  if (s.lesson === id || prog(s.lesson).cur.closed) s.lesson = id;
  save();
}

// After finishing today's lesson: move on to the next one.
export function another() {
  const s = session();
  s.lesson = nextLessonId();
  if (prog(s.lesson).cur.closed) prog(s.lesson).cur = {};
  save();
  return s.lesson;
}

export function addCustom(title, sentences) {
  const id = `my-${Date.now().toString(36)}`;
  state.custom.push({
    id, cat: 'my', kind: '我的材料', title, titleZh: '', scene: '',
    sents: sentences.map((en) => ({ en, zh: '', t: [] })),
    terms: [],
  });
  save();
  return id;
}

export function removeCustom(id) {
  state.custom = state.custom.filter((l) => l.id !== id);
  delete state.progress[id];
  if (state.session && state.session.lesson === id) state.session = null;
  save();
}

// Returns true when this step completed the whole lesson.
export function markStep(id, step) {
  const p = prog(id);
  p.cur[step] = true;
  const day = logDay();
  if (!day.steps.includes(step)) day.steps.push(step);
  let finished = false;
  if (!p.cur.closed && STEPS.every((s) => p.cur[s])) {
    p.cur.closed = true;
    p.done.push(dayKey());
    day.lessons = (day.lessons || 0) + 1;
    finished = true;
  }
  save();
  return finished;
}

export function reviewDone(count) {
  const s = session();
  s.review = true;
  s.reviewed = (s.reviewed || 0) + count;
  save();
}

// What to do next today: 'review', one of STEPS, or null when the day is complete.
export function nextStep() {
  const s = session();
  if (!s.review && dueCount() > 0) return 'review';
  const cur = prog(s.lesson).cur;
  return STEPS.find((step) => !cur[step]) || null;
}

// Which sentences each step practises. "short" keeps a session near fifteen minutes.
export function pick(lesson, step) {
  const all = lesson.sents.map((_, i) => i);
  // Pasted-in material has no translation; writing then works from memory instead (see the write view).
  const translated = all.filter((i) => lesson.sents[i].zh);
  const usable = step === 'write' && translated.length ? translated : all;
  if (state.settings.load === 'full') return usable;
  if (step === 'listen') return all.filter((i) => i % 2 === 0).slice(0, 4);
  if (step === 'speak') return all.filter((i) => i % 2 === 1).slice(0, 3);
  // Writing: the sentences richest in terms, in reading order.
  return usable
    .sort((a, b) => lesson.sents[b].t.length - lesson.sents[a].t.length || a - b)
    .slice(0, 3)
    .sort((a, b) => a - b);
}

// Each clip's address carries a short code that changes when the clip is re-recorded, so a
// phone that saved the old clip fetches the new one instead of playing stale audio.
export const sentAudio = (lesson, i) => ({
  src: lesson.cat === 'my' ? null : `audio/${lesson.id}/${pad(i + 1)}.m4a?v=${lesson.sents[i].h}`,
  text: lesson.sents[i].en,
});
export const termAudio = (term) => ({ src: `audio/terms/${term.a}.m4a?v=${term.h}`, text: term.t });
const wordSrc = (key) => (Object.hasOwn(words, key) ? `audio/words/${wordFile(key)}.m4a?v=${words[key]}` : null);
export const wordAudio = (token) => ({ src: wordSrc(wordKey(token)), text: token });

// Every audio clip of the built-in lessons, for downloading the whole app for offline use.
export function allAudio() {
  const out = new Set();
  for (const lesson of data.lessons) {
    lesson.sents.forEach((_, i) => out.add(sentAudio(lesson, i).src));
    for (const term of lesson.terms) out.add(termAudio(term).src);
  }
  for (const key of Object.keys(words)) out.add(wordSrc(key));
  return [...out];
}
