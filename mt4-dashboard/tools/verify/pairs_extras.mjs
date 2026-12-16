// usage: node pairs_extras.mjs <index.html> <gen_dir> <out_dir>
// By magic, "Master and fader pairs": the cases the per-account collection does not exercise, on a REAL generation read through the page's own Drive loader (stage_drive.mjs):
//   roles     for every account the role filter partitions the strategies (All = Master + Fader + Copier + Mixed + Other); six representative accounts also press "Export strategies CSV" per role
//   links     cross-account routes (source account differs), the same master feeding several faders, faders copying several masters, standalone masters (a master result with no fader)
//   open      routes and faders with no closed order (open positions only / never copied / no trade in the selection) are counted in the caption, not dropped: independent derivation, with and without a selection
//   warnings  partial generation / stale data / staged evidence: the panel says "inspection only"; the pairs and strategies CSV exports are refused while staged evidence is shown
//   shots     light and dark screenshots of one account (2x)
import { writeFileSync, mkdirSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const S = await openStaged({ page: pagePath, gen, out: outDir + '/stage', paging: { recorded: true }, log: () => {}, viewport: { width: 1700, height: 1200 }, deviceScaleFactor: 2 });
const p = S.page; const res = { checks: [], roles: {}, links: {}, warnings: {} }; const bad = [];
const ok = (c, t) => { res.checks.push([c ? 'PASS' : 'FAIL', t]); if (!c) { bad.push(t); console.log('  FAIL:', t); } else console.log('  ok:', t); };
await p.evaluate(() => { state.tab = 'magic'; renderTab(); });
// ---- roles on every account
const all = await p.evaluate(() => {
  const accs = [...new Set(CUR.map((t) => t.account))].sort(), out = {};
  for (const a of accs) { const d = mpCollect(CUR, a), by = {}; for (const x of d.whole) by[x.role] = (by[x.role] || 0) + 1;
    const routes = d.routes, cross = routes.filter((r) => r.sa && r.sa !== a).length, srcCount = new Map(), fCount = new Map();
    for (const r of routes) { const mk = r.sa + '|' + r.sm; srcCount.set(mk, (srcCount.get(mk) || 0) + 1); fCount.set(r.f, (fCount.get(r.f) || 0) + 1); }
    const masterKeys = new Set(routes.map((r) => r.sa + '|' + r.sm)), standalone = d.whole.filter((x) => x.role === 'Master' && !routes.some((r) => r.sa === a && r.sm === x.m)).length;
    out[a] = { total: d.whole.length, by, routes: routes.length, cross, sharedMasters: [...srcCount.values()].filter((n) => n > 1).length, fadersWithSeveralMasters: [...fCount.values()].filter((n) => n > 1).length, standalone, noClosed: d.noClosed || null }; }
  return out; });
const roleNames = ['Master', 'Fader', 'Copier', 'Mixed', 'Other']; let bads = 0, nAcc = 0, crossN = 0, sharedN = 0, multiN = 0, standN = 0, routesN = 0;
for (const [a, o] of Object.entries(all)) { nAcc++; const sum = roleNames.reduce((x, r) => x + (o.by[r] || 0), 0); if (sum !== o.total) bads++; crossN += o.cross; sharedN += o.sharedMasters; multiN += o.fadersWithSeveralMasters; standN += o.standalone; routesN += o.routes; }
res.roles = { accounts: nAcc, routes: routesN, crossAccountRoutes: crossN, accountsWithSharedMaster: sharedN, fadersWithSeveralMasters: multiN, standaloneMasters: standN, partitionFailures: bads };
ok(bads === 0, 'role filter partitions the strategies on all ' + nAcc + ' accounts (All = Master + Fader + Copier + Mixed + Other)');
console.log('  routes', routesN, '· cross-account', crossN, '· shared masters', sharedN, '· faders with several masters', multiN, '· standalone masters', standN);
ok(crossN > 0 && multiN > 0 && standN > 0, 'the generation exercises cross-account routes, faders with several masters and standalone masters (' + crossN + ' / ' + multiN + ' / ' + standN + ')');
// ---- role CSVs for six accounts: the export of a role equals the strategies of that role
const accounts = ['48761260', '48753031', '48761286', '7013972', '48765147', '48752374'].filter((a) => all[a]);
const parseLine = (l) => { const out = []; let f = '', q = false; for (let i = 0; i < l.length; i++) { const c = l[i]; if (q) { if (c === '"') { if (l[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; } else if (c === '"') q = true; else if (c === ',') { out.push(f); f = ''; } else f += c; } out.push(f); return out; };
const nRows = (buf) => buf.toString('utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean).length - 1;
for (const a of accounts) {
  for (const role of ['All', ...roleNames]) {
    await p.evaluate(([a, role]) => { mpState.account = a; mpState.view = 'all'; mpState.role = role; state.tab = 'magic'; renderTab(); }, [a, role]);
    const want = await p.evaluate(([a, role]) => mpCollect(CUR, a).whole.filter((x) => role === 'All' || x.role === role).length, [a, role]);
    S.saved.length = 0; const btn = p.locator('#magicPairs button:has-text("Export strategies CSV")');
    if (!(await btn.count())) { ok(want === 0, a + ' role ' + role + ': no export button and no strategy (' + want + ')'); continue; }
    if (await btn.first().isDisabled()) { ok(want === 0, a + ' role ' + role + ': export disabled and no strategy (' + want + ')'); continue; }
    await btn.first().click(); await p.waitForTimeout(250); const f = S.saved[S.saved.length - 1];
    ok(!!f && nRows(f.bytes) === want, a + ' role ' + role + ': strategies CSV has ' + (f ? nRows(f.bytes) : '–') + ' rows = ' + want + ' strategies of the view');
  }
}
// ---- routes and faders without a closed order are counted, never dropped (caption counters against an independent derivation, with and without a selection)
const noClosedProbe = () => {
  const out = { accounts: 0, mismatch: [], capMismatch: [], total: { openOnly: 0, never: 0, faderOpen: 0, faderIdle: 0 }, cfgNone: 0, obsOpenOnly: 0, popCfgNone: null, boxFaders: null };
  const closedKeys = new Set(); for (const t of CUR) closedKeys.add(t.account + '|' + t.magic);
  const cfg = new Map(); for (const e of (ROSTER ? ROSTER.faders : [])) cfg.set(e.a + '|' + String(e.m), e);
  const OIX = rosOpenIndex();
  const accts = new Set([...DB.accounts.keys(), ...[...cfg.values()].map((e) => e.a)]);
  for (const a of accts) {
    const o = mpCollect(CUR, a); out.accounts++;
    let fo = 0, fi = 0;
    for (const [k, e] of cfg) { if (e.a !== a || closedKeys.has(k)) continue; const b = OIX.get(k); if (b && b.all.some(openPass)) fo++; else fi++; }
    for (const [k, b] of OIX) { if (!k.startsWith(a + '|') || cfg.has(k) || closedKeys.has(k)) continue; if (b.all.some((q) => faderOf(q).is) && b.all.some(openPass)) { fo++; out.obsOpenOnly++; } }
    const nc = o.noClosed; if (nc.faderOpen !== fo || nc.faderIdle !== fi) out.mismatch.push({ a, page: nc, derived: { faderOpen: fo, faderIdle: fi } });
    for (const k of Object.keys(out.total)) out.total[k] += nc[k] || 0;
    if (o.picked.length) {   // the caption of an account that has a table says exactly what the counters say
      mpState.account = a; mpState.view = 'pairs'; mpState.role = 'All'; state.tab = 'magic'; renderTab();
      const cap = (document.querySelector('#magicPairs .mpSub') || {}).textContent || '';
      const want = [['route(s) with open positions only', nc.openOnly], ['configured master(s) never copied', nc.never], ['fader(s) with open positions only', nc.faderOpen], ['configured fader(s) with no trade in this selection', nc.faderIdle]];
      for (const [txt, n] of want) { const has = cap.includes(txt); if (has !== (n > 0)) out.capMismatch.push(a + ': "' + txt + '" ' + (has ? 'shown' : 'absent') + ' with count ' + n); }
    }
  }
  for (const k of cfg.keys()) if (!closedKeys.has(k)) out.cfgNone++;
  out.popCfgNone = faderPopulation(curByAM(CUR)).cfgNone;
  const C = consistencyRun(), line = C.rows.find((x) => /faders with open positions and no closed order/.test(x.what)); const m = line && /^(\d+) /.exec(line.detail); out.boxFaders = m ? +m[1] : null;
  return out;
};
const checkNoClosed = (label, n) => {
  ok(n.mismatch.length === 0, label + ': faders with no closed order: the caption counters equal an independent derivation (roster + selection + open positions) on all ' + n.accounts + ' accounts' + (n.mismatch.length ? ' ' + JSON.stringify(n.mismatch.slice(0, 3)) : ''));
  ok(n.capMismatch.length === 0, label + ': the caption names each kind exactly when its count is above zero' + (n.capMismatch.length ? ' ' + JSON.stringify(n.capMismatch.slice(0, 3)) : ''));
  ok(n.total.faderOpen + n.total.faderIdle === n.cfgNone + n.obsOpenOnly && n.cfgNone === n.popCfgNone, label + ': faders with open positions only ' + n.total.faderOpen + ' + configured faders with no trade ' + n.total.faderIdle + ' = ' + n.cfgNone + ' configured faders without a closed order (population ' + n.popCfgNone + ') + ' + n.obsOpenOnly + ' observed with open positions only');
  ok(n.boxFaders === n.total.faderOpen, label + ': the in-page check lists ' + n.boxFaders + ' faders with open positions and no closed order = the ' + n.total.faderOpen + ' of By magic');
};
res.links.noClosed = {};
res.links.noClosed.all = await p.evaluate(noClosedProbe); console.log('  routes without a closed order, all accounts:', JSON.stringify(res.links.noClosed.all.total), '· configured faders without a closed order', res.links.noClosed.all.cfgNone);
checkNoClosed('no selection', res.links.noClosed.all);
await p.selectOption('#fSymbol', 'XAUUSD'); await p.waitForTimeout(300);
res.links.noClosed.xau = await p.evaluate(noClosedProbe); console.log('  symbol XAUUSD:', JSON.stringify(res.links.noClosed.xau.total), '· configured faders without a closed order', res.links.noClosed.xau.cfgNone);
checkNoClosed('symbol XAUUSD', res.links.noClosed.xau);
await p.selectOption('#fSymbol', ''); await p.waitForTimeout(300);
// ---- warnings and export blocks
await p.evaluate(() => { mpState.account = '48761260'; mpState.view = 'pairs'; mpState.role = 'All'; state.tab = 'magic'; renderTab(); });
const warn0 = await p.evaluate(() => [...document.querySelectorAll('#magicPairs .mpWarning')].map((x) => x.textContent));
res.warnings.initial = warn0; console.log('  warning now:', JSON.stringify(warn0));
const saved0 = S.saved.length;
const blocked = await p.evaluate(() => { DB.gen.staged = 5; renderTab(); const w = [...document.querySelectorAll('#magicPairs .mpWarning')].map((x) => x.textContent); const b = [...document.querySelectorAll('#magicPairs button')].find((x) => /Export pairs CSV/.test(x.textContent)); if (b && !b.disabled) b.click(); return { w, flash: (document.querySelector('#warn') || {}).textContent || '' }; });
await p.waitForTimeout(300);
ok(S.saved.length === saved0 && blocked.w.some((x) => /inspection only/.test(x)), 'staged evidence shown: the panel says inspection only and the pairs CSV is refused (no file saved)');
const blocked2 = await p.evaluate(() => { mpState.view = 'all'; renderTab(); const b = [...document.querySelectorAll('#magicPairs button')].find((x) => /Export strategies CSV/.test(x.textContent)); if (b && !b.disabled) b.click(); return 1; }); await p.waitForTimeout(300);
ok(S.saved.length === saved0, 'staged evidence shown: the strategies CSV is refused as well');
await p.evaluate(() => { DB.gen.staged = 0; DB.gen.partial = true; mpState.view = 'pairs'; renderTab(); });
const wp = await p.evaluate(() => [...document.querySelectorAll('#magicPairs .mpWarning')].map((x) => x.textContent)); ok(wp.some((x) => /inspection only/.test(x)), 'partial generation: the panel says inspection only');
await p.evaluate(() => { DB.gen.partial = false; renderTab(); });
// ---- screenshots, light and dark
for (const theme of ['light', 'dark']) {
  await p.evaluate((t) => { document.documentElement.setAttribute('data-theme', t); mpState.account = '48761260'; mpState.view = 'pairs'; state.tab = 'magic'; renderTab(); }, theme);
  await p.emulateMedia({ colorScheme: theme }); await p.waitForTimeout(400);
  const el = p.locator('#magicPairs'); if (await el.count()) await el.first().screenshot({ path: outDir + '/pairs_' + theme + '.png' });
}
res.errs = S.errs.slice(0, 5); ok(res.errs.length === 0, 'no page error');
writeFileSync(outDir + '/pairs_extras.json', JSON.stringify({ res, all }, null, 1));
console.log(bad.length ? '\nFAILED: ' + bad.length : '\nALL CHECKS PASSED'); await S.close(); process.exit(bad.length ? 1 : 0);
