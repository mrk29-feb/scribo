// Rule packs: data-only extensions loaded from packs/*.json at build time.
// A pack never changes code; it adds words, phrases and sentence variants.
//
// {
//   "name": "koreksi-editor-emerald",          required, short slug
//   "description": "...",                       optional
//   "whitelist":    ["word", ...],             never flagged as misspelling
//   "compounds":    ["in depth", ...],         hyphenate before a noun (G11)
//   "replacements": [{ "from": "discuss about", "to": "discuss", "note": "..." }],   (E01)
//   "banned":       ["phrase", ...],           flagged like A01
//   "bank":         [{ "name": "...", "sentence": "exact sentence", "variants": ["...", "..."] }]
// }
import * as R from './rules.js';
import { addWhite } from './spell.js';

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const phraseRe = s => new RegExp(`(?<![\\p{L}\\p{N}])${esc(s.trim()).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`, 'giu');

// Returns a list of problems; an empty list means the pack is usable.
export function validatePack(p) {
  const errs = [];
  if (!p || typeof p !== 'object') return ['bukan objek JSON'];
  if (typeof p.name !== 'string' || !p.name.trim()) errs.push('"name" wajib diisi');
  const arr = (k, test) => { if (p[k] === undefined) return; if (!Array.isArray(p[k])) { errs.push(`"${k}" harus berupa daftar`); return; } p[k].forEach((x, i) => { const e = test(x); if (e) errs.push(`${k}[${i}]: ${e}`); }); };
  arr('whitelist', x => typeof x === 'string' && x.trim() ? '' : 'harus teks');
  arr('compounds', x => typeof x === 'string' && /^\S+( \S+)+$/.test(x.trim()) ? '' : 'harus dua kata atau lebih, dipisah spasi');
  arr('banned', x => typeof x === 'string' && x.trim() ? '' : 'harus teks');
  arr('replacements', x => x && typeof x.from === 'string' && x.from.trim() && typeof x.to === 'string' && x.from.trim() !== x.to.trim() ? '' : 'butuh "from" dan "to" yang berbeda');
  arr('bank', x => x && typeof x.sentence === 'string' && x.sentence.trim() && Array.isArray(x.variants) && x.variants.length ? '' : 'butuh "sentence" dan "variants"');
  return errs;
}

export const loaded = [];
export function applyPacks(packs) {
  for (const p of packs) {
    if (validatePack(p).length) continue;
    const name = p.name.trim();
    if (loaded.some(l => l.name === name)) continue;
    addWhite(p.whitelist || []);
    for (const c of p.compounds || []) { const k = c.trim().toLowerCase(); if (!R.COMPOUNDS.includes(k)) R.COMPOUNDS.push(k); }
    for (const b of p.banned || []) R.PACK.banned.push({ re: phraseRe(b), text: b, pack: name });
    for (const r of p.replacements || []) R.PACK.replacements.push({ re: phraseRe(r.from), from: r.from.trim(), to: r.to.trim(), note: r.note || '', pack: name });
    (p.bank || []).forEach((b, i) => R.BANK.push({ id: `P${loaded.length + 1}.${i + 1}`, name: b.name || 'Kalimat baku (paket)', re: new RegExp(esc(b.sentence.trim()), 'g'), variants: b.variants }));
    loaded.push({ name, description: p.description || '', counts: { whitelist: (p.whitelist || []).length, compounds: (p.compounds || []).length, replacements: (p.replacements || []).length, banned: (p.banned || []).length, bank: (p.bank || []).length } });
  }
}
