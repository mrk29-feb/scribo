// Learning rule candidates from an editor's corrections, and harvesting terms.
// Two sources: a .docx with the editor's tracked changes, or two versions of a text.
import { knownWord, ukVariant } from './spell.js';
import * as R from './rules.js';

const tok = s => s.match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?|\s+|[^\p{L}\p{N}\s]/gu) || [];
const isWord = t => /^[\p{L}\p{N}]/u.test(t);

// Token-level LCS diff -> list of hunks { a: [old tokens], b: [new tokens], i, j }
function diff(A, B) {
  const n = A.length, m = B.length;
  if (n * m > 4e6) return null;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const hunks = []; let i = 0, j = 0, cur = null;
  const flush = () => { if (cur) { hunks.push(cur); cur = null; } };
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { flush(); i++; j++; }
    else if (j < m && (i === n || L[i][j + 1] >= L[i + 1][j])) { cur ||= { a: [], b: [], i, j }; cur.b.push(B[j++]); }
    else { cur ||= { a: [], b: [], i, j }; cur.a.push(A[i++]); }
  }
  flush();
  return hunks;
}

function prevWord(T, k) { for (let x = k - 1; x >= 0; x--) if (isWord(T[x])) return T.slice(x, k).join(''); return ''; }
function nextWord(T, k) { for (let x = k; x < T.length; x++) if (isWord(T[x])) return T.slice(k, x + 1).join(''); return ''; }

// pairs: [{ before, after }] -> { candidates: [...], rewrites: n }
export function learnFromPairs(pairs) {
  const map = new Map(); let rewrites = 0;
  for (const { before, after } of pairs) {
    if (before === after) continue;
    const A = tok(before), B = tok(after); const hs = diff(A, B);
    if (!hs) { rewrites++; continue; }
    // sentence index of each old token; sentences heavily changed are rewrites, not rules
    const sentOf = []; let sIdx = 0; A.forEach((t, k) => { sentOf[k] = sIdx; if (/^[.!?]$/.test(t)) sIdx++; });
    const sentWords = new Map(), changed = new Map(), hunkCount = new Map();
    A.forEach((t, k) => { if (isWord(t)) sentWords.set(sentOf[k], (sentWords.get(sentOf[k]) || 0) + 1); });
    for (const h of hs) { const si = sentOf[Math.min(h.i, A.length - 1)] ?? 0; changed.set(si, (changed.get(si) || 0) + [...h.a, ...h.b].filter(isWord).length); hunkCount.set(si, (hunkCount.get(si) || 0) + 1); }
    const rewritten = new Set([...changed].filter(([si, n]) => n / Math.max(1, sentWords.get(si) || 1) > 0.3 || hunkCount.get(si) >= 3).map(([si]) => si));
    rewrites += rewritten.size;
    for (const h of hs) {
      if (rewritten.has(sentOf[Math.min(h.i, A.length - 1)] ?? 0)) continue;
      const oldS = h.a.join(''), newS = h.b.join('');
      const words = [...h.a, ...h.b].filter(isWord).length;
      if (/\d/.test(oldS + newS)) continue;                          // numbers are substance, never rules
      if (words > 6) { rewrites++; continue; }                       // sentence rewrites are not rules
      if (oldS.toLowerCase() === newS.toLowerCase() && oldS.trim() === newS.trim()) continue;
      const left = prevWord(A, h.i), right = nextWord(A, h.i + h.a.length);
      const leftB = prevWord(B, h.j), rightB = nextWord(B, h.j + h.b.length);
      let type, from, to;
      const oneWordSwap = h.a.length === 1 && h.b.length === 1 && isWord(h.a[0]) && isWord(h.b[0]);
      if (/^\s+$/.test(oldS) && newS === '-' || (oldS === ' ' && newS === '‑')) { type = 'compound'; from = `${left.trim()} ${right.trim()}`; to = `${left.trim()}-${right.trim()}`; }
      else if (oneWordSwap) { type = 'replace'; from = oldS; to = newS; }
      else { type = 'replace'; from = (left + oldS + right).trim(); to = (leftB + newS + rightB).trim(); }
      from = from.replace(/\s+/g, ' '); to = to.replace(/\s+/g, ' ');
      if (!from || from === to || from.length > 80) continue;
      const kind = type === 'compound' ? 'compound' : (oneWordSwap && knownWord(newS.toLowerCase()) && !knownWord(oldS.toLowerCase()) ? 'spelling' : 'replace');
      const key = `${kind}|${from.toLowerCase()}|${to.toLowerCase()}`;
      const at = A.slice(0, h.i).join('').length;
      const ctx = (at > 60 ? '…' + before.slice(at - 60, at).replace(/^\S*\s/, '') : before.slice(0, at)) + '[' + oldS + ' → ' + newS + ']' + before.slice(at + oldS.length, at + oldS.length + 60).replace(/\s\S*$/, '') + '…';
      if (!map.has(key)) map.set(key, { kind, from, to, count: 0, example: ctx });
      map.get(key).count++;
    }
  }
  const candidates = [...map.values()].sort((a, b) => b.count - a.count || a.from.localeCompare(b.from));
  return { candidates, rewrites };
}

// Harvest: words outside the dictionary, and hyphenated compounds not yet in the compound list.
export function harvest(texts) {
  const words = new Map(), comps = new Map();
  for (const t of texts) {
    for (const m of t.matchAll(/(?<![\p{L}\-’'@/.\d_])[a-z]{3,}(?![\p{L}’'@/\d_-])/gu)) { const w = m[0]; if (!knownWord(w) && !ukVariant(w)) words.set(w, (words.get(w) || 0) + 1); }
    for (const m of t.matchAll(/\b([a-z]{2,})-([a-z]{3,})\b(?= [a-z]{3,})/g)) { const k = `${m[1]} ${m[2]}`; if (!R.COMPOUNDS.includes(k)) comps.set(k, (comps.get(k) || 0) + 1); }
  }
  return {
    words: [...words].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([w, n]) => ({ w, n })),
    compounds: [...comps].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([w, n]) => ({ w, n })),
  };
}

// Split two plain versions into aligned paragraph pairs (same paragraph count, or best effort by order).
export function pairParagraphs(a, b) {
  const A = a.filter(x => x.trim()), B = b.filter(x => x.trim());
  const pairs = []; let j = 0;
  for (let i = 0; i < A.length && j < B.length; i++) {
    // allow skipping one paragraph on either side if the next one matches better
    const sim = (x, y) => { const s = new Set(x.toLowerCase().split(/\s+/)); const t = y.toLowerCase().split(/\s+/); return t.filter(w => s.has(w)).length / Math.max(1, Math.max(s.size, t.length)); };
    if (j + 1 < B.length && sim(A[i], B[j + 1]) > sim(A[i], B[j]) + 0.3) j++;
    if (sim(A[i], B[j]) >= 0.5) pairs.push({ before: A[i], after: B[j++] });
  }
  return pairs;
}

// Build a pack object from the author's selections.
export function makePack(name, description, sel) {
  const p = { name, description, created: new Date().toISOString().slice(0, 10) };
  if (sel.whitelist.length) p.whitelist = sel.whitelist;
  if (sel.compounds.length) p.compounds = sel.compounds;
  if (sel.replacements.length) p.replacements = sel.replacements;
  return p;
}
