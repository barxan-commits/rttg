#!/usr/bin/env python3
"""Patch 03 for candidate e (after patches 01 and 02): two small speed changes with identical results.
 - faderInfo: the result depends on the comment and only on WHETHER the magic is in the fader ranges, never on the magic number itself. The cache key is now the comment alone (a second cache
   for the in-range magics): no string is built per call, and the same comment is not stored once per magic.
 - the page paints "preparing" before the long synchronous part of a load, so the progress text is not stuck on the last file while the page works.
Neither changes a number: tools/verify/e_equivalence_fader.mjs compares the old and the new function on every (comment, magic) pair of the real generation."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pe import Patch

P = Patch(sys.argv[1])
P.rep('''const FADER_CACHE = new Map();
function faderInfo(comment, magic) {
  const key = comment + '|' + magic;
  let r = FADER_CACHE.get(key); if (r) return r;
  r = { is: false, type: '', src: '', master: '', extra: false, pw: false };
  const c = stripSuffix(comment);
  const rm = FADER_REF.exec(c);
  const front = rm ? rm[1].trim() : c;
  const km = FADER_KNOWN.exec(front);
  const mg = +magic, inRange = (mg >= 77800 && mg <= 78399) || mg === 7790444 || (mg >= 7550000 && mg <= 7550099);
  if (km && (rm || inRange)) r = { is: true, type: km[1].toUpperCase(), src: front.slice(km[0].length).trim(), master: rm ? tkt(rm[4]) : '', extra: !!(rm && rm[2]), pw: /(?:^|\\s)PW$/i.test(front) };
  else if (rm && front) r = { is: true, type: 'COPY', src: front, master: tkt(rm[4]), extra: !!rm[2], pw: /(?:^|\\s)PW$/i.test(front) };   // an extra copy (ADDL / ADDP) has "+#<master ticket>"
  FADER_CACHE.set(key, r); return r;
}''', '''const FADER_CACHE = new Map(), FADER_CACHE_R = new Map();   // keyed by the comment alone: the answer depends on the comment and on whether the magic is in a fader range, not on the magic itself
function faderInfo(comment, magic) {
  const mg = +magic, inRange = (mg >= 77800 && mg <= 78399) || mg === 7790444 || (mg >= 7550000 && mg <= 7550099);
  const cache = inRange ? FADER_CACHE_R : FADER_CACHE;
  let r = cache.get(comment); if (r) return r;
  r = { is: false, type: '', src: '', master: '', extra: false, pw: false };
  const c = stripSuffix(comment);
  const rm = FADER_REF.exec(c);
  const front = rm ? rm[1].trim() : c;
  const km = FADER_KNOWN.exec(front);
  if (km && (rm || inRange)) r = { is: true, type: km[1].toUpperCase(), src: front.slice(km[0].length).trim(), master: rm ? tkt(rm[4]) : '', extra: !!(rm && rm[2]), pw: /(?:^|\\s)PW$/i.test(front) };
  else if (rm && front) r = { is: true, type: 'COPY', src: front, master: tkt(rm[4]), extra: !!rm[2], pw: /(?:^|\\s)PW$/i.test(front) };   // an extra copy (ADDL / ADDP) has "+#<master ticket>"
  cache.set(comment, r); return r;
}''', name='faderInfo cache key')

# paint "preparing" before the long synchronous part
P.rep('''  perfSync('sort', () => { DB.trades = Array.from(TRADE_MAP.values())''', '''  showProgress('All ' + files.length + ' files are read. Checking and preparing ' + TRADE_MAP.size.toLocaleString('en-US') + ' closed trades, then drawing the first view: the page may not react for a few seconds.');
  await new Promise((r) => { let done = false; const go = () => { if (!done) { done = true; r(); } }; try { requestAnimationFrame(() => setTimeout(go, 0)); } catch (e) { /* no animation frames here */ } setTimeout(go, 250); });
  perfSync('sort', () => { DB.trades = Array.from(TRADE_MAP.values())''', name='paint before the long part')
P.save()
