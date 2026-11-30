// SCRIBO rule management: learn from editor corrections, harvest terms, save packs.
import aff from 'dictionary-en/index.aff';
import dic from 'dictionary-en/index.dic';
import PACKS from './packs.generated.js';
import { setDOM, readDocx, readRevisions } from './docx.js';
import { initSpell, addUserWords, userWords } from './spell.js';
import { applyPacks, loaded, validatePack } from './packs.js';
import { learnFromPairs, harvest, pairParagraphs, makePack } from './learn.js';

setDOM(window.DOMParser, window.XMLSerializer);
initSpell(aff, dic);
applyPacks(PACKS);
const LS_KEY = 'scribo.userdict.v1';
try { addUserWords(JSON.parse(localStorage.getItem(LS_KEY) || '[]')); } catch { /* ignore */ }
const saveDict = () => { try { localStorage.setItem(LS_KEY, JSON.stringify(userWords())); } catch { /* ignore */ } };

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Everything selected for the pack, by kind.
const P = { learned: [], words: [], comps: [], dictIncluded: false };

$('#active').innerHTML = loaded.length
  ? `<table class="tbl"><tr><th>Paket</th><th>Daftar putih</th><th>Kata majemuk</th><th>Penggantian</th><th>Frasa terlarang</th><th>Kalimat baku</th></tr>${loaded.map(l => `<tr><td><b>${esc(l.name)}</b>${l.description ? `<br><span style="color:var(--muted);font-size:12px">${esc(l.description)}</span>` : ''}</td><td>${l.counts.whitelist}</td><td>${l.counts.compounds}</td><td>${l.counts.replacements}</td><td>${l.counts.banned}</td><td>${l.counts.bank}</td></tr>`).join('')}</table>`
  : '<p class="muted" style="margin:0">Belum ada paket. Aturan bawaan SCRIBO tetap berlaku.</p>';

async function textsOf(file) {
  if (/\.docx$/i.test(file.name)) { const { model } = await readDocx(await file.arrayBuffer()); return model.paras.filter(p => ['body', 'abstract', 'hyp', 'heading', 'title'].includes(p.kind)).map(p => p.text); }
  return (await file.text()).split(/\n\s*\n|\r?\n/);
}

// ---------- 1. learn ----------
const KIND = { compound: 'Kata majemuk', spelling: 'Ejaan', replace: 'Penggantian frasa' };
function showLearned(res, sourceNote) {
  P.learned = res.candidates.map(c => ({ ...c, on: c.kind !== 'replace' || c.count >= 2 }));
  $('#learnInfo').textContent = `${sourceNote} ${res.candidates.length} usulan aturan; ${res.rewrites} kalimat ditulis ulang editor (tidak dijadikan aturan). Usulan penggantian yang hanya muncul sekali tidak dicentang: periksa dulu apakah berlaku umum.`;
  $('#learnOut').innerHTML = res.candidates.length ? `<div class="scroll"><table class="cand"><tr><th></th><th>Jenis</th><th>Dari</th><th>Menjadi</th><th>Frekuensi</th><th>Contoh</th></tr>
    ${P.learned.map((c, i) => `<tr><td><input type="checkbox" data-l="${i}" ${c.on ? 'checked' : ''} aria-label="Pakai usulan ${i + 1}"></td><td>${KIND[c.kind]}</td><td><input type="text" data-from="${i}" value="${esc(c.from)}"></td><td><input type="text" data-to="${i}" value="${esc(c.to)}"></td><td>${c.count}x</td><td class="ex">${esc(c.example)}</td></tr>`).join('')}</table></div>` : '';
  updateInfo();
}
$('#learnOut').addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.l !== undefined) P.learned[+t.dataset.l].on = t.checked;
  if (t.dataset.from !== undefined) P.learned[+t.dataset.from].from = t.value.trim();
  if (t.dataset.to !== undefined) P.learned[+t.dataset.to].to = t.value.trim();
  updateInfo();
});
document.querySelectorAll('[data-src]').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('[data-src]').forEach(x => x.classList.toggle('on', x === b));
  $('#srcTracked').hidden = b.dataset.src !== 'tracked'; $('#srcTwo').hidden = b.dataset.src !== 'two';
}));
$('#fTracked').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const r = await readRevisions(await f.arrayBuffer());
    if (!r.tracked) { $('#learnInfo').textContent = 'Berkas ini tidak memuat tracked changes. Gunakan mode "Dua versi" jika editor mengirim versi final tanpa revisi.'; $('#learnOut').innerHTML = ''; return; }
    showLearned(learnFromPairs(r.paras), `${r.tracked} paragraf memuat revisi.`);
  } catch (err) { $('#learnInfo').textContent = `Berkas tidak dapat dibaca: ${err.message}`; }
});
$('#runTwo').addEventListener('click', async () => {
  const a = $('#fBefore').files[0], b = $('#fAfter').files[0];
  if (!a || !b) { $('#learnInfo').textContent = 'Pilih kedua berkas terlebih dahulu.'; return; }
  try { const pairs = pairParagraphs(await textsOf(a), await textsOf(b)); showLearned(learnFromPairs(pairs), `${pairs.length} paragraf berhasil dipasangkan.`); }
  catch (err) { $('#learnInfo').textContent = `Berkas tidak dapat dibaca: ${err.message}`; }
});

// ---------- 2. harvest ----------
$('#fHarvest').addEventListener('change', async e => {
  const texts = []; for (const f of e.target.files) texts.push((await textsOf(f)).join('\n'));
  const h = harvest(texts);
  P.words = h.words.map(x => ({ ...x, on: x.n >= 3 })); P.comps = h.compounds.map(x => ({ ...x, on: x.n >= 2 }));
  const list = (arr, key, title, note) => `<h3 style="font-size:14px;margin:12px 0 6px">${title} <span class="muted">(${arr.length})</span></h3><p class="muted" style="margin:0 0 6px">${note}</p>` + (arr.length ? `<div class="scroll" style="max-height:220px;padding:8px 12px;display:flex;flex-wrap:wrap;gap:6px 18px">${arr.map((x, i) => `<label style="font-size:13.5px"><input type="checkbox" data-${key}="${i}" ${x.on ? 'checked' : ''}> ${esc(x.w)} <span class="muted">${x.n}x</span></label>`).join('')}</div>` : '<p class="muted">Tidak ada.</p>');
  $('#harvestOut').innerHTML = list(P.words, 'w', 'Kata di luar kamus', 'Centang yang memang benar (istilah bidang, nama metode). Yang salah ketik jangan dicentang.')
    + list(P.comps, 'c', 'Kata majemuk bertanda hubung', 'Jika dicentang, bentuk tanpa tanda hubung sebelum nomina akan disarankan diberi tanda hubung.');
  updateInfo();
});
$('#harvestOut').addEventListener('change', e => { const t = e.target; if (t.dataset.w !== undefined) P.words[+t.dataset.w].on = t.checked; if (t.dataset.c !== undefined) P.comps[+t.dataset.c].on = t.checked; updateInfo(); });

// ---------- 3. personal dictionary ----------
const dictInfo = () => { $('#dictInfo').textContent = `${userWords().length} kata${P.dictIncluded ? ', akan dimasukkan ke paket' : ''}`; };
$('#dictToPack').addEventListener('click', () => { P.dictIncluded = true; dictInfo(); updateInfo(); });
$('#dictExport').addEventListener('click', () => dl('kamus-pribadi.json', JSON.stringify(userWords(), null, 1)));
$('#dictImport').addEventListener('change', async e => { try { addUserWords(JSON.parse(await e.target.files[0].text())); saveDict(); dictInfo(); } catch { $('#dictInfo').textContent = 'Berkas kamus tidak valid.'; } });

// ---------- 4. save ----------
function selection() {
  const L = P.learned.filter(c => c.on && c.from && c.to && c.from !== c.to);
  const whitelist = [...new Set([...P.words.filter(x => x.on).map(x => x.w), ...(P.dictIncluded ? userWords() : [])])];
  const compounds = [...new Set([...P.comps.filter(x => x.on).map(x => x.w), ...L.filter(c => c.kind === 'compound').map(c => c.from.toLowerCase())])];
  const replacements = L.filter(c => c.kind !== 'compound').map(c => ({ from: c.from, to: c.to, note: `Koreksi editor (${c.count}x): "${c.from}" menjadi "${c.to}"` }));
  return { whitelist, compounds, replacements };
}
function updateInfo() { const s = selection(); $('#packInfo').textContent = `Isi paket saat ini: ${s.whitelist.length} kata daftar putih, ${s.compounds.length} kata majemuk, ${s.replacements.length} aturan penggantian.`; }
const slug = s => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 60);
$('#savePack').addEventListener('click', () => {
  const name = slug($('#packName').value || '');
  if (!name) { $('#packInfo').textContent = 'Isi nama paket terlebih dahulu.'; return; }
  const pack = makePack(name, $('#packDesc').value.trim(), selection());
  const errs = validatePack(pack);
  if (errs.length) { $('#packInfo').textContent = `Paket belum valid: ${errs.slice(0, 3).join('; ')}`; return; }
  if (!pack.whitelist && !pack.compounds && !pack.replacements) { $('#packInfo').textContent = 'Paket masih kosong. Centang minimal satu usulan.'; return; }
  dl(`${name}.json`, JSON.stringify(pack, null, 2));
});
function dl(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }

dictInfo(); updateInfo();
$('#year').textContent = new Date().getFullYear();
