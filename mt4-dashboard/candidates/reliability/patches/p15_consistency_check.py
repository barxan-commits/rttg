#!/usr/bin/env python3
"""Patch 15 for candidate f: the consistency check, in the page (private staging).

A small expandable box under the banner. Always visible (cheap, no recalculation): generation, population of the selection (configured + observed faders), rows shown against rows in the population
(hidden rows and why), pending references (not trades), and whether the FULL check has been run for this selection. The full check runs when asked (it reads the same engines the screens use, in
BOTH grouping modes, and keeps its result for the same selection), so a filter click never recalculates the whole history:
  population      configured faders with closes + observed copy faders, both directions of every key set, on the Faders table and on the Roster, one row per fader and one row per route
  orders          every child order of the population is in exactly one row, in both views, to the cent; grouped = sum of its routes (orders, net, matched tickets, copied)
  coverage        the value on the Faders table equals the value on the Roster for every fader and route (copied, eligible, copied of all source tickets); copied <= eligible
  open inventory  the routes of a fader plus its unresolved positions equal the fader, by ticket; no duplicate open ticket; stale or unknown snapshots counted, never summed
  unresolved      orders with no usable master, pending references, ledger tickets absent: reported as historical uncertainty, never as a cash discrepancy
The same function is run by tools/verify/consistency_test.mjs, so the page and the test suite cannot drift apart."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pe import Patch

P = Patch(sys.argv[1])

# ---- page skeleton and style
P.rep("""    <div id="dataChange" class="warn" hidden></div>
""", """    <div id="dataChange" class="warn" hidden></div>
    <div id="cons" class="gen-box cons" hidden></div>
""", name='html: consistency box')
P.rep(""".ros-cov { color: var(--warn-ink);""", """.cons { padding: 6px 14px; } .cons summary { cursor: pointer; } .cons table { border-collapse: collapse; margin: 6px 0; width: 100%; } .cons td, .cons th { padding: 2px 10px 2px 0; text-align: left; vertical-align: top; font-size: 12px; white-space: normal; overflow-wrap: anywhere; } .cons td:nth-child(2) { width: 34%; } .cons td:first-child { white-space: nowrap; } .cons .c-id { color: var(--muted, #666); }
.ros-cov { color: var(--warn-ink);""", name='css')

# ---- row-only entry points of the two engines (no DOM, no globals changed by the caller)
P.rep("""  FD_ROWS = rows;
""", """  if (!opt.compact) CONS_FEED = { popRows: popAll.length, shown: rows.length, split, pop: SPLIT.pop || '' };
  if (opt.rowsOnly) return rows;
  FD_ROWS = rows;
""", name='renderFaders: rowsOnly')
P.rep("function renderRoster(host, T) {", "function renderRoster(host, T, opts) {", name='renderRoster: opts')
P.rep("  if (active.length) rows = rows.filter((r) => {", "  const rowsAll = rows.length;\n  if (active.length) rows = rows.filter((r) => {", name='renderRoster: rows before the filters')
P.rep("  rows.sort(cmp); ROS_ROWS = rows;", "  rows.sort(cmp); ROS_ROWS = rows; CONS_ROS = { before: rowsAll, shown: rows.length, only: ROS.only, q: ROS.q, term: ROS.term, mode: ROS.mode, fpm: ROS.fpm, filters: active.length };\n  if (opts && opts.rowsOnly) return rows;", name='renderRoster: rowsOnly')
P.rep("""  else if (id === 'audit') renderAudit(host);
}""", """  else if (id === 'audit') renderAudit(host);
  try { renderConsistency(); } catch (x) { /* the check box never stops a tab from drawing */ }
}""", name='renderTab: consistency box')

# ---- the check
P.rep("""function rosTermsOf(account) {""", """// ---------- consistency check ----------
let CONS = null, CONS_OPEN = false, CONS_FEED = null, CONS_ROS = null;
const consSig = () => [GEN_KEY(), ARCH_MODE, state.from, state.to, state.account, state.campaign, state.magic, state.symbol, state.side, state.comment, state.category, state.faderType, state.commentMode, [...EXCSET].sort().join(',')].join('|');
function consFeedRows(split) {   // the rows the Faders table is built from, without drawing it
  const keep = { fm: SPLIT.fm, pop: SPLIT.pop, rows: FD_ROWS, cf: CONS_FEED }; SPLIT.fm = split; SPLIT.pop = '';
  try { return renderFaders(document.createElement('div'), CUR, { rowsOnly: true }) || []; } finally { SPLIT.fm = keep.fm; SPLIT.pop = keep.pop; FD_ROWS = keep.rows; CONS_FEED = keep.cf; }
}
function consRosterRows(split) {   // the rows the Roster -> Faders list is built from, without drawing the cards
  const keep = { fpm: ROS.fpm, mode: ROS.mode, only: ROS.only, q: ROS.q, term: ROS.term, flt: ROS.flt, limit: ROS.limit, cmp: ROS.cmp, rows: ROS_ROWS, ctx: ROS_CTX, cr: CONS_ROS };
  ROS.mode = 'faders'; ROS.fpm = split; ROS.only = ''; ROS.q = ''; ROS.term = ''; ROS.flt = {}; ROS.limit = 1e9; ROS.cmp = [];
  try { return renderRoster(document.createElement('div'), CUR, { rowsOnly: true }) || []; } finally { Object.assign(ROS, { fpm: keep.fpm, mode: keep.mode, only: keep.only, q: keep.q, term: keep.term, flt: keep.flt, limit: keep.limit, cmp: keep.cmp }); ROS_ROWS = keep.rows; ROS_CTX = keep.ctx; CONS_ROS = keep.cr; }
}
function consistencyRun() {
  const t0 = performance.now(), res = [], add = (id, status, what, detail, samples) => res.push({ id, status, what, detail, samples: samples || [] });
  const byAM = curByAM(CUR), pop = faderPopulation(byAM), cfg = new Set(ROSTER.faders.map((e) => e.a + '|' + e.m)), expected = new Set();
  for (const [k, arr] of byAM) if (cfg.has(k) || arr.some((t) => faderOf(t).is)) expected.add(k);
  const g = consFeedRows(false), s = consFeedRows(true), rg = consRosterRows(false), rs = consRosterRows(true);
  const fk = (r) => r.account + '|' + r.magic, rk = (r) => r.e.a + '|' + r.e.m, withN = (l) => l.filter((r) => r.n > 0);
  const gF = new Set(g.map(fk)), sF = new Set(withN(s).map(fk)), gR = new Set(withN(rg).map(rk)), sR = new Set(withN(rs).map(rk));
  const dif = (a, b) => ({ miss: [...a].filter((k) => !b.has(k)), extra: [...b].filter((k) => !a.has(k)) });
  const popChk = (name, got) => { const d = dif(expected, got); add('pop', !d.miss.length && !d.extra.length ? 'pass' : 'fail', 'Population · ' + name, got.size + ' faders shown, ' + expected.size + ' expected (' + pop.cfgWith + ' configured with closes + ' + pop.obsWith + ' observed copy faders): ' + d.miss.length + ' missing, ' + d.extra.length + ' unexpected', d.miss.slice(0, 10).map((k) => 'missing ' + k).concat(d.extra.slice(0, 10).map((k) => 'unexpected ' + k))); };
  popChk('Faders table, one row per fader', gF); popChk('Faders table, one row per route', sF); popChk('Roster, one row per fader', gR); popChk('Roster, one row per route', sR);
  { const a = new Set(withN(s).map((r) => r.key)), b = new Set(withN(rs).map((r) => rosKey(r.e))), d = dif(a, b);
    add('routes', !d.miss.length && !d.extra.length ? 'pass' : 'fail', 'Routes · Faders table against Roster', a.size + ' routes with orders on the Faders table, ' + b.size + ' on the Roster: ' + d.miss.length + ' only on the table, ' + d.extra.length + ' only on the Roster', d.miss.slice(0, 10).map((k) => 'table only ' + k).concat(d.extra.slice(0, 10).map((k) => 'roster only ' + k))); }
  // every child order once: totals of both views against the population, to the cent
  { const net = (l) => l.reduce((a, r) => a + r.arr.reduce((x, t) => x + t.net, 0), 0), cents = (v) => Math.round(v * 100);
    let want = 0, wantNet = 0; const seen = new Set(); let dupOrders = 0;
    for (const k of expected) for (const t of byAM.get(k)) { want++; wantNet += t.net; const q = t.account + '|' + t.ticket; if (seen.has(q)) dupOrders++; else seen.add(q); }
    const go = g.reduce((a, r) => a + r.n, 0), so = s.reduce((a, r) => a + r.n, 0), gn = net(g), sn = net(s);
    add('orders', go === want && so === want && dupOrders === 0 && cents(gn) === cents(wantNet) && cents(sn) === cents(wantNet) ? 'pass' : 'fail', 'Orders · each child order in exactly one row', 'population ' + covN(want) + ' orders, net ' + money(wantNet) + ' (account + ticket, ' + dupOrders + ' repeated) · one row per fader ' + covN(go) + ' / ' + money(gn) + ' · one row per route ' + covN(so) + ' / ' + money(sn));
    const sp = new Map(); for (const r of s) { const k = fk(r); let o = sp.get(k); if (!o) sp.set(k, o = { n: 0, net: 0, ctk: 0, cp: 0 }); o.n += r.n; o.net += r.arr.reduce((x, t) => x + t.net, 0); o.ctk += r.ctk || 0; o.cp += Number.isFinite(r.ccovn) ? r.ccovn : 0; }
    const bad = []; for (const r of g) { const o = sp.get(fk(r)); if (!o) { bad.push(fk(r) + ' has no route rows'); continue; } const w = []; if (o.n !== r.n) w.push('orders ' + r.n + ' vs ' + o.n); if (cents(o.net) !== cents(r.arr.reduce((x, t) => x + t.net, 0))) w.push('net'); if (o.ctk !== (r.ctk || 0)) w.push('matched tickets ' + r.ctk + ' vs ' + o.ctk); if (o.cp !== (Number.isFinite(r.ccovn) ? r.ccovn : 0)) w.push('copied ' + r.ccovn + ' vs ' + o.cp); if (w.length) bad.push(fk(r) + ': ' + w.join(', ')); }
    add('additive', bad.length ? 'fail' : 'pass', 'Fader = sum of its routes · orders, net, matched master tickets, copied master trades', g.length + ' faders: ' + bad.length + ' differ', bad.slice(0, 12)); }
  // coverage: the same on the Faders table and on the Roster, in both views
  { const covOf = (rows) => { const m = new Map(); for (const r of rows) { if (r.n > 0 && r.e.r === 'FADER') { try { const q = rosMissing(r.e, r.arr); m.set(rosKey(r.e), [q.copied, q.cands, q.broadCopied, q.broad]); } catch (x) { m.set(rosKey(r.e), [NaN, NaN, NaN, NaN]); } } } return m; };
    const feed = (rows) => { const m = new Map(); for (const r of rows) if (r.n > 0) m.set(r.key, [r.ccovn, r.ccovd, Number.isFinite(r.cbcov) && Number.isFinite(r.cbroad) ? Math.round(r.cbcov * r.cbroad) : 0, Number.isFinite(r.cbroad) ? r.cbroad : 0]); return m; };
    const cmpMaps = (a, b) => { const bad = []; for (const [k, v] of a) { const w = b.get(k); if (!w) { bad.push(k + ' missing on the Roster'); continue; } if (v.some((x, i) => x !== w[i])) bad.push(k + ': table ' + v.join('/') + ' vs Roster ' + w.join('/') + ' (copied / eligible / copied of all / all source tickets)'); } return bad; };
    const bg = cmpMaps(feed(g), covOf(rg)), bs = cmpMaps(feed(s), covOf(rs));
    add('coverage', bg.length ? 'fail' : 'pass', 'Coverage · Faders table = Roster, one row per fader', feed(g).size + ' faders compared: ' + bg.length + ' differ', bg.slice(0, 12));
    add('coverage', bs.length ? 'fail' : 'pass', 'Coverage · Faders table = Roster, one row per route', feed(s).size + ' routes compared: ' + bs.length + ' differ', bs.slice(0, 12));
    const over = []; for (const r of s.concat(g)) if (r.n > 0 && (r.ccovn > r.ccovd || r.cdef)) over.push(r.key + ' copied ' + r.ccovn + ' of ' + r.ccovd + (r.cdef ? ' (accounting defect ' + r.cdef + ')' : ''));
    add('coverage', over.length ? 'fail' : 'pass', 'Coverage · copied never above eligible, no accounting defect', 'rows with copied above eligible or a defect: ' + over.length, over.slice(0, 12)); }
  // open inventory
  { const OI = rosOpenIndex(), bad = []; let faderPos = 0, otherPos = 0; const sumP = (l) => l.reduce((a, o) => a + (Number.isFinite(o.pnl) ? o.pnl : 0), 0);
    for (const [k, b] of OI) { let n = b.un.length, p = sumP(b.un); for (const l of b.routes.values()) { n += l.length; p += sumP(l); } if (n !== b.all.length || Math.abs(p - sumP(b.all)) > 0.005) bad.push(k + ': routes + unresolved ' + n + ' / ' + money(p) + ' vs fader ' + b.all.length + ' / ' + money(sumP(b.all))); if (expected.has(k) || cfg.has(k) || b.all.some((o) => faderOf(o).is)) faderPos += b.all.length; else otherPos += b.all.length; }
    const seenT = new Set(); let dup = 0; for (const o of DB.open) { const q = o.account + '|' + o.ticket; if (seenT.has(q)) dup++; seenT.add(q); }
    const rowsHave = new Set(s.map((r) => r.key)); const lost = []; for (const k of expected) { const b = OI.get(k); if (!b) continue; for (const rkey of b.routes.keys()) if (!rowsHave.has(k + '|' + rkey)) lost.push(k + '|' + rkey + ' has open positions but no row'); }
    const openOnlyF = []; for (const [k, b] of OI) if (!expected.has(k) && (cfg.has(k) || b.all.some((o) => faderOf(o).is))) openOnlyF.push(k + ' (' + b.all.length + ')');
    add('open', bad.length || dup || lost.length ? 'fail' : 'pass', 'Open inventory · routes + unresolved = fader, by ticket', covN(DB.open.length) + ' open positions (' + covN(faderPos) + ' on faders, ' + covN(otherPos) + ' on other EAs) · ' + bad.length + ' faders do not add up · ' + dup + ' repeated open tickets · ' + lost.length + ' routes with open positions but no row', bad.concat(lost).slice(0, 12));
    const st = { current: 0, behind: 0, stale: 0, unknown: 0 }; let stN = 0, noPnl = 0, noPnlN = 0; const per = new Map(); for (const o of DB.open) { if (!Number.isFinite(o.pnl)) noPnl++; }
    for (const a of DB.accounts.keys()) { const sn = rosOpenSnap(a); st[sn.state]++; } for (const o of DB.open) { const sn = rosOpenSnap(o.account); if (sn.state === 'stale' || sn.state === 'unknown') stN++; }
    add('open', 'info', 'Open inventory · snapshot state of the accounts', 'accounts: ' + st.current + ' current, ' + st.behind + ' behind (kept), ' + st.stale + ' stale, ' + st.unknown + ' unknown · positions in stale or unknown snapshots (not shown as figures): ' + covN(stN) + ' · positions with no P/L value: ' + covN(noPnl));
    add('open', 'info', 'Open inventory · faders with open positions and no closed order in this selection', openOnlyF.length + ' (listed on the Roster, not in the closed-order population): ' + openOnlyF.slice(0, 8).join(', ')); }
  // unresolved and historical uncertainty
  { const u = covUnassigned(); add('unres', 'info', 'Unresolved · copy orders with no usable master', covN(u.noMaster) + ' name a master ticket that is not in the loaded data, ' + covN(u.noRef) + ' name no master ticket: counted, shown on the unassigned rows, never assigned to a master');
    add('unres', 'info', 'Unresolved · pending historical references', PENDING ? covN(PENDING.total) + ' ticket references with no broker record (' + covN(PENDING.identified) + ' tied to ' + PENDING.byAM.size + ' faders, ' + covN(PENDING.unk) + ' of unknown magic): not trades, in no figure, not a cash discrepancy' : 'no pending-references file loaded (Files → Source coverage)');
    const lc = ledgerCheck(); add('unres', 'info', 'Unresolved · reference ledger', lc ? covN(lc.absent) + ' ledger ticket(s) absent from the loaded data, ' + covN(lc.present) + ' present' : 'no reference ledger loaded: PROOF UNAVAILABLE that every closed ticket is in the generation'); }
  // the generation
  { const dup = DB.gen.conflicts || 0; add('gen', DB.gen.complete ? 'pass' : 'fail', 'Generation · complete and pinned', (DB.gen.manifest || 'no manifest') + ' · digest ' + (DB.gen.digest || '') + ' · open ' + (DB.gen.openDigest || '') + ' · ' + archLabel() + ' · ' + covN(DB.trades.length) + ' closed trades · same-ticket conflicts ' + dup + ' · build ' + DASH_BUILD + (PAGE_FP && PAGE_FP.script ? ' · main script SHA-256 ' + PAGE_FP.script.hash : ''), DB.gen.complete ? [] : (DB.gen.problems || []).filter((p) => p.level === 'fail').map((p) => p.text));
    add('gen', 'info', 'Convention · closed drawdown and ordering', 'Closed drawdown = the largest fall of the cumulative net of the orders in close-time order, ties by ticket, on the same population as the figure beside it; a ratio with no measured drawdown is blank and sorts last; times are broker server time to the second; account equity drawdown is never used for a route.'); }
  const pass = res.filter((r) => r.status === 'pass').length, fail = res.filter((r) => r.status === 'fail').length;
  CONS = { sig: consSig(), at: Date.now(), ms: Math.round(performance.now() - t0), rows: res, pass, fail, info: res.length - pass - fail, expected: expected.size, pop, grouped: g.length, routes: s.length };
  return CONS;
}
let CONS_POP = null;
function consLive() {   // cheap: from what the screen just drew, no recalculation
  if (!CONS_POP || CONS_POP.cur !== CUR || CONS_POP.k !== GEN_KEY()) CONS_POP = { cur: CUR, k: GEN_KEY(), pop: faderPopulation(curByAM(CUR)) };
  const pop = CONS_POP.pop, out = { pop, bits: [] };
  if (state.tab === 'faders' && CONS_FEED) { out.bits.push('Faders table: ' + CONS_FEED.shown + ' of ' + CONS_FEED.popRows + ' ' + (CONS_FEED.split ? 'routes' : 'faders') + ' shown' + (CONS_FEED.shown !== CONS_FEED.popRows ? ' (' + (CONS_FEED.popRows - CONS_FEED.shown) + ' hidden by the Roster-entry filter)' : '')); }
  if (state.tab === 'roster' && CONS_ROS) { out.bits.push('Roster ' + CONS_ROS.mode + (CONS_ROS.mode === 'faders' ? (CONS_ROS.fpm ? ' per route' : ' per fader') : '') + ': ' + CONS_ROS.shown + ' of ' + CONS_ROS.before + ' listed' + (CONS_ROS.shown !== CONS_ROS.before ? ' (' + (CONS_ROS.before - CONS_ROS.shown) + ' hidden by ' + [CONS_ROS.only ? 'Show: ' + CONS_ROS.only : '', CONS_ROS.q ? 'search' : '', CONS_ROS.term ? 'terminal' : '', CONS_ROS.filters ? CONS_ROS.filters + ' result filter(s)' : ''].filter(Boolean).join(', ') + ')' : '')); }
  return out;
}
function consCsv() {
  const pv = provenance(), head = ['Check', 'Result', 'What', 'Detail', 'Examples', 'Data generation', 'Archive mode', 'Dashboard build', 'Selection'];
  const sel = ['from=' + (Number.isFinite(state.from) ? fmtTimeS(state.from) : 'start'), 'to=' + (Number.isFinite(state.to) ? fmtTimeS(state.to) : 'latest')].concat(['account', 'campaign', 'magic', 'comment', 'symbol', 'side', 'category', 'faderType'].filter((k) => state[k]).map((k) => k + '=' + state[k])).join(' ');
  const lines = [head.map(csvCell).join(',')]; for (const r of CONS.rows) lines.push([r.id, r.status.toUpperCase(), r.what, r.detail, r.samples.join(' | '), pv.generation, pv.archive, pv.build, sel].map(csvCell).join(','));
  return lines.join('\\r\\n') + '\\r\\n';
}
let PAGE_FP_BUSY = false;
function renderConsistency() {
  const host = $('#cons'); if (!host) return;
  if (!PAGE_FP && !PAGE_FP_BUSY && typeof pageFingerprints === 'function') { PAGE_FP_BUSY = true; pageFingerprints().then((f) => { PAGE_FP = f; }).catch(() => { PAGE_FP_BUSY = false; }); }
  if (!DB.trades.length || !ROSTER) { host.hidden = true; return; }
  host.hidden = false; host.textContent = '';
  const live = consLive(), P0 = live.pop, fresh = CONS && CONS.sig === consSig();
  const det = el('details', { class: 'cons-det' }); det.open = CONS_OPEN;
  const sm = el('summary'); const g = DB.gen || {};
  sm.appendChild(el('strong', null, 'Consistency check'));
  sm.appendChild(document.createTextNode(' · generation ' + (g.manifest ? g.manifest.replace('T', ' ').replace('Z', ' UTC') : 'no manifest') + ' ' + (g.digest || '').slice(0, 8) + (g.complete ? '' : ' (NOT complete)') + ' · ' + P0.withCloses + ' faders in this selection (' + P0.cfgWith + ' configured + ' + P0.obsWith + ' observed)' + (live.bits.length ? ' · ' + live.bits.join(' · ') : '') + (PENDING ? ' · ' + covN(PENDING.total) + ' pending references (not trades)' : '') + ' · '));
  sm.appendChild(fresh ? el('span', { class: CONS.fail ? 'neg' : 'pos' }, CONS.fail ? CONS.fail + ' of ' + (CONS.pass + CONS.fail) + ' checks FAILED' : 'all ' + CONS.pass + ' checks pass') : el('span', { class: 'muted' }, CONS ? 'full check is for another selection' : 'full check not run'));
  det.appendChild(sm);
  const body = el('div'); det.appendChild(body);
  const draw = () => {
    body.textContent = '';
    const bar = el('p', { class: 'sub' }, fresh ? 'Full check for this selection, run ' + new Date(CONS.at).toLocaleTimeString() + ' (' + (CONS.ms / 1000).toFixed(1) + ' s). It reads the same engines the screens use, in both grouping modes.' : 'The full check recalculates both grouping modes of the Faders table and the Roster for the CURRENT selection (about ' + (CONS ? Math.max(5, Math.round(CONS.ms / 1000)) : 20) + ' s on the whole data). It is not run on every filter click; press the button when the selection is the one you want checked.');
    body.appendChild(bar);
    const run = el('button', { type: 'button', class: 'btn small' }, fresh ? 'Run again' : 'Run the full check for this selection');
    run.addEventListener('click', () => { run.disabled = true; bar.textContent = 'Checking both grouping modes… the page is busy for a moment.'; setTimeout(() => { try { consistencyRun(); } catch (e) { flash('The consistency check stopped: ' + ((e && e.message) || e)); } CONS_OPEN = true; renderConsistency(); }, 40); });
    body.appendChild(run);
    if (fresh) {
      const sv = el('button', { type: 'button', class: 'btn small', style: 'margin-left:6px', title: 'One new CSV: every check, its result, the numbers and examples, with the generation and the selection' }, 'Save as CSV'); sv.addEventListener('click', () => { const stamp = ((DB.gen.manifest || 'unpinned') + '').replace(/[^0-9A-Za-z]+/g, '').slice(0, 15); saveCsvFile('mt4_consistency_' + stamp + '.csv', consCsv()); }); body.appendChild(sv);
      const t = el('table'); const hr = el('tr'); for (const h of ['', 'Check', 'Result']) hr.appendChild(el('th', null, h)); t.appendChild(el('thead')).appendChild(hr); const tb = el('tbody'); t.appendChild(tb);
      for (const r of CONS.rows) { const tr = el('tr'); tr.appendChild(el('td', { class: r.status === 'pass' ? 'pos' : r.status === 'fail' ? 'neg' : 'muted' }, r.status === 'pass' ? 'PASS' : r.status === 'fail' ? 'FAIL' : 'info')); tr.appendChild(el('td', null, r.what)); const td = el('td', null, r.detail); if (r.samples.length) td.appendChild(el('div', { class: 'muted', style: 'font-size:11px' }, r.samples.slice(0, 6).join(' · '))); tr.appendChild(td); tb.appendChild(tr); }
      body.appendChild(t);
    }
  };
  det.addEventListener('toggle', () => { CONS_OPEN = det.open; if (det.open && !body.firstChild) draw(); });
  if (det.open) draw();
  host.appendChild(det);
}
function rosTermsOf(account) {""", name='consistency check')
P.rep("""['Fader population (this selection)', ROS_CTX && ROS_CTX.byAM ? faderPopulation(ROS_CTX.byAM).text : ''],""", """['Fader population (this selection)', ROS_CTX && ROS_CTX.byAM ? faderPopulation(ROS_CTX.byAM).text : ''], ['Dashboard file fingerprint', PAGE_FP ? fpText(PAGE_FP) : 'not computed yet (it is computed a moment after the page opens)'],
    ['Open inventory and activity (columns at the end)', 'An open position belongs to the route named by the master ticket in its own comment (source account + source magic); a position with no usable master belongs to the whole fader and to its unassigned route, never to a sibling route. The open snapshot of an account is current (<= 1 trading hour behind the newest terminal data), behind (<= 24 trading hours, figure kept), stale (more) or unknown (no snapshot): stale and unknown figures are blank here and not shown on the screens. Last trade, last entry and the alive verdict of a route row are those of the ROUTE (its own closed orders and the open positions attributed to it, all loaded data); the whole fader is in its own column. Pending historical references are counts of ticket numbers with no broker record, never trades.'],""", name='workbook: fingerprint and legend rows')
P.save()
