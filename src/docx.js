// .docx reading (text model with a character map back to Word runs) and writing
// (tracked changes, comments, clean version, metadata removal). The original
// XML is edited in place, so styles, tables, numbering and equations survive.
import JSZip from 'jszip';
import { countWords } from './engine.js';

let DP, XS;
export function setDOM(DOMParserImpl, XMLSerializerImpl) { DP = DOMParserImpl; XS = XMLSerializerImpl; }

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const kids = el => { const a = []; for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1) a.push(n); return a; };
const first = (el, name) => kids(el).find(k => k.nodeName === name);
const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉' };
const RECURSE = new Set(['w:hyperlink', 'w:ins', 'w:smartTag', 'w:customXml', 'w:fldSimple', 'w:sdt', 'w:sdtContent', 'w:moveTo', 'w:bdo', 'w:dir']);

function vert(run) { const rp = first(run, 'w:rPr'); const v = rp && first(rp, 'w:vertAlign'); return v ? v.getAttribute('w:val') : null; }
const isBold = run => { const rp = first(run, 'w:rPr'); if (!rp) return false; const b = first(rp, 'w:b'); return !!b && b.getAttribute('w:val') !== '0' && b.getAttribute('w:val') !== 'false'; };

// Build the visible text of a paragraph and a map from each character to its run/text node.
export function buildMap(p) {
  let text = ''; const map = []; let bold = true, anyText = false;
  const walk = node => {
    for (const c of kids(node)) {
      const nm = c.nodeName;
      if (nm === 'w:r') {
        const va = vert(c);
        for (const k of kids(c)) {
          const kn = k.nodeName;
          if (kn === 'w:t') {
            const s = k.textContent || '';
            for (let i = 0; i < s.length; i++) { const ch = s[i]; text += va === 'superscript' && SUP[ch] ? SUP[ch] : va === 'subscript' && SUB[ch] ? SUB[ch] : ch; map.push({ r: c, t: k, off: i }); }
            if (s.trim()) { anyText = true; if (!isBold(c)) bold = false; }
          } else if (kn === 'w:tab') { text += '\t'; map.push(null); }
          else if (kn === 'w:br' || kn === 'w:cr') { text += ' '; map.push(null); }
          else if (kn === 'w:noBreakHyphen') { text += '-'; map.push(null); }
          else if (kn === 'w:sym') { text += '□'; map.push(null); }
        }
      } else if (nm === 'm:oMath' || nm === 'm:oMathPara') { text += '∎'; map.push(null); }
      else if (RECURSE.has(nm)) walk(c);
    }
  };
  walk(p);
  return { text, map, bold: anyText && bold };
}

const sectionOf = h => {
  const t = h.toLowerCase().replace(/^[\divx]+(\.\d+)*\.?\s*/, '');
  if (/^abstract/.test(t)) return 'abstract';
  if (/^(references|bibliography|reference list)/.test(t)) return 'references';
  if (/^(appendix|appendices|supplementary)/.test(t)) return 'appendix';
  if (/introduction/.test(t)) return 'introduction';
  if (/conclusion|concluding/.test(t)) return 'conclusion';
  if (/result|finding|discussion/.test(t)) return 'results';
  if (/data|method|research design|empirical (strategy|design)|model specification/.test(t)) return 'methodology';
  if (/literature|hypothes|theor|background|conceptual/.test(t)) return 'literature';
  if (/funding|declaration|acknowledg|contribution|credit|availability|conflict|ethic/.test(t)) return 'declarations';
  return null;
};
const MATHY_P = /[=]/;
const MATH_SYM = /[α-ωΑ-ΩΔ∎φΦθεμω]|_[a-zA-Z{]|\^/;

// Read a .docx into { zip, xml, model }.
export async function readDocx(buf) {
  const zip = await JSZip.loadAsync(buf);
  const src = await zip.file('word/document.xml').async('string');
  const xml = new DP().parseFromString(src, 'application/xml');
  const body = xml.getElementsByTagName('w:body')[0];
  const paras = []; const captions = []; const refs = []; let bodyTables = 0, tableCount = 0, mathCount = xml.getElementsByTagName('m:oMath').length;
  let section = null, seenHeading = false, inAbsMeta = false;
  const tableTexts = [];

  const pushPara = (p, inTable) => {
    const { text, map, bold } = buildMap(p);
    const ps = p.getElementsByTagName('w:pStyle')[0]; const style = ps ? ps.getAttribute('w:val') : '';
    const words = countWords(text);
    let kind = 'body', level = 0;
    const isHeading = !inTable && text.trim() && (/^(Heading|Title)/i.test(style) || (bold && words <= 20 && !/[.:;]$/.test(text.trim()) && !/^(Keywords?|Key words|JEL|Paper type)\b/i.test(text.trim())));
    const isCaption = !inTable && /^(Table|Figure) A?\d+[.:]?\s/.test(text.trim()) && words <= 40;
    if (inTable) kind = 'table';
    else if (!text.trim()) kind = 'empty';
    else if (isCaption) { kind = 'caption'; captions.push(text.trim()); if (section === 'references') section = 'appendix'; }
    else if (isHeading) {
      kind = 'heading';
      level = /Heading\s*([2-9])/i.test(style) || /^\d+\.\d+/.test(text.trim()) ? 2 : 1;
      const s = sectionOf(text.trim());
      if (/^Title$/i.test(style) || (!seenHeading && !s)) kind = 'title';
      else if (s && (level === 1 || s === 'abstract' || s === 'references' || s === 'appendix')) { section = s; seenHeading = true; inAbsMeta = false; }
      else if (!section && !seenHeading) kind = 'title';
    } else if (!seenHeading) kind = 'meta';
    else if (section === 'abstract') { if (inAbsMeta || /^(Keywords?|Key words|JEL|Paper type|Article (type|classification))\b/i.test(text.trim())) { kind = 'meta'; inAbsMeta = true; } else kind = 'abstract'; }
    else if (section === 'references') { kind = 'ref'; refs.push(text.trim()); }
    else if (section === 'declarations') kind = 'decl';
    else if (/^(Notes?|Sources?)\s*:/i.test(text.trim())) kind = 'note';
    else if (section === 'appendix') kind = 'appendix';
    else if (/^H\d+[a-z]?\s*[.:]/.test(text.trim())) kind = 'hyp';
    else if ((MATHY_P.test(text) && MATH_SYM.test(text) && words < 60) || (text.includes('∎') && words < 25)) kind = 'equation';
    if (kind === 'body' && !section) kind = 'meta';
    paras.push({ text, map, kind, section: section || '', level, el: p, style });
  };

  const walkBody = (node, inTable) => {
    for (const c of kids(node)) {
      if (c.nodeName === 'w:p') pushPara(c, inTable);
      else if (c.nodeName === 'w:tbl') {
        tableCount++; if (section === 'references') section = 'appendix';
        if (section !== 'appendix' && seenHeading) bodyTables++;
        const before = paras.length; walkBody(c, true);
        tableTexts.push(paras.slice(before).map(p => p.text).join(' '));
      } else if (['w:tr', 'w:tc', 'w:sdt', 'w:sdtContent', 'w:customXml'].includes(c.nodeName)) walkBody(c, inTable);
    }
  };
  walkBody(body, false);

  // Word-style counts: body (Introduction to Conclusion) + references + appendix incl. tables
  const counts = { abstract: 0, sections: {}, total: 0, totalNoRefs: 0 };
  let inArticle = false;
  for (const p of paras) {
    const n = countWords(p.text);
    if (p.kind === 'abstract') counts.abstract += n;
    if (p.kind === 'heading' && p.section === 'introduction') inArticle = true;
    if (!inArticle || ['title', 'meta', 'abstract', 'empty'].includes(p.kind) || p.section === 'declarations') continue;
    const s = p.kind === 'table' ? (p.section === 'appendix' ? 'appendix' : p.section || 'appendix') : (p.section || 'other');
    counts.sections[s] = (counts.sections[s] || 0) + n; counts.total += n; if (s !== 'references') counts.totalNoRefs += n;
  }
  const model = { paras, captions, refs, bodyTables, tableCount, mathCount, counts, tableTexts,
    drawings: xml.getElementsByTagName('w:drawing').length };
  return { zip, xml, model };
}

// ---------- editing primitives ----------
function normalizeRuns(p) {
  for (const r of [...p.getElementsByTagName('w:r')]) {
    const content = kids(r).filter(k => k.nodeName !== 'w:rPr');
    if (content.length <= 1) continue;
    const rPr = first(r, 'w:rPr');
    for (const c of content) { const nr = r.ownerDocument.createElementNS(W, 'w:r'); if (rPr) nr.appendChild(rPr.cloneNode(true)); nr.appendChild(c); r.parentNode.insertBefore(nr, r); }
    r.parentNode.removeChild(r);
  }
}
function setText(t, s) { while (t.firstChild) t.removeChild(t.firstChild); t.appendChild(t.ownerDocument.createTextNode(s)); t.setAttribute('xml:space', 'preserve'); }
// Ensure a run boundary before character `pos`.
function splitAt(p, pos) {
  const { map } = buildMap(p); const e = map[pos];
  if (!e || e.off === 0) return;
  const s = e.t.textContent; const r2 = e.r.cloneNode(true);
  setText(e.t, s.slice(0, e.off));
  const t2 = kids(r2).find(k => k.nodeName === 'w:t'); setText(t2, s.slice(e.off));
  e.r.parentNode.insertBefore(r2, e.r.nextSibling);
}
function runsIn(p, start, end) {
  const { map } = buildMap(p); const runs = [];
  for (let i = start; i < end; i++) { const e = map[i]; if (!e) return null; if (!runs.includes(e.r)) runs.push(e.r); }
  return runs;
}
function newRun(doc, like, text) {
  const r = doc.createElementNS(W, 'w:r');
  const rPr = like && first(like, 'w:rPr'); if (rPr) r.appendChild(rPr.cloneNode(true));
  const t = doc.createElementNS(W, 'w:t'); setText(t, text); r.appendChild(t); return r;
}

let nextId = 90000;
// Replace characters [start,end) of paragraph p. mode: 'tracked' | 'clean'. Returns true if applied.
export function applyEdit(p, start, end, text, mode) {
  normalizeRuns(p);
  const doc = p.ownerDocument; const len = buildMap(p).map.length;
  if (start < 0 || end > len || start > end) return false;
  if (end > start) {
    splitAt(p, start); if (end < len) splitAt(p, end);
    const runs = runsIn(p, start, end); if (!runs || !runs.length) return false;
    const parent = runs[0].parentNode; if (runs.some(r => r.parentNode !== parent)) return false;
    const anchorNext = runs[runs.length - 1].nextSibling;
    if (mode === 'tracked') {
      const del = doc.createElementNS(W, 'w:del'); del.setAttribute('w:id', String(nextId++)); del.setAttribute('w:author', 'Proofreader');
      parent.insertBefore(del, runs[0]);
      for (const r of runs) { del.appendChild(r); for (const t of kids(r)) if (t.nodeName === 'w:t') { const dt = doc.createElementNS(W, 'w:delText'); dt.setAttribute('xml:space', 'preserve'); dt.appendChild(doc.createTextNode(t.textContent)); r.replaceChild(dt, t); } }
      if (text) { const ins = doc.createElementNS(W, 'w:ins'); ins.setAttribute('w:id', String(nextId++)); ins.setAttribute('w:author', 'Proofreader'); ins.appendChild(newRun(doc, runs[0], text)); parent.insertBefore(ins, del.nextSibling); }
    } else {
      if (text) parent.insertBefore(newRun(doc, runs[0], text), runs[0]);
      for (const r of runs) parent.removeChild(r);
    }
    void anchorNext; return true;
  }
  // pure insertion
  if (!text) return false;
  if (start > 0 && start < len) splitAt(p, start);
  const { map } = buildMap(p);
  const ref = start > 0 ? map[start - 1] : map[0]; if (!ref) return false;
  const node = mode === 'tracked' ? (() => { const ins = doc.createElementNS(W, 'w:ins'); ins.setAttribute('w:id', String(nextId++)); ins.setAttribute('w:author', 'Proofreader'); ins.appendChild(newRun(doc, ref.r, text)); return ins; })() : newRun(doc, ref.r, text);
  if (start > 0) ref.r.parentNode.insertBefore(node, ref.r.nextSibling); else ref.r.parentNode.insertBefore(node, ref.r);
  return true;
}

// Anchor a Word comment to characters [start,end) (or the whole paragraph).
export function addComment(p, start, end, id) {
  normalizeRuns(p);
  const doc = p.ownerDocument; const len = buildMap(p).map.length;
  let runs = null;
  if (end > start && end <= len) { splitAt(p, start); if (end < len) splitAt(p, end); runs = runsIn(p, start, end); if (runs && runs.some(r => r.parentNode !== runs[0].parentNode)) runs = null; }
  if (!runs || !runs.length) { runs = kids(p).filter(k => k.nodeName === 'w:r'); if (!runs.length) return false; runs = [runs[0], runs[runs.length - 1]]; }
  const a = runs[0], b = runs[runs.length - 1];
  const rs = doc.createElementNS(W, 'w:commentRangeStart'); rs.setAttribute('w:id', String(id));
  const re = doc.createElementNS(W, 'w:commentRangeEnd'); re.setAttribute('w:id', String(id));
  const ref = doc.createElementNS(W, 'w:r'); const cr = doc.createElementNS(W, 'w:commentReference'); cr.setAttribute('w:id', String(id)); ref.appendChild(cr);
  a.parentNode.insertBefore(rs, a);
  b.parentNode.insertBefore(re, b.nextSibling); b.parentNode.insertBefore(ref, re.nextSibling);
  return true;
}

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- metadata removal ----------
const CT = '[Content_Types].xml';
async function editText(zip, path, fn) { const f = zip.file(path); if (!f) return; zip.file(path, fn(await f.async('string'))); }
export async function cleanMetadata(zip, opts = {}) {
  zip.file('docProps/core.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title></dc:title><dc:creator></dc:creator><cp:lastModifiedBy></cp:lastModifiedBy><cp:revision>1</cp:revision></cp:coreProperties>');
  if (zip.file('docProps/app.xml')) zip.file('docProps/app.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"></Properties>');
  for (const [part, relFile] of [['docProps/custom.xml', '_rels/.rels'], ['word/people.xml', 'word/_rels/document.xml.rels']]) {
    if (!zip.file(part)) continue;
    zip.remove(part);
    const tgt = part.startsWith('word/') ? part.slice(5) : part;
    await editText(zip, relFile, s => s.replace(new RegExp(`<Relationship [^>]*Target="/?${tgt.replace('.', '\\.')}"[^>]*/>`, 'g'), ''));
    await editText(zip, CT, s => s.replace(new RegExp(`<Override PartName="/${part.replace('.', '\\.')}"[^>]*/>`, 'g'), ''));
  }
  for (const name of Object.keys(zip.files)) {
    if (!/^word\/.*\.xml$/.test(name)) continue;
    await editText(zip, name, s => s
      .replace(/ w:rsid[A-Za-z]*="[^"]*"/g, '')
      .replace(/<w:rsids>[\s\S]*?<\/w:rsids>/g, '')
      .replace(/<w:attachedTemplate [^>]*\/>/g, '')
      .replace(/ w:author="(?!Proofreader")[^"]*"/g, ' w:author="Reviewer"')
      .replace(/ w:initials="(?!PR")[^"]*"/g, ' w:initials="R"')
      .replace(/ w:date="[^"]*"/g, ''));
  }
  if (opts.exif !== false) for (const name of Object.keys(zip.files)) if (/^word\/media\/.*\.jpe?g$/i.test(name)) zip.file(name, stripJpegMeta(await zip.file(name).async('uint8array')));
}
// Remove APP1..APP15 segments (EXIF, XMP, ICC profiles kept out) from a JPEG.
export function stripJpegMeta(b) {
  if (b[0] !== 0xFF || b[1] !== 0xD8) return b;
  const out = [0xFF, 0xD8]; let i = 2;
  while (i < b.length - 1) {
    if (b[i] !== 0xFF) return b;
    const m = b[i + 1];
    if (m === 0xDA) { for (let k = i; k < b.length; k++) out.push(b[k]); return new Uint8Array(out); }
    const len = (b[i + 2] << 8) | b[i + 3];
    if (!(m >= 0xE1 && m <= 0xEF) && m !== 0xFE) for (let k = i; k < i + 2 + len; k++) out.push(b[k]);
    i += 2 + len;
  }
  return b;
}

// ---------- output builder ----------
// ops.edits: [{pi,start,end,text}] ; ops.comments: [{pi,start,end,msg}]
export async function buildOutput(buf, ops, { mode = 'tracked', withComments = true, clean = true, exif = true } = {}) {
  const { zip, xml, model } = await readDocx(buf);
  const results = { applied: [], failed: [] };
  const byPara = new Map();
  for (const e of ops.edits) (byPara.get(e.pi) || byPara.set(e.pi, []).get(e.pi)).push({ ...e, type: 'edit' });
  const comments = mode === 'tracked' && withComments ? ops.comments.filter(c => c.pi >= 0) : [];
  let cid = 0; const commentXml = [];
  for (const c of comments) (byPara.get(c.pi) || byPara.set(c.pi, []).get(c.pi)).push({ ...c, type: 'comment', cid: cid++ });
  for (const [pi, list] of byPara) {
    const p = model.paras[pi].el;
    list.sort((a, b) => b.start - a.start || (a.type === 'edit' ? -1 : 1));
    for (const op of list) {
      if (op.type === 'edit') { const ok = applyEdit(p, op.start, op.end, op.text, mode); (ok ? results.applied : results.failed).push(op); }
      else { if (addComment(p, op.start, op.end, op.cid)) commentXml.push(`<w:comment w:id="${op.cid}" w:author="Proofreader" w:initials="PR"><w:p><w:r><w:t xml:space="preserve">${esc(op.msg)}</w:t></w:r></w:p></w:comment>`); }
    }
  }
  zip.file('word/document.xml', new XS().serializeToString(xml));
  if (commentXml.length) {
    const existing = zip.file('word/comments.xml');
    if (existing) { let s = await existing.async('string'); s = s.replace(/<\/w:comments>\s*$/, commentXml.join('') + '</w:comments>'); zip.file('word/comments.xml', s); }
    else {
      zip.file('word/comments.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:comments xmlns:w="${W}">${commentXml.join('')}</w:comments>`);
      await editText(zip, CT, s => s.replace('</Types>', '<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/></Types>'));
      await editText(zip, 'word/_rels/document.xml.rels', s => s.replace('</Relationships>', '<Relationship Id="rIdProofComments" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/></Relationships>'));
    }
  }
  if (clean) await cleanMetadata(zip, { exif });
  // Rebuild the archive with fixed entry dates and [Content_Types].xml first.
  const outZip = new JSZip(); const date = new Date(Date.UTC(1980, 0, 1, 0, 0, 0));
  const names = Object.keys(zip.files).filter(n => !zip.files[n].dir).sort((a, b) => (a === CT ? -1 : b === CT ? 1 : 0));
  for (const n of names) outZip.file(n, await zip.file(n).async('uint8array'), { date, binary: true, createFolders: false });
  const data = await outZip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  return { data, results };
}

// ---------- revisions (for learning from an editor's tracked changes) ----------
// Returns body paragraphs as { before, after }: before = text with deletions and
// without insertions (the author's version), after = the editor's version.
function revText(p, mode) {
  let s = '';
  const walk = node => {
    for (const c of kids(node)) {
      const nm = c.nodeName;
      if (nm === 'w:del' || nm === 'w:moveFrom') { if (mode === 'before') walk(c); continue; }
      if (nm === 'w:ins' || nm === 'w:moveTo') { if (mode === 'after') walk(c); continue; }
      if (nm === 'w:r') { for (const k of kids(c)) { const kn = k.nodeName; if (kn === 'w:t' || (kn === 'w:delText' && mode === 'before')) s += k.textContent; else if (kn === 'w:tab') s += '\t'; else if (kn === 'w:br' || kn === 'w:cr') s += ' '; else if (kn === 'w:noBreakHyphen') s += '-'; } }
      else if (nm === 'm:oMath' || nm === 'm:oMathPara') s += '∎';
      else if (RECURSE.has(nm) || nm === 'w:moveFromRangeStart') walk(c);
    }
  };
  walk(p);
  return s;
}
export async function readRevisions(buf) {
  const zip = await JSZip.loadAsync(buf);
  const xml = new DP().parseFromString(await zip.file('word/document.xml').async('string'), 'application/xml');
  const out = []; let tracked = 0;
  for (const p of [...xml.getElementsByTagName('w:p')]) {
    let a = p.parentNode, inTable = false; while (a) { if (a.nodeName === 'w:tbl') { inTable = true; break; } a = a.parentNode; }
    if (inTable) continue;
    const before = revText(p, 'before'), after = revText(p, 'after');
    if (before !== after) tracked++;
    if (before.trim() || after.trim()) out.push({ before, after });
  }
  return { paras: out, tracked };
}
