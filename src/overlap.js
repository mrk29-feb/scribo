// Overlap detector: sentence-level containment of word 6-grams against the
// author's earlier manuscripts, computed locally in the browser.
import { sentences, countWords } from './engine.js';

const N = 6;
const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
const grams = words => { const g = []; for (let i = 0; i + N <= words.length; i++) g.push(words.slice(i, i + N).join(' ')); return g; };

// sources: [{ name, text }]
export function buildIndex(sources) {
  const index = new Map();
  for (const s of sources) for (const g of grams(norm(s.text))) { if (!index.has(g)) index.set(g, new Set()); index.get(g).add(s.name); }
  return index;
}

// Returns findings (code O01) for sentences whose 6-grams overlap >= threshold.
export function findOverlap(model, index, threshold = 0.5, bank = []) {
  const out = []; let total = 0, shared = 0; let seq = 0;
  model.paras.forEach((p, pi) => {
    if (!['body', 'abstract', 'hyp'].includes(p.kind)) return;
    for (const s of sentences(p.text)) {
      if (countWords(s.text) < 10) continue;
      const g = grams(norm(s.text)); if (!g.length) continue;
      const hits = new Map(); let k = 0;
      for (const x of g) { const src = index.get(x); if (src) { k++; for (const n of src) hits.set(n, (hits.get(n) || 0) + 1); } }
      total += g.length; shared += k;
      const ratio = k / g.length;
      if (ratio >= threshold) {
        const top = [...hits.entries()].sort((a, b) => b[1] - a[1])[0][0];
        const inBank = bank.some(b => b.pi === pi && b.start < s.start + s.text.length && s.start < b.end);
        out.push({ id: `O01-${seq++}`, code: 'O01', label: 'PENANDA', layer: 'O', pi, start: s.start, end: s.start + s.text.length, text: s.text,
          msg: `${Math.round(ratio * 100)}% frasa kalimat ini sama dengan "${top}"${inBank ? '; ada varian di Bank variasi' : '; tulis ulang manual jika perlu'}`, options: [], ratio });
      }
    }
  });
  return { findings: out, overall: total ? shared / total : 0 };
}
