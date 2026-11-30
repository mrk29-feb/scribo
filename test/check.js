import './setup.js';
import fs from 'node:fs';
import { readDocx } from '../src/docx.js';
import { check } from '../src/engine.js';
const all = [];
for (let i = 1; i <= 6; i++) {
  const { model } = await readDocx(fs.readFileSync(`/home/claude/docx_in/d${i}.docx`));
  const f = check(model);
  const by = {}; f.forEach(x => by[x.code] = (by[x.code] || 0) + 1);
  const fix = f.filter(x => x.label !== 'PENANDA' && x.code !== 'B').length;
  console.log(`d${i} words=${model.counts.total} fixable=${fix}`, JSON.stringify(by));
  f.forEach(x => { x.doc = i; x.ctx = x.pi >= 0 ? model.paras[x.pi].text.slice(Math.max(0, x.start - 40), x.end + 40) : ''; });
  all.push(...f);
}
fs.writeFileSync('test/findings.json', JSON.stringify(all, null, 1));
const show = process.argv.slice(2);
for (const c of show) { console.log('\n=== ' + c); all.filter(x => x.code === c).slice(0, 40).forEach(x => console.log(` d${x.doc} [${x.text}] -> ${JSON.stringify(x.options)} | ${x.msg} :: ${x.ctx.replace(/\s+/g, ' ')}`)); }
