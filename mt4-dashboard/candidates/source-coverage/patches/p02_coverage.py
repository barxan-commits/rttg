#!/usr/bin/env python3
"""Patch 02 for candidate e (applied after patch 01):
 - Files tab: "Source coverage" box: data cutoff, optional reference ledger (proof unavailable without it), unmapped / not syncing / stale sources,
   conflicts, excluded magics, copy orders without a master link, accounts and routes with a gap; separate daily exception export (new CSV, no existing export changes)
 - optional STAGED broker evidence (private staging only): duplicate + eligibility check, default OFF, never part of the published generation, exports blocked while shown
 - roster: cards of routes with a source-coverage gap say so ("not a verified result"); Show filter for incomplete / complete coverage
"""
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pe import Patch

P = Patch(sys.argv[1])

COVERAGE = r'''/* ---------------- source coverage: what this page can and cannot prove about the data ----------------
   The published generation is only as complete as what the PCs collected and synced. This block shows, in one place, the gaps the page can SEE (sources the sync cannot map,
   terminals that are not syncing or stale, accounts with files but no trades, same-ticket conflicts, copy orders with no master link) and, when a reference ledger is loaded
   (a CSV with the columns account and ticket: the tickets somebody says must exist), whether each of its tickets is in the loaded data. Without a ledger it says PROOF UNAVAILABLE.
   Nothing here changes a number: accounts and routes with a gap are marked "incomplete", never "verified", and an unknown ticket is never assigned to a master.
   STAGED broker evidence (private staging only) is a separate, optional file: it passes a duplicate and eligibility check, is OFF by default, is never part of the published generation,
   and while it is shown the exports are switched off. */
let LEDGER = null, LEDGER_REV = 0, LC = null, COV = null, UNA = null, STAGED_ADDED = 0, STAGED_SKIPPED = 0;
const STAGED = { name: '', rows: [], header: [], rejected: [], total: 0, notInLedger: 0, want: false, rev: 0, at: 0, byAccount: new Map() };
const isStaged = (t) => typeof t.src === 'string' && t.src.startsWith('staged_');
const covN = (v) => (Number.isFinite(+v) ? Number(v).toLocaleString('en-US') : '–');
function parseLedger(text, name) {
  const rows = parseCSV(text.replace(/^﻿/, '')); if (rows.length < 2) throw new Error('the file has no data rows');
  const idx = headerIndex(rows[0]); if (idx.account === undefined || idx.ticket === undefined) throw new Error('the file needs the columns "account" and "ticket" (found: ' + rows[0].map((h) => h.trim()).join(', ').slice(0, 120) + ')');
  const map = new Map(); let n = 0, dup = 0, bad = 0;
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i], a = (r[idx.account] || '').trim(), t = (r[idx.ticket] || '').trim();
    if (!/^\d+$/.test(a) || !/^\d+$/.test(t)) { bad++; continue; }
    let m = map.get(a); if (!m) map.set(a, m = new Map());
    if (m.has(t)) { dup++; continue; }
    m.set(t, idx.evidence !== undefined ? (r[idx.evidence] || '').trim() : ''); n++;
  }
  if (!n) throw new Error('no usable account + ticket pair in the file');
  return { name, at: Date.now(), map, n, dup, bad, rev: ++LEDGER_REV };
}
// every ledger ticket is looked up in the loaded trades: in the published generation, only through the staged evidence, or still absent
function ledgerCheck() {
  if (!LEDGER) return null;
  const key = GEN_KEY() + '|' + LEDGER.rev + '|' + STAGED.rev;
  if (LC && LC.key === key) return LC;
  const seen = new Set(), seenStaged = new Set();
  for (const t of DB.trades) { const m = LEDGER.map.get(t.account); if (m && m.has(t.ticket)) (isStaged(t) ? seenStaged : seen).add(t.account + '|' + t.ticket); }
  const per = new Map(), absentList = [], stagedList = []; let present = 0, staged = 0, absent = 0;
  for (const [a, m] of LEDGER.map) for (const [tk, ev] of m) {
    let o = per.get(a); if (!o) per.set(a, o = { account: a, n: 0, present: 0, staged: 0, absent: 0, ev: new Map() });
    const k = a + '|' + tk; o.n++;
    if (seen.has(k)) { o.present++; present++; }
    else if (seenStaged.has(k)) { o.staged++; staged++; stagedList.push({ account: a, ticket: tk, evidence: ev }); }
    else { o.absent++; absent++; absentList.push({ account: a, ticket: tk, evidence: ev }); const e = ev || '(none)'; o.ev.set(e, (o.ev.get(e) || 0) + 1); }
  }
  LC = { key, present, staged, absent, n: LEDGER.n, per, absentList, stagedList }; return LC;
}
function covModel() {
  const key = GEN_KEY() + '|' + (LEDGER ? LEDGER.rev : 0) + '|' + STAGED.rev;
  if (COV && COV.key === key) return COV;
  const acc = new Map();
  const add = (a, kind, text) => { if (!a) return; let o = acc.get(a); if (!o) acc.set(a, o = { account: a, reasons: [] }); if (!o.reasons.some((r) => r.kind === kind)) o.reasons.push({ kind, text }); };
  const hr = buildHealthRows(); let notSyncing = 0, stale = 0, inactive = 0;
  for (const r of hr) {   // a stale terminal (no snapshot for a while) is counted and exported, but it does not mark routes incomplete: on a weekend many terminals look stale and a quiet account is not a gap
    if (r.syncBad) { notSyncing++; add(r.account, 'notsyncing', 'not syncing: ' + r.sync + (r.syncDetail ? ' (' + r.syncDetail + ')' : '')); }
    else if (r.stale || r.collectorWarn) stale++;
    else if (r.idle) inactive++;
  }
  for (const u of DB.sync.unmapped) add(u.account, 'unmapped', 'the sync lists this account as UNMAPPED' + (u.profile ? ' (' + u.profile + ' PC)' : '') + ': its files are not collected, so its trades are not in this data');
  const tradeAcc = new Set(); for (const t of DB.trades) tradeAcc.add(t.account);
  let noTrades = 0; for (const a of DB.accounts.keys()) if (!tradeAcc.has(a)) { noTrades++; add(a, 'notrades', 'status, snapshot or open-position files exist, but no closed trade of this account is loaded'); }
  const lc = ledgerCheck();
  if (lc) for (const o of lc.per.values()) if (o.absent) add(o.account, 'ledger', covN(o.absent) + ' ticket(s) of the reference ledger are absent from the loaded data');
  let cutoff = NaN; if (DB.trades.length) cutoff = DB.trades[DB.trades.length - 1].closeTime;
  COV = { key, acc, hr, lc, cutoff, counts: { unmapped: DB.sync.unmapped.length, notSyncing, stale, inactive, noTrades, conflicts: CONFLICT_N, excludedMagics: state.exclude.length, flagged: acc.size } };
  return COV;
}
// reasons a roster entry (a card, or a route when one row per fader <-> master is on) is incomplete: its receiver account, and the source account of the route when known
function covFlagsForEntry(e) {
  const cv = covModel(), out = [];
  const a1 = cv.acc.get(e.a); if (a1) for (const r of a1.reasons) out.push('account ' + e.a + ': ' + r.text);
  if (e._pa && e._pa !== e.a) { const a2 = cv.acc.get(e._pa); if (a2) for (const r of a2.reasons) out.push('source account ' + e._pa + ': ' + r.text); }
  return out;
}
// copy orders whose master trade is not in the loaded data (or whose comment names no master ticket): counted, never assigned to a master. On demand: it needs the ticket index.
function covUnassigned() {
  const key = GEN_KEY(); if (UNA && UNA.key === key) return UNA;
  const by = new Map(); let noRef = 0, noMaster = 0;
  for (const t of DB.trades) {
    const f = faderOf(t); if (!f.is) continue;
    if (!f.master) { noRef++; continue; }
    if (!srcOf(t)) { noMaster++; const k = t.account + '|' + t.magic; by.set(k, (by.get(k) || 0) + 1); }
  }
  UNA = { key, noRef, noMaster, by }; return UNA;
}
// the fader routes (receiver account + fader magic + source account + master magic) that touch an account with a gap, on either side; on demand
function covAffectedRoutes() {
  const cv = covModel(), out = []; if (!cv.acc.size) return out;
  const byAM = new Map(); for (const t of DB.trades) { if (!faderOf(t).is) continue; const k = t.account + '|' + t.magic; let a = byAM.get(k); if (!a) byAM.set(k, a = []); a.push(t); }
  for (const [fk, arr] of byAM) {
    const [a, m] = fk.split('|'); const base = rosFaderEntry(a, m);
    for (const o of rosRoutes(Object.assign({}, base, { src: '' }), new Map([[fk, arr]]))) {
      if (!o.arr.length) continue;
      const why = []; const r1 = cv.acc.get(a), r2 = o.sa && o.sa !== a ? cv.acc.get(o.sa) : null;
      if (r1) why.push('receiver account ' + a + ': ' + r1.reasons.map((r) => r.text).join('; '));
      if (r2) why.push('source account ' + o.sa + ': ' + r2.reasons.map((r) => r.text).join('; '));
      if (o.unassigned) why.push('master unknown: ' + o.arr.length + ' order(s) with no usable master link (not assigned to any master)');
      if (why.length) out.push({ receiver: a, magic: m, sa: o.sa || '', sm: o.sm || '', n: o.arr.length, unassigned: !!o.unassigned, why: why.join(' | ') });
    }
  }
  return out;
}
/* ---- staged broker evidence ---- */
const STAGED_COLS = ['account', 'ticket', 'type', 'open_time', 'close_time', 'symbol', 'lots', 'profit', 'commission', 'swap', 'net_profit', 'magic', 'comment', 'open_price', 'close_price', 'server', 'account_currency', 'initial_sl', 'initial_tp'];
function stagedCheck(text, name) {
  const rows = parseCSV(text.replace(/^﻿/, '')); if (rows.length < 2) throw new Error('the file has no data rows');
  const idx = headerIndex(rows[0]), need = ['account', 'ticket', 'type', 'open_time', 'close_time', 'symbol', 'lots', 'profit', 'commission', 'swap'];
  const miss = need.filter((k) => idx[k] === undefined); if (miss.length) throw new Error('missing column(s): ' + miss.join(', '));
  const src = { account: 'account', ticket: 'ticket', type: 'type', open_time: 'open_time', close_time: 'close_time', symbol: 'symbol', lots: 'lots', profit: 'profit', commission: 'commission', swap: 'swap', net_profit: 'net_profit', magic: 'magic', comment: 'comment',
    open_price: 'open_price', close_price: 'close_price', server: 'server', account_currency: idx.currency !== undefined ? 'currency' : 'account_currency', initial_sl: idx.sl !== undefined ? 'sl' : 'initial_sl', initial_tp: idx.tp !== undefined ? 'tp' : 'initial_tp' };
  const get = (r, k) => { const i = idx[src[k]]; return i === undefined ? '' : (r[i] || '').trim(); };
  const published = new Set(); { const want = new Set(); for (let i = 1; i < rows.length; i++) want.add(get(rows[i], 'account') + '|' + get(rows[i], 'ticket')); for (const t of DB.trades) { if (isStaged(t)) continue; const k = t.account + '|' + t.ticket; if (want.has(k)) published.add(k); } }
  const first = new Map(), rejected = [], keep = []; const bad = new Set();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i], a = get(r, 'account'), tk = get(r, 'ticket'), k = a + '|' + tk, rej = (why) => rejected.push({ line: i + 1, account: a, ticket: tk, why });
    if (!/^\d+$/.test(a) || !/^\d+$/.test(tk)) { rej('account or ticket is not a number'); continue; }
    const type = get(r, 'type').toUpperCase(); if (type !== 'BUY' && type !== 'SELL') { rej('not a market close (type ' + (type || 'empty') + ')'); continue; }
    const ot = parseMT(get(r, 'open_time')), ct = parseMT(get(r, 'close_time')); if (!Number.isFinite(ot) || !Number.isFinite(ct)) { rej('open or close time cannot be read'); continue; }
    if (ct < ot) { rej('closes before it opens'); continue; }
    if (!(num(get(r, 'lots')) > 0)) { rej('lots missing or zero'); continue; } if (!get(r, 'symbol')) { rej('symbol missing'); continue; }
    const p = num(get(r, 'profit')), c = num(get(r, 'commission')), s = num(get(r, 'swap')); if (![p, c, s].every(Number.isFinite)) { rej('profit, commission or swap is missing'); continue; }
    const np = get(r, 'net_profit'); if (np !== '' && Math.abs(num(np) - (p + c + s)) > 0.0051) { rej('net is not profit + commission + swap'); continue; }
    const acct = DB.accounts.get(a); if (!acct) { rej('account has no data in this generation (evidence is never used to create an account)'); continue; }
    const cur = get(r, 'account_currency'), srv = get(r, 'server');
    if (cur && acct.currency && cur !== acct.currency) { rej('currency ' + cur + ' differs from the account\'s ' + acct.currency); continue; }
    if (srv && acct.server && srv !== acct.server) { rej('server ' + srv + ' differs from the account\'s ' + acct.server); continue; }
    if (published.has(k)) { rej('already in the published generation'); continue; }
    const sig = STAGED_COLS.map((c2) => get(r, c2)).join('\x1f');
    if (first.has(k)) { if (first.get(k) !== sig) bad.add(k); rej(first.get(k) === sig ? 'duplicate of an earlier line of this file' : 'same ticket twice with different values'); continue; }
    first.set(k, sig); keep.push({ k, i, row: STAGED_COLS.map((c2) => get(r, c2)) });
  }
  const eligible = keep.filter((x) => !bad.has(x.k)); for (const x of keep) if (bad.has(x.k)) rejected.push({ line: x.i + 1, account: x.row[0], ticket: x.row[1], why: 'same ticket twice with different values (both lines left out)' });
  const lc = LEDGER; let notInLedger = 0; if (lc) for (const x of eligible) { const m = lc.map.get(x.row[0]); if (!(m && m.has(x.row[1]))) notInLedger++; }
  const byAccount = new Map(); for (const x of eligible) { const a = x.row[0]; let o = byAccount.get(a); if (!o) byAccount.set(a, o = { n: 0, net: 0 }); o.n++; o.net += num(x.row[10]) || (num(x.row[7]) + num(x.row[8]) + num(x.row[9])); }
  return { name, header: STAGED_COLS.slice(), rows: eligible.map((x) => x.row), rejected, total: rows.length - 1, notInLedger, byAccount };
}
// called by the loader after the published files: the eligible staged rows become trades of a file named staged_<name>; a ticket the published files hold by now is skipped, never replaced
function ingestStaged() {
  STAGED_ADDED = 0; STAGED_SKIPPED = 0;
  if (!STAGED.want || !STAGED.rows.length) return;
  const fname = 'staged_' + STAGED.name.replace(/[^0-9A-Za-z._-]+/g, '_');
  const rows = [STAGED.header.slice()]; for (const r of STAGED.rows) { if (TRADE_MAP.has(r[0] + '|' + r[1])) { STAGED_SKIPPED++; continue; } rows.push(r.slice()); }
  const report = { name: fname, path: 'staged/' + fname, size: 0, id: '', mtime: '', listed: 0, kind: 'trades', rows: 0, added: 0, dups: 0, other: 0, note: 'STAGED broker evidence: NOT part of the published generation' + (STAGED_SKIPPED ? ' · ' + STAGED_SKIPPED + ' row(s) skipped: the published files hold them by now' : ''), arch: false };
  ingestTrades(rows, { name: fname }, report); STAGED_ADDED = report.added; DB.files.push(report);
}
function reloadSource(force) {
  if (SOURCE.kind === 'drive') loadFromDrive(true, false, !!force);
  else if (SOURCE.kind === 'manual' && LOCAL_FILES) loadFiles(LOCAL_FILES);
  else if (SOURCE.kind === 'folder' || (FOLDER && FOLDER.handle)) loadFromFolder(true);
  else if (LOCAL_FILES) loadFiles(LOCAL_FILES);
}
// while staged evidence is shown, nothing may be exported as if it were data: only the diagnostics (exceptions, load timings, file list) can be saved
const exportBlocked = (filename) => {
  if (!(DB.gen && DB.gen.staged > 0) || /^mt4_(exceptions|load_timings|generation_files|coverage_gaps)/.test(filename)) return false;
  flash('Staged broker evidence is included in these figures (' + DB.gen.staged + ' trades that are NOT in the published generation), so exports are switched off. Switch it off in Files → Source coverage first.'); return true;
};
function saveCsvFile(filename, text) {
  const blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' });
  if (DOWNLOADS) { DOWNLOADS.save({ filename, data: blob }).catch((e) => { const code = e && e.code; if (code === 'declined') return; flash('This view cannot save files (' + (code || 'error') + ').'); }); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function exceptionsCsv() {
  const cv = covModel(), man = SOURCE && SOURCE.manifest, lc = cv.lc;
  const head = ['Type', 'Account', 'Terminal', 'Magic', 'Ticket', 'Source account', 'Source magic', 'Orders', 'Detail', 'Data generation', 'Data cutoff (server time)', 'Reference ledger', 'Staged evidence shown', 'Dashboard build'];
  const tail = [(DB.gen.manifest || '') + ' · ' + (DB.gen.digest || '').slice(0, 8) + (DB.gen.complete ? '' : ' (NOT complete)'), fmtTimeS(cv.cutoff), LEDGER ? LEDGER.name + ' (' + LEDGER.n + ' tickets)' : 'none loaded: proof unavailable', DB.gen.staged ? DB.gen.staged + ' staged trades included' : 'no', DASH_BUILD];
  const lines = [head.map(csvCell).join(',')];
  const row = (type, account, magic, ticket, sa, sm, orders, detail) => lines.push([type, account || '', account ? FD_TERM_KEY(account) : '', magic || '', ticket || '', sa || '', sm || '', orders === undefined ? '' : orders, detail || ''].concat(tail).map(csvCell).join(','));
  if (!LEDGER) row('PROOF_UNAVAILABLE', '', '', '', '', '', '', 'No reference ledger is loaded: this page cannot show that the generation holds every closed ticket that exists.');
  for (const u of DB.sync.unmapped) row('UNMAPPED_SOURCE', u.account, '', '', '', '', '', 'The sync lists this account as UNMAPPED' + (u.profile ? ' (' + u.profile + ' PC)' : '') + ': its files are not collected.');
  for (const r of cv.hr) { if (r.syncBad) row('NOT_SYNCING', r.account, '', '', '', '', '', r.terminal + ': ' + r.sync + (r.syncDetail ? ' (' + r.syncDetail + ')' : '')); else if (r.stale || r.collectorWarn) row('STALE_SYNC', r.account, '', '', '', '', '', r.terminal + ': ' + (r.collectorWarn ? 'collector warning ' + r.sync : 'no snapshot for ' + fmtDur(r.lag * 60))); }
  for (const [a, o] of cv.acc) if (o.reasons.some((r) => r.kind === 'notrades')) row('NO_TRADES_LOADED', a, '', '', '', '', '', o.reasons.find((r) => r.kind === 'notrades').text);
  if (lc) { for (const x of lc.absentList) row('LEDGER_ABSENT', x.account, '', x.ticket, '', '', '', 'In the reference ledger (' + (x.evidence || 'no evidence column') + '), not in the loaded data. No master or route is assigned.');
    for (const x of lc.stagedList) row('LEDGER_STAGED_ONLY', x.account, '', x.ticket, '', '', '', 'In the loaded data only through STAGED broker evidence (not in the published generation).'); }
  for (const x of STAGED.rejected) row('STAGED_REJECTED', x.account, '', x.ticket, '', '', '', 'Staged evidence line ' + x.line + ' of ' + STAGED.name + ': ' + x.why);
  for (const c of CONFLICTS) row('CONFLICT', c.account, '', c.ticket, '', '', '', c.a + ' says ' + money(c.an) + ', ' + c.b + ' says ' + money(c.bn) + ' -> kept ' + c.kept);
  { const u = covUnassigned(); for (const [k, nn] of u.by) { const [a, m] = k.split('|'); row('UNASSIGNED_ORDERS', a, m, '', '', '', nn, 'Copy orders whose master ticket is not in the loaded data: not assigned to any master.'); }
    if (u.noRef) row('UNASSIGNED_ORDERS', '', '', '', '', '', u.noRef, 'Copy orders whose comment names no master ticket (all accounts).'); }
  for (const r of covAffectedRoutes()) row(r.unassigned ? 'AFFECTED_ROUTE_UNASSIGNED' : 'AFFECTED_ROUTE', r.receiver, r.magic, '', r.sa, r.sm, r.n, r.why);
  return lines.join('\r\n') + '\r\n';
}
function saveExceptions() {
  flash('Preparing the exception list…'); setTimeout(() => {
    try { const stamp = ((DB.gen.manifest || 'unpinned') + '').replace(/[^0-9A-Za-z]+/g, '').slice(0, 15); saveCsvFile('mt4_exceptions_' + stamp + '.csv', exceptionsCsv()); const w = $('#warn'); if (w) w.hidden = true; renderWarnings(filtered()); }
    catch (e) { flash('The exception list could not be built: ' + ((e && e.message) || e)); }
  }, 30);
}
function pickTextFile(accept, then) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = accept; inp.style.display = 'none'; document.body.appendChild(inp);
  inp.addEventListener('change', async () => { try { const f = inp.files && inp.files[0]; if (f) then(await f.text(), f.name); } catch (e) { flash('That file could not be read: ' + ((e && e.message) || e)); } finally { inp.remove(); } });
  inp.click();
}
function renderCoverage(host) {
  const box = el('div', { class: 'gen-box cov-box' }); box.appendChild(el('h2', null, 'Source coverage'));
  const kv = (k, v, cls) => { const r = el('div', { class: 'gen-row' }); r.appendChild(el('span', { class: 'gen-k' }, k)); const s = el('span', cls ? { class: cls } : null); if (typeof v === 'string') s.textContent = v; else s.appendChild(v); r.appendChild(s); box.appendChild(r); return r; };
  const cv = covModel(), c = cv.counts, lc = cv.lc, g = DB.gen;
  const gaps = c.unmapped + c.notSyncing + c.noTrades + (lc ? lc.absent : 0);
  box.appendChild(el('p', { class: gaps || !LEDGER ? 'warn' : 'ok-note' }, gaps
    ? 'Not proven complete: ' + [c.unmapped && c.unmapped + ' unmapped source(s)', c.notSyncing && c.notSyncing + ' terminal(s) not syncing', c.noTrades && c.noTrades + ' account(s) with files but no trades', lc && lc.absent && covN(lc.absent) + ' ledger ticket(s) absent'].filter(Boolean).join(', ') + '. Routes and accounts that touch these gaps are marked incomplete and are not verified results.' + (c.stale ? ' (' + c.stale + ' stale terminal(s) are counted below but do not mark routes incomplete.)' : '')
    : LEDGER ? 'No gap found: every ledger ticket is in the loaded data and no source is unmapped, not syncing or stale.' : 'No gap the page can see by itself, but PROOF UNAVAILABLE: no reference ledger is loaded, so nothing independent says the generation holds every closed ticket.'));
  kv('Data cutoff', 'newest closed trade ' + fmtTimeS(cv.cutoff) + ' (server time) · build ' + ((SOURCE && SOURCE.manifest && (SOURCE.manifest.generatedUtc || SOURCE.manifest.generatedAt)) || 'unknown') + ' · generation ' + (g.manifest || '–') + ' ' + (g.digest || '').slice(0, 8) + (g.complete ? '' : ' (NOT complete)'));
  { const r = kv('Reference ledger', LEDGER ? LEDGER.name + ' · ' + covN(LEDGER.n) + ' tickets on ' + LEDGER.map.size + ' accounts' + (LEDGER.dup ? ' · ' + LEDGER.dup + ' duplicate line(s) ignored' : '') + (LEDGER.bad ? ' · ' + LEDGER.bad + ' unusable line(s)' : '') + ' → in the data: ' + covN(lc.present) + (lc.staged ? ' · only through staged evidence: ' + covN(lc.staged) : '') + ' · still absent: ' + covN(lc.absent) : 'none loaded: PROOF UNAVAILABLE (the page cannot check the generation against an independent list)', LEDGER && lc.absent ? 'neg' : '');
    const b = el('button', { type: 'button', class: 'btn small', title: 'Choose a CSV with the columns account and ticket (an "evidence" column is shown when present). Every ticket is looked up in the loaded trades; nothing is sent anywhere and nothing is added to the data.' }, LEDGER ? 'Load another ledger…' : 'Load a reference ledger (CSV)…');
    b.addEventListener('click', () => pickTextFile('.csv,.txt,text/csv', (text, name) => { try { LEDGER = parseLedger(text, name); LC = null; COV = null; renderSummary(); renderTab(); } catch (e) { flash('That ledger cannot be used: ' + ((e && e.message) || e)); } })); r.appendChild(b);
    if (LEDGER) { const x = el('button', { type: 'button', class: 'btn small', style: 'margin-left:6px' }, 'Remove'); x.addEventListener('click', () => { LEDGER = null; LC = null; COV = null; renderSummary(); renderTab(); }); r.appendChild(x); } }
  kv('Unmapped sources', c.unmapped ? c.unmapped + ': ' + DB.sync.unmapped.map((u) => u.account + (u.profile ? ' (' + u.profile + ')' : '')).join(', ') + ' · the sync does not collect them, so their trades are NOT in this data' : '0', c.unmapped ? 'neg' : '');
  kv('Terminals not syncing / stale / inactive', c.notSyncing + ' / ' + c.stale + ' / ' + c.inactive + ' (same rules as the Health tab)', c.notSyncing || c.stale ? 'neg' : '');
  kv('Accounts with files but no trades', String(c.noTrades), c.noTrades ? 'neg' : '');
  kv('Same-ticket conflicts', String(c.conflicts) + (c.conflicts ? ' (one version kept by a fixed rule; list below)' : ''), c.conflicts ? 'neg' : '');
  kv('Excluded magic numbers (this browser)', String(c.excludedMagics) + (c.excludedMagics ? ' · their trades are left out of every total' : ''));
  { const r = kv('Copy orders with no master link', UNA && UNA.key === GEN_KEY() ? covN(UNA.noMaster) + ' name a master ticket that is not in the loaded data · ' + covN(UNA.noRef) + ' name no master ticket · never assigned to a master' : 'not counted yet');
    if (!(UNA && UNA.key === GEN_KEY())) { const b = el('button', { type: 'button', class: 'btn small' }, 'Count them'); b.addEventListener('click', () => { b.disabled = true; setTimeout(() => { covUnassigned(); renderTab(); }, 20); }); r.appendChild(b); } }
  { const r = kv('Exception list', 'one new CSV for the day (no existing export is changed)');
    const b = el('button', { type: 'button', class: 'btn small', title: 'Unmapped and not-syncing sources, stale terminals, accounts without trades, ledger tickets still absent or only staged, staged rejections, conflicts, unassigned copy orders and the affected routes.' }, 'Save the exceptions (CSV)'); b.addEventListener('click', saveExceptions); r.appendChild(b); }
  // staged broker evidence
  { const r = kv('Staged broker evidence', STAGED.name ? STAGED.name + ' · ' + covN(STAGED.total) + ' lines · eligible ' + covN(STAGED.rows.length) + ' · rejected ' + covN(STAGED.rejected.length) + (LEDGER ? ' · not in the ledger ' + STAGED.notInLedger : '') : 'none (optional, private staging only: broker closes that are checked for duplicates and eligibility and can be shown next to the published data)', STAGED.rejected.length ? 'neg' : '');
    const b = el('button', { type: 'button', class: 'btn small', title: 'Choose a CSV of broker-confirmed closes (account, ticket, type, open_time, close_time, symbol, lots, profit, commission, swap, …). Each line is checked: market type, readable times, close not before open, net = profit + commission + swap, known account with the same currency and server, no duplicate inside the file, not already in the published generation. Nothing is sent anywhere.' }, STAGED.name ? 'Load another file…' : 'Load a broker evidence file (CSV)…');
    b.addEventListener('click', () => pickTextFile('.csv,.txt,text/csv', (text, name) => { try { const s = stagedCheck(text, name); Object.assign(STAGED, s, { want: false, rev: STAGED.rev + 1, at: Date.now() }); COV = null; LC = null; if (DB.gen.staged > 0) reloadSource(true); else renderTab(); } catch (e) { flash('That evidence file cannot be used: ' + ((e && e.message) || e)); } })); r.appendChild(b); }
  if (STAGED.name) {
    const shown = DB.gen.staged > 0;
    { const r = kv('Staged evidence shown', shown ? 'YES: ' + DB.gen.staged + ' staged trades are inside every figure of this page (they are not in the published generation)' + (STAGED.want ? '' : ' · switching off…') : 'no: the figures are the published generation only' + (STAGED.want ? ' · switching on…' : ''), shown ? 'neg' : '');
      if (STAGED.rows.length) r.appendChild(toggleBtn('Show the ' + STAGED.rows.length + ' eligible rows in every figure', STAGED.want, (v) => { if (DRIVE_BUSY) { flash('A load is running. Try again when it has finished.'); return; } STAGED.want = v; STAGED.rev++; COV = null; LC = null; reloadSource(true); renderTab(); }, 'Private staging only. The page reads the generation again and adds the eligible rows as trades of a file named staged_*. Exports are switched off while they are shown. Switch it off to return to the published generation.')); }
    if (STAGED.byAccount.size) { const t = []; for (const [a, o] of STAGED.byAccount) { let pub = 0, pubN = 0; for (const x of DB.trades) if (x.account === a && !isStaged(x)) { pub += x.net; pubN++; } t.push('account ' + a + ': ' + o.n + ' staged closes, net ' + money(o.net) + ' (published: ' + covN(pubN) + ' trades, net ' + money(pub) + ')'); } kv('Staged evidence by account', t.join(' · ')); }
    if (STAGED.rejected.length) { const d = el('details'); d.appendChild(el('summary', null, 'Rejected staged lines (' + STAGED.rejected.length + ')')); const ul = el('ul'); for (const x of STAGED.rejected.slice(0, 200)) ul.appendChild(el('li', null, 'line ' + x.line + ' · account ' + x.account + ' · ticket ' + x.ticket + ': ' + x.why)); d.appendChild(ul); box.appendChild(d); }
  }
  host.appendChild(box);
  if (cv.acc.size) {
    const rows = [...cv.acc.values()].map((o) => { const L = lc && lc.per.get(o.account); return { key: o.account, account: o.account, terminal: FD_TERM_KEY(o.account), why: o.reasons.map((r) => r.text).join(' · '), ln: L ? L.n : 0, lp: L ? L.present : 0, ls: L ? L.staged : 0, la: L ? L.absent : 0, ev: L && L.absent ? [...L.ev].map(([k, v]) => k + ' ' + v).join(', ') : '', trades: 0 }; });
    const cnt = new Map(); for (const t of DB.trades) cnt.set(t.account, (cnt.get(t.account) || 0) + 1); for (const r of rows) r.trades = cnt.get(r.account) || 0;
    host.appendChild(el('h3', null, 'Accounts with a coverage gap (' + rows.length + ')'));
    table(host, [{ key: 'account', label: 'Account' }, { key: 'terminal', label: 'Terminal' }, { key: 'trades', label: 'Trades loaded', num: true }, { key: 'ln', label: 'Ledger tickets', num: true }, { key: 'lp', label: 'In the data', num: true }, { key: 'ls', label: 'Staged only', num: true }, { key: 'la', label: 'Still absent', num: true }, { key: 'ev', label: 'Absent evidence' }, { key: 'why', label: 'Why incomplete' }],
      rows, { tabId: 'cov', defKey: 'la', defDir: 'desc', exportName: 'coverage_gaps', exportLabel: 'Export CSV' });
  }
}
'''
P.rep('/* ---------------- Files tab: which build is this, and how long did the loads take ---------------- */',
      COVERAGE + '/* ---------------- Files tab: which build is this, and how long did the loads take ---------------- */', name='coverage block')
P.rep("  host.appendChild(box);\n  renderPerfBox(host);", "  host.appendChild(box);\n  renderCoverage(host);\n  renderPerfBox(host);", name='coverage in Files tab')

# loader: staged rows after the published files; generation stamp
P.rep("  TKX = null; ROS_SRC = null; MC_CACHE = null; MC_DB = null; FS_CACHE = null; MO_CACHE = null;   // lookups built on the old data must not keep it alive",
      "  perfSync('ingest', () => ingestStaged());   // optional, private staging only: eligible broker evidence, after every published file\n  TKX = null; ROS_SRC = null; MC_CACHE = null; MC_DB = null; FS_CACHE = null; MO_CACHE = null; LC = null; COV = null; UNA = null;   // lookups built on the old data must not keep it alive",
      name='staged ingest')
P.rep("    DB.gen.archiveOnly = 0; DB.gen.archiveOnlyNet = 0;", "    DB.gen.staged = STAGED_ADDED; DB.gen.archiveOnly = 0; DB.gen.archiveOnlyNet = 0;", name='gen.staged')
P.rep("  if (DB.other) msgs.push(DB.other + ' non BUY/SELL rows (pending orders etc.) were excluded from statistics.');",
      "  if (DB.other) msgs.push(DB.other + ' non BUY/SELL rows (pending orders etc.) were excluded from statistics.');\n  if (DB.gen && DB.gen.staged > 0) msgs.unshift('STAGED broker evidence \"' + STAGED.name + '\" is inside every figure below (' + DB.gen.staged + ' trades). It is NOT in the published generation, so none of this is a published result. Exports are switched off; switch it off in Files → Source coverage.');",
      name='staged banner')
# exports blocked while staged evidence is shown
P.rep("  const filename = 'mt4_' + name + '.csv';\n  if (DOWNLOADS) {", "  const filename = 'mt4_' + name + '.csv';\n  if (exportBlocked(filename)) return;\n  if (DOWNLOADS) {", name='export guard csv')
P.rep("function saveBlobAs(filename, blob) {\n", "function saveBlobAs(filename, blob) {\n  if (exportBlocked(filename)) return;\n", name='export guard blob')
P.rep("filename = 'mt4_missing_from_roster_' + fmtDate(dataMaxTime()) + '.txt';\n", "filename = 'mt4_missing_from_roster_' + fmtDate(dataMaxTime()) + '.txt';\n  if (exportBlocked(filename)) return;\n", name='export guard txt')
# the load timings export keeps its own name
P.rep("exportName: 'mt4_load_timings'", "exportName: 'load_timings'", name='perf export name')

# header badge
P.rep("  host.title = 'Built = when the VPS last wrote the data to Google Drive (your time zone).",
      '''  try {   // gaps the page can see (Files → Source coverage); nothing is shown while there is none
    if (DB.trades.length) {
      const cv = covModel(), c = cv.counts, bits = [];
      if (c.unmapped) bits.push(c.unmapped + ' unmapped source' + (c.unmapped === 1 ? '' : 's')); if (c.notSyncing) bits.push(c.notSyncing + ' not syncing');
      if (cv.lc && cv.lc.absent) bits.push(covN(cv.lc.absent) + ' ledger ticket(s) absent'); if (DB.gen && DB.gen.staged > 0) bits.push(DB.gen.staged + ' STAGED trades included');
      if (bits.length) { host.appendChild(el('span', { title: 'Open the Files tab, Source coverage, for the list and the exception export. Accounts and routes with a gap are marked incomplete.' }, ' · coverage: ' + bits.join(', '))); host.appendChild(markSpan('warn', 'Source coverage gaps: see the Files tab.')); }
    }
  } catch (e) { /* display only */ }
  host.title = 'Built = when the VPS last wrote the data to Google Drive (your time zone).''', name='header badge')

# roster: chip on the card, Show filter
P.rep("  card.appendChild(idl); if (evRes) card.appendChild(evRes.row);\n  // pairs this magic trades",
      "  card.appendChild(idl); if (evRes) card.appendChild(evRes.row);\n  { const cf = covFlagsForEntry(e); if (cf.length) card.appendChild(el('div', { class: 'ros-cov', title: cf.join('\\n') }, '⚠ Source coverage incomplete: not a verified result · ' + cf[0] + (cf.length > 1 ? ' (+' + (cf.length - 1) + ' more)' : ''))); }\n  // pairs this magic trades", name='roster card chip')
P.rep("['nolast', 'No trade at all in the loaded data']]) { const o = el('option', { value: v }, l);", "['nolast', 'No trade at all in the loaded data'], ['covbad', 'Incomplete source coverage (not verified)'], ['covok', 'Complete source coverage only']]) { const o = el('option', { value: v }, l);", name='Show options')
P.rep("else if (ROS.only === 'nolast') rows = rows.filter((r) => r.live.level === 'none');",
      "else if (ROS.only === 'nolast') rows = rows.filter((r) => r.live.level === 'none'); else if (ROS.only === 'covbad') rows = rows.filter((r) => covFlagsForEntry(r.e).length > 0); else if (ROS.only === 'covok') rows = rows.filter((r) => covFlagsForEntry(r.e).length === 0);", name='Show filters')
# CSS
P.rep(".gen-box { border: 1px solid var(--border, #ccc);", ".ros-cov { color: var(--warn-ink); background: var(--warn-bg); border-radius: 6px; padding: 3px 8px; margin: 4px 0; font-size: 12px; } .cov-box .warn { margin: 0 0 8px; } .cov-box .ok-note { margin: 0 0 8px; color: var(--pos-text); } .cov-box button { margin-left: 8px; }\n.gen-box { border: 1px solid var(--border, #ccc);", name='css')
# the data-change guard compares trade counts per account with the last accepted load: staged evidence must neither move that baseline nor look like lost trades later
P.rep("  if (SOURCE.kind !== 'drive' || DB.files.some((f) => f.kind === 'failed') || !DB.gen.complete) return;   // only a complete Drive load is comparable",
      "  if (SOURCE.kind !== 'drive' || DB.files.some((f) => f.kind === 'failed') || !DB.gen.complete || DB.gen.staged > 0) return;   // only a complete Drive load is comparable (never one with staged evidence in it)", name='guard vs staged')
P.save()
