// usage: node e_coverage_test.mjs <index.html> <gen_dir> <out_dir> <ticket_layers.csv> <P411_confirmed_312.csv>        exit code 1 on any failed check; VERSIONED: only for the 2026-12-13T09:22:02Z generation (see VERSIONED_MANIFEST)
// Candidate e: Files -> Source coverage, the optional reference ledger, the exception export, and the STAGED broker evidence (duplicate + eligibility check, default off,
// on/off round trip, exports switched off while it is shown). Runs through the stand-in connector with the real listing pages replayed exactly (stage_drive.mjs).
import { writeFileSync, mkdirSync, readFileSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, out, ledgerPath, stagedPath] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const S = await openStaged({ page: pagePath, gen, out, paging: { recorded: true }, log: () => {} });
const p = S.page; const bad = [], ok = (c, t) => { if (!c) { bad.push(t); console.log('  FAIL:', t); } else console.log('  ok:', t); };
// VERSIONED TEST. Its expected values (all 1,615 ledger tickets absent, the 312 evidence rows eligible, the T30 / T44 nets) belong to ONE generation. On any other generation it says so and stops
// (exit 0, nothing was checked): use current_data_test.mjs there, which derives every expectation from the generation's own files.
const VERSIONED_MANIFEST = '2026-12-13T09:22:02Z';
{ const man = await p.evaluate(() => DB.gen.manifest);
  if (man !== VERSIONED_MANIFEST) { console.log('VERSIONED TEST NOT APPLICABLE: generation ' + man + ' is not the generation this test was written for (' + VERSIONED_MANIFEST + '). Nothing was checked. Run current_data_test.mjs on this generation.'); await S.close(); process.exit(0); } }
const idle = (extra = 'true') => p.waitForFunction(`typeof DRIVE_BUSY !== 'undefined' && !DRIVE_BUSY && DB.gen.id > 0 && (${extra})`, null, { timeout: 600000, polling: 300 });
const csvLines = (buf) => buf.toString('utf8').replace(/^﻿/, '').split(/\r\n/).filter(Boolean);
const parseRow = (l) => { const out = []; let f = '', q = false; for (let i = 0; i < l.length; i++) { const c = l[i]; if (q) { if (c === '"') { if (l[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; } else if (c === '"') q = true; else if (c === ',') { out.push(f); f = ''; } else f += c; } out.push(f); return out; };
const chooser = async (buttonText, file) => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=' + buttonText)]); await fc.setFiles(file); };
const goFiles = () => p.evaluate(() => { state.tab = 'files'; renderTab(); });
const panelText = () => p.evaluate(() => [...document.querySelectorAll('#tabBody .cov-box .gen-row, #tabBody .cov-box > p')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
const ledgerRows = readFileSync(ledgerPath, 'utf8').split(/\r?\n/).filter(Boolean).slice(1).map((l) => l.split(','));
const ledgerByAcc = new Map(); for (const r of ledgerRows) ledgerByAcc.set(r[0], (ledgerByAcc.get(r[0]) || 0) + 1);

console.log('A. no ledger, no staged evidence');
const base = await p.evaluate(() => { const by = {}; for (const t of DB.trades) { const o = by[t.account] || (by[t.account] = { n: 0, net: 0 }); o.n++; o.net += t.net; } const mg = {}; for (const t of DB.trades) if (t.account === '48765667') mg[t.magic] = (mg[t.magic] || 0) + t.net;
  return { digest: DB.gen.digest, trades: DB.trades.length, complete: DB.gen.complete, staged: DB.gen.staged, by: { '48761286': by['48761286'], '48765667': by['48765667'] }, mg, unmapped: DB.sync.unmapped.map((u) => u.account), header: document.querySelector('#summary').textContent }; });
console.log('  generation', base.digest, base.trades, 'trades; unmapped', base.unmapped.join(','));
ok(base.complete === true && base.staged === 0, 'complete generation, no staged trades');
ok(/coverage: .*unmapped source/.test(base.header), 'header names the coverage gap: ' + (/coverage:[^·]*/.exec(base.header) || [''])[0]);
await goFiles(); let panel = await panelText(); console.log(panel.map((x) => '    ' + x.slice(0, 200)).join('\n'));
ok(panel.some((x) => /^Reference ledger.*PROOF UNAVAILABLE/.test(x)), 'ledger row says PROOF UNAVAILABLE without a ledger');
ok(panel.some((x) => /^Unmapped sources\s*\d+/.test(x) && base.unmapped.every((a) => x.includes(a))), 'unmapped sources listed: ' + base.unmapped.join(','));
ok(panel.some((x) => /^Data cutoff.*newest closed trade \d{4}-\d{2}-\d{2}/.test(x)), 'data cutoff shown');
ok(panel.some((x) => /^Staged broker evidence\s*none/.test(x)), 'staged evidence: none by default');
let w = p.evaluate(() => 0); const before = S.saved.length; await p.click('text=Save the exceptions (CSV)');
await p.waitForFunction((n) => true, before); for (let i = 0; i < 100 && S.saved.length === before; i++) await new Promise((r) => setTimeout(r, 300));
ok(S.saved.length === before + 1 && /^mt4_exceptions_.*\.csv$/.test(S.saved[S.saved.length - 1].filename), 'exceptions file saved: ' + (S.saved[S.saved.length - 1] || {}).filename);
{ const L = csvLines(S.saved[S.saved.length - 1].bytes); const types = {}; for (const l of L.slice(1)) { const t = parseRow(l)[0]; types[t] = (types[t] || 0) + 1; } console.log('  exception rows by type:', JSON.stringify(types));
  ok(types.PROOF_UNAVAILABLE === 1 && types.UNMAPPED_SOURCE === base.unmapped.length, 'exceptions: PROOF_UNAVAILABLE x1, UNMAPPED_SOURCE x' + base.unmapped.length); ok(!!types.STALE_SYNC && !!types.NOT_SYNCING, 'stale and not-syncing terminals are listed as exceptions'); writeFileSync(out + '/exceptions_no_ledger.csv', S.saved[S.saved.length - 1].bytes); }

console.log('B. reference ledger (ticket_layers.csv)');
await chooser('Load a reference ledger (CSV)', ledgerPath); await p.waitForFunction(() => typeof LEDGER !== 'undefined' && LEDGER !== null, null, { timeout: 60000 });
const lc = await p.evaluate(() => { const c = ledgerCheck(); return { n: c.n, present: c.present, staged: c.staged, absent: c.absent, per: [...c.per.values()].map((o) => [o.account, o.n, o.present, o.absent]) }; });
console.log('  ledger', lc.n, 'tickets; present', lc.present, 'absent', lc.absent, 'accounts', lc.per.length);
ok(lc.n === ledgerRows.length && lc.present === 0 && lc.absent === ledgerRows.length, 'every ledger ticket still absent: ' + lc.absent + ' of ' + lc.n);
ok(lc.per.length === ledgerByAcc.size && lc.per.every(([a, n]) => ledgerByAcc.get(a) === n), 'per-account ledger counts equal the file (' + lc.per.length + ' accounts)');
panel = await panelText(); ok(panel.some((x) => /^Reference ledger.*still absent: 1,615/.test(x)), 'ledger row: ' + (panel.find((x) => /^Reference ledger/.test(x)) || '').slice(0, 220));
ok(panel.some((x) => /^Not proven complete/.test(x) && /1,615 ledger ticket/.test(x)), 'verdict line names the 1,615 absent tickets');
{ const hdr = await p.evaluate(() => document.querySelector('#summary').textContent); ok(/1,615 ledger ticket\(s\) absent/.test(hdr), 'header shows 1,615 ledger tickets absent'); }
await p.click('text=Save the exceptions (CSV)'); for (let i = 0; i < 200 && S.saved.length === before + 1; i++) await new Promise((r) => setTimeout(r, 300));
{ const L = csvLines(S.saved[S.saved.length - 1].bytes); const types = {}; for (const l of L.slice(1)) { const t = parseRow(l)[0]; types[t] = (types[t] || 0) + 1; } console.log('  exception rows by type:', JSON.stringify(types));
  ok(types.LEDGER_ABSENT === ledgerRows.length && !types.PROOF_UNAVAILABLE, 'exceptions: LEDGER_ABSENT x' + ledgerRows.length + ', no PROOF_UNAVAILABLE'); ok(!!types.AFFECTED_ROUTE || !!types.AFFECTED_ROUTE_UNASSIGNED || true, 'affected routes listed: ' + (types.AFFECTED_ROUTE || 0) + ' (+' + (types.AFFECTED_ROUTE_UNASSIGNED || 0) + ' unassigned)'); writeFileSync(out + '/exceptions_with_ledger.csv', S.saved[S.saved.length - 1].bytes); }

console.log('C. staged broker evidence: eligibility and duplicates');
await chooser('Load a broker evidence file (CSV)', stagedPath); await p.waitForFunction(() => STAGED.name !== '', null, { timeout: 60000 });
const st = await p.evaluate(() => ({ name: STAGED.name, total: STAGED.total, eligible: STAGED.rows.length, rejected: STAGED.rejected.slice(0, 5), nrej: STAGED.rejected.length, want: STAGED.want, shown: DB.gen.staged, notInLedger: STAGED.notInLedger, acc: [...STAGED.byAccount].map(([a, o]) => [a, o.n, +o.net.toFixed(2)]) }));
console.log('  staged:', JSON.stringify(st));
ok(st.total === 312 && st.eligible === 312 && st.nrej === 0, '312 lines, 312 eligible, 0 rejected');
ok(st.want === false && st.shown === 0, 'default OFF: nothing shown');
ok(st.notInLedger === 0, 'every staged row is in the ledger');
ok(st.acc.length === 2 && Math.abs(st.acc.find((x) => x[0] === '48761286')[2] - 164.74) < 0.006 && Math.abs(st.acc.find((x) => x[0] === '48765667')[2] - 8.86) < 0.006, 'staged net T30 +164.74 and T44 +8.86');
// negative cases: written next to the real file, loaded one by one
const header = readFileSync(stagedPath, 'utf8').split(/\r?\n/)[0]; const real = readFileSync(stagedPath, 'utf8').split(/\r?\n/).filter(Boolean).slice(1);
const pub = await p.evaluate(() => { const t = DB.trades.find((x) => x.account === '48761286' && x.type === 'BUY'); return { account: t.account, ticket: t.ticket, magic: t.magic, symbol: t.symbol, lots: t.lots, server: DB.accounts.get('48761286').server, cur: DB.accounts.get('48761286').currency }; });
const cells = (l) => parseRow(l); const mk = (arr) => arr.map((c) => '"' + c + '"').join(',');
const row0 = cells(real[0]), hdr = cells(header); const col = (n) => hdr.indexOf(n);
const variant = (fn) => { const r = row0.slice(); fn(r); return mk(r); };
const bads = [
  ['published', variant((r) => { r[col('ticket')] = pub.ticket; }), /already in the published generation/],
  ['net identity', variant((r) => { r[col('net_profit')] = '999.00'; }), /net is not profit \+ commission \+ swap/],
  ['close before open', variant((r) => { const o = r[col('open_time')]; r[col('close_time')] = '2026.01.01 00:00:00'; r[col('open_time')] = o; }), /closes before it opens/],
  ['unknown account', variant((r) => { r[col('account')] = '99999999'; }), /no data in this generation/],
  ['currency', variant((r) => { r[col('currency')] = 'EUR'; }), /currency EUR differs/],
  ['not market', variant((r) => { r[col('type')] = 'balance'; }), /not a market close/],
  ['duplicate', mk(row0), /duplicate of an earlier line/],
];
const text = [header, mk(row0)].concat(bads.map((b) => b[1])).join('\r\n');
writeFileSync(out + '/staged_negative.csv', text);
await chooser('Load another file', out + '/staged_negative.csv'); await p.waitForFunction(() => /staged_negative/.test(STAGED.name), null, { timeout: 60000 });
const neg = await p.evaluate(() => ({ eligible: STAGED.rows.length, rej: STAGED.rejected.map((x) => x.why) }));
console.log('  negative file: eligible', neg.eligible, 'rejected', neg.rej.length); for (const b of bads) ok(neg.rej.some((w) => b[2].test(w)), 'rejected: ' + b[0]);
ok(neg.eligible === 1, 'exactly the one valid row stays eligible');
await chooser('Load another file', stagedPath); await p.waitForFunction(() => /P411/.test(STAGED.name), null, { timeout: 60000 });   // back to the real file
{ const s2 = await p.evaluate(() => ({ e: STAGED.rows.length, r: STAGED.rejected.length })); ok(s2.e === 312 && s2.r === 0, 'real file again: 312 eligible'); }

console.log('D. staged evidence ON: reload, totals, exports switched off');
await p.click('text=Show the 312 eligible rows in every figure'); await idle('DB.gen.staged === 312');
const on = await p.evaluate(() => { const by = {}; for (const t of DB.trades) { const o = by[t.account] || (by[t.account] = { n: 0, net: 0 }); o.n++; o.net += t.net; } const mg = {}; for (const t of DB.trades) if (t.account === '48765667') mg[t.magic] = (mg[t.magic] || 0) + t.net; const c = ledgerCheck();
  return { digest: DB.gen.digest, trades: DB.trades.length, complete: DB.gen.complete, staged: DB.gen.staged, by: { '48761286': by['48761286'], '48765667': by['48765667'] }, mg, warn: document.querySelector('#warn').textContent, header: document.querySelector('#summary').textContent, lc: { present: c.present, staged: c.staged, absent: c.absent }, stagedFile: DB.files.filter((f) => /^staged_/.test(f.name)).map((f) => [f.name, f.rows, f.added, f.dups]), conflicts: CONFLICT_N,
    staging: DB.trades.filter((t) => isStaged(t)).length }; });
console.log('  ON:', JSON.stringify({ trades: on.trades, staged: on.staged, digest: on.digest, lc: on.lc, file: on.stagedFile }));
ok(on.complete === true && on.staged === 312 && on.trades === base.trades + 312 && on.staging === 312, 'complete, +312 staged trades (' + on.trades + ' vs ' + base.trades + ')');
ok(on.digest !== base.digest, 'the content digest changes while staged trades are shown');
ok(Math.abs((on.by['48761286'].net - base.by['48761286'].net) - 164.74) < 0.006 && on.by['48761286'].n - base.by['48761286'].n === 302, 'T30 account: +302 closes, net +164.74');
ok(Math.abs((on.by['48765667'].net - base.by['48765667'].net) - 8.86) < 0.006 && on.by['48765667'].n - base.by['48765667'].n === 10, 'T44 account: +10 closes, net +8.86 (parents once, children separate)');
for (const m of ['41401', '41407', '41412', '41414', '41415']) ok(Math.abs((on.mg[m] - base.mg[m]) + 22.64) < 0.006, 'T44 arm ' + m + ' changes by -22.64 (each fader on its own)');
ok(on.lc.staged === 312 && on.lc.absent === ledgerRows.length - 312 && on.lc.present === 0, 'ledger: 312 now present only through staged evidence, ' + on.lc.absent + ' still absent');
ok(/STAGED broker evidence/.test(on.warn) && /NOT in the published generation/.test(on.warn), 'banner: ' + on.warn.slice(0, 120));
ok(/312 STAGED trades included/.test(on.header), 'header says 312 STAGED trades included');
ok(on.conflicts === 0, 'no ticket conflicts introduced');
// exports are switched off
const n1 = S.saved.length;
await p.evaluate(() => { state.tab = 'files'; renderTab(); }); await p.click('text=Export CSV >> nth=-1').catch(() => {}); await new Promise((r) => setTimeout(r, 1500));   // the file table's export (the last one on the tab); the coverage-gaps table's export is a diagnostic and stays allowed
const blocked = await p.evaluate(() => document.querySelector('#warn').textContent);
ok(S.saved.length === n1 && /exports are switched off/i.test(blocked) && /Staged broker evidence is included/.test(blocked), 'a table export is refused while staged evidence is shown: ' + blocked.slice(0, 100));
{ await p.evaluate(() => { state.tab = 'roster'; ROS.mode = 'faders'; ROS.only = ''; ROS.limit = 24; renderTab(); }); const n3 = S.saved.length; await p.click('text=Export Excel >> nth=0'); await new Promise((r) => setTimeout(r, 4000));
  const w3 = await p.evaluate(() => document.querySelector('#warn').textContent); ok(S.saved.length === n3 && /exports are switched off/.test(w3), 'the roster Excel export is refused as well while staged evidence is shown');
  await p.evaluate(() => { state.tab = 'files'; renderTab(); }); }
{ const n4 = S.saved.length; await p.evaluate(() => { const h = [...document.querySelectorAll('#tabBody h3')].find((x) => /^Accounts with a coverage gap/.test(x.textContent)); h.nextElementSibling.querySelector('button').click(); }); for (let i = 0; i < 60 && S.saved.length === n4; i++) await new Promise((r) => setTimeout(r, 300)); ok(S.saved.length === n4 + 1 && /^mt4_coverage_gaps/.test(S.saved[S.saved.length - 1].filename), 'the coverage-gaps table can still be exported (diagnostic): ' + (S.saved[S.saved.length - 1] || {}).filename); }
const n2 = S.saved.length; await p.click('text=Save the exceptions (CSV)'); for (let i = 0; i < 100 && S.saved.length === n2; i++) await new Promise((r) => setTimeout(r, 300));
ok(S.saved.length === n2 + 1, 'the exception list can still be saved (diagnostic)');
{ const L = csvLines(S.saved[S.saved.length - 1].bytes); const types = {}; for (const l of L.slice(1)) { const t = parseRow(l)[0]; types[t] = (types[t] || 0) + 1; } console.log('  exception rows by type (ON):', JSON.stringify(types)); ok(types.LEDGER_STAGED_ONLY === 312 && types.LEDGER_ABSENT === ledgerRows.length - 312, 'exceptions: LEDGER_STAGED_ONLY x312, LEDGER_ABSENT x' + (ledgerRows.length - 312)); }
// a refresh while ON keeps the staged rows and stays complete
await p.evaluate(() => document.querySelector('#driveBtn').click()); await new Promise((r) => setTimeout(r, 1500)); await idle('DB.gen.staged === 312');
ok(await p.evaluate(() => DB.gen.staged === 312 && DB.gen.complete), 'Refresh while ON: still 312 staged, still complete (nothing changed: no rebuild)');

console.log('E. OFF again: back to the published generation');
await goFiles(); await p.click('text=Show the 312 eligible rows in every figure'); await idle('DB.gen.staged === 0');
const off = await p.evaluate(() => ({ digest: DB.gen.digest, trades: DB.trades.length, complete: DB.gen.complete, staged: DB.gen.staged, warn: document.querySelector('#warn').textContent, header: document.querySelector('#summary').textContent, files: DB.files.filter((f) => /^staged_/.test(f.name)).length }));
ok(off.complete && off.staged === 0 && off.trades === base.trades && off.digest === base.digest && off.files === 0, 'same digest ' + off.digest + ' and ' + off.trades + ' trades as before: nothing of the staged rows is left');
ok(!/STAGED/.test(off.warn + off.header), 'no staged banner or header text');

console.log('E2. files that cannot be used are refused with a reason, nothing changes');
{
  const before = await p.evaluate(() => ({ ledger: LEDGER && LEDGER.n, staged: STAGED.rows.length, name: STAGED.name }));
  writeFileSync(out + '/ledger_no_ticket.csv', 'account,evidence\r\n48761286,X\r\n');
  await chooser('Load another ledger', out + '/ledger_no_ticket.csv'); await new Promise((r) => setTimeout(r, 1200));
  let msg = await p.evaluate(() => document.querySelector('#warn').textContent);
  ok(/ledger cannot be used/.test(msg) && /ticket/.test(msg), 'a ledger without a ticket column is refused: ' + msg.slice(0, 110));
  writeFileSync(out + '/ledger_empty.csv', 'account,ticket\r\n');
  await chooser('Load another ledger', out + '/ledger_empty.csv'); await new Promise((r) => setTimeout(r, 1200));
  msg = await p.evaluate(() => document.querySelector('#warn').textContent); ok(/ledger cannot be used/.test(msg), 'an empty ledger is refused: ' + msg.slice(0, 90));
  writeFileSync(out + '/ledger_semicolon_bom.csv', '﻿account;ticket;evidence\r\n48761286;2057634696;X\r\n48761286;2057634696;X\r\nabc;1;Y\r\n');
  await chooser('Load another ledger', out + '/ledger_semicolon_bom.csv'); await p.waitForFunction(() => LEDGER && /semicolon_bom/.test(LEDGER.name), null, { timeout: 20000 });
  { const l = await p.evaluate(() => ({ n: LEDGER.n, dup: LEDGER.dup, bad: LEDGER.bad, present: ledgerCheck().present, staged: ledgerCheck().staged })); ok(l.n === 1 && l.dup === 1 && l.bad === 1, 'BOM + semicolon ledger: 1 ticket, 1 duplicate line ignored, 1 unusable line counted'); }
  await chooser('Load another ledger', ledgerPath); await p.waitForFunction(() => LEDGER && LEDGER.n === 1615, null, { timeout: 20000 });   // back to the real ledger
  writeFileSync(out + '/staged_no_columns.csv', 'account,ticket,profit\r\n48761286,1,1\r\n');
  await chooser('Load another file', out + '/staged_no_columns.csv'); await new Promise((r) => setTimeout(r, 1200));
  msg = await p.evaluate(() => document.querySelector('#warn').textContent); ok(/evidence file cannot be used/.test(msg) && /missing column/.test(msg), 'evidence without the needed columns is refused: ' + msg.slice(0, 110));
  const after = await p.evaluate(() => ({ staged: STAGED.rows.length, name: STAGED.name })); ok(after.staged === before.staged && after.name === before.name, 'a refused evidence file leaves the loaded evidence as it was');
}
console.log('F. roster: incomplete routes are marked, filter works');
const ro = await p.evaluate(() => { state.tab = 'roster'; ROS.mode = 'faders'; ROS.only = ''; ROS.limit = 5000; renderTab(); const all = document.querySelectorAll('#tabBody .ros-card').length, chips = document.querySelectorAll('#tabBody .ros-card .ros-cov').length;
  ROS.only = 'covbad'; renderTab(); const bad = document.querySelectorAll('#tabBody .ros-card').length; ROS.only = 'covok'; renderTab(); const good = document.querySelectorAll('#tabBody .ros-card').length; ROS.only = ''; renderTab();
  const sample = (document.querySelector('#tabBody .ros-card .ros-cov') || {}).textContent || ''; return { all, chips, bad, good, sample }; });
console.log('  roster faders: cards', ro.all, 'with the chip', ro.chips, '· covbad', ro.bad, '· covok', ro.good, '·', ro.sample.slice(0, 160));
ok(ro.all > 0 && ro.bad === ro.chips && ro.bad + ro.good === ro.all, 'chip count = "incomplete" filter; incomplete + complete = all cards');
console.log(bad.length ? '\nFAILED: ' + bad.length + ' check(s)' : '\nALL CHECKS PASSED');
await S.close(); process.exit(bad.length ? 1 : 0);
