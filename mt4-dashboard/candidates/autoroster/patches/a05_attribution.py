#!/usr/bin/env python3
"""a05 - closed orders are matched with the source list that was VALID WHEN THEY WERE PLACED, never with today's list.
Defect found by the independent audit of v162-a: a duplicate full ticket (the same ticket number in two accounts) or a cut PREWIN prefix is resolved with the fader's declared source magics.
v161-f read them from the roster, v162-a overwrote them with the newest saved list, so a later edit of a source list (101 -> 102) silently moved the same closed orders to another master (net -20 -> +60).
Now the declared lists have a timeline (AR.srcTL, built from the saved versions): the research roster's list up to the first saved observation, then every saved version from the time it was first observed.
An order placed before a version was first observed never uses that version. With the roster switch off, or without a saved profile, the timeline does not exist and the lists are those of v161-f."""
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from pe import Patch
P = Patch(sys.argv[1])

P.rep("""function rosSrcMagics(account, magic) {   // the source magics the roster lists for this fader
  if (!ROS_SRC) { ROS_SRC = new Map(); if (typeof ROSTER !== 'undefined' && ROSTER) for (const f of ROSTER.faders) if (f.src) ROS_SRC.set(f.a + '|' + f.m, new Set(f.src.split(',').map((x) => x.trim()))); }
  return ROS_SRC.get(account + '|' + magic) || null;
}""", """function rosSrcMagics(account, magic, atMs) {   // the source magics declared for this fader: today's list, or - given a time - the list that was valid when an order was placed
  if (!ROS_SRC) { ROS_SRC = new Map(); if (typeof ROSTER !== 'undefined' && ROSTER) for (const f of ROSTER.faders) if (f.src) ROS_SRC.set(f.a + '|' + f.m, new Set(f.src.split(',').map((x) => x.trim()))); }
  if (Number.isFinite(atMs) && typeof AR !== 'undefined' && AUTOROSTER_ON && AR.srcTL) {   // a saved version is valid from its first observation; before the first one the research roster's list stands; before any evidence nothing is declared
    const tl = AR.srcTL.get(account + '|' + magic);
    if (tl) { let pick = null; for (const s of tl) { if (s.from <= atMs) pick = s; else break; } return pick ? pick.set : null; }
  }
  return ROS_SRC.get(account + '|' + magic) || null;
}""", name='rosSrcMagics: time-valid lists')
P.rep("""function pickSrc(v, fAccount, fMagic) {
  if (!v) return null; if (!Array.isArray(v)) return v;
  const sm = rosSrcMagics(fAccount, fMagic); let c = sm ? v.filter((x) => sm.has(x.magic)) : v;""",
"""function pickSrc(v, fAccount, fMagic, atMs) {
  if (!v) return null; if (!Array.isArray(v)) return v;
  const sm = rosSrcMagics(fAccount, fMagic, atMs); let c = sm ? v.filter((x) => sm.has(x.magic)) : v;""", name='pickSrc: the list valid at the order time')
P.rep("""  return pickSrc(ix.closed.get(f.master), x.account, x.magic) || (closedOnly ? null : pickSrc(ix.open.get(f.master), x.account, x.magic)) || truncSrc(x, f.master, closedOnly);""",
      """  return pickSrc(ix.closed.get(f.master), x.account, x.magic, x.openTime) || (closedOnly ? null : pickSrc(ix.open.get(f.master), x.account, x.magic, x.openTime)) || truncSrc(x, f.master, closedOnly);""", name='srcOf: pass the order time')
P.rep("""  const sm = rosSrcMagics(x.account, x.magic); let r = null;
  if (sm) {
    const cands = [];""", """  const sm = rosSrcMagics(x.account, x.magic, x.openTime); let r = null;
  if (sm) {
    const cands = [];""", name='truncSrc: the list valid at the order time')
# the "reconstructed" flag asks the same question per child, so it cannot depend on which child of a parent is read first
P.rep("""        if (!o) { const v = ix.closed.get(f.master); const recon = Array.isArray(v) || !!(sm && !sm.has(s.magic)) || ev !== ''; R.pre.set(k, o = { key: k, src: s, net: 0, n: 0, lots: 0, trades: [], link: recon ? 'reconstructed' : 'verified' }); }
        o.net += t.net; o.n++;""",
      """        { const v = ix.closed.get(f.master), smT = rosSrcMagics(e.a, e.m, t.openTime), recon = Array.isArray(v) || !!(smT && !smT.has(s.magic)) || ev !== '';
          if (!o) R.pre.set(k, o = { key: k, src: s, net: 0, n: 0, lots: 0, trades: [], link: 'verified' }); if (recon) o.link = 'reconstructed'; }
        o.net += t.net; o.n++;""", name='rosPairsRaw: reconstructed flag per child (pre-window)')
P.rep("""    let o = P.get(k);
    if (!o) { const v = ix.closed.get(f.master); const recon = Array.isArray(v) || !!(sm && !sm.has(s.magic)) || ev !== ''; P.set(k, o = { key: k, src: s, base: [], pw: [], ex: [], link: recon ? 'reconstructed' : 'verified' }); }
    else if (ev !== '') o.link = 'reconstructed';""",
      """    let o = P.get(k);
    { const v = ix.closed.get(f.master), smT = rosSrcMagics(e.a, e.m, t.openTime), recon = Array.isArray(v) || !!(smT && !smT.has(s.magic)) || ev !== '';
      if (!o) P.set(k, o = { key: k, src: s, base: [], pw: [], ex: [], link: 'verified' }); if (recon) o.link = 'reconstructed'; }""", name='rosPairsRaw: reconstructed flag per child')
P.save()
