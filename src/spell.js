// Spelling support: US English dictionary + domain whitelist + user dictionary,
// with prefix/suffix morphology so derived academic words are not flagged.
import nspell from 'nspell';
import { WHITELIST, UK_TO_US } from './rules.js';

let spell = null;
const white = new Set(WHITELIST);
const user = new Set();

export function initSpell(aff, dic) { spell = nspell(aff, dic); }
export function addUserWords(words) { for (const w of words) user.add(String(w).toLowerCase()); cache.clear(); }
export function userWords() { return [...user]; }
export function addWhite(words) { for (const w of words) white.add(String(w).trim().toLowerCase()); cache.clear(); }

const PREFIX = /^(de|dis|pre|post|non|sub|inter|intra|multi|over|under|socio|eco|macro|micro|cross|semi|re|un|counter|anti|co|self|mis|out|bi|tri|quasi|pseudo|hyper|super|trans)-?(?=[a-z]{3,})/;
const SUFFIX = [[/ies$/, 'y'], [/ied$/, 'y'], [/ness$/, ''], [/ability$/, 'able'], [/ibility$/, 'ible'], [/ality$/, 'al'], [/ity$/, ''], [/ity$/, 'e'],
  [/ally$/, 'al'], [/ly$/, ''], [/able$/, ''], [/able$/, 'e'], [/s$/, ''], [/es$/, ''], [/ed$/, ''], [/ed$/, 'e'], [/ing$/, ''], [/ing$/, 'e']];
export const PREFIX_RE = PREFIX;

const cache = new Map();
export function knownWord(w, depth = 0) {
  const k = w + '|' + depth; if (cache.has(k)) return cache.get(k);
  let ok = spell.correct(w) || white.has(w) || user.has(w);
  if (!ok && depth <= 2) {
    const pm = w.match(PREFIX); if (pm && knownWord(w.slice(pm[0].length), depth + 1)) ok = true;
    if (!ok) for (const [re, rep] of SUFFIX) if (re.test(w)) { const st = w.replace(re, rep); if (st.length >= 3 && st !== w && knownWord(st, depth + 1)) { ok = true; break; } }
  }
  cache.set(k, ok); return ok;
}
export const isWhite = w => white.has(w.toLowerCase()) || user.has(w.toLowerCase());
export const suggest = w => spell.suggest(w).slice(0, 3);

// British form -> American form, or null.
export function ukVariant(w) {
  const lw = w.toLowerCase();
  if (lw.length < 5 || spell.correct(lw) || spell.correct(w) || white.has(lw) || user.has(lw)) return null;
  for (const [re, rep] of UK_TO_US) {
    if (re.test(lw)) { const us = lw.replace(re, rep); if (us !== lw && knownWord(us)) return w[0] === w[0].toUpperCase() ? us[0].toUpperCase() + us.slice(1) : us; }
  }
  return null;
}
