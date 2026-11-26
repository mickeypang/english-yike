// Pure text helpers shared by the app and the build scripts (no DOM in here).

export const WORD_RE = /[A-Za-z][A-Za-z0-9]*(?:['’-][A-Za-z0-9]+)*/g;

// Abbreviations such as "UPS" or "PoE" keep their capitals so they stay distinct from "ups".
export const wordKey = (token) => {
  const t = token.replace(/’/g, "'");
  return /[A-Z]/.test(t.slice(1)) ? t : t.toLowerCase();
};

// File names must not rely on letter case: macOS file systems treat "US" and "us" as the same name.
export const wordFile = (key) => (/[A-Z]/.test(key) ? 'uc-' : '') + key.toLowerCase().replace(/'/g, '_');

export const shardOf = (key) => {
  const w = key.toLowerCase();
  return /^[a-z]{2}/.test(w) ? w.slice(0, 2) : /^[a-z]/.test(w) ? w[0] + '_' : '__';
};

const NUMBERS = {
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
  eleven: '11', twelve: '12', thirteen: '13', fourteen: '14', fifteen: '15', sixteen: '16', seventeen: '17', eighteen: '18',
  nineteen: '19', twenty: '20', thirty: '30', forty: '40', fifty: '50', sixty: '60', seventy: '70', eighty: '80', ninety: '90',
};
const CONTRACTIONS = {
  "i'm": 'i am', "i'll": 'i will', "i've": 'i have', "i'd": 'i would', "it's": 'it is', "that's": 'that is', "there's": 'there is',
  "what's": 'what is', "let's": 'let us', "we'll": 'we will', "we're": 'we are', "we've": 'we have', "you're": 'you are',
  "you'll": 'you will', "they're": 'they are', "don't": 'do not', "doesn't": 'does not', "didn't": 'did not', "won't": 'will not',
  "can't": 'can not', cannot: 'can not', "isn't": 'is not', "aren't": 'are not', "wasn't": 'was not', "haven't": 'have not',
};

// Words of a sentence in a comparable form, each remembering where it sits in the original text.
export function normTokens(text) {
  const out = [];
  const re = /[A-Za-z0-9]+(?:[’'.:,][A-Za-z0-9]+)*/g;
  let m;
  while ((m = re.exec(text))) {
    let t = m[0].toLowerCase().replace(/’/g, "'");
    if (/^[\d,.:]+$/.test(t)) t = t.replace(/,/g, '');
    const parts = (CONTRACTIONS[t] || NUMBERS[t] || t).split(' ');
    for (const p of parts) out.push({ t: p, at: m.index, end: m.index + m[0].length });
  }
  return out;
}

// Longest common subsequence: which reference words the input got, and which input words fit nowhere.
export function diffTokens(ref, inp) {
  const n = ref.length;
  const m = inp.length;
  const lcs = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] = ref[i].t === inp[j].t ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const refOk = new Array(n).fill(false);
  const inpOk = new Array(m).fill(false);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (ref[i].t === inp[j].t) { refOk[i] = inpOk[j] = true; i++; j++; }
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) i++;
    else j++;
  }
  return { refOk, inpOk, score: n ? lcs[0][0] / n : 0 };
}

// Character ranges of the original text whose words did not match, merged per written word.
export function badRanges(tokens, ok) {
  const ranges = [];
  tokens.forEach((tok, k) => {
    if (ok[k]) return;
    const last = ranges[ranges.length - 1];
    if (!last || last[0] !== tok.at) ranges.push([tok.at, tok.end]);
  });
  return ranges;
}

export function splitSentences(text) {
  const out = [];
  for (const line of text.split(/\n+/)) {
    const parts = line.match(/[^.!?。！？]+(?:[.!?。！？]+["”’')\]]*|$)/g) || [];
    let buf = '';
    for (let i = 0; i < parts.length; i++) {
      buf += parts[i];
      const next = parts[i + 1];
      // "3.5 meters" and "Mr. Lee" contain a full stop without ending the sentence.
      if (next !== undefined && (/^\S/.test(next) || /\b(?:Mr|Mrs|Ms|Dr|No|vs|e\.g|i\.e)\.$/.test(buf))) continue;
      if (buf.trim()) out.push(buf.trim());
      buf = '';
    }
    if (buf.trim()) out.push(buf.trim());
  }
  return out;
}
