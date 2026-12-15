#!/usr/bin/env python3
"""Patch 13 for candidate f: master relationships and the eligibility denominator.

  rosMasterSummary   the masters of ONE fader, read from the master ticket in each order's own comment (never guessed): source account + master magic, orders, whether the roster declares that
                     master, cross-account masters, configured masters never copied, undeclared masters, orders with no usable master. Shown on the Faders table (both views), the grouped Roster card
                     ('Masters (4): 2604171 x2886 ...'), and the workbook. One cache per fader selection, so nine route cards of one fader do not read its 1,581 orders nine times.
  coverage, 2nd line rosMissing now also counts the BROADER population: every master trade of the same source account + magic (any comment base) on the symbols the entry copied, opened since the
                     same start, closed or still open. The known-eligible population (same comment bases as the copies that succeeded) cannot see a master trade of a base that was never copied, so
                     copied / known eligible stays and 'copied of all source tickets' stands next to it on every surface (Faders table, card, Compare, workbook)."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pe import Patch

P = Patch(sys.argv[1])

# ---- broader population in rosMissing
P.rep("""const take = (s0) => { copiedSrc.add(srcKey(s0)); keys.add(masterKeyOf(s0)); const ot = rosOpenT(s0); if (ot < sinceR) sinceR = ot; };""",
      """const symSet = new Set(), amSet = new Set();   // symbols and source account|magic of the copied master trades: the scope of the broader population
  const take = (s0) => { copiedSrc.add(srcKey(s0)); keys.add(masterKeyOf(s0)); symSet.add(s0.symbol); amSet.add(s0.account + '|' + s0.magic); const ot = rosOpenT(s0); if (ot < sinceR) sinceR = ot; };""", name='rosMissing: symbols and masters of the copies')
P.rep("""masters: keys.size, filter: '', minAge: 0, defect: 0, pwOnly: R0.pwOnly.parents.size };""", """masters: keys.size, filter: '', minAge: 0, defect: 0, pwOnly: R0.pwOnly.parents.size, broad: 0, broadCopied: 0 };""", name='rosMissing: broad fields')
P.rep("""  out.copiedAll = out.copied; out.copied = out.copiedIn; out.defect = Math.max(0, out.copiedAll - out.copiedIn);""", """  { const MA = masterTradesByAM();   // the broader population: any comment base, the symbols this entry copied, from the same start, closed or still open
    for (const am of amSet) for (const m of MA.get(am) || []) {
      if (rosOpenT(m) < since || (rFrom !== undefined && (rosOpenT(m) < rFrom || rosOpenT(m) > rTo)) || (state.symbol && m.symbol !== state.symbol) || !symSet.has(m.symbol)) continue;
      out.broad++; if (copiedSrc.has(srcKey(m))) out.broadCopied++;
    } }
  out.copiedAll = out.copied; out.copied = out.copiedIn; out.defect = Math.max(0, out.copiedAll - out.copiedIn);""", name='rosMissing: broader population')
P.rep("""const rosOpenT = (x) => (Number.isFinite(x.openTime) ? x.openTime : x.closeTime);""", """let ROS_MA = null, ROS_MA_KEY = '';
function masterTradesByAM() {   // the same master trades as masterTradesByKey, grouped by source account|magic only (any comment base)
  const key = state.from + '|' + state.to + '|' + GEN_KEY(); if (ROS_MA && ROS_MA_KEY === key) return ROS_MA;
  const m = new Map(); for (const l of masterTradesByKey().values()) { const k = l[0].account + '|' + l[0].magic; let a = m.get(k); if (!a) m.set(k, a = []); for (const x of l) a.push(x); }
  ROS_MA = m; ROS_MA_KEY = key; return m;
}
const rosOpenT = (x) => (Number.isFinite(x.openTime) ? x.openTime : x.closeTime);""", name='masterTradesByAM')

# ---- masters of a fader
P.rep("""// ---------- open inventory by route, activity by route ----------""", """// ---------- the masters of a fader ----------
// Read from the master ticket in each order's own comment (never guessed). A master is declared when its magic is in the roster's source list of this fader; an observed fader has no roster entry (declared unknown).
const ROS_MS = new WeakMap();
function rosMasterSummary(e) {
  const T0 = curByAM(CUR).get(e.a + '|' + e.m) || []; const hit = ROS_MS.get(T0); if (hit && hit.key === GEN_KEY() + '|' + DB.open.length) return hit.v;
  const fe = rosFaderEntry(e.a, e.m), cfg = ROSTER && ROSTER.faders.some((x) => x.a === e.a && x.m === e.m);
  const declared = cfg && fe.src ? new Set(String(fe.src).split(',').map((x) => x.trim()).filter(Boolean)) : null;
  const routes = rosRoutes({ a: e.a, m: e.m, src: cfg ? fe.src : '' }, new Map([[e.a + '|' + e.m, T0]]));
  const list = routes.filter((o) => !o.unassigned).map((o) => ({ sa: o.sa, sm: String(o.sm), n: o.arr.length, net: o.arr.reduce((a, t) => a + t.net, 0), never: !o.arr.length && !o.openOnly, openOnly: !!o.openOnly, declared: declared ? declared.has(String(o.sm)) : null, cross: !!o.sa && o.sa !== e.a }))
    .sort((p, q) => q.n - p.n || (p.sm < q.sm ? -1 : p.sm > q.sm ? 1 : 0));
  const un = routes.find((o) => o.unassigned);
  const used = list.filter((x) => x.n || x.openOnly);
  const v = { list, used, count: used.length, multiple: used.length > 1, unassigned: un ? un.arr.length : 0, never: list.filter((x) => x.never), undeclared: declared ? used.filter((x) => x.declared === false) : [], cross: used.filter((x) => x.cross), cfg, declaredN: declared ? declared.size : null };
  v.text = used.length ? used.slice(0, 4).map((x) => x.sm + (x.cross ? ' (acct ' + x.sa + ')' : '') + ' ×' + x.n).join(' · ') + (used.length > 4 ? ' · +' + (used.length - 4) + ' more' : '') : '(no master linked)';
  { const tot = used.reduce((a, x) => a + x.net, 0), pos = used.filter((x) => x.net > 0); v.net = tot;
    v.netText = used.slice().sort((p, q) => q.net - p.net).slice(0, 4).map((x) => x.sm + ' ' + money(x.net)).join(' · ') + (used.length > 4 ? ' · +' + (used.length - 4) + ' more' : '');
    v.onlyOne = used.length > 1 && tot > 0 && pos.length === 1 ? pos[0] : null; }
  v.flags = [v.onlyOne ? 'the profit comes from ONE master only: ' + v.onlyOne.sm + ' (' + money(v.onlyOne.net) + ' of ' + money(v.net) + ' on all orders; the other ' + (used.length - 1) + ' master(s) together ' + money(v.net - v.onlyOne.net) + ')' : '', v.unassigned ? v.unassigned + ' order(s) with no usable master ticket' : '', v.never.length ? v.never.length + ' configured master(s) never copied: ' + v.never.map((x) => x.sm).join(', ') : '', v.undeclared.length ? v.undeclared.length + ' copied master(s) not declared in the roster: ' + v.undeclared.map((x) => x.sm).join(', ') : '', v.cross.length ? v.cross.length + ' master(s) on another account' : '', !cfg ? 'no roster entry: declared masters unknown' : ''].filter(Boolean);
  ROS_MS.set(T0, { key: GEN_KEY() + '|' + DB.open.length, v }); return v;
}
// ---------- open inventory by route, activity by route ----------""", name='rosMasterSummary')

# ---- Faders table: broader population + masters
P.rep("""        copen: X.OP.shown ? X.OP.n : NaN,""", """        cbroad: MS ? MS.broad : NaN, cbcov: MS && MS.broad ? MS.broadCopied / MS.broad : NaN, cmasn: rosMasterSummary(er).count, cmas: rosIsRoute(er) ? 'this route of ' + rosMasterSummary(er).count + ' master(s)' : rosMasterSummary(er).text + (rosMasterSummary(er).flags.length ? ' · ⚠ ' + rosMasterSummary(er).flags.join('; ') : ''),
        copen: X.OP.shown ? X.OP.n : NaN,""", name='Faders rows: broader population and masters')
P.rep("""          copen: OP0.shown ? OP0.n : nan,""", """          cbroad: nan, cbcov: nan, cmasn: rosMasterSummary(er).count, cmas: 'this route of ' + rosMasterSummary(er).count + ' master(s)',
          copen: OP0.shown ? OP0.n : nan,""", name='open-only rows: masters')
P.rep("""    { key: 'ccovn', label: 'Copied', num: true, title: 'Coverage numerator: eligible master trades that were copied' }, { key: 'ccovd', label: 'Eligible', num: true, title: 'Coverage denominator: eligible master trades' },""",
      """    { key: 'ccovn', label: 'Copied', num: true, title: 'Coverage numerator: eligible master trades that were copied' }, { key: 'ccovd', label: 'Eligible', num: true, title: 'Coverage denominator: eligible master trades' },
    { key: 'cbroad', label: 'All source tickets (same symbols)', num: true, title: 'Every master trade of the same source account + magic, ANY comment base, on the symbols this row copied, opened since the same start, closed or still open. The known-eligible population above only holds the comment bases of copies that succeeded, so a base that was never copied cannot show up there.' },
    { key: 'cbcov', label: 'Copied % of all source tickets', num: true, f: pct, title: 'Copied master trades ÷ all source tickets of the same source magic on the same symbols (the broader population). Next to Coverage % (copied ÷ known eligible).' },
    { key: 'cmasn', label: 'Masters of this fader', num: true, title: 'Distinct masters (source account + master magic) with orders or open positions on this fader. Read from the master ticket in each order\\'s own comment.' },
    { key: 'cmas', label: 'Master list', title: 'The masters of the fader with their order counts, and what does not fit: orders with no usable master, configured masters never copied, copied masters the roster does not declare, masters on another account, no roster entry.' },""", name='Faders columns: broader population and masters')

# ---- Roster card: copied % of all source tickets, masters line
P.rep("""      { const MS = rosMissing(e, arr); tl('Copied %',""", """      { const MS = rosMissing(e, arr); tl('Copied % · all source tickets', MS.broad ? pct(MS.broadCopied / MS.broad) : '–', '', MS.broad ? MS.broadCopied + ' of ' + MS.broad + ' source tickets were copied. Population: EVERY master trade of the same source account + magic (any comment base) on the symbols this entry copied, opened since the same start, closed or still open. Next to Copied % (known eligible: only the comment bases of copies that succeeded).' : 'No master trades linked to this entry in this selection', true);
      tl('Copied %',""", name='card: copied % of all source tickets')
P.rep("""    card.appendChild(pr);
  }""", """    card.appendChild(pr);
  }
  if (mode === 'faders' && e.r === 'FADER') {   // the masters of this fader, from the master ticket in each order's own comment
    const MSm = rosMasterSummary(e), ml = el('div', { class: 'ros-pairs', title: 'Masters are read from the master ticket in each order\\'s own comment, never guessed. Net of all orders by master: ' + MSm.netText + (MSm.flags.length ? '\\n' + MSm.flags.join('\\n') : '') });
    ml.appendChild(el('span', { class: 'muted' }, rosIsRoute(e) ? 'This route ' : 'Masters '));
    ml.appendChild(el('strong', null, rosIsRoute(e) ? rosRouteName(e) + ' · fader has ' + MSm.count + ' master' + (MSm.count === 1 ? '' : 's') : MSm.count + ' · ' + MSm.text));
    if (MSm.flags.length) ml.appendChild(el('span', { class: 'badge stale', title: MSm.flags.join('\\n') }, '⚠ ' + MSm.flags[0] + (MSm.flags.length > 1 ? ' (+' + (MSm.flags.length - 1) + ')' : '')));
    card.appendChild(ml);
  }""", name='card: masters line')

# ---- Compare rows
P.rep("""  { const O = rosOpenOf(e), LV = rosLiveOf(e), isR = rosIsRoute(e), sfx = isR ? ' (this route)' : '';""", """  if (e.r === 'FADER') { let MSx = null; try { MSx = rosMissing(e, arr); } catch (x) { MSx = null; }
    if (MSx) { add('Eligible: all source tickets (same symbols)', MSx.broad ? String(MSx.broad) : '–', MSx.broad || NaN, undefined, '', 'Every master trade of the same source account + magic (any comment base) on the symbols this entry copied, opened since the same start, closed or still open.');
      add('Copied % of all source tickets', MSx.broad ? pct(MSx.broadCopied / MSx.broad) : '–', MSx.broad ? MSx.broadCopied / MSx.broad : NaN, 'high', '', 'Copied master trades ÷ all source tickets of the same source magic on the same symbols. Next to the coverage % against the known-eligible population.'); }
    const MM = rosMasterSummary(e); add('Masters of this fader', String(MM.count), MM.count, undefined, MM.multiple ? 'warn' : '', MM.text + ' · net by master: ' + MM.netText + (MM.flags.length ? ' · ' + MM.flags.join('; ') : '')); }
  { const O = rosOpenOf(e), LV = rosLiveOf(e), isR = rosIsRoute(e), sfx = isR ? ' (this route)' : '';""", name='Compare: broader population and masters')

# ---- Roster workbook: trailing columns
P.rep(", 'Open snapshot trading hours behind', 'Open snapshot state'])", ", 'Open snapshot trading hours behind', 'Open snapshot state', 'Eligible: all source tickets (same symbols)', 'Copied of all source tickets', 'Copied % of all source tickets', 'Masters of this fader', 'Master list', 'Master relationship flags'])", name='workbook: trailing headers 2')
P.rep("""O.snap.state])(rosOpenOf(e), rosLive(e.a, e.m))]; });""", """O.snap.state])(rosOpenOf(e), rosLive(e.a, e.m)), ...((MX, MM) => [MX ? MX.broad : null, MX ? MX.broadCopied : null, MX && MX.broad ? fin(MX.broadCopied / MX.broad * 100) : null, MM ? MM.count : null, MM ? MM.text : '', MM ? MM.flags.join('; ') : ''])(e.r === 'FADER' && r.n ? (() => { try { return rosMissing(e, r.arr); } catch (x) { return null; } })() : null, e.r === 'FADER' ? rosMasterSummary(e) : null)]; });""", name='workbook: trailing values 2')
P.save()
