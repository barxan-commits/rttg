#!/usr/bin/env python3
"""Patch 20 for candidate f: three small honesty changes that touch every surface.

1. UNAVAILABLE for 0/0 coverage. A coverage of 0 copied out of 0 eligible master trades is not 0% and not a blank dash: the percentage is "unavailable". Faders table (cell and CSV), Roster tiles,
   Details, the route section, Compare and the Roster workbook say so in words; the counts stay (0 and 0).
2. Separate labels. NEW says only how recent the first trade is (within 14 days of the newest data). NOT VERIFIED says why a row cannot be taken as a verified result: no roster entry (settings unknown),
   orders with no usable master, source coverage incomplete, or no closed order in this selection. Two labels, two columns (Faders table and CSV, Roster workbook), two badges on the Roster card, never merged;
   the status line of the card ("Unverified: no heartbeat observed" = Experts-log evidence) is a third, different thing and keeps its own wording.
   The roster file's own fixed "new test" note is shown as a muted chip of its own and is not recalculated.
3. The tie convention is explicit wherever drawdown is ranked: orders are taken in close-time order, orders closed in the same second by ticket."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pe import Patch

P = Patch(sys.argv[1])

# ---------------------------------------------------------------- 1. unavailable
P.rep(r"""{ key: 'ccov', label: 'Coverage %', num: true, f: pct, cls:""", r"""{ key: 'ccov', label: 'Coverage %', num: true, f: pct, na: 'unavailable', cls:""", name='faders ccov na')
P.rep(r"""title: 'Distinct master trades copied ÷ eligible master trades (same source account""", r"""title: 'unavailable = no eligible master trade (0 of 0): a percentage of nothing is not 0%. Distinct master trades copied ÷ eligible master trades (same source account""", name='faders ccov title')
P.rep(r"""{ key: 'cbcov', label: 'Copied % of all source tickets', num: true, f: pct, title: '""", r"""{ key: 'cbcov', label: 'Copied % of all source tickets', num: true, f: pct, na: 'unavailable', title: 'unavailable = no source ticket on those symbols (0 of 0). """, name='faders cbcov')
P.rep(r"""tl('Copied % · all source tickets', MS.broad ? pct(MS.broadCopied / MS.broad) : '–',""", r"""tl('Copied % · all source tickets', MS.broad ? pct(MS.broadCopied / MS.broad) : 'unavailable',""", name='tile broad')
P.rep(r"""tl('Copied %', MS.cands ? pct(MS.copied / MS.cands) : '–',""", r"""tl('Copied %', MS.cands ? pct(MS.copied / MS.cands) : 'unavailable',""", name='tile copied')
P.rep(r"""add('Copied % of all source tickets', MSx.broad ? pct(MSx.broadCopied / MSx.broad) : '–',""", r"""add('Copied % of all source tickets', MSx.broad ? pct(MSx.broadCopied / MSx.broad) : 'unavailable',""", name='details broad')
P.rep(r"""' · eligible since ' + (Number.isFinite(MS.since) ? fmtTime(MS.since) : '–') + ')' : '–'] },""", r"""' · eligible since ' + (Number.isFinite(MS.since) ? fmtTime(MS.since) : '–') + ')' : MS ? 'unavailable (0 of 0 eligible master trades)' : '–'] },""", name='route section coverage')
P.rep(r"""+ (m.cands ? ' (' + pct(m.copied / m.cands) + ' copied)' : '') : '–')),""", r"""+ (m.cands ? ' (' + pct(m.copied / m.cands) + ' copied)' : ' (coverage unavailable: 0 eligible)') : '–')),""", name='compare common coverage')
P.rep(r"""(m.cands ? ' (' + pct(m.copied / m.cands) + ')' : '') : '–')),""", r"""(m.cands ? ' (' + pct(m.copied / m.cands) + ')' : ' (coverage unavailable: 0 eligible)') : '–')),""", name='compare whole coverage')
P.rep(r"""  if (e.r !== 'FADER' || !r.n) return ROS_BLOCK_HEADS.map(() => null);""", r"""  if (e.r !== 'FADER' || !r.n) { const z = ROS_BLOCK_HEADS.map(() => null); if (e.r === 'FADER') z[ROS_BLOCK_HEADS.indexOf('Coverage %')] = 'unavailable'; return z; }   // a route with no closed order has no eligible population to measure""", name='workbook block empty route')
P.rep(r"""MS && MS.cands ? MS.copied / MS.cands * 100 : null,""", r"""MS && MS.cands ? MS.copied / MS.cands * 100 : MS ? 'unavailable' : null,""", name='workbook coverage %')
P.rep(r"""MX && MX.broad ? fin(MX.broadCopied / MX.broad * 100) : null,""", r"""MX && MX.broad ? fin(MX.broadCopied / MX.broad * 100) : e.r === 'FADER' ? 'unavailable' : null,""", name='workbook broad %')

# ---------------------------------------------------------------- 2. separate labels
P.rep(r"""function rosFirstOf(e, arr) {""", r"""// Two separate labels, never one merged flag. NEW only says how recent the first trade is (within 14 days of the newest data). NOT VERIFIED says why the row cannot be taken as a verified result.
const ROS_NEW_DAYS = 14;
function rosLabels(e, first, observed, noOrders) {
  const ref = rosLiveIndex().ref, ageD = Number.isFinite(first) && Number.isFinite(ref) ? (ref - first) / 86400000 : NaN, un = [];
  if (observed === undefined ? e._observed : observed) un.push('no roster entry (settings unknown)');
  if (e._unassigned) un.push('orders with no usable master');
  if (noOrders) { const O = e.r === 'FADER' ? rosOpenOf(e) : null; un.push(O && O.shown && O.n ? 'no closed order in this selection (open positions only)' : 'no closed order in this selection'); }
  if (covFlagsForEntry(e).length) un.push('source coverage incomplete');
  return { isNew: Number.isFinite(ageD) && ageD <= ROS_NEW_DAYS, ageD, un };
}
function rosFirstOf(e, arr) {""", name='rosLabels')
P.rep(r"""    ...(split ? [{ key: 'sa', label: 'Source account', title: 'The account of the master trades this route copies.""", r"""    { key: 'lnew', label: 'New route', title: 'NEW = the first trade of this row (the route, or the whole fader when one row per fader is shown) is within 14 days of the newest data, in everything loaded (any period). It only says how little history there is; it is separate from "Result not verified because".' },
    { key: 'lunv', label: 'Result not verified because', title: 'Why this row cannot be taken as a verified result (separate from the status line of the Roster card, which is about heartbeats in the Experts logs): no roster entry (settings unknown), orders with no usable master (unassigned), source coverage incomplete (account gap or pending references), or no closed order in this selection. Empty = none of these applies; it is not a certificate of quality.' },
    ...(split ? [{ key: 'sa', label: 'Source account', title: 'The account of the master trades this route copies.""", name='faders columns labels')
# Faders rows: the open-only row and the normal row
P.rep(r"""        rows.push({ key: rosKey(er), e: er, arr, terminal: FD_TERM_KEY(a), account: a, magic: m, pop: cfgSet.has(a + '|' + m) ? 'configured' : 'observed', sa: o.unassigned ? 'unassigned' : o.sa, sm: o.unassigned ? '—' : o.sm, labels: '(open positions only: no closed order)', n: 0,""", r"""        const L0 = rosLabels(er, NaN, !cfgSet.has(a + '|' + m), true);
        rows.push({ key: rosKey(er), e: er, arr, terminal: FD_TERM_KEY(a), account: a, magic: m, pop: cfgSet.has(a + '|' + m) ? 'configured' : 'observed', lnew: '', lunv: L0.un.join('; '), sa: o.unassigned ? 'unassigned' : o.sa, sm: o.unassigned ? '—' : o.sm, labels: '(open positions only: no closed order)', n: 0,""", name='open-only row labels')
P.rep(r"""      rows.push({ key: rosKey(er), e: er, arr, terminal: FD_TERM_KEY(a), account: a, magic: m, pop: cfgSet.has(a + '|' + m) ? 'configured' : 'observed', sa: an, sm: o.all ? '' : o.unassigned ? '—' : o.sm, labels: lbl, n: arr.length,""", r"""      const LB = rosLabels(er, rosIsRoute(er) ? rosFirstOf(er, arr) : rosterFirst().get(a + '|' + m), !cfgSet.has(a + '|' + m));
      rows.push({ key: rosKey(er), e: er, arr, terminal: FD_TERM_KEY(a), account: a, magic: m, pop: cfgSet.has(a + '|' + m) ? 'configured' : 'observed', lnew: LB.isNew ? 'NEW' : '', lunv: LB.un.join('; '), sa: an, sm: o.all ? '' : o.unassigned ? '—' : o.sm, labels: lbl, n: arr.length,""", name='row labels')
# Roster card: NOT VERIFIED badge and the roster note as chips of their own
P.rep(r"""  const isSel = ROS.cmp.includes(rosKey(e)); if (isSel) card.classList.add('ros-sel'); tr2.appendChild(toggleBtn('Compare',""", r"""  { const L = rosLabels(e, first, undefined, !arr.length); if (L.un.length) tr2.appendChild(el('span', { class: 'badge ros-lv-unv', title: 'NOT VERIFIED: ' + L.un.join('; ') + '. A separate label from NEW (NEW only says how recent the first trade is) and from the status line below (heartbeats in the Experts logs).' }, 'NOT VERIFIED'));
    if (e.nw) tr2.appendChild(el('span', { class: 'badge', title: 'The roster file carries this fixed note for the entry. It is not recalculated and says nothing about age or quality.' }, 'roster note: ' + String(e.nw).slice(0, 24))); }
  const isSel = ROS.cmp.includes(rosKey(e)); if (isSel) card.classList.add('ros-sel'); tr2.appendChild(toggleBtn('Compare',""", name='card badges')
# Roster workbook: two columns at the end
P.rep(r"""'Master relationship flags', 'Pending historical references (fader)']);""", r"""'Master relationship flags', 'Pending historical references (fader)', 'New route (first trade within 14 days of the newest data)', 'Result not verified because']);""", name='workbook heads labels')
P.rep(r"""e.r === 'FADER' ? rosMasterSummary(e) : null)]; });""", r"""e.r === 'FADER' ? rosMasterSummary(e) : null), ...((L) => [e.r === 'FADER' ? (L.isNew ? 'NEW' : '') : '', e.r === 'FADER' ? L.un.join('; ') : ''])(rosLabels(e, r.first, undefined, !r.n))]; });""", name='workbook cells labels')

# ---------------------------------------------------------------- 3. tie convention
P.rep(r"""['effFc', 'Net ÷ closed DD — matched first copies: highest first (comparable route view)']""", r"""['effFc', 'Net ÷ closed DD — matched first copies: highest first (comparable route view; DD walks close time, then ticket)']""", name='sort effFc')
P.rep(r"""['effAll', 'Net ÷ closed DD — all orders of the route: highest first']""", r"""['effAll', 'Net ÷ closed DD — all orders of the route: highest first (DD walks close time, then ticket)']""", name='sort effAll')
P.rep(r"""['ddFcLow', 'Closed DD — matched first copies: lowest first']""", r"""['ddFcLow', 'Closed DD — matched first copies: lowest first (close time, then ticket)']""", name='sort ddFcLow')
P.rep(r"""['ddAllLow', 'Closed DD — all orders: lowest first']""", r"""['ddAllLow', 'Closed DD — all orders: lowest first (close time, then ticket)']""", name='sort ddAllLow')
P.rep(r"""'Ranked by: ' + rosSortLabel() + (act.length ? ' · filters by result: ' + act.join('; ') : ' · no result filters')""", r"""'Ranked by: ' + rosSortLabel() + (act.length ? ' · filters by result: ' + act.join('; ') : ' · no result filters') + ' · tie convention: orders are taken by close time, orders closed in the same second by ticket, so a drawdown ranking repeats exactly'""", name='roster ranked-by caption')
P.rep(r"""Orders with no usable master ticket are in a visible "unassigned" row per fader, so the rows add up to the fader.'));""", r"""Orders with no usable master ticket are in a visible "unassigned" row per fader, so the rows add up to the fader. Closed drawdown columns walk the orders by close time, orders closed in the same second by ticket (so a ranking repeats exactly). Coverage that has nothing to measure (0 of 0) says "unavailable", not 0%.'));""", name='faders caption')

P.save()
