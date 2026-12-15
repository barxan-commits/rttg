#!/usr/bin/env python3
"""Patch 11 for candidate f: ONE definition of the fader population, shown in the Faders tab, the Roster, and both downloads.

  - faderPopulation(byAM): configured faders with closes + observed copy faders (copy orders in the data, no roster entry, settings unknown); configured faders without closes are counted
    apart, so 'N faders' always means the same thing on every screen (526 + 43 = 569 on the 2026-12-13T17:02:03Z generation; 34 configured faders have no closes there).
  - Faders tab: a population line above the table, a 'Roster entry' column (carried into the CSV), a filter (all / configured / observed) and a description that is right for BOTH views.
  - Roster: a population line, two extra choices in Show (configured only / observed only), the observed card is titled 'Observed copy (not in the roster)' (it said 'Observed copy · Observed copy').
  - Roster workbook: a 'Fader population' row on the Info sheet and a last column 'Roster entry'. No existing column moves.
  - Speed: the selection is grouped by account + magic ONCE per selection (curByAM) instead of once per tab render; the Faders tab no longer builds a 700,000-element key array on every render."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pe import Patch

P = Patch(sys.argv[1])

# ---- helpers (after groupBy)
P.rep("""function groupBy(arr, fn) { const m = new Map(); for (const x of arr) { const k = fn(x); let a = m.get(k); if (!a) { a = []; m.set(k, a); } a.push(x); } return m; }
""", """function groupBy(arr, fn) { const m = new Map(); for (const x of arr) { const k = fn(x); let a = m.get(k); if (!a) { a = []; m.set(k, a); } a.push(x); } return m; }
// the selected trades grouped by account|magic, kept for as long as the selection (CUR) is the same array: switching the grouping, sorting or a Show filter does not group 700,000 trades again
let BYAM_CACHE = null;
function curByAM(T) { if (BYAM_CACHE && BYAM_CACHE.T === T) return BYAM_CACHE.m; const m = groupBy(T, (t) => t.account + '|' + t.magic); BYAM_CACHE = { T, m }; return m; }
// the fader population of a selection, ONE definition for the Faders tab, the Roster, both downloads and the consistency check:
// configured faders with closes + observed copy faders (copy orders in the data but no roster entry: settings unknown); configured faders without closes are counted apart
function faderPopulation(byAM) {
  const cfg = new Set(ROSTER ? ROSTER.faders.map((e) => e.a + '|' + e.m) : []); const o = { cfgWith: 0, cfgNoCopy: 0, obsWith: 0, cfgNone: 0, cfgTotal: cfg.size, withCloses: 0, text: '' };
  for (const [k, arr] of byAM) { if (!arr.length) continue; if (cfg.has(k)) { o.cfgWith++; if (!arr.some((t) => faderOf(t).is)) o.cfgNoCopy++; } else if (arr.some((t) => faderOf(t).is)) o.obsWith++; }
  o.withCloses = o.cfgWith + o.obsWith; o.cfgNone = o.cfgTotal - o.cfgWith;
  o.text = o.withCloses + ' faders with closes in this selection = ' + o.cfgWith + ' configured in the roster' + (o.cfgNoCopy ? ' (' + o.cfgNoCopy + ' of them with no recognised copy order)' : '') + ' + ' + o.obsWith + ' observed copy faders (copy orders in the data, no roster entry: settings unknown). ' + o.cfgNone + ' configured faders have no closes in this selection and are not counted.';
  return o;
}
""", name='helpers: curByAM, faderPopulation')
P.rep("const SPLIT = { magic: true, fm: true, nt: true };", "const SPLIT = { magic: true, fm: true, nt: true, pop: '' };", name='SPLIT.pop')

# ---- Faders tab
P.rep("""  const fm = new Set(); for (const t of T) if (faderOf(t).is) fm.add(t.account + '|' + t.magic);
  if (!opt.compact && ROSTER) {
    const present = new Set(T.map(t => t.account + '|' + t.magic));
    for (const e of ROSTER.faders) {
      const key = e.a + '|' + e.m;
      if (present.has(key)) fm.add(key);
    }
    host.appendChild(el('p', {class:'sub'}, 'Includes observed copies and configured faders with closed orders. Rows without recognised copy orders contribute to all-order P&L only.'));
  }
""", """  const all = opt.compact ? groupBy(T, (t) => t.account + '|' + t.magic) : curByAM(T), fm = new Set(); for (const [k, arr] of all) if (arr.some((t) => faderOf(t).is)) fm.add(k);
  let popNote = null;
  if (!opt.compact && ROSTER) {   // configured faders with closes in the selection are listed in BOTH views (also those with no recognised copy order, labelled as such); observed copy faders have copy evidence
    for (const e of ROSTER.faders) { const key = e.a + '|' + e.m; if (all.has(key)) fm.add(key); }
    popNote = host.appendChild(el('p', { class: 'sub' }));
  }
""", name='renderFaders head: population from the cached grouping')
P.rep("""  if (!opt.compact) host.appendChild(el('p', { class: 'sub' }, 'One row per ROUTE = receiver account""", """  if (!opt.compact) host.appendChild(el('p', { class: 'sub' }, (SPLIT.fm ? '' : 'One row per FADER (receiver account + fader magic, all of its masters together; a master trade that was copied is counted once). "One row per route" switches to the route view described next. ') + 'One row per ROUTE = receiver account""", name='description right for both views')
P.rep("""  if (!fm.size) { host.appendChild(el('p', { class: 'muted' }, 'No fader trades in this selection.')); return; }
""", """  if (!fm.size) { if (popNote) popNote.textContent = faderPopulation(all).text; host.appendChild(el('p', { class: 'muted' }, 'No fader trades in this selection.')); return; }
""", name='empty selection keeps the population line')
P.rep("""  const byAM = groupBy(T.filter((t) => fm.has(t.account + '|' + t.magic)), (t) => t.account + '|' + t.magic);
""", """  const byAM = new Map(); for (const [k, arr] of all) if (fm.has(k)) byAM.set(k, arr);   // same keys, same order, same arrays as before: no second pass over every trade
""", name='fader groups from the cached grouping')
P.rep("""  const rows = [];
  for (const [fk, arr0] of byAM) {""", """  let rows = []; const cfgSet = new Set(ROSTER ? ROSTER.faders.map((e) => e.a + '|' + e.m) : []);
  for (const [fk, arr0] of byAM) {""", name='rows: configured set')
P.rep("rows.push({ key: rosKey(er), e: er, arr, terminal: FD_TERM_KEY(a), account: a, magic: m, sa: an,", "rows.push({ key: rosKey(er), e: er, arr, terminal: FD_TERM_KEY(a), account: a, magic: m, pop: cfgSet.has(a + '|' + m) ? 'configured' : 'observed', sa: an,", name='row: pop')
P.rep("""  FD_ROWS = rows;
""", """  const popAll = rows;   // every row of the selection, before the optional Roster-entry filter
  if (!opt.compact && SPLIT.pop === 'cfg') rows = rows.filter((r) => r.pop === 'configured'); else if (!opt.compact && SPLIT.pop === 'obs') rows = rows.filter((r) => r.pop === 'observed');
  if (popNote) popNote.textContent = faderPopulation(all).text + ' Rows: ' + popAll.length + (split ? ' routes' : ' faders') + (rows.length !== popAll.length ? ' · shown after the Roster-entry filter: ' + rows.length : '') + '.';
  FD_ROWS = rows;
""", name='population filter and line')
P.rep("""    { key: 'terminal', label: 'Terminal' }, { key: 'account', label: 'Receiver account' }, { key: 'magic', label: 'Fader (magic)' },
    ...(split ? [""", """    { key: 'terminal', label: 'Terminal' }, { key: 'account', label: 'Receiver account' }, { key: 'magic', label: 'Fader (magic)' },
    { key: 'pop', label: 'Roster entry', title: 'configured = this fader is in the roster file (settings known). observed = copy orders of this magic are in the data but the roster has no entry for it: settings unknown, never invented.' },
    ...(split ? [""", name='column: Roster entry')
P.rep("""    toolbarExtra: opt.compact ? null : (bar) => bar.appendChild(toggleBtn('One row per route', SPLIT.fm, (v) => { SPLIT.fm = v; renderTab(); }, 'On: one row per receiver account + fader magic + source account + master magic. Off = one row per fader (parent tickets are de-duplicated).')),""",
"""    toolbarExtra: opt.compact ? null : (bar) => {
      bar.appendChild(toggleBtn('One row per route', SPLIT.fm, (v) => { SPLIT.fm = v; renderTab(); }, 'On: one row per receiver account + fader magic + source account + master magic. Off = one row per fader (parent tickets are de-duplicated).'));
      const ps = el('select', { title: 'Which faders to list: all of them, only the ones configured in the roster, or only observed copy faders (copy orders in the data, no roster entry, settings unknown)' });
      for (const [v, l] of [['', 'All faders'], ['cfg', 'Configured in the roster'], ['obs', 'Observed copy faders (no roster entry)']]) { const o = el('option', { value: v }, l); if (v === (SPLIT.pop || '')) o.selected = true; ps.appendChild(o); }
      ps.addEventListener('change', () => { SPLIT.pop = ps.value; renderTab(); }); bar.appendChild(ps);
    },""", name='toolbar: population filter')

# ---- Roster
P.rep("n: 'Observed copy', l: 'Observed copy',", "n: 'Observed copy (not in the roster)', l: 'Observed copy',", name='observed entry name')
P.rep("const rosterTitle = (e) => (e.r === 'FADER' ? (e.l || 'Fader') + ' · ' + e.n : e.n);", "const rosterTitle = (e) => (e.r === 'FADER' ? (e._observed ? e.n : (e.l || 'Fader') + ' · ' + e.n) : e.n);   // an observed fader has no roster label: its title was 'Observed copy · Observed copy'", name='observed card title')
P.rep("const byAM = groupBy(T, (t) => t.account + '|' + t.magic), byM = groupBy(T, (t) => t.magic); const observed = ROS.mode === 'faders' ? observedFaderEntries(byAM) : new Map();",
      "const byAM = curByAM(T), byM = ROS.mode === 'history' ? groupBy(T, (t) => t.magic) : new Map(); const observed = ROS.mode === 'faders' ? observedFaderEntries(byAM) : new Map();", name='roster: cached grouping, per-magic grouping only for History')
P.rep("['covok', 'Complete source coverage only']]) { const o = el('option'", "['covok', 'Complete source coverage only']].concat(ROS.mode === 'faders' ? [['cfg', 'Configured in the roster only'], ['obs', 'Observed copy faders only (no roster entry, settings unknown)']] : [])) { const o = el('option'", name='roster: Show choices')
P.rep("else if (ROS.only === 'covok') rows = rows.filter((r) => covFlagsForEntry(r.e).length === 0);", "else if (ROS.only === 'covok') rows = rows.filter((r) => covFlagsForEntry(r.e).length === 0); else if (ROS.only === 'cfg' && ROS.mode === 'faders') rows = rows.filter((r) => !r.e._observed); else if (ROS.only === 'obs' && ROS.mode === 'faders') rows = rows.filter((r) => r.e._observed);", name='roster: Show filter rows')
P.rep("  host.appendChild(el('p', { class: 'ros-sum' }, rows.length + ' listed · '", "  if (ROS.mode === 'faders') host.appendChild(el('p', { class: 'ros-sum' }, 'Population: ' + faderPopulation(byAM).text));\n  host.appendChild(el('p', { class: 'ros-sum' }, rows.length + ' listed · '", name='roster: population line')

# ---- workbook
P.rep("['Roster mode · one row per route', ROS.mode + ' · ' + (ROS.fpm ? 'on' : 'off')],", "['Roster mode · one row per route', ROS.mode + ' · ' + (ROS.fpm ? 'on' : 'off')], ['Fader population (this selection)', ROS_CTX && ROS_CTX.byAM ? faderPopulation(ROS_CTX.byAM).text : ''],", name='workbook: Info population row')
P.rep(".concat(ROS_BLOCK_HEADS, ['What it does'])", ".concat(ROS_BLOCK_HEADS, ['What it does', 'Roster entry'])", name='workbook: last column header')
P.rep("...rosRouteBlock(e, r), e.d || '']; });", "...rosRouteBlock(e, r), e.d || '', e._observed ? 'observed (not in the roster; settings unknown)' : 'configured']; });", name='workbook: last column value')
P.save()
