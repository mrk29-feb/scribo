import fs from 'node:fs';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { setDOM } from '../src/docx.js';
import { initSpell } from '../src/spell.js';
setDOM(DOMParser, XMLSerializer);
const base = new URL('../node_modules/dictionary-en/', import.meta.url);
initSpell(fs.readFileSync(new URL('index.aff', base)), fs.readFileSync(new URL('index.dic', base)));
