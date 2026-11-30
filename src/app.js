// SCRIBO main page. Everything runs in the browser; nothing is sent anywhere.
import aff from 'dictionary-en/index.aff';
import dic from 'dictionary-en/index.dic';
import PACKS from './packs.generated.js';
import { setDOM, readDocx, buildOutput } from './docx.js';
import { initSpell, addUserWords, userWords } from './spell.js';
import { applyPacks } from './packs.js';
import { check, CODE_INFO, countWords } from './engine.js';
import { plan } from './plan.js';
import { verify, sameText } from './integrity.js';
import { buildIndex, findOverlap } from './overlap.js';
import { reportHtml } from './report.js';
import { LIMITS } from './rules.js';

setDOM(window.DOMParser, window.XMLSerializer);
initSpell(aff, dic);
applyPacks(PACKS);
const LS_KEY = 'scribo.userdict.v1';
try { addUserWords(JSON.parse(localStorage.getItem(LS_KEY) || '[]')); } catch { /* storage unavailable */ }
const saveDict = () => { try { localStorage.setItem(LS_KEY, JSON.stringify(userWords())); } catch { /* ignore */ } };

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = n => Number(n).toLocaleString('id-ID');
const LAYERS = [['all', 'Semua'], ['1', 'Mekanis'], ['2', 'Tata bahasa'], ['3', 'Konsistensi'], ['D', 'Dash'], ['4', 'Aturan penulis'], ['B', 'Bank variasi'], ['O', 'Tumpang-tindih']];
const LONG = new Set(['A06', 'O01']);
const S = { buf: null, name: '', model: null, findings: [], byId: new Map(), decisions: new Map(), seen: new Set(), layer: 'all', onlyOpen: false, active: null, sources: [], overlap: null, mode: 'review', built: null, step: 'upload' };

// ---------------- helpers ----------------
const busy = (t) => { $('#busy').hidden = !t; if (t) $('#busyText').textContent = t; };
const tick = () => new Promise(r => setTimeout(r, 30));
const decided = f => S.decisions.has(f.id) || f.label === 'OTOMATIS' || (!f.options.length && S.seen.has(f.id));
const choiceOf = f => S.decisions.has(f.id) ? S.decisions.get(f.id) : (f.label === 'OTOMATIS' && f.options.length ? 0 : -1);
const kindTag = f => f.code === 'B' ? 'VAR' : f.label;
function setStep(step) {
  S.step = step;
  $('#stepUpload').hidden = step !== 'upload'; $('#stepReview').hidden = step !== 'review'; $('#stepFinal').hidden = step !== 'final';
  const order = ['upload', 'review', 'final', 'final2'];
  const cur = step === 'final' && S.built ? 'final2' : step;
  document.querySelectorAll('#steps li').forEach(li => { const i = order.indexOf(li.dataset.step), c = order.indexOf(cur); li.className = i === c ? 'on' : i < c ? 'done' : ''; });
  window.scrollTo({ top: 0 });
}
function showAlert(msg) { const a = $('#alert'); a.textContent = msg; a.hidden = !msg; }

// ---------------- load + analyse ----------------
async function loadManuscript(file) {
  if (!/\.docx$/i.test(file.name)) { showAlert('Berkas harus berformat .docx.'); return; }
  showAlert(''); busy('Membaca naskah...'); await tick();
  try {
    S.buf = await file.arrayBuffer(); S.name = file.name; S.decisions = new Map(); S.seen = new Set(); S.built = null; S.layer = 'all';
    S.model = (await readDocx(S.buf)).model;
    $('#fileChip').textContent = file.name;
    busy('Memeriksa naskah...'); await tick();
    analyse();
    S.mode = document.querySelector('input[name=mode]:checked').value;
    if (S.mode === 'fast') { setStep('final'); renderStatus('#status2'); await buildAll(); }
    else { S.active = firstOpen(); setStep('review'); renderReview(); }
  } catch (e) { console.error(e); showAlert(`Naskah tidak dapat dibaca: ${e.message}`); setStep('upload'); }
  busy(false);
}
function analyse() {
  const f = check(S.model, { spelling: $('#spelling').value });
  S.spellingInfo = f.spellingInfo;
  let all = [...f];
  if ($('#optOverlap').checked && S.sources.length) {
    const r = findOverlap(S.model, buildIndex(S.sources), Number($('#ovThreshold').value) / 100, f.filter(x => x.code === 'B'));
    S.overlap = r; all = all.concat(r.findings);
  } else S.overlap = null;
  // stable ids, so decisions survive a re-check (e.g. after adding a word to the dictionary)
  const used = new Map();
  for (const x of all) { const base = `${x.code}|${x.pi}|${x.start}|${x.end}|${x.bank || ''}|${x.pi < 0 ? x.text : ''}`; const n = used.get(base) || 0; used.set(base, n + 1); x.id = n ? `${base}#${n}` : base; }
  all.sort((a, b) => (a.pi - b.pi) || (a.start - b.start) || (a.end - b.end));
  S.findings = all; S.byId = new Map(all.map(x => [x.id, x]));
}

// ---------------- status strip ----------------
function renderStatus(sel) {
  const m = S.model, c = m.counts, f = S.findings, si = S.spellingInfo;
  const inRange = c.total >= LIMITS.totalMin && c.total <= LIMITS.totalMax;
  const refsOk = m.refs.length >= LIMITS.refsMin && m.refs.length <= LIMITS.refsMax;
  const done = f.filter(decided).length;
  $(sel).innerHTML = `
    <div class="stat"><span class="k">Total kata</span><span class="v ${inRange ? '' : 'warn'}">${fmt(c.total)}</span><span class="s">target ${fmt(LIMITS.totalMin)}-${fmt(LIMITS.totalMax)}</span></div>
    <div class="stat"><span class="k">Abstrak</span><span class="v ${c.abstract > LIMITS.abstractWords ? 'warn' : ''}">${c.abstract}</span><span class="s">batas ${LIMITS.abstractWords}</span></div>
    <div class="stat"><span class="k">Referensi</span><span class="v ${refsOk ? '' : 'warn'}">${m.refs.length}</span><span class="s">rentang ${LIMITS.refsMin}-${LIMITS.refsMax}</span></div>
    <div class="stat"><span class="k">Ejaan</span><span class="v">${si.used === 'us' ? 'Amerika' : si.used === 'oxford' ? 'Oxford' : 'British'}</span><span class="s">${si.ukN} British, ${si.usN} Amerika</span></div>
    ${S.overlap ? `<div class="stat"><span class="k">Tumpang-tindih</span><span class="v">${(S.overlap.overall * 100).toFixed(1)}%</span><span class="s">frasa 6 kata yang sama</span></div>` : ''}
    <div class="stat grow"><span class="k">Progres tinjauan</span><span class="v">${done} <span style="font-size:14px;color:var(--muted);font-weight:400">dari ${f.length} temuan</span></span><div class="bar"><i style="width:${f.length ? (100 * done / f.length).toFixed(1) : 100}%"></i></div></div>`;
}

// ---------------- review: list logic ----------------
const inLayer = f => S.layer === 'all' || String(f.layer) === S.layer;
const visible = () => S.findings.filter(f => inLayer(f) && (!S.onlyOpen || !decided(f) || f.id === S.active));
const firstOpen = () => (S.findings.find(f => !decided(f)) || S.findings[0] || {}).id || null;
function move(dir) {
  const v = visible(); if (!v.length) return;
  let i = v.findIndex(f => f.id === S.active);
  i = i < 0 ? 0 : Math.min(v.length - 1, Math.max(0, i + dir));
  setActive(v[i].id);
}
function nextOpen() {
  const v = visible(); const i = v.findIndex(f => f.id === S.active);
  const nxt = v.slice(i + 1).find(f => !decided(f)) || v.find(f => !decided(f));
  if (nxt) setActive(nxt.id); else { renderReview(); }
}
function setActive(id) { S.active = id; const f = S.byId.get(id); if (f && !f.options.length) S.seen.add(id); renderReview(true); }
function decide(choice) {
  const f = S.byId.get(S.active); if (!f) return;
  if (f.options.length) S.decisions.set(f.id, choice); else S.seen.add(f.id);
  S.built = null; nextOpen();
}

// ---------------- review: rendering ----------------
function renderReview(scroll) {
  renderStatus('#status'); renderChips(); renderPaper(); renderCard(); renderUpNext();
  if (scroll) { const el = $(`#paperIn [data-id="${CSS.escape(S.active)}"]`), paper = $('#paper'); if (el) { const d = el.getBoundingClientRect().top - paper.getBoundingClientRect().top; paper.scrollTop += d - paper.clientHeight / 2.6; } }
}
function renderChips() {
  $('#chips').innerHTML = LAYERS.map(([k, n]) => { const num = k === 'all' ? S.findings.length : S.findings.filter(f => String(f.layer) === k).length; return num || k === 'all' ? `<button class="chip ${S.layer === k ? 'on' : ''}" data-layer="${k}">${n} <span>${num}</span></button>` : ''; }).join('');
}
const SHOW = new Set(['title', 'heading', 'abstract', 'body', 'hyp', 'equation', 'caption', 'note', 'appendix', 'decl']);
function renderPaper() {
  const m = S.model; const out = [];
  const docLvl = S.findings.filter(f => f.pi < 0 && inLayer(f));
  if (docLvl.length) out.push(`<div class="doclvl"><b style="font-size:12px;color:var(--muted)">Temuan tingkat dokumen</b>${docLvl.map(f => `<button data-id="${esc(f.id)}">${f.id === S.active ? '▸ ' : ''}[${f.code}] ${esc(f.msg)}</button>`).join('')}</div>`);
  const byPara = new Map(); for (const f of S.findings) if (f.pi >= 0 && inLayer(f)) (byPara.get(f.pi) || byPara.set(f.pi, []).get(f.pi)).push(f);
  let lastKind = '';
  m.paras.forEach((p, i) => {
    if (p.kind === 'table') { if (lastKind !== 'table') out.push(`<div class="ph">Tabel</div>`); lastKind = 'table'; return; }
    if (p.kind === 'ref') { if (lastKind !== 'ref') out.push(`<div class="ph">Daftar pustaka: ${m.refs.length} entri (tidak diubah)</div>`); lastKind = 'ref'; return; }
    lastKind = p.kind;
    if (!SHOW.has(p.kind) || !p.text.trim()) return;
    const html = marked(p.text, byPara.get(i) || []);
    if (p.kind === 'title') out.push(`<h2 class="t">${html}</h2>`);
    else if (p.kind === 'heading') out.push(`<h3 class="h ${p.level === 2 ? 'l2' : ''}">${html}</h3>`);
    else out.push(`<p class="p ${p.kind === 'abstract' ? 'ab' : ''}">${html}</p>`);
  });
  $('#paperIn').innerHTML = out.join('');
}
function marked(text, list) {
  if (!list.length) return esc(text);
  const prio = f => (f.id === S.active ? 9 : LONG.has(f.code) ? 1 : f.code === 'B' ? 2 : f.label === 'PENANDA' ? 3 : 4);
  const owner = new Array(text.length).fill(null); const points = new Map();
  for (const f of [...list].sort((a, b) => prio(a) - prio(b))) {
    if (LONG.has(f.code) && f.id !== S.active) continue;
    if (f.end <= f.start) { (points.get(f.start) || points.set(f.start, []).get(f.start)).push(f); continue; }
    for (let k = f.start; k < f.end && k < text.length; k++) owner[k] = f;
  }
  let html = ''; let k = 0;
  while (k <= text.length) {
    for (const f of points.get(k) || []) html += `<span class="mk pt ${f.id === S.active ? 'act' : ''}" data-id="${esc(f.id)}" title="${esc(f.msg)}"></span>`;
    if (k === text.length) break;
    const f = owner[k]; let e = k + 1; while (e < text.length && owner[e] === f) e++;
    const seg = text.slice(k, e);
    if (!f) html += esc(seg);
    else {
      const cls = `mk ${kindTag(f)} ${LONG.has(f.code) ? 'long' : ''} ${f.id === S.active ? 'act' : ''}`;
      const ch = choiceOf(f);
      const whole = k === f.start && e === f.end;
      const inner = ch >= 0 && whole && f.options[ch] !== undefined ? `<del>${esc(seg)}</del><ins>${esc(f.options[ch]) || ''}</ins>` : esc(seg);
      html += `<span class="${cls}" data-id="${esc(f.id)}" style="${S.decisions.get(f.id) === -1 ? 'opacity:.45' : ''}">${inner}</span>`;
    }
    k = e;
  }
  return html;
}
function preview(f, o) {
  const p = S.model.paras[f.pi].text;
  if (f.end - f.start > 60) return esc(o);
  const pre = p.slice(Math.max(0, f.start - 18), f.start).replace(/^\S*\s/, ''), post = p.slice(f.end, f.end + 18).replace(/\s\S*$/, '');
  return `${esc(pre)}<b>${esc(o) || '∅'}</b>${esc(post)}`;
}
function renderCard() {
  const f = S.byId.get(S.active); const v = visible();
  if (!f) { $('#card').innerHTML = `<p class="empty">Tidak ada temuan. Naskah ini bersih menurut aturan SCRIBO.</p>`; return; }
  const pos = v.findIndex(x => x.id === f.id) + 1;
  const p = f.pi >= 0 ? S.model.paras[f.pi].text : '';
  const pre = f.start > 80 ? '…' + p.slice(f.start - 80, f.start).replace(/^\S*\s/, '') : p.slice(0, f.start);
  const post = p.length - f.end > 80 ? p.slice(f.end, f.end + 80).replace(/\s\S*$/, '') + '…' : p.slice(f.end);
  const ctx = f.pi >= 0 ? (f.end - f.start > 160 ? `<mark>${esc(p.slice(f.start, Math.min(f.end, f.start + 320)))}${f.end - f.start > 320 ? '…' : ''}</mark>` : `${esc(pre)}<mark>${esc(p.slice(f.start, f.end)) || '⁁'}</mark>${esc(post)}`) : esc(f.text);
  const ch = choiceOf(f); const sel = S.decisions.has(f.id) ? ch : (ch >= 0 ? ch : 0);
  const sameCode = S.findings.filter(x => x.code === f.code && x.options.length).length;
  const choices = f.options.length ? `<fieldset class="choices"><legend>${f.code === 'B' ? 'Pilih varian kalimat' : 'Hasil jika diterima'}</legend>
      ${f.options.map((o, i) => `<label class="choice"><input type="radio" name="opt" value="${i}" ${sel === i && ch !== -1 ? 'checked' : ''}> <span>${f.pi >= 0 ? preview(f, o) : esc(o)}</span></label>`).join('')}
      <label class="choice rej"><input type="radio" name="opt" value="-1" ${S.decisions.get(f.id) === -1 ? 'checked' : ''}> Tolak, biarkan seperti aslinya</label></fieldset>` : '';
  const dict = (f.code === 'G01' || f.code === 'G01c') ? `<button class="btn small" data-dict="${esc(p.slice(f.start, f.end).toLowerCase())}">Tambah ke kamus</button>` : '';
  const acts = f.options.length
    ? `<button class="btn pri" data-act="accept">Terima<kbd>A</kbd></button><button class="btn" data-act="reject">Tolak<kbd>R</kbd></button>${sameCode > 1 ? `<button class="btn ghost small" data-bulk="${f.code}" data-v="0">Terima semua ${f.code} (${sameCode})</button><button class="btn ghost small" data-bulk="${f.code}" data-v="-1">Tolak semua ${f.code}</button>` : ''}`
    : `<button class="btn pri" data-act="seen">Sudah dilihat<kbd>A</kbd></button>${dict}`;
  $('#card').innerHTML = `
    <div class="meta"><span class="lab ${f.label}">${f.code === 'B' ? 'VARIASI' : f.label}</span><span class="code">${esc(f.code === 'B' ? f.bank : f.code)} ${esc(CODE_INFO[f.code] || '')}</span><span class="pos">${pos} / ${v.length}</span></div>
    <h2>${esc(f.msg)}</h2>
    <p class="ctx">${ctx}</p>
    ${choices}
    <div class="actions">${acts}</div>
    <div class="nav2"><button class="btn" data-act="prev">‹ Sebelumnya<kbd>K</kbd></button><button class="btn" data-act="next">Berikutnya ›<kbd>J</kbd></button><span style="margin-left:auto">${decided(f) ? 'Sudah diputuskan' : 'Belum diputuskan'}</span></div>`;
}
function renderUpNext() {
  const v = visible(); const i = v.findIndex(x => x.id === S.active);
  const nxt = v.slice(i + 1).filter(x => !decided(x)).slice(0, 5);
  const para = pi => pi < 0 ? 'dokumen' : `¶ ${S.model.paras.slice(0, pi + 1).filter(p => ['body', 'abstract', 'hyp'].includes(p.kind)).length}`;
  $('#upnext').innerHTML = `<p>Berikutnya<span>J / K untuk pindah</span></p>` + (nxt.length ? nxt.map(x => `<button data-id="${esc(x.id)}"><span class="t ${kindTag(x)}">${x.code === 'B' ? 'VARIASI' : x.label}</span><span>${esc(x.msg.length > 70 ? x.msg.slice(0, 68) + '…' : x.msg)}</span><span class="d">${para(x.pi)}</span></button>`).join('') : `<p class="empty">Tidak ada temuan terbuka berikutnya di filter ini.</p>`);
}

// ---------------- build outputs ----------------
async function buildAll() {
  busy('Membuat dokumen dan menjalankan uji integritas...'); await tick();
  try {
    const settings = { commentFlags: $('#cFlags').checked, commentSuggestions: $('#cSugg').checked, skipCodes: new Set($('#cLong').checked ? [] : ['A06']) };
    const ops = plan(S.findings, S.decisions, settings);
    const opt = { withComments: true, clean: $('#optMeta').checked, exif: $('#cExif').checked };
    const t = await buildOutput(S.buf, ops, { ...opt, mode: 'tracked' });
    const c = await buildOutput(S.buf, ops, { ...opt, mode: 'clean' });
    const vt = await verify(S.model, t.data, 'Tracked changes'), vc = await verify(S.model, c.data, 'Bersih');
    const same = sameText(vt.model, vc.model);
    const applied = new Set(t.results.applied.map(e => e.id)), failed = new Set(t.results.failed.map(e => e.id)), conflict = new Set(ops.conflicts.map(e => e.id)), commented = new Set(ops.comments.map(e => e.id));
    const status = new Map(S.findings.map(x => [x.id, applied.has(x.id) ? `Diterapkan: "${x.options[choiceOf(x)] ?? ''}"` : failed.has(x.id) ? 'Gagal (bagian terkunci)' : conflict.has(x.id) ? 'Bentrok dengan perbaikan lain' : commented.has(x.id) ? 'Komentar di Word' : 'Ditolak / hanya laporan']));
    const base = S.name.replace(/\.docx$/i, '');
    const rep = reportHtml({ fileName: S.name, model: S.model, findings: S.findings, status, verifyResults: [vt, vc], spellingInfo: S.spellingInfo, date: new Date().toLocaleString('id-ID') });
    const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    S.built = {
      files: [
        { name: `${base} - SCRIBO tracked.docx`, blob: new Blob([t.data], { type: DOCX }), title: 'Versi tracked changes', desc: 'Setiap perbaikan tampil sebagai revisi Word atas nama "Proofreader", dengan komentar.' },
        { name: `${base} - SCRIBO bersih.docx`, blob: new Blob([c.data], { type: DOCX }), title: 'Versi bersih', desc: 'Semua perbaikan yang diterima sudah diterapkan, tanpa revisi dan komentar.' },
        { name: `${base} - SCRIBO laporan.html`, blob: new Blob([rep], { type: 'text/html' }), title: 'Laporan', desc: 'Rincian temuan, keputusan, jumlah kata, dan hasil uji integritas. Bisa dicetak ke PDF.' },
      ],
      nums: { applied: t.results.applied.length, comments: ops.comments.length, conflicts: ops.conflicts.length + t.results.failed.length },
      checks: { vt, vc, same },
    };
    renderFinal();
  } catch (e) { console.error(e); $('#integrity').innerHTML = `<div class="verdict bad">Dokumen gagal dibuat: ${esc(e.message)}</div>`; }
  busy(false); setStep('final');
}
function renderFinal() {
  renderStatus('#status2');
  const B = S.built; if (!B) { $('#integrity').innerHTML = ''; $('#summaryNums').innerHTML = ''; $('#downloads').innerHTML = '<p class="muted">Berkas siap setelah uji integritas dijalankan.</p>'; return; }
  const { vt, vc, same } = B.checks;
  const rows = vt.checks.map((r, i) => { const r2 = vc.checks[i]; return `<tr><td>${r.code}</td><td>${esc(r.name)}${r.detail ? `<br><span style="color:var(--muted);font-size:12px">${esc(r.detail)}</span>` : ''}</td><td class="${r.ok ? 'ok' : 'bad'}">${r.ok ? 'Lolos' : 'Gagal'}</td><td class="${r2.ok ? 'ok' : 'bad'}">${r2.ok ? 'Lolos' : 'Gagal'}</td></tr>`; }).join('');
  const allOk = [...vt.checks, ...vc.checks].every(r => r.ok) && same.ok;
  $('#integrity').innerHTML = `<div class="verdict ${allOk ? 'good' : 'bad'}">${allOk ? '<b>Semua uji integritas lolos.</b> Isi substantif naskah tidak berubah.' : '<b>Ada uji yang gagal.</b> Periksa rinciannya sebelum memakai berkas.'}</div>
    <table class="tbl"><tr><th>Kode</th><th>Uji</th><th>Tracked</th><th>Bersih</th></tr>${rows}
    <tr><td>P00</td><td>Tracked (semua revisi diterima) sama dengan versi bersih</td><td colspan="2" class="${same.ok ? 'ok' : 'bad'}">${same.ok ? 'Lolos' : 'Gagal: ' + esc(same.detail)}</td></tr></table>`;
  $('#summaryNums').innerHTML = `<div class="nums"><div><b>${B.nums.applied}</b><span>perbaikan diterapkan</span></div><div><b>${B.nums.comments}</b><span>komentar di Word</span></div><div><b>${B.nums.conflicts}</b><span>bentrok / dilewati</span></div></div>`;
  const icon = n => `<svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#1E3A6E" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>${n === 2 ? '<path d="M8 13h8M8 17h5"/>' : '<path d="M12 11v6M9.5 14.5L12 17l2.5-2.5"/>'}</svg>`;
  $('#downloads').innerHTML = B.files.map((f, i) => `<button class="dl" data-dl="${i}">${icon(i)}<span><b>${esc(f.title)}</b><span>${esc(f.desc)}</span></span></button>`).join('');
}
function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }

// ---------------- overlap sources ----------------
async function addSources(files) {
  for (const f of files) {
    let text = '';
    if (/\.docx$/i.test(f.name)) { const { model } = await readDocx(await f.arrayBuffer()); text = model.paras.filter(p => ['body', 'abstract', 'hyp'].includes(p.kind)).map(p => p.text).join('\n'); }
    else text = await f.text();
    S.sources.push({ name: f.name, text });
  }
  $('#srcList').innerHTML = S.sources.map(s => `<li>${esc(s.name)} (${fmt(countWords(s.text))} kata)</li>`).join('');
}

// ---------------- events ----------------
$('#file').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadManuscript(f); });
const drop = $('#drop');
['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => { const f = [...e.dataTransfer.files][0]; if (f) loadManuscript(f); });
$('#optOverlap').addEventListener('change', e => { $('#overlapBox').hidden = !e.target.checked; });
$('#sources').addEventListener('change', e => addSources([...e.target.files]));
$('#chips').addEventListener('click', e => { const b = e.target.closest('[data-layer]'); if (!b) return; S.layer = b.dataset.layer; const v = visible(); if (!v.some(x => x.id === S.active)) S.active = (v.find(x => !decided(x)) || v[0] || {}).id || null; renderReview(true); });
$('#onlyOpen').addEventListener('change', e => { S.onlyOpen = e.target.checked; renderReview(); });
$('#paperIn').addEventListener('click', e => { const t = e.target.closest('[data-id]'); if (t) setActive(t.dataset.id); });
$('#upnext').addEventListener('click', e => { const t = e.target.closest('[data-id]'); if (t) setActive(t.dataset.id); });
$('#card').addEventListener('change', e => { if (e.target.name === 'opt') { const f = S.byId.get(S.active); S.decisions.set(f.id, Number(e.target.value)); S.built = null; renderPaper(); renderStatus('#status'); } });
$('#card').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const f = S.byId.get(S.active);
  if (b.dataset.act === 'accept') { const r = $('#card input[name=opt]:checked'); decide(r && Number(r.value) >= 0 ? Number(r.value) : 0); }
  else if (b.dataset.act === 'reject') decide(-1);
  else if (b.dataset.act === 'seen') decide(0);
  else if (b.dataset.act === 'next') move(1);
  else if (b.dataset.act === 'prev') move(-1);
  else if (b.dataset.bulk) { for (const x of S.findings) if (x.code === b.dataset.bulk && x.options.length) S.decisions.set(x.id, Number(b.dataset.v)); S.built = null; nextOpen(); }
  else if (b.dataset.dict) { addUserWords([b.dataset.dict]); saveDict(); const keep = { d: S.decisions, s: S.seen }; analyse(); S.decisions = keep.d; S.seen = keep.s; if (!S.byId.has(S.active)) S.active = firstOpen(); renderReview(true); void f; }
});
document.addEventListener('keydown', e => {
  if (S.step !== 'review' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'radio' && e.target.type !== 'checkbox') return;
  const k = e.key.toLowerCase();
  if (k === 'j') { e.preventDefault(); move(1); } else if (k === 'k') { e.preventDefault(); move(-1); }
  else if (k === 'a') { e.preventDefault(); const f = S.byId.get(S.active); if (!f) return; if (f.options.length) { const r = $('#card input[name=opt]:checked'); decide(r && Number(r.value) >= 0 ? Number(r.value) : 0); } else decide(0); }
  else if (k === 'r') { e.preventDefault(); decide(-1); }
});
$('#toFinal').addEventListener('click', () => { setStep('final'); renderFinal(); });
$('#backReview').addEventListener('click', () => { if (!S.active) S.active = firstOpen(); setStep('review'); renderReview(true); });
$('#buildBtn').addEventListener('click', buildAll);
$('#downloads').addEventListener('click', e => { const b = e.target.closest('[data-dl]'); if (b) { const f = S.built.files[Number(b.dataset.dl)]; download(f.name, f.blob); } });
$('.brand').addEventListener('click', e => { if (S.step !== 'upload') { e.preventDefault(); if (confirm('Kembali ke awal? Keputusan tinjauan pada naskah ini akan hilang.')) { S.model = null; $('#fileChip').textContent = ''; setStep('upload'); } } });
$('#year').textContent = new Date().getFullYear();
