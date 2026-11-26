// All learning data lives in this browser's localStorage under one key.
import { dayKey } from './util.js';

const KEY = 'yingyu-yike.v1';
const APP = 'yingyu-yike';

const fresh = () => ({
  v: 1,
  settings: { rate: 1, load: 'short', track: 'both', autoplay: true },
  cards: {},      // id -> spaced-repetition card
  progress: {},   // lesson id -> { cur: {listen, read, speak, write, closed}, done: [dates], acc }
  log: {},        // 'YYYY-MM-DD' -> { rev, add, sec, steps: [], lessons }
  session: null,  // { date, lesson, review, reviewed }
  custom: [],     // lessons the user pasted in
  backupAt: 0,
  since: Date.now(),
});

export let storageOk = true;

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      return { ...fresh(), ...saved, settings: { ...fresh().settings, ...saved.settings } };
    }
  } catch {
    storageOk = false;
  }
  return fresh();
}

export const state = read();

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    storageOk = true;
  } catch {
    storageOk = false;
  }
  return storageOk;
}

export function logDay() {
  const k = dayKey();
  return state.log[k] || (state.log[k] = { rev: 0, add: 0, sec: 0, steps: [], lessons: 0 });
}

export const dayActive = (k) => {
  const l = state.log[k];
  return Boolean(l && (l.rev > 0 || l.steps.length > 0));
};

// Consecutive days with practice, counting back from today (or yesterday if today is still empty).
export function streak() {
  const d = new Date();
  if (!dayActive(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (dayActive(dayKey(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export function exportData() {
  return JSON.stringify({ app: APP, exported: new Date().toISOString(), state });
}

// Replaces everything with the contents of a backup. Throws if the text is not one of our backups.
export function importData(text) {
  const data = JSON.parse(text);
  if (!data || data.app !== APP || !data.state || data.state.v !== 1 || typeof data.state.cards !== 'object') {
    throw new Error('not a backup of this app');
  }
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, fresh(), data.state);
  state.settings = { ...fresh().settings, ...data.state.settings };
  save();
  return Object.keys(state.cards).length;
}
