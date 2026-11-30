// Integrity checks (P01-P07): compare the original model with the output.
import { readDocx } from './docx.js';
import { countWords, sentences } from './engine.js';
import { BANNED, LIMITS } from './rules.js';

const ARTICLE = new Set(['body', 'abstract', 'title', 'hyp', 'heading', 'caption', 'note', 'equation', 'appendix', 'meta', 'decl']);
const multiset = arr => { const m = new Map(); for (const x of arr) m.set(x, (m.get(x) || 0) + 1); return m; };
const diff = (a, b) => { const A = multiset(a), B = multiset(b), out = []; for (const [k, v] of A) if ((B.get(k) || 0) !== v) out.push(`${k} (${v} → ${B.get(k) || 0})`); for (const [k, v] of B) if (!A.has(k)) out.push(`${k} (0 → ${v})`); return out; };
const textOf = (m, kinds) => m.paras.filter(p => kinds.has(p.kind)).map(p => p.text).join('\n');

const numbers = t => (t.match(/\d[\d,]*(?:\.\d+)?|(?<![\w)])\.\d+/g) || []).map(s => String(parseFloat(s.replace(/,/g, '')))); // value-normalised
const citations = t => (t.match(/\([^()]*?(?:19|20)\d{2}[a-z]?\)/g) || []).map(s => s.replace(/\s+/g, ' ').replace(/\bet al(?!\.)/g, 'et al.'));
const terms = t => (t.match(/\b(?:[A-Z]{2,}[A-Za-z0-9]*|H\d+[a-z]?)\b/g) || []).filter(x => !/^U\.?S$/.test(x));
const violations = m => {
  const t = textOf(m, new Set(['body', 'abstract', 'title', 'hyp']));
  return { em: (t.match(/—/g) || []).length, banned: (t.match(new RegExp(BANNED.source, 'gi')) || []).length,
    long: m.paras.filter(p => p.kind === 'body').reduce((n, p) => n + sentences(p.text).filter(s => countWords(s.text) > LIMITS.sentenceWords).length, 0) };
};

export async function verify(origModel, outBuf, label) {
  const { model } = await readDocx(outBuf);
  const res = [];
  const A = textOf(origModel, ARTICLE), B = textOf(model, ARTICLE);
  const d1 = diff(numbers(A), numbers(B)); res.push({ code: 'P01', name: 'Angka', ok: !d1.length, detail: d1.slice(0, 8).join('; ') });
  const d2 = diff(citations(A), citations(B)); res.push({ code: 'P02', name: 'Sitasi', ok: !d2.length, detail: d2.slice(0, 8).join('; ') });
  const d3 = diff(terms(A), terms(B)); res.push({ code: 'P03', name: 'Istilah teknis dan label hipotesis', ok: !d3.length, detail: d3.slice(0, 8).join('; ') });
  const tabA = origModel.tableTexts.join('\n'), tabB = model.tableTexts.join('\n');
  const refA = origModel.refs.join('\n'), refB = model.refs.join('\n');
  const p4 = [];
  if (tabA !== tabB) p4.push('isi tabel berubah'); if (refA !== refB) p4.push('daftar pustaka berubah');
  if (origModel.mathCount !== model.mathCount) p4.push('jumlah persamaan berubah'); if (origModel.drawings !== model.drawings) p4.push('jumlah gambar berubah');
  res.push({ code: 'P04', name: 'Blok terkunci (tabel, persamaan, gambar, referensi)', ok: !p4.length, detail: p4.join('; ') });
  const va = violations(origModel), vb = violations(model);
  const p5 = []; for (const k of ['em', 'banned', 'long']) if (vb[k] > va[k]) p5.push(`${k}: ${va[k]} → ${vb[k]}`);
  res.push({ code: 'P05', name: 'Tidak menambah pelanggaran aturan penulis', ok: !p5.length, detail: p5.join('; ') });
  res.push({ code: 'P06', name: 'Jumlah kata', ok: true, detail: `${origModel.counts.total} → ${model.counts.total}` });
  const np = m => m.paras.filter(p => p.kind !== 'empty').length;
  const p7 = np(origModel) === np(model) && origModel.tableCount === model.tableCount && origModel.captions.length === model.captions.length;
  res.push({ code: 'P07', name: 'Kelengkapan (paragraf, tabel, judul tabel)', ok: p7, detail: `${np(origModel)}/${origModel.tableCount}/${origModel.captions.length} → ${np(model)}/${model.tableCount}/${model.captions.length}` });
  return { label, checks: res, model };
}

// Tracked output with all revisions accepted must equal the clean output.
export function sameText(mA, mB) {
  const a = mA.paras.map(p => p.text), b = mB.paras.map(p => p.text);
  if (a.length !== b.length) return { ok: false, detail: `jumlah paragraf ${a.length} vs ${b.length}` };
  const bad = a.findIndex((t, i) => t !== b[i]);
  return bad < 0 ? { ok: true, detail: '' } : { ok: false, detail: `paragraf ${bad + 1} berbeda` };
}
