#!/usr/bin/env python3
"""a06 - open positions: what the BUILD recorded about the snapshot it selected for every account (manifest.open.records, private staging builder), kept apart from what the rows say.
Defect found by the independent audit of v162-a (Fix 8): a flat account (a valid newest snapshot with no position row) was indistinguishable from an account whose snapshot is missing: the open file simply has no
row for it, so the page fell back to the collector status order count or to "no evidence". The builder now publishes one record per account (file, collector tag, run id, written time, rows, trailer), flat accounts
included, and the page shows DIFFERENT states: positions in the snapshot / flat (explicit zero from the selected snapshot) / every row already closed / zero observed by the collector status / build record and file
disagree / missing, plus separate behind (1-24 h) and stale (over 24 h) flags that use the thresholds of the Roster. A closed ticket that reappears in the open inventory is listed (not only counted), stays excluded
from open positions and floating P/L, and is exported with the exceptions. Without the records (an older builder) the page behaves as before."""
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from pe import Patch
P = Patch(sys.argv[1])

P.rep("""  DB.openGhost = 0;
  for (const o of best.values()) { DB.openMeta.set(o.account, { lastSeen: o.lastSeen, file: o.file }); for (const r of o.rows) { if (closedK.has(r.account + '|' + r.ticket)) DB.openGhost++; else DB.open.push(r); } }""",
"""  DB.openGhost = 0; DB.openGhostRows = [];
  for (const o of best.values()) { DB.openMeta.set(o.account, { lastSeen: o.lastSeen, file: o.file }); for (const r of o.rows) { if (closedK.has(r.account + '|' + r.ticket)) { DB.openGhost++; if (DB.openGhostRows.length < 5000) DB.openGhostRows.push({ account: r.account, ticket: r.ticket, magic: r.magic, symbol: r.symbol, lastSeen: o.lastSeen, file: o.file }); } else DB.open.push(r); } }""", name='finalizeOpen: list the closed tickets that reappear in the open inventory')

P.between("function openEvidence() {", "function renderOpenEvidence(host, open) {", r"""// the snapshot the BUILD selected for each account (manifest.open.records): a flat account has a record with zero rows, an account without a record is missing from this generation
function openSelection() {
  const m = SOURCE && SOURCE.manifest && SOURCE.manifest.open, out = { present: !!(m && Array.isArray(m.records)), error: m && m.error ? String(m.error) : '', byAccount: new Map(), newest: NaN };
  if (out.present) for (const r of m.records) { const at = parseMT(r.written); out.byAccount.set(String(r.account), Object.assign({}, r, { at, rows: Number.isFinite(+r.rows) && r.rows !== '' && r.rows !== null ? +r.rows : NaN })); if (Number.isFinite(at) && !(at <= out.newest)) out.newest = at; }
  return out;
}
function openEvidence() {
  const key = GEN_KEY(); if (OPEN_EV && OPEN_EV_KEY === key) return OPEN_EV;
  const rowsBy = new Map(); for (const o of DB.open) rowsBy.set(o.account, (rowsBy.get(o.account) || 0) + 1);
  const ghostBy = new Map(); for (const g of (DB.openGhostRows || [])) ghostBy.set(g.account, (ghostBy.get(g.account) || 0) + 1);
  const sel = openSelection();
  const of = DB.files.filter((f) => f.kind === 'open'); const out = { accounts: new Map(), fileReceived: of.length > 0, fileRows: of.reduce((a, f) => a + f.rows, 0), fileNames: of.map((f) => f.name), selection: sel };
  for (const a of DB.accounts.keys()) {
    const st = DB.status.get(a), meta = DB.openMeta.get(a), n = rowsBy.get(a) || 0, gh = ghostBy.get(a) || 0, rec = sel.byAccount.get(a); const ot = st ? parseFloat(st['current orderstotal']) : NaN;
    let state, at = NaN, note;
    const recTxt = rec ? ' · selected file ' + rec.file + (rec.collector ? ' (collector v' + rec.collector + ')' : ' (older collector)') + ', run ' + (rec.runId || 'none (no #END trailer)') + ', written ' + (Number.isFinite(rec.at) ? fmtTime(rec.at) : '?') : '';
    // the build record and the file must describe the same snapshot: a record that says flat next to rows, or N rows next to none, comes from two different builds or a half-written upload
    const mismatch = !!rec && (!Number.isFinite(rec.rows) || rec.rows !== n + gh || (rec.status === 'flat') !== (rec.rows === 0));
    if (mismatch) { state = 'unclear'; at = Number.isFinite(rec.at) ? rec.at : NaN; note = 'the build record and the open-positions file disagree: the manifest says the selected snapshot holds ' + (Number.isFinite(rec.rows) ? rec.rows : '?') + ' position' + (rec.rows === 1 ? '' : 's') + (rec.status ? ' (' + rec.status + ')' : '') + ', the file has ' + (n + gh) + ' for this account: the two do not come from the same build. Nothing is assumed' + recTxt; }
    else if (n) { state = 'rows'; at = meta ? meta.lastSeen : NaN; note = n + ' open position' + (n === 1 ? '' : 's') + ' in the open-positions file (snapshot ' + (Number.isFinite(at) ? fmtTime(at) : '?') + ')' + (gh ? ' · ' + gh + ' more row' + (gh === 1 ? '' : 's') + ' excluded: already closed trades' : '') + recTxt; if (rec && Number.isFinite(rec.at)) at = rec.at; }
    else if (rec && rec.rows === 0) { state = 'flat'; at = rec.at; note = 'zero open positions: the build selected the newest VALID snapshot of this account and it holds no position row (an explicit zero, not a missing file)' + recTxt; }
    else if (rec && gh) { state = 'ghost'; at = rec.at; note = 'the selected snapshot lists ' + gh + ' position' + (gh === 1 ? '' : 's') + ' whose tickets are already closed trades: all were excluded, so no open position is shown for this account' + recTxt; }
    else if (st && Number.isFinite(ot) && Number.isFinite(st.updatedMs)) {
      at = st.updatedMs;
      if (ot === 0) { state = 'zero'; note = 'zero open positions OBSERVED: the collector status of ' + fmtTime(at) + ' reports 0 orders'; }
      else { state = 'unclear'; note = 'the collector status of ' + fmtTime(at) + ' reports ' + ot + ' order' + (ot === 1 ? '' : 's') + ' (positions and pending orders) but the open-positions file has no row for this account: only pending orders, or the inventory is missing / stale'; }
    } else if (sel.present) { state = 'missing'; note = 'the build selected no open snapshot for this account: its open file is missing from this generation (that is not zero positions)'; }
    else { state = 'unknown'; note = 'no open rows and no collector status with an order count: nothing was observed for this account'; }
    // behind / stale are separate flags (the thresholds of the Roster: 1 h and 24 h): a selected snapshot written long before the newest selected snapshot of the generation (collector clocks)
    const lagMs = Number.isFinite(at) && Number.isFinite(sel.newest) ? sel.newest - at : NaN;
    const dated = state === 'rows' || state === 'flat' || state === 'ghost';
    const stale = dated && lagMs > 24 * 3600000, behind = dated && !stale && lagMs > 3600000;
    if (stale) note += ' · STALE: older than the newest snapshot of this generation by ' + fmtDur(lagMs / 1000) + ' (its positions are not shown as figures)'; else if (behind) note += ' · behind the newest snapshot of this generation by ' + fmtDur(lagMs / 1000);
    out.accounts.set(a, { account: a, state, at, rows: n, ordersTotal: ot, note, stale, behind, flag: stale ? 'STALE' : behind ? 'behind' : '', ghost: gh, snap: rec ? rec.file + ' · run ' + (rec.runId || '–') : '' });
  }
  OPEN_EV = out; OPEN_EV_KEY = key; return out;
}
""", name='openEvidence: flat, ghost, missing, mismatch, behind and stale kept apart')

P.between("function renderOpenEvidence(host, open) {", "function renderOpen(host) {", r"""function renderOpenEvidence(host, open) {
  const ev = openEvidence(); const c = { rows: 0, flat: 0, ghost: 0, zero: 0, unclear: 0, missing: 0, unknown: 0, stale: 0, behind: 0 }; for (const x of ev.accounts.values()) { c[x.state]++; if (x.stale) c.stale++; else if (x.behind) c.behind++; }
  const sel = ev.selection;
  host.appendChild(el('p', { class: 'sub' }, 'Open-positions file: ' + (ev.fileReceived ? 'received (' + ev.fileRows.toLocaleString('en-US') + ' rows' + (ev.fileRows ? '' : ', no position rows at all') + ')' : 'NOT received') + ' · accounts with positions ' + c.rows
    + (sel.present ? ' · flat (explicit zero from the selected snapshot) ' + c.flat + ' · snapshot rows all closed ' + c.ghost : '') + ' · zero positions observed (collector status) ' + c.zero + ' · status and file disagree ' + c.unclear
    + (sel.present ? ' · snapshot missing ' + c.missing : '') + ' · behind (1-24 h) ' + c.behind + ' · stale (over 24 h) ' + c.stale + ' · no evidence ' + c.unknown + '. A missing or stale inventory is not the same as zero positions.'
    + (sel.present ? '' : ' (This generation carries no open-selection records: the build that wrote it does not publish them.)') + (sel.error ? ' ' + sel.error : '')));
  if ((DB.openGhost || 0) > 0) host.appendChild(el('p', { class: 'warn' }, '⚠ ' + DB.openGhost + ' open row(s) name a ticket that is ALREADY a closed trade: excluded from open positions and floating P/L, listed in the exceptions export (OPEN_ROW_ALREADY_CLOSED).'));
  if (open) return;
  const rows = [...ev.accounts.values()].map((x) => Object.assign({ key: x.account, terminal: (DB.accounts.get(x.account) || {}).terminal || '' }, x));
  const lab = { rows: 'positions in the file', flat: 'flat (explicit zero)', ghost: 'rows already closed', zero: 'zero observed', unclear: 'status and file disagree', missing: 'snapshot missing', unknown: 'no evidence' };
  table(host, [{ key: 'terminal', label: 'Terminal' }, { key: 'account', label: 'Account' }, { key: 'state', label: 'Evidence', f: (v) => lab[v] || v }, { key: 'flag', label: 'Age flag' }, { key: 'rows', label: 'Open rows', num: true }, { key: 'ghost', label: 'Rows already closed', num: true }, { key: 'ordersTotal', label: 'Status: orders total', num: true, f: (v) => (Number.isFinite(v) ? v : '–') }, { key: 'at', label: 'Observed (server time)', f: fmtTime }, { key: 'snap', label: 'Selected snapshot' }, { key: 'note', label: 'What it means' }],
    rows, { tabId: 'openEvidence', defKey: 'state', defDir: 'desc', exportName: 'open_positions_evidence_per_account' });
}
""", name='renderOpenEvidence: the states, the age flags and the closed-ticket warning')

P.rep("""    { const ev = openEvidence(), all = [...ev.accounts.values()]; const cnt = { rows: 0, zero: 0, unclear: 0, unknown: 0 }; for (const x of all) cnt[x.state]++;
      for (const x of all) if (x.state === 'unclear' && !AUDIT_RETIRED.has(x.account)) f.push(F('warn', x.account, '', x.note));
      f.push(F('info', '', '', 'Open-positions evidence: ' + cnt.rows + ' accounts with positions · ' + cnt.zero + ' with zero positions observed (collector status) · ' + cnt.unclear + ' where status and file disagree · ' + cnt.unknown + ' with no evidence')); }""",
"""    { const ev = openEvidence(), all = [...ev.accounts.values()]; const cnt = { rows: 0, flat: 0, ghost: 0, zero: 0, unclear: 0, missing: 0, unknown: 0, stale: 0, behind: 0 }; for (const x of all) { cnt[x.state]++; if (x.stale) cnt.stale++; else if (x.behind) cnt.behind++; }
      for (const x of all) if ((x.state === 'unclear' || x.state === 'missing' || x.stale) && !AUDIT_RETIRED.has(x.account)) f.push(F('warn', x.account, '', x.note));
      f.push(F('info', '', '', 'Open-positions evidence: ' + cnt.rows + ' accounts with positions · ' + cnt.flat + ' flat (explicit zero from the selected snapshot) · ' + cnt.ghost + ' with rows that are all closed tickets · ' + cnt.zero + ' with zero positions observed (collector status) · ' + cnt.unclear + ' where status and file disagree · ' + cnt.missing + ' with no snapshot · ' + cnt.stale + ' stale (over 24 h behind) · ' + cnt.behind + ' behind (1-24 h) · ' + cnt.unknown + ' with no evidence')); }""", name='audit: the evidence states')
P.rep("""    if (DB.openGhost) f.push(F('info', '', '', DB.openGhost + ' stale open rows were removed on load because the same ticket is already a closed trade'));""",
      """    if (DB.openGhost) { const by = new Map(); for (const g of (DB.openGhostRows || [])) by.set(g.account, (by.get(g.account) || 0) + 1); f.push(F('warn', '', '', DB.openGhost + ' open row(s) were EXCLUDED because the same ticket is already a closed trade (a stale open file or a ticket that came back): ' + [...by].slice(0, 6).map(([a, n]) => a + ' x' + n).join(', ') + (by.size > 6 ? ' …' : ''), (DB.openGhostRows || []).slice(0, 40).map((g) => g.account + ' #' + g.ticket + ' magic ' + g.magic).join('\\n'))); }""", name='audit: a closed ticket in the open inventory is a warning with its tickets')
P.rep("  const known = !!meta || (ev && ev.state === 'zero');", "  const known = !!meta || (ev && (ev.state === 'zero' || ev.state === 'flat' || ev.state === 'ghost'));", name='open snapshot validity: an explicit flat snapshot is a dated, known snapshot')
P.rep("""  for (const u of DB.sync.unmapped) row('UNMAPPED_SOURCE', u.account, '', '', '', '', '', 'The sync lists this account as UNMAPPED' + (u.profile ? ' (' + u.profile + ' PC)' : '') + ': its files are not collected.');""",
      """  for (const u of DB.sync.unmapped) row('UNMAPPED_SOURCE', u.account, '', '', '', '', '', 'The sync lists this account as UNMAPPED' + (u.profile ? ' (' + u.profile + ' PC)' : '') + ': its files are not collected.');
  for (const g of (DB.openGhostRows || [])) row('OPEN_ROW_ALREADY_CLOSED', g.account, g.magic, g.ticket, '', '', '', 'This ticket is a closed trade AND is listed in the open inventory (' + g.file + ', snapshot ' + fmtTime(g.lastSeen) + '): the open row is excluded from open positions and from floating P/L.');
  { const ev = openEvidence(); if (ev.selection.present) for (const x of ev.accounts.values()) { if (x.state === 'missing') row('OPEN_SNAPSHOT_MISSING', x.account, '', '', '', '', '', x.note); else if (x.state === 'unclear' && x.note.startsWith('the build record')) row('OPEN_RECORD_MISMATCH', x.account, '', '', '', '', x.rows, x.note); else if (x.stale) row('OPEN_SNAPSHOT_STALE', x.account, '', '', '', '', x.rows, x.note); } }""", name='exceptions export: closed ticket in the open inventory, missing, mismatched and stale snapshots')
P.save()
