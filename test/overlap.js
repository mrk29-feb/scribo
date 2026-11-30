import './setup.js';
import fs from 'node:fs';
import { readDocx } from '../src/docx.js';
import { buildIndex, findOverlap } from '../src/overlap.js';
const models = [];
for (let i = 1; i <= 6; i++) models.push((await readDocx(fs.readFileSync(`/home/claude/docx_in/d${i}.docx`))).model);
const txt = m => m.paras.filter(p => ['body', 'abstract', 'hyp'].includes(p.kind)).map(p => p.text).join('\n');
for (let i = 0; i < 6; i++) {
  const others = models.map((m, j) => ({ name: `d${j + 1}`, text: txt(m) })).filter((_, j) => j !== i);
  const r = findOverlap(models[i], buildIndex(others), 0.5);
  console.log(`d${i + 1}: overall 6-gram overlap ${(r.overall * 100).toFixed(1)}%, sentences >=50%: ${r.findings.length}`);
  r.findings.slice(0, 2).forEach(f => console.log('   ', f.msg, '::', f.text.slice(0, 110)));
}
