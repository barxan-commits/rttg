// usage: node current_data_test.mjs <index.html> <gen_dir> <keys.json> <out_dir> <reference_ledger.csv> [pending_counts.csv] [broker_evidence.csv]        exit code 1 on any failed check
// The CURRENT-DATA test: reference ledger, pending historical references and staged evidence on whatever generation <gen_dir> holds. Nothing here is hard-coded to one generation:
// every expected number is DERIVED from the generation's own files by gen_keys.py (the standard library, no page code) and from the fixture files given on the command line.
// (e_coverage_test.mjs is the VERSIONED twin: its expected values belong to the 2026-12-13T09:22:02Z generation and it says so and stops on any other.)
//   A  the page read the generation the key list describes
//   B  no reference list: "not checked", never zero; the exception file says so
//   C  reference list: still absent / present by account + ticket, panel, verdict, header, exceptions, per-account table, no stale figure of an earlier generation
//   D  optional counts file: used per account exactly where its total equals the derived absent count; per-fader cells and exceptions follow
//   E  counts file stamped for another generation: dated, excluded; stamped for this generation: used
//   F  counts file without a reference list: not checked (unstamped) / the file's own count (stamped)
//   G  staged evidence: every row already in the generation is rejected as such
import { writeFileSync, mkdirSync, readFileSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, keysPath, out, ledgerPath, countsPath, evidencePath] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const K = JSON.parse(readFileSync(keysPath, 'utf8')); const hist = new Set(K.history);
const S = await openStaged({ page: pagePath, gen, out, paging: { recorded: true }, log: () => {}, viewport: { width: 1700, height: 1100 } });
const p = S.page; const bad = [], ok = (c, t) => { if (!c) { bad.push(t); console.log('  FAIL:', t); } else console.log('  ok:', t); };
const parseLine = (l) => { const out = []; let f = '', q = false; for (let i = 0; i < l.length; i++) { const c = l[i]; if (q) { if (c === '"') { if (l[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; } else if (c === '"') q = true; else if (c === ',') { out.push(f); f = ''; } else f += c; } out.push(f); return out; };
const csv = (s) => s.replace(/^﻿/, '').split(/\r?\n/).filter(Boolean).map(parseLine);
const exTypes = async () => { const t = await p.evaluate(() => exceptionsCsv()); const types = {}; for (const l of t.split(/\r?\n/).slice(1)) { if (!l) continue; const k = l.split(',')[0]; types[k] = (types[k] || 0) + 1; } return types; };
const panel = () => p.evaluate(() => { state.tab = 'files'; renderTab(); return [...document.querySelectorAll('#tabBody .cov-box .gen-row, #tabBody .cov-box > p')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()); });
const fadersCells = () => p.evaluate(() => { SPLIT.fm = false; SPLIT.pop = ''; state.tab = 'faders'; state.page = {}; renderTab(); const ths = [...document.querySelectorAll('#tabBody table thead th')].map((th) => th.textContent.replace(/[▲▼]/g, '').trim()); const ix = ths.findIndex((t) => /^Pending references/.test(t));
  const cells = [...document.querySelectorAll('#tabBody table tbody tr')].map((tr) => tr.children[ix] && tr.children[ix].textContent); return { cells, rows: FD_ROWS.map((r) => [r.account + '|' + r.magic, Number.isFinite(r.cpend) ? r.cpend : null]) }; });

// ---------------------------------------------------------------------------------------- A
console.log('A. the generation');
const g = await p.evaluate(() => ({ manifest: DB.gen.manifest, trades: DB.trades.length, complete: DB.gen.complete, build: DASH_BUILD, staged: DB.gen.staged }));
console.log('  page:', JSON.stringify(g), '· key list:', K.manifest, K.history.length, 'unique tickets');
ok(g.manifest === K.manifest && g.complete === true && g.staged === 0, 'the page read the generation of the key list, complete, nothing staged');
ok(g.trades === K.history.length, 'closed trades (account + ticket, history included) equal the independent count: ' + g.trades + ' = ' + K.history.length);

// ---------------------------------------------------------------------------------------- B
console.log('B. no reference list');
{ const M = await p.evaluate(() => { const M = pendingModel(); return { state: M.state, row: pendingRowText(M), chip: pendingChip(), cur: Number.isFinite(M.current) ? M.current : null }; });
  ok(M.state === 'none' && M.cur === null, 'state "none", no number: ' + M.state);
  ok(/^not checked/.test(M.row) && M.chip === '', 'the row says "not checked": ' + M.row.slice(0, 120));
  const F = await fadersCells(); ok(F.rows.every((r) => r[1] === null) && F.cells.every((c) => c === 'not checked'), 'every fader cell says "not checked" (never 0): ' + F.cells.length + ' cells');
  const t = await exTypes(); ok(t.PROOF_UNAVAILABLE === 1 && t.PENDING_NOT_CHECKED === 1, 'exceptions: PROOF_UNAVAILABLE x1 and PENDING_NOT_CHECKED x1 ' + JSON.stringify({ a: t.PROOF_UNAVAILABLE, b: t.PENDING_NOT_CHECKED })); }

// ---------------------------------------------------------------------------------------- C
console.log('C. reference list: recomputed by account + ticket on this generation');
const L = csv(readFileSync(ledgerPath, 'utf8')).slice(1).filter((r) => /^\d+$/.test(r[0]) && /^\d+$/.test(r[1]));
const seenL = new Set(); const ledgerRows = L.filter((r) => { const k = r[0] + '|' + r[1]; if (seenL.has(k)) return false; seenL.add(k); return true; });
const absentBy = new Map(); let absent = 0, present = 0; for (const r of ledgerRows) { const k = r[0] + '|' + r[1]; if (hist.has(k)) present++; else { absent++; absentBy.set(r[0], (absentBy.get(r[0]) || 0) + 1); } }
console.log('  derived from the files: ledger ' + ledgerRows.length + ' tickets, present ' + present + ', absent ' + absent + ' on ' + absentBy.size + ' accounts');
await p.evaluate((t) => { LEDGER = parseLedger(t, 'reference_ledger.csv'); LC = null; COV = null; renderSummary(); renderTab(); }, readFileSync(ledgerPath, 'utf8'));   // the same calls as the page's own button
{ const lc = await p.evaluate(() => { const c = ledgerCheck(); return { n: c.n, present: c.present, staged: c.staged, absent: c.absent, per: [...c.per.values()].filter((o) => o.absent).map((o) => [o.account, o.absent]) }; });
  ok(lc.n === ledgerRows.length && lc.present === present && lc.absent === absent && lc.staged === 0, 'page: ' + lc.present + ' present / ' + lc.absent + ' absent = derived ' + present + ' / ' + absent);
  ok(lc.per.length === absentBy.size && lc.per.every(([a, n]) => absentBy.get(a) === n), 'per-account absent counts equal the derived ones (' + lc.per.length + ' accounts)');
  const M = await p.evaluate(() => { const M = pendingModel(); return { state: M.state, cur: M.current, row: pendingRowText(M), chip: pendingChip(), table: M.rows.map((r) => [r.account, r.now]) }; });
  ok(M.state === 'ledger' && M.cur === absent, 'pending model: state "ledger", current ' + M.cur + ' = derived absent ' + absent);
  ok(M.table.length === absentBy.size && M.table.every(([a, n]) => absentBy.get(a) === n), 'the per-account table lists exactly the accounts with a reference still absent');
  const pn = await panel(); const rl = pn.find((x) => /^Reference ledger/.test(x)) || '', pr = pn.find((x) => /^Pending historical references/.test(x)) || '';
  ok(new RegExp('still absent: ' + absent.toLocaleString('en-US')).test(rl), 'ledger row: still absent ' + absent + ' · ' + rl.slice(0, 150));
  ok(pr.includes(absent.toLocaleString('en-US') + ' of ' + ledgerRows.length.toLocaleString('en-US') + ' reference(s)') && !/\b803\b/.test(pn.join(' ')), 'pending row recomputed (' + absent + ' of ' + ledgerRows.length + '), the figure 803 is shown nowhere on the Files tab');
  ok(absent === 0 ? pn.some((x) => /^No gap found/.test(x)) : pn.some((x) => /^Not proven complete/.test(x) && x.includes(absent.toLocaleString('en-US') + ' ledger ticket')), 'verdict line names the ' + absent + ' absent tickets');
  const hdr = await p.evaluate(() => document.querySelector('#summary').textContent); ok(absent === 0 || hdr.includes(absent.toLocaleString('en-US') + ' ledger ticket(s) absent'), 'header names the ' + absent + ' absent tickets');
  const t = await exTypes(); ok((t.LEDGER_ABSENT || 0) === absent && !t.PROOF_UNAVAILABLE && !t.PENDING_NOT_CHECKED, 'exceptions: LEDGER_ABSENT x' + absent + ', no PROOF_UNAVAILABLE, no PENDING_NOT_CHECKED'); }

// ---------------------------------------------------------------------------------------- D
if (countsPath) {
  console.log('D. counts file: used exactly where it equals the reference list on this generation');
  const text = readFileSync(countsPath, 'utf8'), rows = csv(text).slice(1); const tot = new Map(), idn = new Map(), unk = new Map(), byAM = new Map();
  for (const [a, h, n] of rows) { tot.set(a, (tot.get(a) || 0) + +n); if (h === 'unknown') unk.set(a, (unk.get(a) || 0) + +n); else { idn.set(a, (idn.get(a) || 0) + +n); byAM.set(a + '|' + h, +n); } }
  const accs = new Set([...tot.keys(), ...absentBy.keys()]); let used = 0, unused = 0, tied = 0, unkN = 0; const usable = new Map();
  for (const a of accs) { const okA = (tot.get(a) || 0) === (absentBy.get(a) || 0); usable.set(a, okA); if (tot.get(a)) { if (okA) { used++; tied += idn.get(a) || 0; unkN += unk.get(a) || 0; } else unused++; } }
  const expState = unused ? (used ? 'partly' : 'mismatch') : 'verified';
  console.log('  derived: file ' + [...tot.values()].reduce((x, y) => x + y, 0) + ' references on ' + tot.size + ' accounts; usable on ' + used + ', not on ' + unused + ' → ' + expState + '; tied ' + tied + ', unknown ' + unkN);
  const M = await p.evaluate((t) => { PENDING = parsePending(t, 'pending_counts.csv'); COV = null; const M = pendingModel(); return { state: M.state, used: M.used, unused: M.unused, tied: M.tied, unkN: M.unkN, cur: M.current, row: pendingRowText(M), nameAt: PENDING.nameAt, stamp: PENDING.stamp }; }, text);
  ok(M.state === expState && M.used === used && M.unused === unused && M.tied === tied && M.unkN === unkN, 'model: ' + M.state + ' · used ' + M.used + '/' + used + ' · unused ' + M.unused + '/' + unused + ' · tied ' + M.tied + '/' + tied + ' · unknown ' + M.unkN + '/' + unkN);
  ok(M.cur === absent, 'the current total stays the recomputed ' + absent + ' (the file never changes it)');
  const usableOf = (a) => (tot.get(a) || 0) === (absentBy.get(a) || 0);   // an account the file does not list and the reference list says nothing absent for: checked, zero
  const F = await fadersCells(); const exp = new Map(F.rows.map(([k]) => [k, usableOf(k.split('|')[0]) ? (byAM.get(k) || 0) : null]));
  const wrong = F.rows.filter(([k, v]) => v !== exp.get(k)); ok(wrong.length === 0, 'every fader cell equals the derived value (' + F.rows.length + ' faders, ' + F.rows.filter(([k, v]) => v > 0).length + ' with a count): ' + JSON.stringify(wrong.slice(0, 3)));
  const t = await exTypes(); const nBy = [...byAM.keys()].filter((k) => usableOf(k.split('|')[0])).length;
  ok((t.PENDING_REFERENCES || 0) === nBy && (t.PENDING_COUNTS_NOT_USED || 0) === [...tot.keys()].filter((a) => !usableOf(a)).length, 'exceptions: PENDING_REFERENCES x' + (t.PENDING_REFERENCES || 0) + ' (derived ' + nBy + '), PENDING_COUNTS_NOT_USED x' + (t.PENDING_COUNTS_NOT_USED || 0));

  console.log('E. counts file of another generation, and of this one');
  const old = await p.evaluate((t) => { PENDING = parsePending('# generation 2026-01-02T03:04:05Z\n' + t, 'Pending_counts_old.csv'); COV = null; const M = pendingModel(); return { state: M.state, used: M.used, cur: M.current, row: pendingRowText(M) }; }, text);
  ok(old.state === 'older' && old.used === 0 && old.cur === absent && /stamped for 2026-01-02 03:04:05 UTC/.test(old.row), 'stamped for another generation: state "older", dated on screen, excluded, current still ' + old.cur);
  { const F2 = await fadersCells(); ok(F2.rows.every((r) => r[1] === null), 'no fader shows a count from the old file'); }
  const stampDigits = K.manifest;
  const same = await p.evaluate(([t, st]) => { PENDING = parsePending('# generation ' + st + '\n' + t, 'Pending_counts_same.csv'); COV = null; const M = pendingModel(); return { state: M.state, used: M.used, unused: M.unused }; }, [text, stampDigits]);
  ok(same.state === expState && same.used === used, 'stamped for THIS generation: judged per account like an unstamped file (' + same.state + ')');

  console.log('F. counts file without a reference list');
  const nl = await p.evaluate((t) => { LEDGER = null; LC = null; COV = null; PENDING = parsePending(t, 'Pending_counts_x.csv'); const M = pendingModel(); const k0 = [...PENDING.byAM.keys()][0].split('|'); return { state: M.state, row: pendingRowText(M), chip: pendingChip(), f: pendingFader(k0[0], k0[1]) }; }, text);
  ok(nl.state === 'unstamped' && /^not checked/.test(nl.row) && nl.chip === ' · pending references: not checked' && Number.isNaN(nl.f), 'no list, no stamp: "not checked", the file is used nowhere');
  const st = await p.evaluate(([t, st]) => { PENDING = parsePending('# generation ' + st + '\n' + t, 'Pending_counts_x.csv'); const M = pendingModel(); return { state: M.state, cur: M.current }; }, [text, stampDigits]);
  ok(st.state === 'stamped' && st.cur === [...tot.values()].reduce((x, y) => x + y, 0), 'no list, stamped for this generation: the file\'s own count (' + st.cur + '), labelled as such');
  await p.evaluate((t) => { LEDGER = parseLedger(t, 'reference_ledger.csv'); LC = null; COV = null; PENDING = null; }, readFileSync(ledgerPath, 'utf8'));
}

// ---------------------------------------------------------------------------------------- G
if (evidencePath) {
  console.log('G. staged broker evidence against this generation');
  const ev = csv(readFileSync(evidencePath, 'utf8')); const head = ev[0], ia = head.indexOf('account'), it = head.indexOf('ticket'); const rows = ev.slice(1).filter((r) => r[ia]);
  const inGen = rows.filter((r) => hist.has(r[ia] + '|' + r[it])).length;
  const s = await p.evaluate((t) => { const x = stagedCheck(t, 'broker_evidence.csv'); return { total: x.total, eligible: x.rows.length, rejected: x.rejected.length, published: x.rejected.filter((r) => /already in the published generation/.test(r.why)).length }; }, readFileSync(evidencePath, 'utf8'));
  console.log('  derived: ' + rows.length + ' evidence lines, ' + inGen + ' already in the generation');
  ok(s.total === rows.length && s.published === inGen, 'rejected as "already in the published generation": ' + s.published + ' = derived ' + inGen);
  ok(s.eligible + s.rejected === s.total, 'eligible ' + s.eligible + ' + rejected ' + s.rejected + ' = ' + s.total);
}
const pageErrs = S.errs.slice(0, 5); ok(pageErrs.length === 0, 'no page error' + (pageErrs.length ? ': ' + pageErrs.join(' | ').slice(0, 200) : ''));
console.log(bad.length ? '\nFAILED: ' + bad.length + ' check(s)' : '\nALL CHECKS PASSED');
await S.close(); process.exit(bad.length ? 1 : 0);
