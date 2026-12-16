#!/usr/bin/env python3
"""Patch 18 for candidate f: pending historical references are recomputed on every generation, never carried over.

What was wrong. The optional counts file (account, magic_hint, unconfirmed_references) was shown as it was loaded: its total (803 for the file of 13 Dec) kept being shown after 633 of the references
had been published, and a per-fader count of an older file was shown next to figures of a newer generation. An unavailable file looked like zero.

What it does now.
  current figure   the reference list ("Reference ledger": account + ticket) is looked up in the loaded trades on every generation: a ticket that is in the data is not pending any more. The page shows
                   how many are still absent (by account + ticket), not what an old file says. No reference list loaded -> "not checked".
  counts file      optional; it only adds the MAGIC HINT (which fader a reference most likely belongs to). It is used for an account only when it carries the stamp of this generation (a line
                   "# generation 2026-12-15T21:02:05Z" or a column "generation") or, with a reference list loaded, when its total for that account equals what the reference list says is absent now.
                   A file stamped for another generation shows its date and is left out of every total and every fader. A file with no stamp and no reference list is "not checked".
  unknown          never zero: a fader of an account whose counts cannot be used shows "not checked" (table, CSV, workbook), not 0.
  where            Source coverage row and per-account table, Faders column, Roster card flag, exceptions file (PENDING_NOT_CHECKED, PENDING_COUNTS_NOT_USED ...), consistency box, Roster workbook, header line.

Also here: a column may carry "na" (text for a number that is not available); the table cell and the CSV cell then show that text instead of "NaN" / an empty cell."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pe import Patch

P = Patch(sys.argv[1])

# ---------------------------------------------------------------- table(): a column can name what its unavailable numbers are called
P.rep(r"""      if (c.render) c.render(td, v, r); else td.textContent = c.f ? c.f(v) : (v ?? '');
      tr.appendChild(td);""", r"""      if (c.render) c.render(td, v, r);
      else if (typeof v === 'number' && !Number.isFinite(v) && (c.na !== undefined || !c.f)) { td.textContent = c.na !== undefined ? c.na : ''; if (c.na) td.classList.add('muted'); }   // a number that is not available is named (c.na) or blank, never "NaN"; a column with its own formatter keeps it
      else td.textContent = c.f ? c.f(v) : (v ?? '');
      tr.appendChild(td);""", name='table cell: na')
P.rep(r"""    if (v === null || v === undefined) return '';
    if (isT(c)) return Number.isFinite(v) ? fmtTimeS(v) : v;""", r"""    if (v === null || v === undefined) return '';
    if (c.na !== undefined && typeof v === 'number' && !Number.isFinite(v)) return c.na;   // "not checked" / "unavailable": the file says what the empty cell would have hidden
    if (isT(c)) return Number.isFinite(v) ? fmtTimeS(v) : v;""", name='csv cell: na')

# ---------------------------------------------------------------- the model
P.between(r"""// ---------- pending historical references (aggregate counts; never trades) ----------
let PENDING = null, PENDING_REV = 0;
function parsePending(text, name) {""", r"""function pickTextFile(accept, then) {""", r"""// ---------- pending historical references: ticket references with no broker record yet (never trades) ----------
// The CURRENT figure is recomputed on every generation from the reference list (Reference ledger: account + ticket): a ticket that is in the loaded trades is not pending any more.
// The optional counts file (account, magic_hint, unconfirmed_references) only adds the MAGIC HINT. It is used for an account only when it carries the stamp of this generation, or, with a
// reference list loaded, when its total for that account equals what the reference list says is absent now. A file of another generation shows its date and is left out of every total.
// Not checked, unknown or unavailable is never zero.
let PENDING = null, PENDING_REV = 0, PM = null;
const genDigits = (s) => String(s || '').replace(/\D+/g, '').slice(0, 14);   // 2026-12-15T21:02:05Z -> 20261215210205
const genText = (d) => (d && d.length >= 14 ? d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6, 8) + ' ' + d.slice(8, 10) + ':' + d.slice(10, 12) + ':' + d.slice(12, 14) + ' UTC' : '');
function parsePending(text, name) {
  let t = text.replace(/^﻿/, ''), stamp = '';
  for (;;) {   // optional leading comment lines: "# generation 2026-12-15T21:02:05Z" names the generation the counts belong to
    const m = /^[ \t]*#([^\r\n]*)(?:\r?\n|$)/.exec(t); if (!m) break;
    const g = /(?:generation|manifest|snapshot)\D*(\d{4}-?\d{2}-?\d{2}[T ]\d{2}:?\d{2}:?\d{2})/i.exec(m[1]); if (g && !stamp) stamp = genDigits(g[1]);
    t = t.slice(m[0].length);
  }
  const rows = parseCSV(t); if (rows.length < 2) throw new Error('the file has no data rows');
  const idx = headerIndex(rows[0]), need = ['account', 'magic_hint', 'unconfirmed_references'];
  if (need.some((k) => idx[k] === undefined)) throw new Error('the file needs the columns ' + need.join(', ') + ' (found: ' + rows[0].map((h) => h.trim()).join(', ').slice(0, 120) + ')');
  const byAM = new Map(), unknown = new Map(), tot = new Map(), accounts = new Set(), stamps = new Set(); let total = 0, bad = 0, dup = 0; const seen = new Set();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i], a = (r[idx.account] || '').trim(), h = (r[idx.magic_hint] || '').trim(), n = (r[idx.unconfirmed_references] || '').trim();
    if (!/^\d+$/.test(a) || !/^\d+$/.test(n) || !(h === 'unknown' || /^\d+$/.test(h))) { bad++; continue; }
    const k = a + '|' + h; if (seen.has(k)) { dup++; continue; } seen.add(k);
    if (idx.generation !== undefined) { const s = genDigits(r[idx.generation]); if (s) stamps.add(s); }
    accounts.add(a); total += +n; tot.set(a, (tot.get(a) || 0) + +n); if (h === 'unknown') unknown.set(a, (unknown.get(a) || 0) + +n); else byAM.set(a + '|' + h, +n);
  }
  if (!total) throw new Error('no usable line in the file');
  if (stamps.size === 1 && !stamp) stamp = [...stamps][0];
  const mixed = stamps.size > 1 || (stamps.size === 1 && !!stamp && !stamps.has(stamp)); if (mixed) stamp = '';   // lines that name different generations name none
  const nm = /(\d{4})-?(\d{2})-?(\d{2})[T_ -]?(\d{2})(\d{2})(\d{2})Z/.exec(name || ''), tm = /(?:^|[^0-9])(\d{2})(\d{2})(\d{2})Z/.exec(name || '');
  const nameAt = nm ? nm[1] + '-' + nm[2] + '-' + nm[3] + ' ' + nm[4] + ':' + nm[5] + ':' + nm[6] + ' UTC' : tm ? tm[1] + ':' + tm[2] + ':' + tm[3] + ' UTC, no date in the name' : '';
  let identified = 0; for (const v of byAM.values()) identified += v; let unk = 0; for (const v of unknown.values()) unk += v;
  return { name, at: Date.now(), byAM, unknown, tot, accounts, total, identified, unk, bad, dup, stamp, mixed, nameAt, rev: ++PENDING_REV };
}
const pendingKey = () => (LEDGER ? LEDGER.rev : 0) + ':' + (PENDING ? PENDING.rev : 0);
// state: none (no reference list, no usable file: not checked) | ledger (reference list only) | verified | partly | mismatch (file vs reference list, per account) | older (file stamped for another generation)
//        | stamped (file stamped for this generation, no reference list) | unstamped (file without stamp, no reference list: not checked)
function pendingModel() {
  const key = GEN_KEY() + '|' + pendingKey() + '|' + STAGED.rev;
  if (PM && PM.key === key) return PM;
  const lc = ledgerCheck(), Q = PENDING, gen = genDigits(DB.gen && DB.gen.manifest);
  const M = { key, lc, Q, gen, other: !!(Q && Q.stamp && gen && Q.stamp !== gen), stampOk: !!(Q && Q.stamp && gen && Q.stamp === gen), rows: [], used: 0, unused: 0, tied: 0, unkN: 0, state: 'none', current: NaN };
  const now = (a) => (lc ? ((lc.per.get(a) || {}).absent || 0) : NaN);
  M.usable = (a) => !!Q && !M.other && (lc ? (Q.tot.get(a) || 0) === now(a) : M.stampOk);
  const accs = new Set(); if (Q) for (const a of Q.accounts) accs.add(a); if (lc) for (const [a, o] of lc.per) if (o.absent) accs.add(a);
  for (const a of [...accs].sort()) {
    const file = Q ? Q.tot.get(a) || 0 : NaN, ok = M.usable(a); let idn = 0; if (Q) for (const [k, n] of Q.byAM) if (k.startsWith(a + '|')) idn += n;
    const unk = Q ? Q.unknown.get(a) || 0 : NaN;
    const why = !Q || ok ? '' : M.other ? 'the file is stamped for generation ' + genText(Q.stamp) : lc ? 'the file lists ' + file + ' and the reference list says ' + now(a) + ' still absent' : 'no reference list is loaded and the file has no stamp of this generation';
    M.rows.push({ key: a, account: a, now: now(a), file, idn, unk, ok, why });
    if (Q && file) { if (ok) { M.used++; M.tied += idn; M.unkN += unk; } else M.unused++; }
  }
  M.state = !Q ? (lc ? 'ledger' : 'none') : M.other ? 'older' : lc ? (M.unused ? (M.used ? 'partly' : 'mismatch') : 'verified') : M.stampOk ? 'stamped' : 'unstamped';
  M.current = lc ? lc.absent : M.state === 'stamped' ? Q.total : NaN;
  PM = M; return M;
}
const pendingUsable = (a) => pendingModel().usable(a);
const pendingFader = (a, m) => (pendingUsable(a) ? PENDING.byAM.get(a + '|' + m) || 0 : NaN);   // NaN = not checked: never zero
function pendingRowText(M) {
  const Q = M.Q, lc = M.lc, g = genText(M.gen) || 'this generation';
  const dated = Q ? Q.name + ' (' + (Q.stamp ? 'stamped for ' + genText(Q.stamp) : Q.nameAt ? 'name says ' + Q.nameAt : 'no date in the file') + ')' : '';
  if (M.state === 'none') return 'not checked: no reference list is loaded, so the page cannot say which references are still absent on this generation (' + g + ')';
  if (M.state === 'unstamped') return 'not checked: counts file ' + dated + ' lists ' + covN(Q.total) + ' reference(s), but no reference list is loaded and the file has no stamp of this generation (' + g + '), so it is used nowhere';
  const bits = [];
  if (lc) bits.push(covN(lc.absent) + ' of ' + covN(lc.n) + ' reference(s) of the reference list are still absent on this generation (' + g + ')' + (lc.absent ? ' on ' + M.rows.filter((r) => r.now > 0).length + ' account(s)' : '') + ', recomputed by account + ticket');
  if (M.state === 'ledger') bits.push('no counts file loaded: counted per account, not per fader');
  else if (M.state === 'verified') bits.push('counts file ' + dated + ' equals the reference list on all ' + M.used + ' account(s): ' + covN(M.tied) + ' tied to a fader by the magic hint, ' + covN(M.unkN) + ' of unknown magic (counted once per account)');
  else if (M.state === 'partly') bits.push('counts file ' + dated + ' used for ' + M.used + ' account(s), NOT used for ' + M.unused + ' account(s) where its total differs from the reference list on this generation (their faders show "not checked")');
  else if (M.state === 'mismatch') bits.push('counts file ' + dated + ' matches no account on this generation: not used (faders show "not checked")');
  else if (M.state === 'older') bits.push('counts file ' + dated + ' is for another generation (this one is ' + g + '): left out of every total and every fader' + (lc ? '' : ' · not checked'));
  else if (M.state === 'stamped') bits.push(covN(Q.total) + ' reference(s) on ' + Q.accounts.size + ' account(s) listed by counts file ' + dated + ' for this generation (' + covN(M.tied) + ' tied to a fader, ' + covN(M.unkN) + ' of unknown magic); no reference list is loaded, so this is the file\'s count, not recomputed by account + ticket');
  return bits.join(' · ') + ' · not trades: in no figure, never assigned to a master or spread over sources';
}
function pendingChip() {
  const M = pendingModel(); if (M.state === 'none') return '';
  return Number.isFinite(M.current) ? ' · ' + covN(M.current) + ' pending reference(s) still absent (not trades)' : ' · pending references: not checked';
}
""", name='pending model')

# ---------------------------------------------------------------- Faders: rows, cache key, column
P.rep(r"""(split ? 1 : 0) + '|' + (PENDING ? PENDING.rev : 0), useCache""", r"""(split ? 1 : 0) + '|' + pendingKey(), useCache""", name='faders cache key')
P.rep(r"""cpend: PENDING ? PENDING.byAM.get(a + '|' + m) || 0 : nan,""", r"""cpend: pendingFader(a, m),""", name='open-only row pending')
P.rep(r"""cpend: PENDING ? PENDING.byAM.get(a + '|' + m) || 0 : NaN,""", r"""cpend: pendingFader(a, m),""", name='row pending')
P.between(r"""    { key: 'cpend', label: 'Pending references (fader)'""", r"""    { key: 'cmasn', label: 'Masters of this fader'""", r"""    { key: 'cpend', label: 'Pending references (fader)', num: true, na: 'not checked', title: 'Ticket references with a magic hint for this fader that are still absent on THIS generation: seen in EA / journal logs, no broker record yet. Not trades, in no figure. Needs the reference list (Files > Source coverage) and a counts file that matches this account on this generation; otherwise "not checked". Unknown is never zero. References of unknown magic are counted once per account on the Files tab.' },
""", name='faders column pending')

# ---------------------------------------------------------------- Roster card flag
P.rep(r"""  if (PENDING && e.r === 'FADER') { const n = PENDING.byAM.get(e.a + '|' + e.m) || 0; if (n) out.push(""", r"""  if (e.r === 'FADER') { const n = pendingFader(e.a, e.m); if (n > 0) out.push(""", name='covFlagsForEntry pending')

# ---------------------------------------------------------------- exceptions file
P.between(r"""  if (PENDING) { for (const [k, n] of PENDING.byAM) { const [a, m] = k.split('|');""", r"""  for (const x of STAGED.rejected) row('STAGED_REJECTED'""", r"""  { const M = pendingModel(), Q = M.Q, g = genText(M.gen) || 'this generation';
    if (M.state === 'none') row('PENDING_NOT_CHECKED', '', '', '', '', '', '', 'Pending historical references were NOT checked on this generation (' + g + '): no reference list is loaded. Not checked is not zero.');
    else if (M.state === 'unstamped') row('PENDING_NOT_CHECKED', '', '', '', '', '', Q.total, 'Counts file ' + Q.name + ' lists ' + Q.total + ' reference(s), but no reference list is loaded and the file has no stamp of this generation (' + g + '): it is used nowhere. Not checked is not zero.');
    else if (M.state === 'older') row('PENDING_COUNTS_FILE_OTHER_GENERATION', '', '', '', '', '', Q.total, 'Counts file ' + Q.name + ' is stamped for generation ' + genText(Q.stamp) + ', this generation is ' + g + ': left out of every total and every fader.');
    if (Q && M.state !== 'older' && M.state !== 'unstamped') {
      for (const [k, n] of Q.byAM) { const [a, m] = k.split('|'); if (M.usable(a)) row('PENDING_REFERENCES', a, m, '', '', '', n, 'Ticket references seen in EA / journal logs with no broker record yet (' + Q.name + '; ' + (M.lc ? 'its total for this account equals the reference list on this generation' : 'stamped for this generation') + '). Not trades: not in any figure, not assigned to a master.'); }
      for (const [a, n] of Q.unknown) if (M.usable(a)) row('PENDING_REFERENCES_UNKNOWN_MAGIC', a, '', '', '', '', n, 'Ticket references of unknown magic with no broker record yet (' + Q.name + '). Counted once for the account; never assigned to a fader or master.');
      for (const o of M.rows) if (o.file && !o.ok) row('PENDING_COUNTS_NOT_USED', o.account, '', '', '', '', o.file, 'Counts file ' + Q.name + ': ' + o.why + '. Its per-fader counts for this account are not used (the faders show "not checked").');
    } }
""", name='exceptions pending')

# ---------------------------------------------------------------- Source coverage: one row and one table per account
P.between(r"""  { const Q = PENDING, r = kv('Pending historical references',""", r"""  // staged broker evidence
  { const r = kv('Staged broker evidence',""", r"""  { const M = pendingModel(), Q = M.Q, r = kv('Pending historical references', pendingRowText(M), Number.isFinite(M.current) && M.current > 0 ? 'neg' : '');
    const b = el('button', { type: 'button', class: 'btn small', title: 'Optional. Choose a CSV with the columns account, magic_hint (a magic number or unknown) and unconfirmed_references (a line "# generation 2026-12-15T21:02:05Z" or a column generation names the generation it belongs to). It only adds the magic hint: the current figure is recomputed from the reference list on every generation. A file of another generation is shown with its date and left out. Nothing is added to the data and no figure of the page changes.' }, Q ? 'Load another counts file…' : 'Load a pending-counts file (CSV)…');
    b.addEventListener('click', () => pickTextFile('.csv,.txt,text/csv', (text, name) => { try { PENDING = parsePending(text, name); COV = null; renderSummary(); renderTab(); } catch (e) { flash('That file cannot be used: ' + ((e && e.message) || e)); } })); r.appendChild(b);
    if (Q) { const x = el('button', { type: 'button', class: 'btn small', style: 'margin-left:6px' }, 'Remove'); x.addEventListener('click', () => { PENDING = null; COV = null; renderSummary(); renderTab(); }); r.appendChild(x); } }
""", name='coverage row pending')
P.between(r"""  if (PENDING) {
    const per = new Map(); const slot = (a) =>""", r"""  if (cv.acc.size) {
    const rows = [...cv.acc.values()]""", r"""  { const M = pendingModel(); if (M.rows.length) {
    const cnt = new Map(); for (const t of DB.trades) cnt.set(t.account, (cnt.get(t.account) || 0) + 1);
    const rows = M.rows.map((o) => ({ key: o.account, terminal: FD_TERM_KEY(o.account), account: o.account, now: o.now, file: M.Q ? o.file : NaN, idn: o.ok ? o.idn : NaN, unk: o.ok ? o.unk : NaN, use: M.Q ? (o.ok ? 'yes' : 'no: ' + o.why) : '', trades: cnt.get(o.account) || 0 }));
    host.appendChild(el('h3', null, 'Pending historical references by account (' + rows.length + ' accounts' + (Number.isFinite(M.current) ? ' · ' + covN(M.current) + ' references' : '') + ')'));
    host.appendChild(el('p', { class: 'sub' }, 'Ticket numbers seen in EA / journal logs with no broker record in the data. They are not trades and are in no figure. "Still absent now" is recomputed from the reference list (account + ticket) on every generation. The counts file only adds the magic hint, and only where it equals that number for the account (or is stamped for this generation): a magic hint ties references to one fader (shown on that fader); with an unknown magic they are counted here once per account, never on every fader of it, and never distributed over sources.'));
    table(host, [{ key: 'terminal', label: 'Terminal' }, { key: 'account', label: 'Account' }, { key: 'now', label: 'Still absent now (reference list)', num: true, na: 'not checked', title: 'Reference-list tickets of this account that are not in the loaded trades on THIS generation, looked up by account + ticket. "not checked" = no reference list is loaded.' }, { key: 'file', label: 'Counts file lists', num: true, na: '' }, { key: 'idn', label: 'Tied to a fader', num: true, na: 'not used', title: 'References with a magic hint. Only for an account where the counts file can be used on this generation.' }, { key: 'unk', label: 'Magic unknown', num: true, na: 'not used' }, { key: 'use', label: 'Counts file used for this account' }, { key: 'trades', label: 'Closed trades loaded', num: true }],
      rows, { tabId: 'pendingRefs', defKey: M.lc ? 'now' : 'file', defDir: 'desc', exportName: 'pending_historical_references_per_account' });
  } }
""", name='coverage table pending')

# ---------------------------------------------------------------- consistency box, header line, workbook
P.rep(r"""PENDING ? covN(PENDING.total) + ' ticket references with no broker record (' + covN(PENDING.identified) + ' tied to ' + PENDING.byAM.size + ' faders, ' + covN(PENDING.unk) + ' of unknown magic): not trades, in no figure, not a cash discrepancy' : 'no pending-references file loaded (Files → Source coverage)'""",
      r"""pendingRowText(pendingModel())""", name='consistency pending line')
P.rep(r"""(PENDING ? ' · ' + covN(PENDING.total) + ' pending references (not trades)' : '')""", r"""pendingChip()""", name='header pending chip')
P.rep(r"""PENDING && e.r === 'FADER' ? PENDING.byAM.get(e.a + '|' + e.m) || 0 : null""", r"""e.r === 'FADER' ? (Number.isFinite(pendingFader(e.a, e.m)) ? pendingFader(e.a, e.m) : 'not checked') : null""", name='workbook pending')

# the per-account pending table is a diagnostic like the coverage-gaps table: it can be exported while staged evidence is shown
P.rep(r"""/^mt4_(exceptions|load_timings|generation_files|coverage_gaps)/""", r"""/^mt4_(exceptions|load_timings|generation_files|coverage_gaps|pending_historical_references)/""", name='diagnostic exports stay allowed')

P.save()
