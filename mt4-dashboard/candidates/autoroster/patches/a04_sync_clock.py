#!/usr/bin/env python3
"""a04 - sync health: an explicit failure is never hidden by a clock comparison, reports are reconciled by the time they were written, and a PC's age is labelled on its own.
Regression found in v161-f: buildHealthRows compared the newest "Run" of one PC with another PC's (HOME 09:27:36 against VPS 08:47:14 = "40 minutes") although both are LOCAL clocks with no UTC offset,
and then hid the failures of the PC it called behind (VPS Terminal_2 and Terminal_9 showed as Inactive, only HOME's two failures were counted). Also, upsertSync let the last report ingested overwrite the run time and
could not clear a failure once a later success arrived, so the result depended on the order of the files.
The corrections do NOT depend on the automatic-roster switch: they run unless the separate legacy reading (SYNC_FIX = false, Files tab) is chosen, which runs the v161-f functions unchanged. Turning the roster off therefore keeps the corrected sync health."""
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from pe import Patch
P = Patch(sys.argv[1])

# 1. reconcile reports of one terminal by the time they were written (the v161-f function stays, renamed, for the switch-off path)
P.rep("""function upsertSync(term, info) {
  const prev = DB.sync.terminals.get(term) || { terminal: term, account: '', status: 'OK', detail: '', profile: '', run: '' };
  if (info.account) prev.account = info.account;
  if (info.profile) prev.profile = info.profile;
  if (info.run) prev.run = info.run;
  if (syncRank(info.status) >= syncRank(prev.status)) { prev.status = info.status || prev.status; if (info.detail) prev.detail = info.detail; }
  DB.sync.terminals.set(term, prev);
}
""", """function upsertSyncV161(term, info) {
  const prev = DB.sync.terminals.get(term) || { terminal: term, account: '', status: 'OK', detail: '', profile: '', run: '' };
  if (info.account) prev.account = info.account;
  if (info.profile) prev.profile = info.profile;
  if (info.run) prev.run = info.run;
  if (syncRank(info.status) >= syncRank(prev.status)) { prev.status = info.status || prev.status; if (info.detail) prev.detail = info.detail; }
  DB.sync.terminals.set(term, prev);
}
// Reports of one sync run are stamped seconds apart (the summary at its end, a terminal's own report at its start): inside this gap two reports are the same run.
const SYNC_TIE = 5 * 60000;
// A PC writes its LOCAL time with no UTC offset, so another PC's local time says nothing about who is behind. Only a UTC stamp (the updated sync scripts write one)
// or a gap larger than any time-zone offset (28 h) can say that a PC has stopped.
const SYNC_CLOCK_SPAN = 28 * 3600000;
const syncUtcMs = (s) => { const m = /^(\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d)(?:\\.\\d+)?Z$/.exec(String(s || '').trim()); return m ? Date.parse(m[1] + 'Z') : NaN; };
function upsertSync(term, info) {
  if (!SYNC_FIX) return upsertSyncV161(term, info);   // legacy sync reading: exactly v161-f
  const u = syncUtcMs(info.runUtc), l = parseMT(info.run), status = info.status || 'OK';
  const prev = DB.sync.terminals.get(term);
  if (!prev) { DB.sync.terminals.set(term, { terminal: term, account: info.account || '', status, detail: info.detail || '', profile: info.profile || '', run: info.run || '', runUtc: info.runUtc || '', u, l, reports: 1, older: 0 }); return; }
  prev.reports++;
  if (info.profile && !prev.profile) prev.profile = info.profile;
  // order the two reports on a clock both carry: UTC when both have it, otherwise the same PC's own clock (an unknown PC counts as the same)
  const sameClock = !info.profile || !prev.profile || info.profile === prev.profile;
  let d = NaN;
  if (Number.isFinite(u) && Number.isFinite(prev.u)) d = u - prev.u; else if (Number.isFinite(l) && Number.isFinite(prev.l) && sameClock) d = l - prev.l;
  if (d > SYNC_TIE) {   // a newer report replaces what the older run said, a success included (a later success clears only the terminal it names)
    prev.status = status; prev.detail = info.detail || ''; prev.run = info.run || ''; prev.runUtc = info.runUtc || ''; prev.u = u; prev.l = l; if (info.account) prev.account = info.account;
  } else if (d < -SYNC_TIE) { prev.older++; }   // an older report never overrides a newer one (an August success cannot clear a December failure)
  else {   // the same run, or reports that cannot be ordered: the worse state stands
    if (syncRank(status) >= syncRank(prev.status)) { prev.status = status; if (info.detail) prev.detail = info.detail; if (info.account && !prev.account) prev.account = info.account; }
    if (Number.isFinite(l) && !(l <= prev.l)) { prev.l = l; prev.run = info.run; }
    if (Number.isFinite(u) && !(u <= prev.u)) { prev.u = u; prev.runUtc = info.runUtc; }
  }
}
""", name='upsertSync reconciles by the time of the report')

# 2. ingest: the UTC stamps, the profile of a terminal's own report, and an order-independent list of unmapped accounts
P.rep("""      if (/^UNMAPPED$/i.test(m[1])) { if (!DB.sync.unmapped.some((u) => u.account === m[2])) DB.sync.unmapped.push({ account: m[2], profile }); }
      else DB.sync.identity.set(m[1], m[2]);""",
"""      if (/^UNMAPPED$/i.test(m[1])) {
        if (!SYNC_FIX) { if (!DB.sync.unmapped.some((u) => u.account === m[2])) DB.sync.unmapped.push({ account: m[2], profile }); }
        else {
          const o = DB.sync.unmapped.find((u) => u.account === m[2]);
          if (!o) { DB.sync.unmapped.push({ account: m[2], profile }); DB.sync.unmapped.sort((a, b) => (a.account < b.account ? -1 : a.account > b.account ? 1 : 0)); }
          else if (profile && !(o.profile || '').split('+').includes(profile)) o.profile = (o.profile ? o.profile.split('+') : []).concat(profile).sort().join('+');   // the same account named by both PCs: both are kept
        }
      }
      else DB.sync.identity.set(m[1], m[2]);""", name='unmapped accounts: order independent')
P.rep("""    upsertSync(logical, { account: field(/^Expected account:\\s*(\\d+)/i) || field(/^Account:\\s*(\\d+)/i), status: field(/^STATUS:\\s*(.+)$/i) || 'OK', detail: field(/^Hint:\\s*(.+)$/i), run: field(/^Run started:\\s*(.+)$/i) });""",
"""    upsertSync(logical, { account: field(/^Expected account:\\s*(\\d+)/i) || field(/^Account:\\s*(\\d+)/i), status: field(/^STATUS:\\s*(.+)$/i) || 'OK', detail: field(/^Hint:\\s*(.+)$/i), run: field(/^Run started:\\s*(.+)$/i), runUtc: field(/^Run started UTC:\\s*(.+)$/i), profile: SYNC_FIX ? field(/^Sync profile:\\s*(.+)$/i) : '' });""", name='terminal report: UTC stamp and profile')
P.rep("""  const profile = field(/^Sync profile:\\s*(.+)$/i), run = field(/^Run:\\s*(.+)$/i);""",
      """  const profile = field(/^Sync profile:\\s*(.+)$/i), run = field(/^Run:\\s*(.+)$/i), runUtc = field(/^Run UTC:\\s*(.+)$/i);""", name='summary: UTC stamp')
P.rep("""    upsertSync(m[1], { account: m[2], status, profile, run });""", """    upsertSync(m[1], { account: m[2], status, profile, run, runUtc });""", name='summary: pass the UTC stamp')

# 3. health: PCs are judged on their own clock; an explicit failure is never hidden (the v161-f block stays verbatim for the switch-off path)
P.rep("""  const runOf = (r) => { const sy = DB.sync.terminals.get(r.terminal); return sy ? parseMT(sy.run) : NaN; };
  const profOf = (r) => { const sy = DB.sync.terminals.get(r.terminal); return sy && sy.profile ? sy.profile : ''; };
  const profRun = new Map(); let newestRun = -Infinity;
  for (const r of rows) { const run = runOf(r); if (!Number.isFinite(run)) continue; const k = profOf(r) || r.terminal; if (!(run <= profRun.get(k))) profRun.set(k, run); if (run > newestRun) newestRun = run; }
  for (const r of rows) { const run = profRun.get(profOf(r) || r.terminal); r.syncOld = Number.isFinite(run) && Number.isFinite(newestRun) && newestRun - run > 25 * 60000; r.syncBad = SYNC_BAD(r.sync) && !r.syncOld; }
""", """  if (!SYNC_FIX) {   // legacy sync reading: exactly v161-f
  const runOf = (r) => { const sy = DB.sync.terminals.get(r.terminal); return sy ? parseMT(sy.run) : NaN; };
  const profOf = (r) => { const sy = DB.sync.terminals.get(r.terminal); return sy && sy.profile ? sy.profile : ''; };
  const profRun = new Map(); let newestRun = -Infinity;
  for (const r of rows) { const run = runOf(r); if (!Number.isFinite(run)) continue; const k = profOf(r) || r.terminal; if (!(run <= profRun.get(k))) profRun.set(k, run); if (run > newestRun) newestRun = run; }
  for (const r of rows) { const run = profRun.get(profOf(r) || r.terminal); r.syncOld = Number.isFinite(run) && Number.isFinite(newestRun) && newestRun - run > 25 * 60000; r.syncBad = SYNC_BAD(r.sync) && !r.syncOld; }
  } else {
  // Each PC is judged on its own newest report; it is called behind another PC only on a UTC stamp (over 25 minutes) or a gap larger than any time-zone offset. Two local clocks with no UTC offset
  // prove nothing (HOME 09:27 against VPS 08:47 is not "40 minutes behind"): then the age is shown as unknown. An explicit failure (SOURCE NOT DISCOVERED, file mismatches) is NEVER hidden by this:
  // the PC's age is a separate label next to it.
  const pcs = new Map();
  for (const r of rows) {
    const sy = DB.sync.terminals.get(r.terminal); if (!sy) continue; const k = sy.profile || r.terminal; let o = pcs.get(k);
    if (!o) pcs.set(k, o = { key: k, profile: sy.profile || '', u: NaN, l: NaN, run: '', runUtc: '' });
    if (Number.isFinite(sy.u) && !(sy.u <= o.u)) { o.u = sy.u; o.runUtc = sy.runUtc; }
    if (Number.isFinite(sy.l) && !(sy.l <= o.l)) { o.l = sy.l; o.run = sy.run; }
  }
  const pcAll = [...pcs.values()], newestU = Math.max(-Infinity, ...pcAll.map((o) => o.u).filter(Number.isFinite)), newestL = Math.max(-Infinity, ...pcAll.map((o) => o.l).filter(Number.isFinite));
  const pcBehind = (o) => (Number.isFinite(o.u) && Number.isFinite(newestU) ? newestU - o.u > 25 * 60000 : Number.isFinite(o.l) && Number.isFinite(newestL) && newestL - o.l > SYNC_CLOCK_SPAN ? true : (pcAll.length < 2 ? false : null));
  const stampText = (u, utc, l, run) => (Number.isFinite(u) ? String(utc).replace('T', ' ').replace(/(\\.\\d+)?Z$/, ' UTC') : Number.isFinite(l) ? run + ' (PC clock, no UTC offset)' : '');
  for (const r of rows) {
    const sy = DB.sync.terminals.get(r.terminal), o = sy ? pcs.get(sy.profile || r.terminal) : null, behind = o ? pcBehind(o) : false;
    r.syncOld = behind === true; r.syncClockKnown = behind !== null; r.syncBad = SYNC_BAD(r.sync);
    r.syncRunText = sy ? stampText(sy.u, sy.runUtc, sy.l, sy.run) : '';
    r.syncAge = o ? (o.profile || 'PC') + ': newest report ' + stampText(o.u, o.runUtc, o.l, o.run) + (behind === true ? ' · behind the other PC(s)' : behind === null ? ' · its age against the other PC(s) is unknown (no UTC stamp)' : '') : '';
  }
  }
""", name='buildHealthRows: per-PC age, failures never hidden')

# 4. what the person sees: the age label next to the failure, in the table, the coverage list and the export (nothing is added while the switch is off)
P.rep("""    { key: 'sync', label: 'Sync', render: (td, v, r) => { td.textContent = v || '–'; if (r.syncDetail) td.title = r.syncDetail; } },
    { key: 'todo', label: 'What to do' },""",
"""    { key: 'sync', label: 'Sync', render: (td, v, r) => { td.textContent = v || '–'; if (r.syncDetail) td.title = r.syncDetail; } },
    ...(SYNC_FIX ? [{ key: 'syncRunText', label: 'Last sync report', render: (td, v, r) => { td.textContent = v || '–'; if (r.syncAge) td.title = r.syncAge; } }] : []),
    { key: 'todo', label: 'What to do' },""", name='health table: last sync report column')
P.rep("""  if (r.syncBad) return 'Sync problem: ' + r.sync + '. Run AutoSync again on ' + (r.machine || 'its PC') + '.';""",
      """  if (r.syncBad) return 'Sync problem: ' + r.sync + '. Run AutoSync again on ' + (r.machine || 'its PC') + '.' + (r.syncOld ? ' Its PC has not reported recently.' : '');""", name='advice')
P.rep("""    if (r.syncBad) { notSyncing++; add(r.account, 'notsyncing', 'not syncing: ' + r.sync + (r.syncDetail ? ' (' + r.syncDetail + ')' : '')); }""",
      """    if (r.syncBad) { notSyncing++; add(r.account, 'notsyncing', 'not syncing: ' + r.sync + (r.syncDetail ? ' (' + r.syncDetail + ')' : '') + (r.syncAge ? ' · ' + r.syncAge : '')); }""", name='coverage note')
P.rep("""row('NOT_SYNCING', r.account, '', '', '', '', '', r.terminal + ': ' + r.sync + (r.syncDetail ? ' (' + r.syncDetail + ')' : ''));""",
      """row('NOT_SYNCING', r.account, '', '', '', '', '', r.terminal + ': ' + r.sync + (r.syncDetail ? ' (' + r.syncDetail + ')' : '') + (r.syncAge ? ' · ' + r.syncAge : ''));""", name='exception export')
# 5. a failure on a terminal that has also been silent for over a day is a stopped or re-logged terminal, not a fresh outage: said in the advice, never used to hide the failure
P.rep("""    r.idle = !r.syncBad && (r.syncOld || ((Number.isFinite(newestSnap) || Number.isFinite(newestLog)) && quietSnap && quietLog));""",
      """    r.idle = !r.syncBad && (r.syncOld || ((Number.isFinite(newestSnap) || Number.isFinite(newestLog)) && quietSnap && quietLog));
    r.syncQuiet = SYNC_FIX && r.syncBad && quietSnap && quietLog;""", name='failing and silent')
P.rep("""otherwise attach HistoryExporter_AUTOID_v2 to one chart once.';""",
      """otherwise attach HistoryExporter_AUTOID_v2 to one chart once.' + (r.syncQuiet ? ' No snapshot or log for over a day: the terminal has probably stopped or now runs another login, and the AutoSync map still lists this account.' : '');""", name='advice for a silent terminal')
P.save()
