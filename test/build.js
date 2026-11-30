// End-to-end: accept every fix (first option) to stress the writer, add comments, build both outputs, verify.
import './setup.js';
import fs from 'node:fs';
import { readDocx, buildOutput } from '../src/docx.js';
import { check } from '../src/engine.js';
import { plan } from '../src/plan.js';
import { verify, sameText } from '../src/integrity.js';
const DIR = process.env.DOCS || '/home/claude/docx_in';
for (let i = 1; i <= 6; i++) {
  const buf = fs.readFileSync(`${DIR}/d${i}.docx`);
  const { model } = await readDocx(buf);
  const f = check(model);
  const dec = new Map(f.filter(x => x.options.length).map(x => [x.id, 0]));   // stress test: accept all
  const ops = plan(f, dec, { skipCodes: new Set(['A06']) });
  const t = await buildOutput(buf, ops, { mode: 'tracked' });
  const c = await buildOutput(buf, ops, { mode: 'clean' });
  fs.writeFileSync(`test/out/d${i}_tracked.docx`, t.data); fs.writeFileSync(`test/out/d${i}_clean.docx`, c.data);
  const vt = await verify(model, t.data, 'tracked'), vc = await verify(model, c.data, 'clean');
  const same = sameText(vt.model, vc.model);
  console.log(`d${i}: edits ${ops.edits.length} (applied ${t.results.applied.length}, failed ${t.results.failed.length}, clean failed ${c.results.failed.length}) comments ${ops.comments.length} conflicts ${ops.conflicts.length} | tracked==clean ${same.ok} ${same.detail}`);
  for (const r of vc.checks) if (!r.ok || r.code === 'P06') console.log(`   ${r.ok ? 'OK ' : 'GAGAL'} ${r.code} ${r.name}: ${r.detail}`);
  for (const r of vt.checks) if (!r.ok) console.log(`   tracked GAGAL ${r.code}: ${r.detail}`);
  if (t.results.failed.length) console.log('   failed:', t.results.failed.slice(0, 3).map(e => JSON.stringify(model.paras[e.pi].text.slice(e.start - 10, e.end + 10))).join(' '));
}
