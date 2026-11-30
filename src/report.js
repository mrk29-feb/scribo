// Printable HTML report of findings, decisions, word counts and integrity checks.
import { CODE_INFO } from './engine.js';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const LAYER = { 1: 'Mekanis', 2: 'Tata bahasa', 3: 'Konsistensi', D: 'Dash', 4: 'Aturan penulis', B: 'Bank variasi', O: 'Tumpang-tindih' };

export function reportHtml({ fileName, model, findings, status, verifyResults, spellingInfo, date }) {
  const c = model.counts;
  const secRows = Object.entries(c.sections).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${v}</td></tr>`).join('');
  const byCode = {}; for (const f of findings) (byCode[f.code] ||= []).push(f);
  const rows = findings.map(f => {
    const st = status.get(f.id) || '';
    const ctx = f.pi >= 0 ? model.paras[f.pi].text : '';
    const snip = f.pi >= 0 ? esc(ctx.slice(Math.max(0, f.start - 50), f.start)) + '<mark>' + esc(ctx.slice(f.start, f.end) || '⁁') + '</mark>' + esc(ctx.slice(f.end, f.end + 50)) : esc(f.text);
    return `<tr><td><b>${f.code}</b><br><span class="lab ${f.label}">${f.label}</span></td><td>${esc(LAYER[f.layer] || '')}</td><td>${esc(f.msg)}<div class="ctx">${snip}</div></td><td>${esc(st)}</td></tr>`;
  }).join('');
  const integ = verifyResults.map(v => `<h3>${esc(v.label)}</h3><table><tr><th>Kode</th><th>Uji</th><th>Hasil</th><th>Rincian</th></tr>${v.checks.map(r => `<tr><td>${r.code}</td><td>${esc(r.name)}</td><td class="${r.ok ? 'ok' : 'bad'}">${r.ok ? 'Lolos' : 'GAGAL'}</td><td>${esc(r.detail)}</td></tr>`).join('')}</table>`).join('');
  const summary = Object.entries(byCode).sort().map(([k, v]) => `<tr><td>${k}</td><td>${esc(CODE_INFO[k] || CODE_INFO[k.slice(0, 1)] || '')}</td><td class="n">${v.length}</td></tr>`).join('');
  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>SCRIBO · Laporan: ${esc(fileName)}</title>
<style>body{font:14px/1.5 Inter,system-ui,sans-serif;max-width:1000px;margin:24px auto;padding:0 16px;color:#0F1B2D}h1{font:800 30px/1 'Bodoni Moda',Didot,Georgia,serif;letter-spacing:.16em;margin:0}h1 span:nth-child(1){color:#1E3A6E}h1 span:nth-child(2){color:#B42318}h1 span:nth-child(3){color:#B7791F}h1 span:nth-child(4){color:#0F766E}h1 span:nth-child(5){color:#5B3FA8}h1 span:nth-child(6){color:#1D6FB8}.tag{font-family:'Bodoni Moda',Didot,Georgia,serif;font-style:italic;color:#55627A;margin:4px 0 18px}h2{font-size:17px;margin-top:28px;border-bottom:2px solid #1E3A6E;padding-bottom:4px;color:#14284D}
table{border-collapse:collapse;width:100%;margin:8px 0}td,th{border:1px solid #d8dde5;padding:6px 8px;vertical-align:top;text-align:left}th{background:#f3f5f8}.n{text-align:right}
.ctx{color:#555;font-size:12.5px;margin-top:4px}mark{background:#ffe08a}.ok{color:#1b7f3b;font-weight:600}.bad{color:#b42318;font-weight:700}.lab{font-size:11px;padding:1px 6px;border-radius:8px;background:#eef}
.OTOMATIS{background:#e6f4ea}.SARAN{background:#fff4d6}.PENANDA{background:#fde8e8}@media print{body{margin:0}}</style></head><body>
<h1><span>S</span><span>C</span><span>R</span><span>I</span><span>B</span><span>O</span></h1><p class="tag">Words, Well Written</p><p><b>Laporan proofreading: ${esc(fileName)}</b><br>Dibuat ${esc(date)}.</p>
<h2>Jumlah kata (gaya MS Word)</h2><table><tr><th>Bagian</th><th>Kata</th></tr>${secRows}
<tr><th>Total body + referensi + appendix</th><th class="n">${c.total}</th></tr><tr><td>Total tanpa referensi</td><td class="n">${c.totalNoRefs}</td></tr><tr><td>Abstrak</td><td class="n">${c.abstract}</td></tr></table>
<p>Sistem ejaan terdeteksi: ${esc(spellingInfo.detected === 'uk' ? 'British' : 'Amerika')} (${spellingInfo.ukN} bentuk British, ${spellingInfo.usN} bentuk Amerika); dipakai: ${esc(spellingInfo.used)}.</p>
<h2>Uji integritas</h2>${integ || '<p>Belum ada dokumen keluaran.</p>'}
<h2>Ringkasan temuan</h2><table><tr><th>Kode</th><th>Aturan</th><th>Jumlah</th></tr>${summary}</table>
<h2>Rincian temuan</h2><table><tr><th>Kode</th><th>Lapisan</th><th>Temuan dan konteks</th><th>Status</th></tr>${rows}</table>
<p style="margin-top:28px;color:#55627A;font-size:12px">© mrk29 · SCRIBO v1.0</p></body></html>`;
}
