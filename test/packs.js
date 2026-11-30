import './setup.js';
import fs from 'node:fs';
import { readDocx } from '../src/docx.js';
import { applyPacks, loaded, validatePack } from '../src/packs.js';
import { check } from '../src/engine.js';
const pack = { name: 'uji', whitelist: ['opsen'], compounds: ['own source'], replacements: [{ from: 'rather than output', to: 'rather than economic output', note: 'uji' }], banned: ['clear case'],
  bank: [{ name: 'uji bank', sentence: 'The study makes three contributions.', variants: ['This study contributes in three ways.'] }] };
console.log('valid:', validatePack(pack), 'invalid example:', validatePack({ name: '', replacements: [{ from: 'a', to: 'a' }] }));
const { model } = await readDocx(fs.readFileSync('/home/claude/docx_in/d2.docx'));
const before = check(model).length; applyPacks([pack]);
const f = check(model);
console.log('loaded', loaded.map(l => l.name), 'findings', before, '->', f.length);
for (const c of ['E01', 'A01', 'G11', 'B']) console.log(c, f.filter(x => x.code === c && (x.code !== 'B' || x.bank.startsWith('P')) && (c !== 'G11' || /own/.test(x.text)) && (c !== 'A01' || /clear/.test(x.text))).map(x => `${x.text} -> ${JSON.stringify(x.options)}`).slice(0, 3));
console.log('G01 opsen gone:', !f.some(x => x.text === 'opsen'));
