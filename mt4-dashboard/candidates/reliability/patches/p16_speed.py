#!/usr/bin/env python3
"""Patch 16 for candidate f: interaction speed, same numbers.

Measured on the real generation 2026-12-13T17:02:03Z (704,706 closed trades, candidate e): opening the Faders tab 4.1 s, a sort or a page change on it 3.3-4.0 s, one-row-per-route switch 4.4-4.8 s,
the Roster 8.9 s, a Roster sort or Show filter 4.0 s, one global filter 3.9-6.5 s. A column sort recalculated every row of the table. Where the time went (CPU profile): rosPairs (every child resolved
against its master) twice per row and up to five times per Roster card; GEN_KEY() (a string built on every call, millions of calls); faderInfo; linkEvOf (a string key per call); openFiltered() run for
every fader.

  GEN_KEY          the key string is rebuilt only when the generation ids change
  faderOf          the answer is kept on the trade object (checked against the comment it was made for)
  linkEvOf         account -> ticket map, no key string per call
  rosPairs         kept per (orders array, fader, observed, ledger flag, generation, open file, dates): the same children are resolved once, not once per use
  rosRoutes        kept per (orders array of the fader, source list, generation, open file)
  rosMissing       open children of ONE fader come from the open index, not from a pass over every open position
  openFiltered     kept for the selection (CUR) it was made for
  Faders table     the computed rows are kept for the selection, the grouping and the data: sorting, paging and the Roster-entry filter do not recalculate them
  Roster           the row of one card (its numbers, not its drawing) is kept for the selection, the mode and the thresholds: search, Show, sort, terminal and a repeat of the same view are cheap
Nothing in a figure changes: tools/verify/consistency_check.py (63,510 comparisons) and digest_compare.mjs are the proof, run on this build."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pe import Patch

P = Patch(sys.argv[1])

P.rep("const GEN_KEY = () => DB.gen.id + ':' + DB.gen.digest + ':' + DB.gen.openDigest;",
      "let GK_ID, GK_D, GK_O, GK_S = '';   // the key string is rebuilt only when one of the three ids changes (it was built on every call: millions of calls per render)\nconst GEN_KEY = () => { const g = DB.gen; if (g.id !== GK_ID || g.digest !== GK_D || g.openDigest !== GK_O || !GK_S) { GK_ID = g.id; GK_D = g.digest; GK_O = g.openDigest; GK_S = g.id + ':' + g.digest + ':' + g.openDigest; } return GK_S; };", name='GEN_KEY memo')
P.rep("const faderOf = (x) => faderInfo(x.comment || '', x.magic);",
      "const faderOf = (x) => (x._f !== undefined && x._fc === x.comment ? x._f : (x._fc = x.comment, x._f = faderInfo(x.comment || '', x.magic)));   // kept on the order itself, valid for the comment it was made for", name='faderOf kept on the order')
P.rep("const LINK_EV = new Map();   // account|ticket of the child -> 'prefix' | 'close-time'", "const LINK_EV = new Map();   // account -> (ticket of the child -> 'prefix' | 'close-time')", name='LINK_EV shape')
P.rep("const linkEvOf = (x) => LINK_EV.get(x.account + '|' + x.ticket) || '';", "const linkEvOf = (x) => { const m = LINK_EV.get(x.account); return m ? m.get(x.ticket) || '' : ''; };\nconst linkEvSet = (x, ev) => { let m = LINK_EV.get(x.account); if (!m) LINK_EV.set(x.account, m = new Map()); m.set(x.ticket, ev); };", name='linkEvOf without a key string')
P.rep("LINK_EV.set(x.account + '|' + x.ticket, 'prefix');", "linkEvSet(x, 'prefix');", name='LINK_EV set prefix')
P.rep("LINK_EV.set(x.account + '|' + x.ticket, 'close-time');", "linkEvSet(x, 'close-time');", name='LINK_EV set close-time')

# rosPairs kept
P.rep("function rosPairs(e, arr, led) {", """let ROS_PM = new WeakMap(), ROS_PM_KEY = '';
function rosPairs(e, arr, led) {   // every child resolved once per (orders array, fader, generation, open file, dates): the result is only read by its callers
  const key = GEN_KEY() + '|' + DB.open.length + '|' + state.from + '|' + state.to; if (key !== ROS_PM_KEY) { ROS_PM = new WeakMap(); ROS_PM_KEY = key; }
  let m = ROS_PM.get(arr); if (!m) ROS_PM.set(arr, m = new Map());
  const k = e.a + '|' + e.m + '|' + (e._observed ? 1 : 0) + '|' + (led ? 1 : 0); let R = m.get(k); if (!R) m.set(k, R = rosPairsRaw(e, arr, led)); return R;
}
function rosPairsRaw(e, arr, led) {""", name='rosPairs kept')
P.rep("function rosRoutes(e, byAM) {", """let ROS_RT = new WeakMap(), ROS_RT_KEY = '';
function rosRoutes(e, byAM) {   // kept per (orders array of the fader, source list, generation, open file)
  const all = byAM.get(e.a + '|' + e.m); if (!all) return rosRoutesRaw(e, byAM);
  const key = GEN_KEY() + '|' + DB.open.length; if (key !== ROS_RT_KEY) { ROS_RT = new WeakMap(); ROS_RT_KEY = key; }
  let m = ROS_RT.get(all); if (!m) ROS_RT.set(all, m = new Map()); const sk = String(e.src || ''); let r = m.get(sk); if (!r) m.set(sk, r = rosRoutesRaw(e, byAM)); return r;
}
function rosRoutesRaw(e, byAM) {""", name='rosRoutes kept')
P.rep("function openFiltered() { return DB.open.filter(openPass); }", "let OF_CACHE = null;\nfunction openFiltered() { const k = GEN_KEY(); if (OF_CACHE && OF_CACHE.cur === CUR && OF_CACHE.n === DB.open.length && OF_CACHE.k === k) return OF_CACHE.list; const list = DB.open.filter(openPass); OF_CACHE = { cur: CUR, n: DB.open.length, k, list }; return list; }", name='openFiltered kept for the selection')
P.rep("for (const o of openFiltered()) { if (o.account !== e.a || o.magic !== e.m) continue; const f = faderOf(o); if (!f.is || f.extra || !f.master) continue; const m = srcOf(o);",
      "for (const o of ((rosOpenIndex().get(e.a + '|' + e.m) || { all: [] }).all)) { if (!openPass(o)) continue; const f = faderOf(o); if (!f.is || f.extra || !f.master) continue; const m = srcOf(o);", name='rosMissing: open children of one fader from the index')

# Faders table rows kept
P.rep("""  let rows = []; const cfgSet = new Set(ROSTER ? ROSTER.faders.map((e) => e.a + '|' + e.m) : []);
  for (const [fk, arr0] of byAM) {""", """  let rows = []; const cfgSet = new Set(ROSTER ? ROSTER.faders.map((e) => e.a + '|' + e.m) : []);
  const fdKey = GEN_KEY() + '|' + DB.open.length + '|' + (split ? 1 : 0) + '|' + (PENDING ? PENDING.rev : 0), useCache = !opt.compact && FD_CACHE && FD_CACHE.cur === T && FD_CACHE.key === fdKey;   // same selection, grouping and data: the rows are the same
  if (useCache) rows = FD_CACHE.rows;
  for (const [fk, arr0] of (useCache ? [] : byAM)) {""", name='Faders rows kept: lookup')
P.rep("""  const popAll = rows;   // every row of the selection, before the optional Roster-entry filter""", """  if (!useCache && !opt.compact) FD_CACHE = { cur: T, key: fdKey, rows };
  const popAll = rows;   // every row of the selection, before the optional Roster-entry filter""", name='Faders rows kept: store')
P.rep("let FD_ROWS = [];", "let FD_ROWS = [], FD_CACHE = null;", name='FD_CACHE')

# Roster rows kept
P.rep("""    .map((e) => { const arr = e._arr ? e._arr : (byAM.get(e.a + '|' + e.m) || (ROS.mode === 'history' ? byM.get(e.m) : null) || []);""", """    .map((e) => rosRowOnce(e, () => { const arr = e._arr ? e._arr : (byAM.get(e.a + '|' + e.m) || (ROS.mode === 'history' ? byM.get(e.m) : null) || []);""", name='Roster rows kept: lookup')
P.rep("""covM: needCov && sx && e.r === 'FADER' ? rosMissing(e, arr) : null }; });""", """covM: needCov && sx && e.r === 'FADER' ? rosMissing(e, arr) : null }; }));""", name='Roster rows kept: close')
P.rep("function renderRoster(host, T, opts) {", """// the numbers of one Roster card (not its drawing) are kept for the same selection, mode and thresholds, so a search, a Show filter, a sort or a repeat of the same view does not recompute them
let ROSC = { sig: '', byAM: null, map: new Map() };
function rosRowOnce(e, make) {
  const sig = [GEN_KEY(), DB.open.length, ROS.mode, ROS.fpm ? 1 : 0, rosLossX(), rosProfX(), (ROS.flt.cov || {}).on ? 1 : 0, (ROS.flt.diff || {}).on ? 1 : 0, state.from, state.to].join('|');
  if (ROSC.sig !== sig || ROSC.byAM !== ROS_CTX.byAM) ROSC = { sig, byAM: ROS_CTX.byAM, map: new Map() };
  const k = rosKey(e) + '|' + (e._observed ? 1 : 0); let r = ROSC.map.get(k); if (!r) ROSC.map.set(k, r = make()); return r;
}
function renderRoster(host, T, opts) {""", name='Roster rows kept: helper')
P.save()
