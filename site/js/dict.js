// English-Chinese dictionary, split into small files by the first two letters and loaded on demand.
import { shardOf } from './text.js';

let index = null; // { v, shards, abbr }
const cache = new Map();

async function loadIndex() {
  if (!index) {
    const r = await fetch('data/dict/index.json');
    if (!r.ok) throw new Error(`dict index ${r.status}`);
    const d = await r.json();
    index = { v: d.v, shards: new Set(d.shards), abbr: d.abbr || {} };
  }
  return index;
}

const shardUrl = (ix, name) => `data/dict/${name}.json?v=${ix.v}`;

// Every dictionary file, for downloading the whole app for offline use.
export async function dictFiles() {
  const ix = await loadIndex();
  return [...ix.shards].map((name) => shardUrl(ix, name));
}

async function shard(name) {
  const ix = await loadIndex();
  if (!ix.shards.has(name)) return null;
  if (!cache.has(name)) {
    const loading = fetch(shardUrl(ix, name)).then((r) => {
      if (!r.ok) throw new Error(`dict ${r.status}`);
      return r.json();
    });
    cache.set(name, loading);
    loading.catch(() => cache.delete(name));
  }
  return cache.get(name);
}

async function entry(key) {
  const s = await shard(shardOf(key));
  if (!s) return null;
  if (Object.hasOwn(s.e, key)) return { word: key, ph: s.e[key][0], tr: s.e[key][1], lemma: s.e[key][2] || null };
  if (Object.hasOwn(s.f, key)) return { word: key, ph: '', tr: '', lemma: s.f[key] };
  return null;
}

// Resolves to { word, ph, tr, base } or null. `base` is the dictionary form when `word` is an
// inflection ("installed" -> "install"). Rejects if the dictionary files cannot be loaded.
export async function lookup(raw) {
  const w = raw.replace(/’/g, "'").replace(/^['-]+|['-]+$/g, '');
  // Written like an abbreviation ("FOB", "PoE", "RJ45"): the hand-checked list wins, because a
  // general dictionary explains "FOB" as a watch chain.
  if (/[A-Z]/.test(w.slice(1)) || /\d/.test(w)) {
    const { abbr } = await loadIndex();
    if (Object.hasOwn(abbr, w.toUpperCase())) return { word: w, ph: '', tr: abbr[w.toUpperCase()], base: null };
  }
  const lower = w.toLowerCase();
  const tries = [...new Set([w, lower, lower.replace(/'s$/, ''), lower.replace(/s'$/, 's')])];
  for (const t of tries) {
    const e = await entry(t);
    if (!e) continue;
    const b = e.lemma ? await entry(e.lemma) : null;
    const base = b && b.tr ? { word: b.word, ph: b.ph, tr: b.tr } : null;
    if (!e.tr && !base) continue;
    return { word: e.word, ph: e.ph, tr: e.tr, base };
  }
  return null;
}
