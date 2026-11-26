// Spaced repetition: each card comes back after a growing interval, sooner if it was forgotten.
import { state, save, logDay } from './store.js';
import { dayNum } from './util.js';

export const GRADES = [
  { g: 0, label: '忘了', cls: 'g-again' },
  { g: 1, label: '模糊', cls: 'g-hard' },
  { g: 2, label: '记得', cls: 'g-good' },
  { g: 3, label: '很熟', cls: 'g-easy' },
];

export const hasCard = (id) => Boolean(state.cards[id]);

// card: { id, k: 'w' word | 't' term | 's' sentence, en, zh, ph, au, cx, cz, ls }
export function addCard(card) {
  if (state.cards[card.id]) return false;
  const today = dayNum();
  // First review is tomorrow: it was just studied today.
  state.cards[card.id] = { ...card, ad: today, due: today + 1, ivl: 0, ease: 2.5, reps: 0, lapses: 0 };
  logDay().add++;
  save();
  return true;
}

export function removeCard(id) {
  delete state.cards[id];
  save();
}

export function schedule(card, g) {
  const today = dayNum();
  let { ivl, ease, reps, lapses } = card;
  if (g === 0) {
    return { ivl: 0, ease: Math.max(1.3, ease - 0.2), reps: 0, lapses: lapses + 1, due: today };
  }
  // A card that was just forgotten starts again with shorter steps.
  const relearn = lapses > 0;
  if (g === 1) {
    ivl = reps === 0 ? 1 : Math.max(ivl + 1, Math.round(ivl * 1.2));
    ease = Math.max(1.3, ease - 0.15);
  } else if (g === 2) {
    ivl = reps === 0 ? (relearn ? 1 : 2) : Math.max(ivl + 1, Math.round(ivl * ease));
  } else {
    ivl = reps === 0 ? (relearn ? 2 : 4) : Math.max(ivl + 2, Math.round(ivl * ease * 1.3));
    ease += 0.15;
  }
  ivl = Math.min(ivl, 365);
  return { ivl, ease, reps: reps + 1, lapses, due: today + ivl };
}

export function grade(card, g) {
  Object.assign(card, schedule(card, g));
  logDay().rev++;
  save();
}

export function dueCards() {
  const today = dayNum();
  return Object.values(state.cards)
    .filter((c) => c.due <= today)
    .sort((a, b) => a.due - b.due || a.ad - b.ad);
}

export const dueCount = () => dueCards().length;

export function dueOn(offset) {
  const day = dayNum() + offset;
  return Object.values(state.cards).filter((c) => (offset === 1 ? c.due <= day : c.due === day)).length;
}

// A card counts as learned once its interval reaches three weeks.
export const isMature = (c) => c.ivl >= 21;
