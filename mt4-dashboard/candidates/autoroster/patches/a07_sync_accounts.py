#!/usr/bin/env python3
"""a07 - sync health: one record per (terminal label, account), never per label alone.
Defect found by the independent audit of v162-a (Fix 7): the health model is keyed by the terminal LABEL. Two accounts that share a label (a re-login on the same terminal, a replacement line added to the account
map next to the old one) were folded into ONE record: the account of the first report ingested stayed, the worse status of the two stood, so an old account's SOURCE NOT DISCOVERED could be shown against the new
account that syncs fine (or the failure of one of them was hidden), and the result depended on the order the files were read.
Now every report is stored under (label, account). When a label carries more than one account, the account whose report is newest holds the plain label (the Experts/Journal logs belong to that label folder, so they stay
with the account that is running); a tie inside one sync run goes to the account the sync could find (a failing source is not the running one), then to the larger account number. The other accounts appear as
"<label> (<account>)" with their own status. The legacy reading (SYNC_FIX = false) is untouched."""
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from pe import Patch
P = Patch(sys.argv[1])

P.rep("health: [], sync: { terminals: new Map(), identity: new Map(), unmapped: [] }, pointValue", "health: [], sync: { terminals: new Map(), identity: new Map(), unmapped: [], raw: new Map() }, pointValue", name='DB.sync keeps the raw (label, account) records')

P.rep("""function upsertSync(term, info) {
  if (!SYNC_FIX) return upsertSyncV161(term, info);   // legacy sync reading: exactly v161-f
  const u = syncUtcMs(info.runUtc), l = parseMT(info.run), status = info.status || 'OK';
  const prev = DB.sync.terminals.get(term);
  if (!prev) { DB.sync.terminals.set(term, {""", """// one report of one (label, account) record into DB.sync.raw: the reconciliation of a04 (newer report wins, an older one never overrides it, the same run keeps the worse state)
function upsertSyncOne(term, info) {
  const u = syncUtcMs(info.runUtc), l = parseMT(info.run), status = info.status || 'OK';
  const prev = DB.sync.raw.get(term);
  if (!prev) { DB.sync.raw.set(term, {""", name='upsertSync body becomes the per-record reconciliation')

P.rep("function ingestSync(text, label) {", r"""function upsertSync(term, info) {
  if (!SYNC_FIX) return upsertSyncV161(term, info);   // legacy sync reading: exactly v161-f
  if (!DB.sync.raw) DB.sync.raw = new Map();   // a caller (a test, an older loader) that built DB.sync without the raw records
  const acc = String(info.account || '');
  upsertSyncOne(term + '|' + acc, info);
  const r = DB.sync.raw.get(term + '|' + acc); r.label = term; if (acc) r.account = acc;
  syncRegroup(term);
}
// the records of one label -> the keys the health model reads (DB.sync.terminals): the account with the newest report holds the plain label, the others are "<label> (<account>)"
function syncRegroup(label) {
  const recs = []; for (const r of DB.sync.raw.values()) if (r.label === label) recs.push(r);
  for (const k of [...DB.sync.terminals.keys()]) { const g = DB.sync.terminals.get(k); if (g && g.label === label) DB.sync.terminals.delete(k); }
  const named = recs.filter((r) => r.account), bare = recs.filter((r) => !r.account);
  if (!named.length) { for (const r of bare) { r.terminal = label; DB.sync.terminals.set(label, r); } return; }   // a report that names no account stands alone only when no other report names one
  const at = (r) => (Number.isFinite(r.u) ? r.u : Number.isFinite(r.l) ? r.l : -Infinity), newest = Math.max(...named.map(at));
  named.sort((x, y) => { const nx = at(x) >= newest - SYNC_TIE ? 0 : 1, ny = at(y) >= newest - SYNC_TIE ? 0 : 1; return nx - ny || syncRank(x.status) - syncRank(y.status) || at(y) - at(x) || (x.account < y.account ? 1 : x.account > y.account ? -1 : 0); });
  named.forEach((r, i) => { r.terminal = i === 0 ? label : label + ' (' + r.account + ')'; r.shared = named.length > 1 ? label : ''; DB.sync.terminals.set(r.terminal, r); });
}
function ingestSync(text, label) {""", name='upsertSync keys by (label, account) and regroups the label')

# 3. the label guard of the patched sync scripts: "STATUS: LABEL MISMATCH - NO FILES COPIED" (per terminal) and labelmismatch=1 (PC summary) are a failure, with advice that does not tell anyone to change the account number
P.rep("""    if (/SOURCE_NOT_DISCOVERED/i.test(rest)) status = 'SOURCE NOT DISCOVERED';
    else { const mm = /mismatches=(\\d+)/.exec(rest); if (mm && +mm[1] > 0) status = mm[1] + ' file mismatches'; }""",
"""    if (/SOURCE_NOT_DISCOVERED/i.test(rest)) status = 'SOURCE NOT DISCOVERED';
    else if (/\\blabelmismatch=1\\b/i.test(rest)) status = 'LABEL MISMATCH - NO FILES COPIED';
    else { const mm = /mismatches=(\\d+)/.exec(rest); if (mm && +mm[1] > 0) status = mm[1] + ' file mismatches'; }""", name='summary line: the label guard flag is a failure')
P.rep("""function healthAdvice(r) {
""", """function healthAdvice(r) {
  if (/LABEL MISMATCH/i.test(r.sync)) return 'The sync found collector files of account ' + (r.account || '?') + ' but the label of this terminal in the account map is not the label the collector writes into its file names, so NOTHING was copied. Use the label exactly as it appears in the file names in MQL4\\\\Files\\\\GPT_REPORTS (for example Terminal_8): do not add the account number to it.' + (r.syncDetail ? ' ' + r.syncDetail : '');
""", name='advice for a label mismatch')

P.save()
