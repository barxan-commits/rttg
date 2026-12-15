#!/usr/bin/env python3
"""Patch 14 for candidate f: pending historical references (the 803), shown and never added.

A pending reference is a ticket number seen in an EA log or journal for which no broker record (closed or open) has reached the data. It is NOT a trade: no fill, no profit, no loss, never assigned to a
master and never distributed over sources. The page can only keep it visible, so a fader that may have missing history is not presented as a verified winner.

  input     optional CSV (private staging): account, magic_hint (a magic number or 'unknown'), unconfirmed_references. Aggregate counts only, no trades.
  where     Source coverage: one row + a table per account (magic unknown = counted ONCE per account, never on every fader); a fader with a magic hint carries the count on its Roster card as an
            incomplete-coverage flag (so the 'Incomplete source coverage' filter and the exceptions file include it), in the Faders table column 'Pending references (fader)' and in a workbook column;
            the exceptions CSV gets one PENDING_REFERENCES row per fader and per account.
  never     no figure of the page changes when the file is loaded or removed."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pe import Patch

P = Patch(sys.argv[1])

P.rep("""function pickTextFile(accept, then) {""", """// ---------- pending historical references (aggregate counts; never trades) ----------
let PENDING = null, PENDING_REV = 0;
function parsePending(text, name) {
  const rows = parseCSV(text.replace(/^\\ufeff/, '')); if (rows.length < 2) throw new Error('the file has no data rows');
  const idx = headerIndex(rows[0]), need = ['account', 'magic_hint', 'unconfirmed_references'];
  if (need.some((k) => idx[k] === undefined)) throw new Error('the file needs the columns ' + need.join(', ') + ' (found: ' + rows[0].map((h) => h.trim()).join(', ').slice(0, 120) + ')');
  const byAM = new Map(), unknown = new Map(), accounts = new Set(); let total = 0, bad = 0, dup = 0; const seen = new Set();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i], a = (r[idx.account] || '').trim(), h = (r[idx.magic_hint] || '').trim(), n = (r[idx.unconfirmed_references] || '').trim();
    if (!/^\\d+$/.test(a) || !/^\\d+$/.test(n) || !(h === 'unknown' || /^\\d+$/.test(h))) { bad++; continue; }
    const k = a + '|' + h; if (seen.has(k)) { dup++; continue; } seen.add(k);
    accounts.add(a); total += +n; if (h === 'unknown') unknown.set(a, (unknown.get(a) || 0) + +n); else byAM.set(a + '|' + h, +n);
  }
  if (!total) throw new Error('no usable line in the file');
  let identified = 0; for (const v of byAM.values()) identified += v; let unk = 0; for (const v of unknown.values()) unk += v;
  return { name, at: Date.now(), byAM, unknown, accounts, total, identified, unk, bad, dup, rev: ++PENDING_REV };
}
function pickTextFile(accept, then) {""", name='parsePending')

# coverage panel: one row, a table per account
P.rep("""  // staged broker evidence
  { const r = kv('Staged broker evidence',""", """  { const Q = PENDING, r = kv('Pending historical references', Q ? Q.name + ' · ' + covN(Q.total) + ' unconfirmed reference(s) on ' + Q.accounts.size + ' account(s) · tied to a fader by the magic hint: ' + covN(Q.identified) + ' (' + Q.byAM.size + ' fader(s)) · magic unknown: ' + covN(Q.unk) + ' (counted once per account in the table below) · NOT trades: no fill, no profit or loss, never assigned to a master or distributed over sources' + (Q.dup ? ' · ' + Q.dup + ' duplicate line(s) ignored' : '') + (Q.bad ? ' · ' + Q.bad + ' unusable line(s)' : '') : 'none loaded (optional: a CSV with account, magic_hint, unconfirmed_references: ticket numbers seen in EA or journal logs that have no broker record yet. Aggregate counts only.)', Q ? 'neg' : '');
    const b = el('button', { type: 'button', class: 'btn small', title: 'Choose a CSV with the columns account, magic_hint (a magic number or unknown) and unconfirmed_references. The counts are shown next to the faders and accounts they belong to; nothing is added to the data and no figure of the page changes.' }, Q ? 'Load another file…' : 'Load pending references (CSV)…');
    b.addEventListener('click', () => pickTextFile('.csv,.txt,text/csv', (text, name) => { try { PENDING = parsePending(text, name); COV = null; renderSummary(); renderTab(); } catch (e) { flash('That file cannot be used: ' + ((e && e.message) || e)); } })); r.appendChild(b);
    if (Q) { const x = el('button', { type: 'button', class: 'btn small', style: 'margin-left:6px' }, 'Remove'); x.addEventListener('click', () => { PENDING = null; COV = null; renderSummary(); renderTab(); }); r.appendChild(x); } }
  // staged broker evidence
  { const r = kv('Staged broker evidence',""", name='coverage panel row')
P.rep("""  host.appendChild(box);
  if (cv.acc.size) {""", """  host.appendChild(box);
  if (PENDING) {
    const per = new Map(); const slot = (a) => { let o = per.get(a); if (!o) per.set(a, o = { key: a, account: a, terminal: FD_TERM_KEY(a), idn: 0, fad: 0, unk: 0 }); return o; };
    for (const [k, n] of PENDING.byAM) { const o = slot(k.split('|')[0]); o.idn += n; o.fad++; } for (const [a, n] of PENDING.unknown) slot(a).unk += n;
    const rows = [...per.values()].map((o) => Object.assign(o, { tot: o.idn + o.unk, trades: 0 })); const cnt = new Map(); for (const t of DB.trades) cnt.set(t.account, (cnt.get(t.account) || 0) + 1); for (const r of rows) r.trades = cnt.get(r.account) || 0;
    host.appendChild(el('h3', null, 'Pending historical references by account (' + rows.length + ' accounts · ' + covN(PENDING.total) + ' references)'));
    host.appendChild(el('p', { class: 'sub' }, 'Ticket numbers seen in EA / journal logs with no broker record in the data. They are not trades and are in no figure. A magic hint ties them to one fader (shown on that fader); with an unknown magic they are counted here once per account, never on every fader of it, and never distributed over sources.'));
    table(host, [{ key: 'terminal', label: 'Terminal' }, { key: 'account', label: 'Account' }, { key: 'idn', label: 'Tied to a fader', num: true }, { key: 'fad', label: 'Faders / magics named', num: true }, { key: 'unk', label: 'Magic unknown', num: true }, { key: 'tot', label: 'Pending references', num: true }, { key: 'trades', label: 'Closed trades loaded', num: true }],
      rows, { tabId: 'pendingRefs', defKey: 'tot', defDir: 'desc', exportName: 'pending_historical_references_per_account' });
  }
  if (cv.acc.size) {""", name='coverage panel table')

# faders and accounts: flags, column, exceptions, workbook
P.rep("""  if (e._pa && e._pa !== e.a) { const a2 = cv.acc.get(e._pa); if (a2) for (const r of a2.reasons) out.push('source account ' + e._pa + ': ' + r.text); }
  return out;""", """  if (e._pa && e._pa !== e.a) { const a2 = cv.acc.get(e._pa); if (a2) for (const r of a2.reasons) out.push('source account ' + e._pa + ': ' + r.text); }
  if (PENDING && e.r === 'FADER') { const n = PENDING.byAM.get(e.a + '|' + e.m) || 0; if (n) out.push('fader ' + e.m + ': ' + n + ' historical reference(s) pending, no broker record yet (not trades, in no figure; the history of this fader may be incomplete)'); }
  return out;""", name='coverage flag per fader')
P.rep("""  for (const x of STAGED.rejected) row('STAGED_REJECTED',""", """  if (PENDING) { for (const [k, n] of PENDING.byAM) { const [a, m] = k.split('|'); row('PENDING_REFERENCES', a, m, '', '', '', n, 'Historical ticket references seen in EA / journal logs with no broker record yet (' + PENDING.name + '). Not trades: not in any figure, not assigned to a master.'); }
    for (const [a, n] of PENDING.unknown) row('PENDING_REFERENCES_UNKNOWN_MAGIC', a, '', '', '', '', n, 'Historical ticket references of unknown magic with no broker record yet (' + PENDING.name + '). Counted once for the account; never assigned to a fader or master.'); }
  for (const x of STAGED.rejected) row('STAGED_REJECTED',""", name='exceptions rows')
P.rep("""    { key: 'cmasn', label: 'Masters of this fader',""", """    { key: 'cpend', label: 'Pending references (fader)', num: true, title: 'Historical ticket references with a magic hint for this fader and no broker record yet (from the optional pending-references file). They are not trades and are in no figure; blank when no file is loaded. Unknown-magic references are counted once per account on the Files tab.' },
    { key: 'cmasn', label: 'Masters of this fader',""", name='Faders column: pending')
P.rep("""        cbroad: MS ? MS.broad : NaN,""", """        cpend: PENDING ? PENDING.byAM.get(a + '|' + m) || 0 : NaN, cbroad: MS ? MS.broad : NaN,""", name='Faders row: pending')
P.rep("""          cbroad: nan, cbcov: nan,""", """          cpend: PENDING ? PENDING.byAM.get(a + '|' + m) || 0 : nan, cbroad: nan, cbcov: nan,""", name='open-only row: pending')
P.rep(", 'Masters of this fader', 'Master list', 'Master relationship flags'])", ", 'Masters of this fader', 'Master list', 'Master relationship flags', 'Pending historical references (fader)'])", name='workbook: pending header')
P.rep("""MM ? MM.flags.join('; ') : ''])(e.r === 'FADER' && r.n ?""", """MM ? MM.flags.join('; ') : '', PENDING && e.r === 'FADER' ? PENDING.byAM.get(e.a + '|' + e.m) || 0 : null])(e.r === 'FADER' && r.n ?""", name='workbook: pending value')
P.save()
