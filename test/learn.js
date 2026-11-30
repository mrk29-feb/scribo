import './setup.js';
import fs from 'node:fs';
import { readRevisions, readDocx } from '../src/docx.js';
import { learnFromPairs, harvest, pairParagraphs } from '../src/learn.js';
const r = await readRevisions(fs.readFileSync('test/out/d2_tracked.docx'));
console.log('paragraphs with tracked changes:', r.tracked);
const L = learnFromPairs(r.paras);
console.log('rewrites skipped:', L.rewrites); L.candidates.slice(0, 15).forEach(c => console.log(`  ${c.kind.padEnd(9)} ${c.count}x  "${c.from}" -> "${c.to}"`));
// two-version mode: original vs clean output
const a = (await readDocx(fs.readFileSync('/home/claude/docx_in/d1.docx'))).model.paras.filter(p => p.kind === 'body').map(p => p.text);
const b = (await readDocx(fs.readFileSync('test/out/d1_clean.docx'))).model.paras.filter(p => p.kind === 'body').map(p => p.text);
const L2 = learnFromPairs(pairParagraphs(a, b)); console.log('two-version:', L2.candidates.length, L2.candidates.slice(0, 6).map(c => `${c.kind}:${c.from}->${c.to}`).join(' | '));
const H = harvest([a.join('\n')]); console.log('harvest words:', H.words.slice(0, 10), 'compounds:', H.compounds.slice(0, 8));
