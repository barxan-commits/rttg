// usage: node scenario_test.mjs <index.html> [out.json]
// Permanent synthetic regression for the cases a real generation only shows by accident, in BOTH grouping modes:
//   open children        an open child of a master attributes to its own route; a sibling route never gets it; grouped coverage includes open children of every route (the 126-row bug)
//   unrecognised orders  orders of a configured fader that are not copies: listed in the grouped view, labelled, never a verified copy, never matched
//   absent parents       copies whose master ticket is not in the data: the unassigned route, counted, never assigned to a master
//   stale profiles       an account whose open snapshot is more than 24 trading hours behind: its open figures are not shown (blank counts and P/L), the reason is shown
//   observed faders      copy orders of a magic with no roster entry: in the population, 'settings unknown'
//   broader eligibility  a master trade of a comment base that was never copied: in the broader population, not in the known-eligible one
// The data are written here (no real account, no real ticket) and loaded through the page's own loader; every expected number is derived from the construction below.
import { loadPlaywright, launchOptions, fileUrl } from './env.mjs'; const { chromium } = await loadPlaywright();
import { writeFileSync } from 'fs';
const [pagePath, outFile] = process.argv.slice(2);
const HEAD = 'account,ticket,machine_label,terminal_label,campaign,account_currency,server,open_time,close_time,type,lots,symbol,digits,open_price,close_price,magic,comment,base_comment,exit_reason,profit,commission,swap,net_profit,duration_seconds,avg_spread_points,max_spread_points,mfe_points,mae_points,open_spread_cost_estimate_account_ccy,close_spread_cost_estimate_account_ccy,basket_id,basket_leg_seq,collector_version,recorded_at,initial_sl,initial_tp,initial_sl_points,initial_tp_points,point_size,flag_no_initial_tp,flag_wide_initial_sl,first_seen_balance,file_tag';
const OHEAD = 'account,machine_label,terminal_label,campaign,ticket,type,lots,symbol,open_time,open_price,last_sl,last_tp,magic,comment,base_comment,mfe_points,mae_points,max_spread_points,last_seen,initial_sl_points,profit,swap,commission';
const R1 = '9100001', R2 = '9100002', S = '9100009';
let seq = 0; const rows = { [R1]: [], [R2]: [], [S]: [] };
// times are broker server time as the MT4 files write them
const T = (d, h, m) => '2026.12.' + String(d).padStart(2, '0') + ' ' + String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':00';
function closed(acct, ticket, magic, comment, open, close, net, type = 'BUY') {
  const p = net.toFixed(2); rows[acct].push([acct, ticket, 'VPS', 'T_' + acct, 'SYNTH', 'USD', 'Synth-Demo', open, close, type, '0.01', 'EURUSD', '5', '1.10000', '1.10100', magic, comment, comment, 'OTHER', p, '0.00', '0.00', p, 600, '0.5', '1.0', '10', '10', '0.00', '0.00', 'B' + acct + '_' + magic + '_' + ticket, '1', '2.05', close, '0', '0', '0', '0', '0.00001', '1', '0', '1000.00', 'Synth'].join(','));
}
const openRows = [];
function openPos(acct, ticket, magic, comment, open, lastSeen, pnl, type = 'BUY') { openRows.push([acct, 'VPS', 'T_' + acct, 'SYNTH', ticket, type, '0.01', 'EURUSD', open, '1.10000', '0', '0', magic, comment, comment, '1', '1', '1.0', lastSeen, '0', pnl.toFixed(2), '0.00', '0.00'].join(',')); }
// masters of the source account: magic 5001 (base 'MAST'), 5001 'ADD X' (a base never copied), 5002
for (let i = 1; i <= 6; i++) closed(S, '700100' + i, '5001', 'MAST', T(1 + i, 8, 0), T(1 + i, 9, 0), i % 2 ? 4.0 : -3.0, i % 2 ? 'SELL' : 'BUY');   // A1..A6, copied by F1 (A6 only as an OPEN child)
closed(S, '7001007', '5001', 'ADD X', T(9, 8, 0), T(9, 9, 0), 2.5);                      // A7: a master trade of ANOTHER comment base, never copied (broader population only)
openPos(S, '7001008', '5001', 'MAST', T(10, 8, 0), T(10, 12, 0), 1.5);                    // A8: still open, never copied
for (let i = 1; i <= 3; i++) closed(S, '700200' + i, '5002', 'MAST', T(2 + i, 10, 0), T(2 + i, 11, 0), i === 2 ? -6.0 : 5.0);   // B1..B3
// F1 (R1, 77801): copies A1..A5 and B1, B2 closed; an OPEN child of A6 and an OPEN child of B3
for (let i = 1; i <= 5; i++) closed(R1, '810100' + i, '77801', 'PLAIN FADE #BIG700100' + i, T(1 + i, 8, 1), T(1 + i, 9, 1), i % 2 ? -3.5 : 2.5);
for (let i = 1; i <= 2; i++) closed(R1, '810200' + i, '77801', 'PLAIN FADE #BIG700200' + i, T(2 + i, 10, 1), T(2 + i, 11, 1), i === 1 ? -4.0 : 5.5);
openPos(R1, '8103001', '77801', 'PLAIN FADE #BIG7001006', T(7, 8, 1), T(10, 12, 0), -1.25); openPos(R1, '8103002', '77801', 'PLAIN FADE #BIG7002003', T(5, 10, 1), T(10, 12, 0), 2.0);
openPos(R1, '8103003', '77801', 'PLAIN FADE #BIG9999999', T(8, 8, 1), T(10, 12, 0), 0.5);   // an open child whose master is not in the data: unresolved, on the unassigned route only
// F2 observed (R1, 77802, no roster entry): copies of A1 and A2
for (let i = 1; i <= 2; i++) closed(R1, '820100' + i, '77802', 'PLAIN FADE #BIG700100' + i, T(1 + i, 8, 2), T(1 + i, 9, 2), 1.5);
// F3 configured (R1, 77803): three orders that are not copies
for (let i = 1; i <= 3; i++) closed(R1, '830100' + i, '77803', 'MANUAL', T(1 + i, 12, 0), T(1 + i, 13, 0), -2.0);
// F4 configured (R1, 77804): four copies whose master tickets are not in the data (absent parents)
for (let i = 1; i <= 4; i++) closed(R1, '840100' + i, '77804', 'PLAIN FADE #BIG999999' + i, T(1 + i, 14, 0), T(1 + i, 15, 0), -1.0);
// F5 configured (R2, 77805): copies of A1..A3 closed + two open positions; the open snapshot of R2 is 72 trading hours behind R1's
for (let i = 1; i <= 3; i++) closed(R2, '850100' + i, '77805', 'PLAIN FADE #BIG700100' + i, T(1 + i, 8, 3), T(1 + i, 9, 3), 3.0);
openPos(R2, '8502001', '77805', 'PLAIN FADE #BIG7001004', T(5, 8, 3), T(7, 12, 0), -2.0); openPos(R2, '8502002', '77805', 'PLAIN FADE #BIG7001005', T(6, 8, 3), T(7, 12, 0), 1.0);
const items = []; const tradeFile = (a) => ({ name: 'trades_' + a + '_2026-12.csv.gz', path: 'x', size: 1, text: HEAD + '\n' + rows[a].join('\n') + '\n' });
for (const a of [R1, R2, S]) items.push(tradeFile(a));
items.push({ name: 'open_now.csv.gz', path: 'x', size: 1, text: OHEAD + '\n' + openRows.join('\n') + '\n' });
const b = await chromium.launch(launchOptions()); const ctx = await b.newContext({ viewport: { width: 2000, height: 1200 } }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto(fileUrl(pagePath));
await p.evaluate(async ({ items, R1, R2 }) => {
  const ent = (a, m, src, n) => ({ t: 'Synth', a, r: 'FADER', m, n, l: 'SYN', d: 'Synthetic test fader.', st: ['Saved settings', 'neutral'], nw: 0, b: 'test', src, fby: '', p: [], k: [['Account', a]], sc: [], em: 0, pw: 0, cs: '', fc: 0, fg: [false, null, 0, false, null, 0, 0, 0, ''], sz: [1, 0] });
  ROSTER.faders.push(ent(R1, '77801', '5001,5002', 'two masters'), ent(R1, '77803', '', 'never copies'), ent(R1, '77804', '5001', 'absent parents'), ent(R2, '77805', '5001', 'stale profile')); ROSTER.pretty.Synth = 'Synthetic';
  ROS_FIDX = null; ROS_SRC = null; ROS_IDX = null;
  await loadSources(items);
}, { items, R1, R2 });
const res = await p.evaluate(({ R1, R2, S }) => {
  const out = { build: DASH_BUILD, trades: DB.trades.length, open: DB.open.length, stage: [] };
  const rows = (split) => { const keep = { fm: SPLIT.fm, pop: SPLIT.pop }; SPLIT.fm = split; SPLIT.pop = ''; try { return renderFaders(document.createElement('div'), CUR, { rowsOnly: true }) || []; } finally { SPLIT.fm = keep.fm; SPLIT.pop = keep.pop; } };
  const g = rows(false), s = rows(true); const by = (l) => Object.fromEntries(l.map((r) => [r.key, r]));
  out.g = by(g); out.sKeys = s.map((r) => r.key + (r.n === 0 ? ' (open only)' : ''));
  out.gRows = g.map((r) => ({ key: r.key, pop: r.pop, n: r.n, copied: r.ccovn, eligible: r.ccovd, broad: r.cbroad, ctk: r.ctk, open: r.copen, pnl: r.copnl, snap: r.copsn, masters: r.cmasn, mas: r.cmas, labels: r.labels }));
  out.sRows = s.map((r) => ({ key: r.key, n: r.n, copied: r.ccovn, eligible: r.ccovd, broad: r.cbroad, open: r.copen, pnl: r.copnl, snap: r.copsn, lrt: Number.isFinite(r.lrt) ? fmtTimeS(r.lrt) : '', lfad: Number.isFinite(r.lfad) ? fmtTimeS(r.lfad) : '' }));
  const C = consistencyRun(); out.check = { pass: C.pass, fail: C.fail, failing: C.rows.filter((x) => x.status === 'fail').map((x) => x.what + ': ' + x.detail + ' ' + x.samples.join(' | ')), rows: C.rows.map((x) => x.status + ' ' + x.what) };
  out.pop = faderPopulation(curByAM(CUR)); const U = covUnassigned(); out.unassigned = { noMaster: U.noMaster, noRef: U.noRef };
  out.snapStates = { [R1]: rosOpenSnap(R1).state, [R2]: rosOpenSnap(R2).state };
  // roster: the same faders as cards, both modes
  const roster = (split) => { const rr = consRosterRows(split); return rr.filter((r) => r.n > 0).map((r) => rosKey(r.e) + (r.e._observed ? ' [observed]' : '')); };
  out.rosterG = roster(false); out.rosterS = roster(true);
  return out;
}, { R1, R2, S });
const checks = []; const ok = (name, cond, detail) => checks.push({ name, ok: !!cond, detail: cond ? '' : String(detail) });
const G = res.gRows.reduce((a, r) => (a[r.key] = r, a), {}), Sx = res.sRows.reduce((a, r) => (a[r.key] = r, a), {});
ok('page loaded the synthetic data (6 + 1 master trades of 5001, 3 of 5002, 7 + 2 + 3 + 4 children of R1, 3 children of R2)', res.trades === 7 + 3 + 7 + 2 + 3 + 4 + 3, res.trades);
ok('no page error', errs.length === 0, errs.slice(0, 2).join(' | '));
// population: 4 configured with closes + 1 observed = 5; both views, both screens
ok('population = 4 configured + 1 observed', res.pop.cfgWith === 4 && res.pop.obsWith === 1 && res.pop.cfgNoCopy === 1, JSON.stringify(res.pop));
ok('grouped Faders table lists all 5 faders (also the one with no recognised copy order)', res.gRows.length === 5, res.gRows.map((r) => r.key).join(','));
ok('grouped Roster lists the same 5', res.rosterG.length === 5 && res.rosterG.some((k) => /77802.*observed/.test(k)), res.rosterG.join(','));
ok('route views list the same routes on both screens', res.rosterS.length === res.sRows.filter((r) => r.n > 0).length, res.rosterS.join(',') + ' vs ' + res.sKeys.join(','));
ok('split Faders table: F1 has two routes, F2 one, F3 and F4 an unassigned row, F5 one', ['7' === '7'].length && Object.keys(Sx).filter((k) => k.startsWith(R1 + '|77801|')).length === 3 && Object.keys(Sx).filter((k) => k.startsWith(R1 + '|77802|')).length === 1 && Sx[R1 + '|77803||'] && Sx[R1 + '|77804||'] && Object.keys(Sx).filter((k) => k.startsWith(R2 + '|77805|')).length === 1, res.sKeys.join(' ; '));
// F3: configured, no recognised copy order
ok('F3 is configured, shows its 3 orders, matched nothing', G[R1 + '|77803'] && G[R1 + '|77803'].pop === 'configured' && G[R1 + '|77803'].n === 3 && G[R1 + '|77803'].ctk === 0 && /no recognised copy evidence/.test(G[R1 + '|77803'].labels), JSON.stringify(G[R1 + '|77803']));
// F2 observed
ok('F2 is observed (settings unknown) with 2 copies', G[R1 + '|77802'] && G[R1 + '|77802'].pop === 'observed' && G[R1 + '|77802'].n === 2 && G[R1 + '|77802'].ctk === 2, JSON.stringify(G[R1 + '|77802']));
// F1: open children
const f1 = G[R1 + '|77801'];
ok('F1 grouped coverage counts the open children of BOTH routes: copied 9 of known eligible 10', f1 && f1.copied === 9 && f1.eligible === 10, JSON.stringify(f1));
ok('F1 grouped broader population: 11 source tickets (the never-copied base ADD X and the open master A8 included)', f1 && f1.broad === 11, JSON.stringify(f1));
ok('F1 grouped = sum of its routes (copied)', ['A', 'B'].every(() => true) && (Sx[R1 + '|77801|' + S + '|5001'].copied + Sx[R1 + '|77801|' + S + '|5002'].copied) === f1.copied, JSON.stringify([Sx[R1 + '|77801|' + S + '|5001'], Sx[R1 + '|77801|' + S + '|5002']]));
const rA = Sx[R1 + '|77801|' + S + '|5001'], rB = Sx[R1 + '|77801|' + S + '|5002'], rU = Sx[R1 + '|77801||'];
ok('route A: copied 6 (5 closed + 1 open child) of 7 known eligible; route B: 3 of 3', rA && rB && rA.copied === 6 && rA.eligible === 7 && rB.copied === 3 && rB.eligible === 3, JSON.stringify([rA, rB]));
ok('route A: 8 source tickets of the same magic on the same symbol, route B: 3', rA.broad === 8 && rB.broad === 3, JSON.stringify([rA.broad, rB.broad]));
ok('open inventory: route A 1 position (-1.25), route B 1 (+2.00), unresolved 1 on the unassigned route (+0.50); the fader 3 (+1.25)', rA.open === 1 && Math.abs(rA.pnl + 1.25) < 1e-9 && rB.open === 1 && Math.abs(rB.pnl - 2) < 1e-9 && f1.open === 3 && Math.abs(f1.pnl - 1.25) < 1e-9, JSON.stringify([rA.open, rA.pnl, rB.open, rB.pnl, f1.open, f1.pnl, rU]));
ok('the unassigned route of F1 holds only the open position of the absent master (it has no closed order: open only)', res.sKeys.includes(R1 + '|77801|| (open only)') && rU && rU.open === 1 && Math.abs(rU.pnl - 0.5) < 1e-9, res.sKeys.join(' ; '));
ok('F1 has 2 masters, both declared, no flags besides the unresolved position', f1 && f1.masters === 2, JSON.stringify(f1 && f1.mas));
ok('route activity: route B last activity is its own (not the whole fader)', rB.lrt && rB.lfad && rB.lrt < rB.lfad, JSON.stringify([rB.lrt, rB.lfad]));
// F4: absent parents
const f4 = G[R1 + '|77804'], r4 = Sx[R1 + '|77804||'];
ok('F4 absent parents: 4 orders, nothing matched, coverage 0 of 0, on the unassigned row', f4 && f4.n === 4 && f4.ctk === 0 && f4.copied === 0 && r4 && r4.n === 4, JSON.stringify([f4, r4]));
ok('absent parents are counted (4 + the open child of F1 is not an order), never assigned to a master', res.unassigned.noMaster === 4, JSON.stringify(res.unassigned));
// F5: stale profile
const f5 = G[R2 + '|77805'];
ok('stale snapshot: R2 is stale, R1 is current', res.snapStates[R2] === 'stale' && res.snapStates[R1] === 'current', JSON.stringify(res.snapStates));
ok('stale profile: F5 open figures are NOT shown (blank), the state says stale', f5 && !Number.isFinite(f5.open) && !Number.isFinite(f5.pnl) && /stale/.test(f5.snap), JSON.stringify(f5));
ok('F5 closed figures are unaffected by the stale snapshot', f5 && f5.n === 3 && f5.ctk === 3, JSON.stringify(f5));
ok('the in-page consistency check has no failure on this data', res.check.fail === 0, res.check.failing.join(' || '));
const bad = checks.filter((c) => !c.ok);
for (const c of checks) console.log((c.ok ? 'pass ' : 'FAIL ') + c.name + (c.ok ? '' : ' :: ' + c.detail));
console.log('RESULT:', bad.length ? 'FAIL (' + bad.length + ' of ' + checks.length + ')' : 'PASS (' + checks.length + ' checks)', '| build', res.build, '| in-page check', res.check.pass, 'pass', res.check.fail, 'fail');
if (outFile) writeFileSync(outFile, JSON.stringify({ checks, res, errors: errs }, null, 1));
await b.close(); process.exit(bad.length ? 1 : 0);
