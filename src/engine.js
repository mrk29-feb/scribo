// Rule engine: no AI, no network. Input is a document model from docx.js.
// Each finding: { id, code, label, layer, pi, start, end, text, msg, options[] }
//   options = candidate replacements for text[start:end]; [] = manual fix only.
import * as R from './rules.js';
import { knownWord, ukVariant, suggest, isWhite, PREFIX_RE } from './spell.js';

export const CODE_INFO = {
  M01: 'Spasi ganda', M02: 'Spasi sebelum tanda baca', M03: 'Tidak ada spasi setelah tanda baca', M04: 'Kata ganda',
  M05: 'Artikel a/an', M06: 'Spasi di dalam kurung', M07: 'Tanda kutip campuran', M08: 'Spasi sebelum persen',
  G01: 'Kemungkinan salah ketik', G01c: 'Kandidat kamus', G02: 'Kata yang sering tertukar', G03: 'Kesesuaian subjek-predikat',
  G04: 'Nomina tak terhitung', G05: 'Interferensi Indonesia-Inggris', G06: 'Preposisi tidak baku', G08: 'Huruf kecil awal kalimat',
  G09: 'Frasa baku / kelas kata', G10: 'Awalan terpisah', G11: 'Kata majemuk tanpa tanda hubung', K01: 'Sistem ejaan', K02: 'Tanda hubung kata majemuk', K03: 'Kapitalisasi istilah',
  K04: 'Singkatan sebelum definisi', K05: 'US / U.S.', K06: 'Format angka', K08: 'Rujukan tabel/gambar',
  K09: 'Sitasi tanpa entri referensi', K10: 'Referensi tidak disitasi', K12: 'Penulisan et al.',
  D01: 'Em dash', D04: 'En dash berspasi (pasangan)', D05: 'En dash sebagai jeda kalimat',
  A01: 'Kata/frasa terlarang', A02: '"in conclusion" di luar heading', A03: 'Pembuka paragraf terlarang', A04: 'Frasa yang dihindari',
  A05: 'Konektor berurutan', A06: 'Kalimat > 45 kata', A07: 'Istilah moderating di Metode/Hasil', A08: 'Jumlah paragraf Conclusion',
  A09: 'Struktur/panjang abstrak', A10: 'Tabel di body', A11: 'Jumlah kata total', A12: 'Jumlah referensi',
  B: 'Bank variasi kalimat baku', O01: 'Tumpang-tindih dengan naskah lama', E01: 'Koreksi dari paket aturan',
};

const MATHY = /[=−α-ωΑ-Ω∀≡⩾⩽≤≥±×∑√∈∕⁄∎Δ]|\b[A-Za-z]{1,2}[,;][a-z]\b|_[a-z{]|\^/;
const mathAt = (p, i) => { const a = p.lastIndexOf('. ', i - 1), b = p.indexOf('. ', i); return MATHY.test(p.slice(a < 0 ? 0 : a, b < 0 ? p.length : b)); };
const ABBR_END = /\b(?:et al|e\.g|i\.e|vs|cf|Fig|No|Vol|pp|p|Eq|Sect|approx|ca|Dr|Prof|Inc|Ltd|Co|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|obs|Std|Dev|St)\.$/;
export function sentences(p) {
  const out = []; let start = 0; const re = /[.!?](?=\s+[A-Z(“"\d])/g; let m;
  while ((m = re.exec(p))) {
    const chunk = p.slice(start, m.index + 1);
    if (ABBR_END.test(chunk) || /\b[A-Z]\.$/.test(chunk)) continue;
    out.push({ text: chunk.trim(), start: start + (chunk.length - chunk.trimStart().length) }); start = m.index + 1;
  }
  const rest = p.slice(start); if (rest.trim()) out.push({ text: rest.trim(), start: start + (rest.length - rest.trimStart().length) });
  return out;
}
export const countWords = s => s.split(/\s+/).filter(t => /[\p{L}\p{N}]/u.test(t)).length;
const capLike = (src, rep) => (/^[A-Z]/.test(src) && /^[a-z]/.test(rep) ? rep[0].toUpperCase() + rep.slice(1) : rep);
const asList = x => (x == null ? [] : Array.isArray(x) ? x : [x]);

const CHECKED = new Set(['body', 'abstract', 'title', 'hyp']);

export function check(doc, opts = {}) {
  let spelling = opts.spelling || 'auto';
  const paras = doc.paras;
  const out = [];
  let seq = 0;
  const add = (code, label, layer, pi, start, end, msg, options = [], extra = {}) => {
    const text = pi >= 0 ? paras[pi].text.slice(start, end) : (extra.text || '');
    out.push({ id: `${code}-${seq++}`, code, label, layer, pi, start, end, text, msg, options: options.map(o => capLike(text, o)), ...extra });
  };
  const scan = (re, pi, fn) => { const p = paras[pi].text; re.lastIndex = 0; let m; while ((m = re.exec(p))) { fn(m); if (!re.global) break; if (m[0] === '') re.lastIndex++; } };

  const idx = paras.map((p, i) => i).filter(i => CHECKED.has(paras[i].kind));
  const prose = idx.map(i => paras[i].text).join('\n\n');

  // ---------- document-level statistics ----------
  const toks = prose.match(/[A-Za-z][A-Za-z'’-]*[A-Za-z]/g) || [];
  const freq = new Map(); for (const t of toks) freq.set(t.toLowerCase(), (freq.get(t.toLowerCase()) || 0) + 1);
  const nUSdot = (prose.match(/\bU\.S\.(?!\w)/g) || []).length, nUS = (prose.match(/\bUS\b/g) || []).length;
  const pctSpace = (prose.match(/\d\s+%/g) || []).length, pctTight = (prose.match(/\d%/g) || []).length;
  const NUM_PLAIN = /(?<![\d.,\-/])\b(?!(?:19|20)\d\d\b)\d{4,}\b(?![.,]\d|-)/g;
  const thComma = (prose.match(/\b\d{1,3}(?:,\d{3})+\b/g) || []).length, thPlain = (prose.match(NUM_PLAIN) || []).length;
  const NOLEAD = /(?<![pr]\s?[=<>]\s?)(?<![\d\w)\].])\.\d+/g;
  const lead = (prose.match(/(?<![pr]\s?[=<>]\s?)\b0\.\d+/g) || []).length, noLead = (prose.match(NOLEAD) || []).length;
  const definedAt = new Map(); let off = 0; const offsets = [];
  for (const i of idx) { offsets[i] = off; for (const m of paras[i].text.matchAll(/\(([A-Z][A-Za-z]*[A-Z][a-z]?s?)\)/g)) if (!definedAt.has(m[1])) definedAt.set(m[1], off + m.index); off += paras[i].text.length + 2; }
  const reportedAcr = new Set();
  const hyphenOf = new Map(); for (const k of freq.keys()) if (/^[a-z]+-[a-z]+$/.test(k)) hyphenOf.set(k.replace('-', ''), k);
  // US vs UK counts for the K01 rule
  let ukN = 0, usN = 0; for (const t of toks) { if (ukVariant(t)) ukN++; else if (usToUk(t, 'uk')) usN++; }
  const detected = ukN > usN ? 'uk' : 'us';
  if (spelling === 'auto') spelling = detected;
  out.spellingInfo = { ukN, usN, detected, used: spelling };

  // ---------- per paragraph ----------
  for (const pi of idx) {
    const P = paras[pi]; const p = P.text; const sec = P.section || '';
    // Layer 1: mechanical
    scan(/(?<=\S) {2,}(?=\S)/g, pi, m => add('M01', 'OTOMATIS', 1, pi, m.index, m.index + m[0].length, 'Spasi ganda', [' ']));
    scan(/(?<=[A-Za-z]{2}) +([,;:?]|\.(?![\d.]))(?=\s|$)/g, pi, m => { if (!mathAt(p, m.index)) add('M02', 'OTOMATIS', 1, pi, m.index, m.index + m[0].length, 'Spasi sebelum tanda baca', [m[1]]); });
    scan(/(?<=[a-z]{3})([,;])(?=[A-Za-z]{2})/g, pi, m => { if (!mathAt(p, m.index)) add('M03', 'OTOMATIS', 1, pi, m.index, m.index + 1, 'Tidak ada spasi setelah tanda baca', [m[1] + ' ']); });
    scan(/(?<=[a-z]{3})\.(?=[A-Z][a-z]{2,})/g, pi, m => { if (!mathAt(p, m.index) && !/\b(?:www|e\.g|i\.e)$/i.test(p.slice(m.index - 4, m.index))) add('M03', 'OTOMATIS', 1, pi, m.index, m.index + 1, 'Tidak ada spasi setelah titik', ['. ']); });
    scan(/\b([A-Za-z]+)(\s+)\1\b/gi, pi, m => {
      if (m[1].length === 1 || /^\d/.test(m[1])) return;
      const legit = /^(that|had|is|do)$/i.test(m[1]);
      add('M04', legit ? 'SARAN' : 'OTOMATIS', 1, pi, m.index + m[1].length, m.index + m[0].length, legit ? `Kata ganda "${m[1]} ${m[1]}" (bisa sah)` : 'Kata ganda', ['']);
    });
    scan(/(?<![A-Za-z(.\-�’'])\b(a|an|A|An)(\s+)([A-Za-z0-9][\w’'\-²]*)/g, pi, m => {
      const prev = p.slice(Math.max(0, m.index - 12), m.index);
      if (/(Panel|Model|Column|Type|Group|Appendix|Table|Figure|Section|Part|Plan|Class|Scenario|Step|H\d)\s*$/i.test(prev)) return;
      if (/^(priori|posteriori|la|fortiori|and|or|to|through|nor|versus|vs|et)$/i.test(m[3])) return;
      const want = articleFor(m[3]); if (!want || want === m[1].toLowerCase()) return;
      const acr = /^[A-Z0-9]{2}/.test(m[3]) || /^\d/.test(m[3]);
      add('M05', acr ? 'SARAN' : 'OTOMATIS', 1, pi, m.index, m.index + m[1].length, `"${m[1]}" sebelum "${m[3]}"`, [m[1][0] === 'A' ? want[0].toUpperCase() + want.slice(1) : want]);
    });
    scan(/\((\s+)(?=[A-Za-z])/g, pi, m => { if (!mathAt(p, m.index)) add('M06', 'OTOMATIS', 1, pi, m.index + 1, m.index + 1 + m[1].length, 'Spasi di dalam kurung', ['']); });
    scan(/(?<=[A-Za-z.]{2})(\s+)\)/g, pi, m => { if (!mathAt(p, m.index)) add('M06', 'OTOMATIS', 1, pi, m.index, m.index + m[1].length, 'Spasi di dalam kurung', ['']); });
    if (pctSpace && pctTight && pctSpace < pctTight) scan(/(?<=\d)(\s+)%/g, pi, m => add('M08', 'SARAN', 1, pi, m.index, m.index + m[1].length, `Spasi sebelum % (${pctSpace} berspasi vs ${pctTight} rapat)`, ['']));
    if (pctSpace && pctTight && pctTight < pctSpace) scan(/(?<=\d)%/g, pi, m => add('M08', 'SARAN', 1, pi, m.index, m.index, `Tanpa spasi sebelum % (${pctTight} rapat vs ${pctSpace} berspasi)`, [' ']));

    // Layer 2: probable errors
    const tab = (list, code, msg) => list.forEach(([re, fix], k) => scan(new RegExp(re.source, re.flags), pi, m => {
      const opt = asList(fix(m)); add(code, 'SARAN', 2, pi, m.index, m.index + m[0].length, (code === 'G05' && R.CALQUE_NOTES[k]) || msg, opt);
    }));
    tab(R.CONFUSABLES, 'G02', 'Kata yang sering tertukar');
    tab(R.AGREEMENT, 'G03', 'Kesesuaian subjek-predikat / jumlah');
    tab(R.UNCOUNTABLE, 'G04', 'Nomina tak terhitung dijamakkan');
    tab(R.CALQUES, 'G05', 'Pola interferensi Indonesia-Inggris');
    tab(R.FIXED, 'G09', 'Frasa baku rusak / kelas kata keliru');
    tab(R.PREPOSITIONS, 'G06', 'Preposisi tidak baku');
    for (const r of R.PACK.replacements) scan(new RegExp(r.re.source, r.re.flags), pi, m => add('E01', 'SARAN', 2, pi, m.index, m.index + m[0].length, r.note || `Koreksi dari paket "${r.pack}"`, [/^[A-Z]/.test(m[0]) ? r.to[0].toUpperCase() + r.to.slice(1) : r.to]));
    for (const b of R.PACK.banned) scan(new RegExp(b.re.source, b.re.flags), pi, m => add('A01', 'PENANDA', 4, pi, m.index, m.index + m[0].length, `Frasa terlarang "${m[0]}" (paket "${b.pack}")`));
    scan(/\b(pre|post|non|sub|multi|inter|intra|semi) ([A-Za-z][a-z]{2,}|[A-Z]{2,})\b/gi, pi, m => { if (/^[A-Z]/.test(m[2]) && /^[a-z]/.test(m[1]) && !/^[A-Z]{2,}$/.test(m[2])) return; add('G10', 'SARAN', 2, pi, m.index, m.index + m[0].length, `Awalan "${m[1]}" terpisah: gabungkan dengan tanda hubung`, [`${m[1]}-${m[2]}`]); });
    scan(/\b(re) ((?:estimat|examin|evaluat|assess|run|test|specif|weight|sampl|cod|analy|calculat|defin|design|emerg|establish|stat|structur|balanc|allocat|invest|appear|appli|appl)[a-z]*)\b/gi, pi, m => add('G10', 'SARAN', 2, pi, m.index, m.index + m[0].length, 'Awalan "re" terpisah: gabungkan dengan tanda hubung', [`${m[1]}-${m[2]}`]));
    for (const c of R.COMPOUNDS) scan(new RegExp(`\\b${c}(?= [a-z]{3,})`, 'gi'), pi, m => {
      const prev = p.slice(Math.max(0, m.index - 8), m.index);
      if (/^(long|short|medium)/i.test(c) && /\b(the|in|over|of)\s$/i.test(prev)) return;
      const nm = p.slice(m.index + m[0].length + 1).match(/^[A-Za-z]+/); if (!nm || /^[A-Z]/.test(nm[0])) return; const nxt = nm[0];
      if (/^(and|or|to|of|in|on|at|for|with|is|are|was|were|be|by|than|that|which|as|from|the|a|an|while|whereas|because|when|but|so|since|although|where|within|across|among|between|through|into|over|under|after|before|during|has|have|had|can|may|will|would|should|could|it|this|these|its)$/.test(nxt) || p[m.index - 1] === '-' || mathAt(p, m.index)) return;
      add('G11', 'SARAN', 2, pi, m.index, m.index + m[0].length, `Kata majemuk sebelum nomina biasanya bertanda hubung ("${c.replace(/ /g, '-')} ${nxt}")`, [m[0].replace(/ /g, '-')]);
    });
    scan(/(?<=[a-z0-9)]{2}[.!?]\s)([a-z][a-z]+)\b/g, pi, m => {
      const prev = p.slice(Math.max(0, m.index - 8), m.index);
      if (/\b(al|e\.g|i\.e|vs|cf|pp|p|approx|ca|etc|no|eq|obs|std|dev|www|fig|vol|est|var|resp)\.\s$/i.test(prev) || mathAt(p, m.index)) return;
      add('G08', 'SARAN', 2, pi, m.index, m.index + 1, 'Huruf kecil di awal kalimat', [m[1][0].toUpperCase()]);
    });
    // G01 spelling: lowercase words only (capitalised words are usually names)
    for (const m of p.matchAll(/(?<![\p{L}\-’'@/.\d_])[a-z]{3,}(?:-[a-z]+)*(?![\p{L}’'@/\d_])/gu)) {
      const w = m[0];
      if (w.includes('-') && knownWord(w.replace(/-/g, ''))) continue;
      if (/^-\s/.test(p.slice(m.index + w.length, m.index + w.length + 2)) && PREFIX_RE.test(w + 'xxx')) continue;
      if (/[€£¨´`˜ˆ]/.test(p.slice(Math.max(0, m.index - 2), m.index))) continue;
      let pos = m.index;
      for (const part of w.split('-')) {
        const s = pos; pos += part.length + 1;
        if (part.length < 3 || isWhite(part) || isWhite(w) || /^(pre|post|non|sub|multi|inter|intra|semi)$/.test(part)) continue;
        if (w.includes('-') && part.length <= 6 && (PREFIX_RE.exec(part + 'xxx') || [''])[0].replace('-', '') === part) continue;
        if (knownWord(part) || ukVariant(part)) continue;
        if ((freq.get(part) || 0) >= 3) { add('G01c', 'PENANDA', 2, pi, s, s + part.length, `Kata di luar kamus, muncul ${freq.get(part)}x: tambahkan ke kamus jika benar`); continue; }
        add('G01', 'SARAN', 2, pi, s, s + part.length, 'Kemungkinan salah ketik', suggest(part));
      }
    }

    // Layer 3: consistency
    for (const m of p.matchAll(/\b[A-Za-z]{5,}\b/g)) {
      if (spelling === 'us') { const us = ukVariant(m[0]); if (us) add('K01', 'SARAN', 3, pi, m.index, m.index + m[0].length, `Ejaan British di profil Amerika`, [us]); }
      else { const uk = usToUk(m[0], spelling); if (uk) add('K01', 'SARAN', 3, pi, m.index, m.index + m[0].length, `Ejaan Amerika di profil ${spelling === 'oxford' ? 'Oxford' : 'British'}`, [uk]); }
    }
    for (const m of p.matchAll(/\b([a-z]+)-([a-z]+)\b/gi)) {
      const closed = (m[1] + m[2]).toLowerCase(), hy = m[0].toLowerCase(), nc = freq.get(closed) || 0, nh = freq.get(hy) || 0;
      if (nc > 0 && nh <= nc && (knownWord(closed) || (nc >= 2 && nh >= 2))) add('K02', 'SARAN', 3, pi, m.index, m.index + m[0].length, `"${hy}" ${nh}x vs "${closed}" ${nc}x`, [m[0][0] === m[0][0].toUpperCase() ? closed[0].toUpperCase() + closed.slice(1) : closed]);
    }
    for (const m of p.matchAll(/\b[a-z]{6,}\b/g)) {
      const h = hyphenOf.get(m[0]); if (!h) continue; const nh = freq.get(h) || 0, nc = freq.get(m[0]) || 0;
      const ncAll = (prose.match(new RegExp(`(?<![a-z])${m[0]}(?![a-z])`, 'gi')) || []).length;
      if (nh > ncAll) add('K02', 'SARAN', 3, pi, m.index, m.index + m[0].length, `"${m[0]}" ${ncAll}x vs "${h}" ${nh}x`, [h]);
    }
    for (const m of p.matchAll(/\b([A-Z]{2,6}s?)\b/g)) {
      const a = m[1], pos = offsets[pi] + m.index, d = definedAt.get(a);
      if (reportedAcr.has(a) || R.COMMON_ACRONYMS.includes(a) || isWhite(a)) continue;
      if (P.kind === 'abstract' || P.kind === 'title') continue; // body definitions restart after the abstract
      if (d !== undefined && pos < d - 80 && p[m.index - 1] !== '(') { reportedAcr.add(a); add('K04', 'SARAN', 3, pi, m.index, m.index + a.length, `Singkatan ${a} dipakai sebelum didefinisikan`); }
    }
    if (nUSdot && nUS) scan(nUSdot >= nUS ? /\bUS\b/g : /\bU\.S\.(?!\w)/g, pi, m => add('K05', 'SARAN', 3, pi, m.index, m.index + m[0].length, `US ${nUS}x dan U.S. ${nUSdot}x bercampur`, [nUSdot >= nUS ? 'U.S.' : 'US']));
    if (thComma && thPlain) scan(NUM_PLAIN, pi, m => { if (thComma >= thPlain && !mathAt(p, m.index)) add('K06', 'SARAN', 3, pi, m.index, m.index + m[0].length, 'Pemisah ribuan tidak konsisten', [Number(m[0]).toLocaleString('en-US')]); });
    if (lead && noLead) scan(NOLEAD, pi, m => { if (lead >= noLead) add('K06', 'SARAN', 3, pi, m.index, m.index + m[0].length, 'Nol di depan desimal tidak konsisten (p dan r dikecualikan)', ['0' + m[0]]); });
    scan(/\bet al(?![.\w])|\bet\. al\.?/g, pi, m => add('K12', 'SARAN', 3, pi, m.index, m.index + m[0].length, 'Penulisan et al.', ['et al.']));

    // Dash rules
    scan(/\s*—\s*/g, pi, m => add('D01', 'SARAN', 'D', pi, m.index, m.index + m[0].length, 'Em dash: ganti dengan tanda baca', [', ', ': ', '; ', '. ']));
    scan(/(\S+) – (\S+)/g, pi, m => {
      const before = p.slice(0, m.index + m[1].length);
      if (/(Purpose|Design\/methodology\/approach|Findings|Practical implications|Social implications|Research limitations\/implications|Originality\/value)$/.test(before)) return;
      const MOY = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?$|^\(?(19|20)\d{2}[,.)]?$/;
      if (MOY.test(m[1]) || MOY.test(m[2])) return;
      if (/writing$/i.test(m[1])) return;
      const st = sentences(p).find(s => m.index >= s.start && m.index <= s.start + s.text.length);
      const n = st ? (st.text.match(/ – /g) || []).length : 1;
      const s0 = m.index + m[1].length, s1 = s0 + 3;
      if (n >= 2 || /,$/.test(m[1])) add('D05', 'PENANDA', 'D', pi, s0, s1, 'En dash berspasi sebagai jeda kalimat (fungsinya sama dengan em dash)');
      else add('D04', 'SARAN', 'D', pi, s0, s1, 'En dash berspasi pada pasangan: rapatkan', ['–']);
    });

    // Layer 4: author's rules (flags only)
    scan(new RegExp(R.BANNED.source, 'gi'), pi, m => add('A01', 'PENANDA', 4, pi, m.index, m.index + m[0].length, `Frasa terlarang "${m[0]}"${/crucial/i.test(m[0]) ? ' (boleh jika tidak ada padanan presisi)' : ''}`));
    scan(/\bin conclusion\b/gi, pi, m => add('A02', 'PENANDA', 4, pi, m.index, m.index + m[0].length, '"in conclusion" di luar heading Conclusion'));
    if (P.kind === 'body' && R.BAD_OPENERS.test(p)) { const m = p.match(R.BAD_OPENERS); add('A03', 'PENANDA', 4, pi, 0, m[0].length, 'Pembuka paragraf terlarang'); }
    scan(new RegExp(R.AVOID.source, 'g'), pi, m => { if (P.kind !== 'abstract') add('A04', 'PENANDA', 4, pi, m.index, m.index + m[0].length, `Frasa dihindari "${m[0]}"`); });
    if (P.kind === 'body' && R.CONNECTORS.test(p)) { const prevI = idx[idx.indexOf(pi) - 1]; if (prevI !== undefined && paras[prevI].kind === 'body' && R.CONNECTORS.test(paras[prevI].text)) add('A05', 'PENANDA', 4, pi, 0, p.match(R.CONNECTORS)[0].length, 'Dua paragraf berurutan dibuka furthermore/moreover/additionally'); }
    if (/method|result/.test(sec)) scan(/\bmoderat(?:ing|ion|or)s?\b/gi, pi, m => add('A07', 'PENANDA', 4, pi, m.index, m.index + m[0].length, `"${m[0]}" di bagian ${sec} (abaikan jika PLS-SEM dengan analisis moderasi)`));
    for (const s of sentences(p)) { const n = countWords(s.text); if (n > R.LIMITS.sentenceWords) add('A06', 'PENANDA', 4, pi, s.start, s.start + s.text.length, `Kalimat ${n} kata (batas ${R.LIMITS.sentenceWords})`); }

    // Bank variasi
    for (const b of R.BANK) scan(new RegExp(b.re.source, 'g'), pi, m => {
      const g = m.groups || {};
      add('B', 'SARAN', 'B', pi, m.index, m.index + m[0].length, `${b.id} ${b.name}: kalimat baku yang berulang di naskah Anda`, b.variants.map(v => v.replace(/\$\{(\w+)\}/g, (_, k) => g[k] ?? '')), { bank: b.id });
    });
  }

  // ---------- K03 capitalisation of multi-word terms ----------
  const tc = new Map(), lc = new Map();
  for (const i of idx) { if (paras[i].kind !== 'body') continue; const t = paras[i].text;
    for (const m of t.matchAll(/(?<=[a-z,;(] )((?:[A-Z][a-z]+[- ]){1,3}[A-Z][a-z]+)\b/g)) { if (mathAt(t, m.index)) continue; const k = m[1].toLowerCase(); (tc.get(k) || tc.set(k, []).get(k)).push([i, m.index + 0, m[1]]); }
  }
  for (const [k, list] of tc) {
    const re = new RegExp(`(?<=[a-z,;(] )${k.replace(/[-]/g, '[- ]')}\\b`, 'g');
    let n = 0; for (const i of idx) if (paras[i].kind === 'body') n += (paras[i].text.match(re) || []).length;
    if (n >= 2 && list.length >= 2) lc.set(k, n);
    if (n >= 2 && list.length >= 2) { const minorityTitle = list.length < n; if (minorityTitle) for (const [i, at, s] of list) add('K03', 'SARAN', 3, i, at, at + s.length, `"${s}" ${list.length}x kapital vs ${n}x huruf kecil`, [s.toLowerCase()]); else add('K03', 'PENANDA', 3, list[0][0], list[0][1], list[0][1] + list[0][2].length, `"${list[0][2]}" ${list.length}x kapital vs ${n}x huruf kecil di tempat lain`); }
  }

  // ---------- document-level checks ----------
  docLevel(doc, add);
  // drop spelling flags already covered by a consistency finding on the same word
  const cons = out.filter(f => f.code === 'K01' || f.code === 'K02');
  const res = out.filter(f => !((f.code === 'G01' || f.code === 'G01c') && cons.some(c => c.pi === f.pi && c.start <= f.start && c.end >= f.end)));
  const seenKey = new Set();
  const final = res.filter(f => { if (f.pi < 0 || !f.options.length) return true; const k = `${f.pi}:${f.start}:${f.end}:${f.options[0]}`; if (seenKey.has(k)) return false; seenKey.add(k); return true; });
  final.spellingInfo = out.spellingInfo;
  return final;
}

function articleFor(next) {
  if (/^\d/.test(next)) return /^(8|11|18|8\d)(\D|$)/.test(next) ? 'an' : 'a';
  const core = next.replace(/[^A-Za-z]/g, ''); if (!core) return null;
  if (/^[A-Z]{4,}(?:-[A-Z]+)*$/.test(next) && /[AEIOU]/.test(next) && !R.ACRONYM_AS_WORD[next] && next.length > 5) return articleFor(next.toLowerCase());
  if (/^[A-Z](?![A-Za-z])/.test(next)) return R.AN_LETTERS.includes(next[0]) ? 'an' : 'a';
  const acr = next.match(/^([A-Z][A-Z0-9]{1,})/);
  if (acr) { const a = acr[1].replace(/\d+$/, ''); if (R.ACRONYM_AS_WORD[a]) return R.ACRONYM_AS_WORD[a]; return R.AN_LETTERS.includes(a[0]) ? 'an' : 'a'; }
  if (/^(hour|honest|honou?r|heir)/i.test(core)) return 'an';
  if (/^[aeiou]/i.test(core)) return /^(uni|use|usu|uti|eu|one|once|ubiq|ura|uri|ute)/i.test(core) ? 'a' : 'an';
  return 'a';
}

const US_UK_SAFE = { behavior: 'behaviour', behaviors: 'behaviours', behavioral: 'behavioural', labor: 'labour', color: 'colour', favor: 'favour', favored: 'favoured', favorable: 'favourable', honor: 'honour', neighbor: 'neighbour', neighboring: 'neighbouring', center: 'centre', centers: 'centres', fiber: 'fibre', defense: 'defence', modeling: 'modelling', modeled: 'modelled', labeled: 'labelled', traveled: 'travelled', catalog: 'catalogue', analog: 'analogue' };
function usToUk(w, profile) {
  const lw = w.toLowerCase(); let uk = US_UK_SAFE[lw];
  if (!uk && /yz(e|ed|es|ing)$/.test(lw)) uk = lw.replace(/yz(e|ed|es|ing)$/, 'ys$1');
  if (!uk && profile === 'uk' && /iz(e|ed|es|ing|ation|ations)$/.test(lw) && !/^(size|seize|prize|capsize|downsize)/.test(lw) && lw.length > 6) uk = lw.replace(/iz(e|ed|es|ing|ation|ations)$/, 'is$1');
  return uk ? (w[0] === w[0].toUpperCase() ? uk[0].toUpperCase() + uk.slice(1) : uk) : null;
}

// ---------- structure, references, counts ----------
function docLevel(doc, add) {
  const P = doc.paras;
  const bodyIdx = P.map((p, i) => i).filter(i => P[i].kind === 'body');
  const bodyText = bodyIdx.map(i => P[i].text).join('\n');
  // A08 conclusion paragraphs
  const concl = bodyIdx.filter(i => P[i].section === 'conclusion');
  if (concl.length && concl.length !== R.LIMITS.conclusionParas) add('A08', 'PENANDA', 4, concl[0], 0, 0, `Conclusion memiliki ${concl.length} paragraf (aturan: ${R.LIMITS.conclusionParas})`);
  // A09 abstract
  const abs = P.map((p, i) => i).filter(i => P[i].kind === 'abstract');
  if (abs.length) {
    const t = abs.map(i => P[i].text).join(' '); const n = (doc.counts && doc.counts.abstract) || 0;
    if (n > R.LIMITS.abstractWords) add('A09', 'PENANDA', 4, abs[0], 0, 0, `Abstrak ${n} kata (batas ${R.LIMITS.abstractWords})`);
    const labelled = /^(Purpose|Design\/methodology\/approach)\b/m.test(abs.map(i => P[i].text).join('\n'));
    if (labelled) { const miss = R.ABSTRACT_LABELS.filter(l => !t.includes(l)); if (miss.length) add('A09', 'PENANDA', 4, abs[0], 0, 0, `Label abstrak Emerald tidak lengkap: ${miss.join(', ')}`); }
  }
  // A10 tables before references/appendix
  if (doc.bodyTables > 0) add('A10', 'PENANDA', 4, -1, 0, 0, `${doc.bodyTables} tabel berada di body, bukan di Appendix`, [], { text: 'Tabel' });
  // A11 words, A12 references
  if (doc.counts) { const n = doc.counts.total; if (n < R.LIMITS.totalMin || n > R.LIMITS.totalMax) add('A11', 'PENANDA', 4, -1, 0, 0, `Total ${n} kata (rentang ${R.LIMITS.totalMin}-${R.LIMITS.totalMax}, body + referensi + appendix)`, [], { text: `${n} kata` }); }
  const refs = doc.refs || [];
  if (refs.length && (refs.length < R.LIMITS.refsMin || refs.length > R.LIMITS.refsMax)) add('A12', 'PENANDA', 4, -1, 0, 0, `${refs.length} entri referensi (rentang ${R.LIMITS.refsMin}-${R.LIMITS.refsMax})`, [], { text: `${refs.length} referensi` });

  // K08 tables/figures mentioned vs captions
  const mentioned = new Set([...bodyText.matchAll(/\b(Table|Figure)s? (A?\d+)/g)].map(m => m[1] + ' ' + m[2]));
  for (const m of bodyText.matchAll(/\b(Table|Figure)s? A?\d+(?:,? (?:and|to|-|–) A?(\d+))/g)) mentioned.add(m[1] + ' ' + m[2]);
  const captions = new Set((doc.captions || []).map(c => c.replace(/^(Table|Figure) (A?\d+).*/s, '$1 $2')));
  if (captions.size) {
    for (const c of captions) if (!mentioned.has(c)) add('K08', 'PENANDA', 3, -1, 0, 0, `${c} ada, tetapi tidak dirujuk di teks`, [], { text: c });
    for (const c of mentioned) if (!captions.has(c)) add('K08', 'PENANDA', 3, -1, 0, 0, `${c} dirujuk di teks, tetapi judulnya tidak ditemukan`, [], { text: c });
  }

  // K09 / K10 citations vs reference list
  if (refs.length) {
    const norm = s => s.replace(/[ĐđÐð]/g, 'd').replace(/[Łł]/g, 'l').replace(/[Øø]/g, 'o').replace(/ß/g, 'ss').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const entries = refs.map(r => { const n = norm(r); return { raw: r, n, surname: (n.match(/^\s*([a-z'’\- ]+?),/) || n.match(/^\s*([a-z'’\-]+)/) || [, ''])[1].trim(), year: (n.match(/\((?:19|20)\d{2}[a-z]?\)|\b(?:19|20)\d{2}[a-z]?\b/) || [''])[0].replace(/[()]/g, '') }; });
    const cites = [];
    for (const i of bodyIdx.concat(P.map((p, j) => j).filter(j => P[j].kind === 'hyp'))) {
      const t = P[i].text;
      for (const m of t.matchAll(/\(([^()]*?(?:19|20)\d{2}[a-z]?(?:,\s*[a-z])?)\)/g)) for (const part of m[1].split(';')) {
        const c = part.match(/(\p{Lu}[\p{L}’'\-]+(?:\s(?:van|de|der|von|da|del|\p{Lu}[\p{L}’'\-]+))*)(?:\s+et al\.?|\s+(?:and|&)\s+\p{Lu}[\p{L}’'\-]+)?,?\s+((?:19|20)\d{2}[a-z]?)/u);
        if (c) cites.push({ name: c[1], year: c[2], pi: i, at: m.index });
      }
      for (const m of t.matchAll(/(\p{Lu}[\p{L}’'\-]+)(?:’s|'s)?(?:\s+et al\.|\s+(?:and|&)\s+\p{Lu}[\p{L}’'\-]+)?\s+\(((?:19|20)\d{2}[a-z]?)\)/gu)) cites.push({ name: m[1], year: m[2], pi: i, at: m.index });
    }
    const STOP = /^(Table|Figure|Section|Eq|In|The|See|Since|During|After|Before|From|Until|Between|And|Panel|Model|Law|Regulation|Act|No|Number|Year|Data|Source|Sources)$/i;
    const used = new Set(); const seen = new Set();
    for (const c of cites) {
      if (STOP.test(c.name)) continue;
      const full = norm(c.name).replace(/['’]s$/, ''); const sur = full.split(' ').pop();
      const yearOk = e => e.year === c.year || (e.year.slice(0, 4) === c.year.slice(0, 4) && !/[a-z]$/.test(c.year));
      let hit = entries.findIndex(e => e.n.trimStart().startsWith(full) && yearOk(e));
      if (hit < 0) hit = entries.findIndex(e => e.n.slice(0, 120).includes(sur) && yearOk(e));
      if (hit >= 0) used.add(hit);
      else if (!seen.has(c.name + c.year)) { seen.add(c.name + c.year); add('K09', 'PENANDA', 3, c.pi, c.at, c.at, `Sitasi ${c.name} (${c.year}) tidak ditemukan di daftar pustaka`, [], { text: `${c.name} (${c.year})` }); }
    }
    entries.forEach((e, k) => { if (!used.has(k)) add('K10', 'PENANDA', 3, -1, 0, 0, `Entri referensi tidak disitasi di body: ${e.raw.slice(0, 90)}${e.raw.length > 90 ? '…' : ''}`, [], { text: e.raw.slice(0, 60) }); });
  }
}
