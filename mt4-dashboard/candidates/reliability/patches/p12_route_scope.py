#!/usr/bin/env python3
"""Patch 12 for candidate f: open inventory and activity dates belong to the ROUTE they are shown on.

Before: every route card showed the floating P/L and the open positions of the whole fader magic (DB.open filtered by receiver account + magic), and 'Last trade' / the alive verdict of the whole magic.
With nine routes on one fader the same six positions (-25.78) were shown nine times; summed over the 999 route rows the page carried 14,559 positions / -5,476.91 where the data holds 4,158 / -2,847.08;
a route that last closed on 29 Oct inherited the fader's 11 Dec.

  rosOpenIndex / rosOpenOf   an open position belongs to the route named by the master ticket in ITS OWN comment (source account + source magic), exactly like a closed child (rosRoutes). A position with no usable
                             master is 'unresolved': it belongs to the whole fader and to its unassigned route, never to a sibling. Routes that exist only through open positions are listed (open-only).
  rosOpenSnap                how current the account's open snapshot is, in TRADING hours behind the newest terminal data (weekends left out): <= 1 h current, <= 24 h behind (figure kept, flagged), more = stale and
                             unknown = no snapshot: the figure is NOT shown (counts and P/L are blank in tables and exports, the reason is written next to it). Positions without a P/L value are counted apart, never as 0.
  rosLiveOf / rosLiveRoute   last close, last entry, Trading / Quiet / Silent verdict, first trade of a ROUTE from its own closed orders and the open positions attributed to it (all loaded data); the whole-fader
                             value is kept as 'Fader last trade'. Quiet / Silent filter, sort and the workbook use the same value as the card.
  surfaces                   Roster card (tiles, Details), Compare rows, Faders table columns, both workbooks (trailing columns), all from the same two functions.
  NEW TEST                   the badge was the roster's fixed flag (353 of 560 faders): replaced by the date of the first trade (all loaded data), 'NEW' only within 14 days of the newest data."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pe import Patch

P = Patch(sys.argv[1])

# ---- open filter as a predicate
P.rep("""function openFiltered() {
  return DB.open.filter((p) => dimOk('account', p.account) && (!state.campaign || p.campaign === state.campaign) && dimOk('magic', p.magic) && !EXCSET.has(p.magic)
    && (!state.symbol || p.symbol === state.symbol) && (!state.side || p.type === state.side) && faderOk(p) && dimOk('comment', commentOf(p)));
}
""", """const openPass = (p) => dimOk('account', p.account) && (!state.campaign || p.campaign === state.campaign) && dimOk('magic', p.magic) && !EXCSET.has(p.magic)
  && (!state.symbol || p.symbol === state.symbol) && (!state.side || p.type === state.side) && faderOk(p) && dimOk('comment', commentOf(p));
function openFiltered() { return DB.open.filter(openPass); }
""", name='openPass')

# ---- rosLive: the same verdict for any aggregate record
P.rep("""function rosLive(account, magic) {
  const ix = rosLiveIndex(), o = ix.m.get(account + '|' + magic);
  const r = { ref: ix.ref, lastClose""", """function rosLive(account, magic) { const ix = rosLiveIndex(); return rosLiveFrom(ix.m.get(account + '|' + magic), ix.ref); }
function rosLiveFrom(o, ref) {   // o = { lastClose, lastOpen, openN, closes } of ONE magic or ONE route; ref = the newest data of any terminal
  const r = { ref, lastClose""", name='rosLive -> rosLiveFrom')
P.rep("r.calMs = Math.max(0, ix.ref - r.last); r.ageH = tradeHours(r.last, ix.ref);", "r.calMs = Math.max(0, ref - r.last); r.ageH = tradeHours(r.last, ref);", name='rosLiveFrom: ref')

# ---- new model, before rosTermsOf
P.rep("""function rosTermsOf(account) {""", """// ---------- open inventory by route, activity by route ----------
// ONE attribution for every surface (Roster card tiles and Details, Compare, both workbooks, the Faders table, the consistency check).
// An open position of a fader belongs to the route named by the master ticket in ITS OWN comment (source account + source magic), exactly like a closed child (rosRoutes);
// a position whose comment names no usable master is 'unresolved': it belongs to the whole fader and to the fader's unassigned route, never to a sibling route.
const rosIsRoute = (e) => !!(e._rk && !e._all);
const rosRouteName = (e) => (e._unassigned ? 'unassigned route (no usable master ticket)' : 'master ' + e._pm + (e._pa && e._pa !== e.a ? ' of account ' + e._pa : ''));
let ROS_OPEN = null, ROS_OPEN_KEY = '';
function rosOpenIndex() {
  const key = GEN_KEY() + '|' + DB.open.length; if (ROS_OPEN && ROS_OPEN_KEY === key) return ROS_OPEN;
  const fm = new Map();
  for (const o of DB.open) {
    const k = o.account + '|' + o.magic; let b = fm.get(k); if (!b) fm.set(k, b = { all: [], routes: new Map(), un: [] });
    b.all.push(o);
    const f = faderOf(o), s = f.is && f.master ? srcOf(o) : null;
    if (!s) { b.un.push(o); continue; }
    const rk = s.account + '|' + s.magic; let r = b.routes.get(rk); if (!r) b.routes.set(rk, r = []); r.push(o);
  }
  ROS_OPEN = fm; ROS_OPEN_KEY = key; return fm;
}
// how current the open-positions snapshot of an account is: TRADING hours (weekends left out) behind the newest terminal data. <= 1 h current, <= 24 h behind (kept, flagged), more = stale, none = unknown.
let ROS_SNAP = null, ROS_SNAP_KEY = '';
function rosOpenSnap(account) {
  const ck = GEN_KEY() + '|' + DB.open.length + '|' + DB.openMeta.size; if (!ROS_SNAP || ROS_SNAP_KEY !== ck) { ROS_SNAP = new Map(); ROS_SNAP_KEY = ck; }
  const hit = ROS_SNAP.get(account); if (hit) return hit;
  const ref = rosLiveIndex().ref, meta = DB.openMeta.get(account), ev = openEvidence().accounts.get(account);
  const at = meta && Number.isFinite(meta.lastSeen) ? meta.lastSeen : ev && Number.isFinite(ev.at) ? ev.at : NaN;
  const ageH = Number.isFinite(at) && Number.isFinite(ref) ? tradeHours(at, ref) : NaN;
  const known = !!meta || (ev && ev.state === 'zero');
  const r = { at, ageH, evidence: ev ? ev.state : 'unknown', state: !known || !Number.isFinite(ageH) ? 'unknown' : ageH <= 1 ? 'current' : ageH <= 24 ? 'behind' : 'stale' };
  ROS_SNAP.set(account, r); return r;
}
const rosOpenSum = (l) => { let p = 0, nn = 0, lots = 0, last = -Infinity; for (const o of l) { if (Number.isFinite(o.pnl)) p += o.pnl; else nn++; lots += o.lots || 0; if (Number.isFinite(o.openTime) && o.openTime > last) last = o.openTime; } return { n: l.length, pnl: p, noPnl: nn, lots, last: last > -Infinity ? last : NaN }; };
function rosOpenOf(e) {
  const b = rosOpenIndex().get(e.a + '|' + e.m), snap = rosOpenSnap(e.a), pass = (l) => l.filter(openPass);
  const all = b ? pass(b.all) : [], un = b ? pass(b.un) : [];
  const mine = !b ? [] : !rosIsRoute(e) ? all : e._unassigned ? un : pass(b.routes.get(e._pa + '|' + e._pm) || []);
  const m = rosOpenSum(mine), w = rosOpenSum(all), u = rosOpenSum(un);
  const shown = snap.state === 'current' || snap.state === 'behind';
  const elsewhere = { n: w.n - m.n, pnl: w.pnl - m.pnl };
  return Object.assign({}, m, { positions: mine, whole: w, unres: u, elsewhere, snap, shown, route: rosIsRoute(e), name: rosIsRoute(e) ? rosRouteName(e) : 'this fader (all routes)' });
}
// one sentence for tooltips: what the figure is and how current it is
function rosOpenWhy(e, O) {
  const sn = O.snap, when = Number.isFinite(sn.at) ? fmtTime(sn.at) : 'unknown time';
  const head = O.n + ' open position(s) ' + (O.route ? (e._unassigned ? 'with no usable master ticket in their comment (the unassigned route of this fader)' : 'attributed to this route by the master ticket in their own comment (' + rosRouteName(e) + ')') : 'of this fader (all its routes together)');
  const rest = O.route ? ' The fader has ' + O.whole.n + ' open position(s) in all: ' + O.elsewhere.n + ' on other routes' + (!e._unassigned && O.unres.n ? ', ' + O.unres.n + ' with no usable master ticket' : '') + '.' : (O.unres.n ? ' ' + O.unres.n + ' of them have no usable master ticket in their comment (unassigned).' : '');
  const snapTxt = ' Open snapshot of account ' + e.a + ': ' + when + ' (server time)' + (Number.isFinite(sn.ageH) ? ', ' + sn.ageH.toFixed(1) + ' trading hours behind the newest terminal data' : '') + (sn.state === 'behind' ? ' (behind: figure kept)' : sn.state === 'stale' ? ' — more than 24 trading hours behind: NOT shown as a figure' : sn.state === 'unknown' ? ' — no usable open snapshot for this account: NOT shown as a figure' : '') + '.';
  const miss = O.noPnl ? ' ' + O.noPnl + ' position(s) carry no P/L value in the file (older collector): they are not in the figure and are not counted as 0.' : '';
  return (O.shown ? head + ', floating P/L ' + money(O.pnl) + '.' : 'Open positions of this entry are not shown: ' + head.replace(/^\\d+ /, '') + '.') + rest + snapTxt + miss + ' Closed results and floating results are separate; a route has no floating drawdown of its own (the collector records floating P/L per account).';
}
const rosOpenCell = (O) => (O.shown ? (O.n ? money(O.pnl) + (O.noPnl ? '*' : '') : '–') : O.snap.state === 'stale' ? 'stale' : 'unknown');
// activity by route: its own closed orders (all loaded data, the selected dates do not apply) plus the open positions attributed to it
let ROS_RLV = null, ROS_RLV_KEY = '';
function rosRouteLiveIndex() {
  const key = GEN_KEY() + '|' + DB.open.length; if (ROS_RLV && ROS_RLV_KEY === key) return ROS_RLV;
  const m = new Map(); const slot = (k) => { let o = m.get(k); if (!o) m.set(k, o = { lastClose: -Infinity, lastOpen: -Infinity, firstOpen: Infinity, openN: 0, closes: [] }); return o; };
  for (const t of DB.trades) {   // sorted by close time
    const f = faderOf(t), s = f.is && f.master ? srcOf(t) : null;
    const o = slot(t.account + '|' + t.magic + '|' + (s ? s.account + '|' + s.magic : '|'));
    o.lastClose = t.closeTime; const ot = Number.isFinite(t.openTime) ? t.openTime : t.closeTime; if (ot > o.lastOpen) o.lastOpen = ot; if (ot < o.firstOpen) o.firstOpen = ot;
    o.closes.push(t.closeTime); if (o.closes.length > 600) o.closes.splice(0, 300);
  }
  for (const [fk, b] of rosOpenIndex()) {
    const add = (k, l) => { const o = slot(k); for (const p of l) { o.openN++; if (Number.isFinite(p.openTime)) { if (p.openTime > o.lastOpen) o.lastOpen = p.openTime; if (p.openTime < o.firstOpen) o.firstOpen = p.openTime; } } };
    for (const [rk, l] of b.routes) add(fk + '|' + rk, l);
    if (b.un.length) add(fk + '||', b.un);
  }
  ROS_RLV = m; ROS_RLV_KEY = key; return m;
}
function rosLiveRoute(e) { const r = rosLiveFrom(rosRouteLiveIndex().get(e._rk), rosLiveIndex().ref); r.scope = 'route'; if (r.level === 'none') r.label = 'No closed order and no open position of this route in the loaded data'; return r; }
const rosLiveOf = (e) => (rosIsRoute(e) ? rosLiveRoute(e) : rosLive(e.a, e.m));
function rosFirstOf(e, arr) { if (!rosIsRoute(e)) return NaN; const o = rosRouteLiveIndex().get(e._rk); return o && o.firstOpen < Infinity ? o.firstOpen : rosMinOpen(arr); }
function rosTermsOf(account) {""", name='open inventory and route activity model')

# ---- routes that exist only through open positions stay visible
P.rep("""  if (un.length) out.push({ sa: '', sm: '', arr: un, unassigned: true });
  return out;
}""", """  { const b = rosOpenIndex().get(e.a + '|' + e.m); if (b) for (const rk of b.routes.keys()) { const i = rk.indexOf('|'), sa = rk.slice(0, i), sm = rk.slice(i + 1); if (!out.some((o) => !o.unassigned && o.sa === sa && String(o.sm) === sm)) out.push({ sa, sm, arr: [], openOnly: true }); } }   // open positions of a master that has no closed order here yet
  if (un.length || (rosOpenIndex().get(e.a + '|' + e.m) || { un: [] }).un.length) out.push({ sa: '', sm: '', arr: un, unassigned: true, openOnly: !un.length });
  return out;
}""", name='rosRoutes: open-only routes')

# ---- the shared engine
P.rep("""  return { R, C, MS, sM, sA, days: rosSecDays(arr), bsk: baskets(arr).length };
}""", """  return { R, C, MS, sM, sA, days: rosSecDays(arr), bsk: baskets(arr).length, OP: rosOpenOf(e), LV: rosLiveOf(e) };
}""", name='rosRouteStats: open inventory and activity')

# ---- Faders table
P.rep("""      const arr = o.arr; if (!arr.length) continue;
      const X = rosRouteStats(er, arr), C = X.C, R = X.R, MS = X.MS;""", """      const arr = o.arr;
      if (!arr.length) {   // a route that exists only through open positions: listed, with its open inventory, never dropped
        if (!o.openOnly) continue;
        const OP0 = rosOpenOf(er), LV0 = rosLiveOf(er), nan = NaN;
        rows.push({ key: rosKey(er), e: er, arr, terminal: FD_TERM_KEY(a), account: a, magic: m, pop: cfgSet.has(a + '|' + m) ? 'configured' : 'observed', sa: o.unassigned ? 'unassigned' : o.sa, sm: o.unassigned ? '—' : o.sm, labels: '(open positions only: no closed order)', n: 0,
          ctk: 0, ccov: nan, ccovn: nan, ccovd: nan, cdef: 0, cmn: nan, cfn: nan, both: nan, ccap: nan, cnote: 'No closed orders', ccapa: nan, clegs: nan, cawait: nan, cunres: nan, cunm: nan, ctot: nan, cdd: nan, cnd: nan, cddA: nan, cndA: nan, days: 0, bsk: 0, fcost: nan, mcost: nan, last: nan, pw: '',
          copen: OP0.shown ? OP0.n : nan, copnl: OP0.shown && OP0.n ? OP0.pnl : nan, copsn: rosOpenSnapText(OP0.snap), lrt: LV0.last, lfad: rosLive(a, m).last, lopen: OP0.shown && OP0.n ? OP0.last : nan });
        continue;
      }
      const X = rosRouteStats(er, arr), C = X.C, R = X.R, MS = X.MS;""", name='Faders rows: open-only routes')
P.rep("fcost: fsp + fcm + fsw, mcost: msp + mcm + msw, last: arr[arr.length - 1].closeTime, pw: C.pwOnlyParents || '' });", "fcost: fsp + fcm + fsw, mcost: msp + mcm + msw, last: arr[arr.length - 1].closeTime, pw: C.pwOnlyParents || '',\n        copen: X.OP.shown ? X.OP.n : NaN, copnl: X.OP.shown && X.OP.n ? X.OP.pnl : NaN, copsn: rosOpenSnapText(X.OP.snap), lopen: X.OP.shown && X.OP.n ? X.OP.last : NaN, lrt: X.LV.last, lfad: rosIsRoute(er) ? rosLive(a, m).last : X.LV.last });", name='Faders rows: open and activity fields')
P.rep("""    { key: 'last', label: 'Last close', f: fmtTime },
  ];""", """    { key: 'last', label: 'Last close', f: fmtTime, title: 'The last closed order of THIS row inside the selected dates.' },
    { key: 'copen', label: 'Open positions (this row)', num: true, title: 'Open positions attributed to this row by the master ticket in their own comment (a fader row: all its positions). Blank when the account\\'s open snapshot is stale or unknown (see the next columns).' },
    { key: 'copnl', label: 'Floating P/L (this row)', num: true, f: money, cls: signCls, title: 'Floating P/L of those positions. A position is counted once, on the route its own comment names; positions with no usable master are on the unassigned route. Blank when stale / unknown.' },
    { key: 'copsn', label: 'Open snapshot', title: 'Time of the account\\'s open-positions snapshot (server time) and its state: current (<= 1 trading hour behind the newest terminal data), behind (<= 24 trading hours, figure kept), stale (more: figure not shown), unknown (no snapshot).' },
    { key: 'lopen', label: 'Last linked open (this row)', f: fmtTime, title: 'Opening time of the newest open position attributed to this row.' },
    { key: 'lrt', label: 'Last activity of this row (all data)', f: fmtTime, title: 'Newest close or entry of this row (its own closed orders and the open positions attributed to it), all loaded data, the selected dates do not apply.' },
    { key: 'lfad', label: 'Fader last activity (all routes)', f: fmtTime, title: 'Newest close or entry of the whole fader magic on this receiver account, all routes together, all loaded data.' },
  ];""", name='Faders columns')
P.rep("""let ROS_FIDX = null, ROS_FIDX_N = -1;""", """const rosOpenSnapText = (sn) => (Number.isFinite(sn.at) ? fmtTime(sn.at) + ' · ' : '') + sn.state + (sn.state === 'stale' || sn.state === 'behind' ? ' (' + (sn.ageH >= 48 ? Math.round(sn.ageH / 24) + ' d' : sn.ageH.toFixed(1) + ' h') + ')' : '');
let ROS_FIDX = null, ROS_FIDX_N = -1;""", name='open snapshot text helper')

# ---- Roster rows: route-level verdict, route-level first fill
P.rep("last, live: rosLive(e.a, e.m), fcN,", "last, live: rosLiveOf(e), fcN,", name='roster rows: live verdict of the row')
P.rep("first: e._arr ? rosMinOpen(arr) : FM.get(e.a + '|' + e.m),", "first: e._arr ? rosFirstOf(e, arr) : FM.get(e.a + '|' + e.m),", name='roster rows: first fill of the route over all data')

# ---- Roster card
P.rep("if (e.nw) tr2.appendChild(el('span', { class: 'badge stale' }, 'NEW TEST'));", """{ const ref = rosLiveIndex().ref, ageD = Number.isFinite(first) && Number.isFinite(ref) ? (ref - first) / 86400000 : NaN;   // the roster's fixed 'NEW TEST' flag (353 of 560 faders) said nothing about age: the first trade date does
    if (Number.isFinite(first)) tr2.appendChild(el('span', { class: 'badge' + (ageD <= 14 ? ' stale' : ''), title: 'Date of the first trade of ' + (rosIsRoute(e) ? 'this route' : 'this magic on this account') + ' in the loaded data (any period); NEW = within 14 days of the newest data.' + (e.nw ? ' The roster export also carries a fixed "new test" note for this entry; it is not recalculated and says nothing about age.' : '') }, (ageD <= 14 ? 'NEW · ' : 'first trade ') + fmtDate(first))); }""", name='card badge from dated evidence')
P.rep("const LV = rosLive(e.a, e.m), MV = e.r === 'FADER' ? rosMasterLive(e) : null; const lt =", "const LV = rosLiveOf(e), MV = e.r === 'FADER' ? rosMasterLive(e) : null; const lt =", name='card: route-level last trade')
P.rep("lt.title = (Number.isFinite(LV.last) ? 'Last closed trade '", "lt.title = (rosIsRoute(e) ? 'THIS ROUTE only (' + rosRouteName(e) + '): its own closed orders and the open positions attributed to it, all loaded data. The whole fader is in the next tile. ' : '') + (Number.isFinite(LV.last) ? 'Last closed trade '", name='card: scope of the last trade tile')
P.rep("const lrow = el('div', { class: 'ros-liverow' }); lrow.appendChild(lt); tiles.appendChild(lrow);", """const lrow = el('div', { class: 'ros-liverow' }); lrow.appendChild(lt); tiles.appendChild(lrow);
    if (rosIsRoute(e)) { const FV = rosLive(e.a, e.m), ft = el('div', { class: 'ros-tile ros-live' }); ft.title = 'Last trade of the WHOLE fader (receiver ' + e.a + ', magic ' + e.m + '): all its routes together, all loaded data. A route can be quieter than its fader.';
      ft.appendChild(el('div', { class: 'label' }, 'Fader last trade')); ft.appendChild(el('div', { class: 'value' }, Number.isFinite(FV.last) ? fmtAgo(FV.calMs) : '–')); ft.appendChild(el('div', { class: 'ros-note' }, (Number.isFinite(FV.last) ? FV.word + ' · ' + fmtTime(FV.last) : FV.word) + ' · all routes')); lrow.appendChild(ft); }""", name='card: fader last trade tile')
P.rep("""  const op = DB.open.filter((o) => o.account === e.a && o.magic === e.m); const opn = op.reduce((a, o) => a + (Number.isFinite(o.pnl) ? o.pnl : 0), 0); const om = DB.openMeta.get(e.a);
  if (arr.length) {""", """  const OPN = rosOpenOf(e), om = DB.openMeta.get(e.a), opWhy = rosOpenWhy(e, OPN), opLab = OPN.route ? ' · this route' : '';
  const floatTile = (main) => tl('Floating P/L' + opLab, rosOpenCell(OPN), OPN.shown && OPN.n ? signCls(OPN.pnl) : OPN.shown ? '' : 'muted', opWhy, main);
  if (!arr.length) floatTile(true);   // a route or fader with open positions and no closed order in the selection still shows them
  if (arr.length) {""", name='card: open inventory of the entry')
P.rep("""    tl('Floating P/L', op.length ? money(opn) : '–', op.length ? signCls(opn) : '', op.length ? op.length + ' open position(s) of this magic, as of ' + (om ? fmtTime(om.lastSeen) : '?') + ' (server time). Closed results and floating results are separate.' : 'No open positions of this magic', true);""", """    floatTile(true);""", name='card: Floating P/L tile')
P.rep("""    tl('Open P/L', op.length ? money(opn) : '–', op.length ? signCls(opn) : '', op.length ? op.length + ' open position(s) of this magic, floating P/L as of the last snapshot' : 'No open positions of this magic');""", """    tl('Open positions' + opLab, OPN.shown ? String(OPN.n) : OPN.snap.state === 'stale' ? 'stale' : 'unknown', OPN.shown ? '' : 'muted', opWhy);""", name='card: Open positions tile')

# ---- Details: floating risk section
P.rep("""  const op = DB.open.filter((o) => o.account === e.a && o.magic === e.m); const opn = op.reduce((a, o) => a + (Number.isFinite(o.pnl) ? o.pnl : 0), 0), opl = op.reduce((a, o) => a + (o.lots || 0), 0);
  const om = DB.openMeta.get(e.a); const sn""", """  const OPN = rosOpenOf(e), op = OPN.positions, opn = OPN.pnl, opl = OPN.lots;
  const om = DB.openMeta.get(e.a); const sn""", name='Details: entry-level open inventory')
P.rep("""  box.appendChild(rosMini([{ l: '' }, { l: 'This magic' }, { l: 'Whole account ' + e.a }], [
    { cells: ['Current exposure (open positions)', op.length ? op.length + ' positions · ' + (Math.round(opl * 100) / 100) + ' lots' : 'none open', last ? (last.orders || 0) + ' orders · ' + (Math.round((last.lots || 0) * 100) / 100) + ' lots (snapshot ' + fmtTime(last.t) + ')' : '–'] },
    { cells: ['Floating P/L now', op.length ? rosM(opn) : '–', last ? rosM(last.floating) : '–'] },""", """  box.appendChild(rosMini([{ l: '' }, { l: OPN.route ? 'This route' : 'This magic' }, { l: 'Whole account ' + e.a }], [
    { cells: ['Current exposure (open positions)', OPN.shown ? (op.length ? op.length + ' positions · ' + (Math.round(opl * 100) / 100) + ' lots' : 'none open') : 'not shown: open snapshot ' + OPN.snap.state, last ? (last.orders || 0) + ' orders · ' + (Math.round((last.lots || 0) * 100) / 100) + ' lots (snapshot ' + fmtTime(last.t) + ')' : '–'] },
    { cells: ['Floating P/L now', OPN.shown ? (op.length ? rosM(opn) : '–') : 'not shown', last ? rosM(last.floating) : '–'] },
    ...(OPN.route ? [{ cells: ['Whole fader (all routes) · positions · floating P/L', OPN.whole.n + ' positions · ' + (OPN.shown ? rosM(OPN.whole.pnl) : 'not shown'), OPN.elsewhere.n + ' on other routes' + (OPN.unres.n && !e._unassigned ? ' · ' + OPN.unres.n + ' with no usable master' : '')] }] : []),""", name='Details: this route / whole fader')

# ---- Compare rows
P.rep("""  add('Last trade', s.last ? fmtDate(s.last) : '–', s.last); add('Added (first trade)', Number.isFinite(first) ? fmtDate(first) : '–', first);
  return out;""", """  { const O = rosOpenOf(e), LV = rosLiveOf(e), isR = rosIsRoute(e), sfx = isR ? ' (this route)' : '';
    add('Open positions' + sfx, O.shown ? String(O.n) : O.snap.state === 'stale' ? 'stale' : 'unknown', O.shown ? O.n : NaN, undefined, O.shown ? '' : 'muted', rosOpenWhy(e, O));
    add('Floating P/L' + sfx, O.shown ? (O.n ? money(O.pnl) + (O.noPnl ? '*' : '') : '–') : O.snap.state === 'stale' ? 'stale' : 'unknown', O.shown && O.n ? O.pnl : NaN, 'high', O.shown && O.n ? signCls(O.pnl) : 'muted', rosOpenWhy(e, O));
    add('Last activity' + sfx + ', all data', Number.isFinite(LV.last) ? fmtTime(LV.last) : '–', LV.last, undefined, '', (isR ? 'THIS ROUTE only: ' : '') + 'newest close or entry, own closed orders plus the open positions attributed to it, all loaded data.');
    if (isR) { const FV = rosLive(e.a, e.m); add('Fader last activity (all routes)', Number.isFinite(FV.last) ? fmtTime(FV.last) : '–', FV.last, undefined, '', 'The whole fader magic on its receiver account, all routes together.'); } }
  add('Last trade', s.last ? fmtDate(s.last) : '–', s.last); add('Added (first trade)', Number.isFinite(first) ? fmtDate(first) : '–', first);
  return out;""", name='Compare: open inventory and activity rows')

# ---- Roster workbook: route-level verdict + trailing columns
P.rep("""])(rosLive(e.a, e.m), e.r === 'FADER' ? rosMasterLive(e) : null), ...rosRouteBlock(e, r), e.d || '', e._observed ? 'observed (not in the roster; settings unknown)' : 'configured']; });""", """])(rosLiveOf(e), e.r === 'FADER' ? rosMasterLive(e) : null), ...rosRouteBlock(e, r), e.d || '', e._observed ? 'observed (not in the roster; settings unknown)' : 'configured', ...((O, FV) => [rosIsRoute(e) ? 'route: ' + rosRouteName(e) : 'whole fader / magic', tm(FV.last), O.shown ? O.n : null, O.shown && O.n ? fin(O.pnl) : null, O.shown ? O.noPnl : null, O.shown ? O.whole.n : null, O.shown && O.whole.n ? fin(O.whole.pnl) : null, tm(O.snap.at), fin(Number.isFinite(O.snap.ageH) ? +O.snap.ageH.toFixed(2) : NaN), O.snap.state])(rosOpenOf(e), rosLive(e.a, e.m))]; });""", name='workbook: route-level verdict and trailing columns')
P.rep(".concat(ROS_BLOCK_HEADS, ['What it does', 'Roster entry'])", ".concat(ROS_BLOCK_HEADS, ['What it does', 'Roster entry', 'Scope of the activity and open columns', 'Fader last trade, all routes (server time)', 'Open positions attributed', 'Floating P/L attributed', 'Open positions without a P/L value', 'Open positions of the whole fader', 'Floating P/L of the whole fader', 'Open snapshot (server time)', 'Open snapshot trading hours behind', 'Open snapshot state'])", name='workbook: trailing headers')
P.save()
