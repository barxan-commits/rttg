// usage: node magic_pairs_collect.mjs <index.html> <gen_dir> <out_dir> [accounts: comma list | all] [selection JSON, e.g. '{"symbol":"EURUSD","from":"2026-12-01","side":"BUY","account":""}']
// By magic -> "Master and fader pairs" panel (the reviewer's Magic Split, ported to candidate f) on a REAL generation read through the page's own Drive loader (stage_drive.mjs).
// For every account: what the panel computes (headline, one row per master/fader pair, one row per strategy), the two CSV exports pressed through the page's own buttons and the panel text.
// Works with the reviewer's patched candidate e too (the oracle of the port): fields that only the port adds are simply absent there.
import { writeFileSync, mkdirSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, outDir, accArg = 'all', selJson = '{}'] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const S = await openStaged({ page: pagePath, gen, out: outDir + '/stage', paging: { recorded: true }, log: () => {}, viewport: { width: 1700, height: 1100 } });
const p = S.page;
const sel = JSON.parse(selJson);
// the selection goes through the page's own filter controls (the same events a person causes)
if ('account' in sel) await p.selectOption('#fAccount', sel.account || '');
if ('symbol' in sel) await p.selectOption('#fSymbol', sel.symbol || '');
if ('side' in sel) await p.selectOption('#fSide', sel.side || '');
if ('from' in sel) { await p.fill('#fFrom', sel.from || ''); await p.dispatchEvent('#fFrom', 'change'); }
if ('to' in sel) { await p.fill('#fTo', sel.to || ''); await p.dispatchEvent('#fTo', 'change'); }
if ('toTime' in sel) { await p.fill('#fToTime', sel.toTime || ''); await p.dispatchEvent('#fToTime', 'change'); }
const meta = await p.evaluate(() => {
  state.tab = 'magic'; render();
  return { build: DASH_BUILD, digest: DB.gen.digest, openDigest: DB.gen.openDigest, trades: DB.trades.length, cur: CUR.length, accounts: [...new Set(CUR.map((t) => t.account))].sort(), hasPanel: typeof mpCollect === 'function',
    state: { from: state.from, to: state.to, account: state.account, symbol: state.symbol, side: state.side } };
});
if (!meta.hasPanel) { console.log('this build has no pairs panel'); await S.close(); process.exit(2); }
const accounts = accArg === 'all' ? meta.accounts : accArg.split(',').map((s) => s.trim()).filter(Boolean);
const res = { meta, selection: sel, accounts: {} };
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
for (const a of accounts) {
  const t0 = Date.now();
  const one = await p.evaluate((a) => {
    const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const st = (z) => (z ? { n: z.n, net: n(z.net), dd: n(z.dd), score: n(z.score), win: n(z.win), payoff: n(z.payoff), days: z.days, good: z.good, first: z.first, last: z.last, best: z.best, bestNet: n(z.bestNet), ex: n(z.ex), top: n(z.top), topNet: n(z.topNet), smaller: n(z.smaller), buy: n(z.buy), sell: n(z.sell), cost: n(z.cost), syms: z.syms } : null);
    mpState.account = a; mpState.view = 'pairs'; mpState.order = 'dd'; mpState.role = 'All';
    state.tab = 'magic'; renderTab();
    const text = document.querySelector('#magicPairs') ? document.querySelector('#magicPairs').innerText : '';
    const d = mpCollect(CUR, a);
    const routes = d.routes.map((x) => { const r = x.r; return {
      key: x.a + '|' + x.f + '|' + x.sa + '|' + x.sm, f: x.f, sa: x.sa, sm: x.sm, repeated: !!x.repeated, comparable: !!x.comparable, signal: mpSignal(x),
      fs: st(x.fs), ms: st(x.ms), rest: n(x.rest), restCash: n(x.restCash), coverage: n(x.coverage), pairNet: n(x.pairNet), firstNet: n(x.firstNet), masterNet: n(x.masterNet), miss: x.miss,
      fN: r.fN, lotRatio: n(r.lotRatio), capture: n(r.cap && r.cap.capture), mlots: n(r.mlots), flots: n(r.flots), ver: r.ver.length, rec: r.rec.length, await: r.await.n, unm: r.unm.n, other: r.other.n, preAll: r.preAll.n, total: n(r.total),
      open: typeof mpOpen === 'function' ? (() => { const o = mpOpen(x.entry); return { n: o.n, pnl: n(o.pnl), state: o.state }; })() : null }; });
    const whole = d.whole.map((x) => ({ a: x.a, m: x.m, role: x.role, name: x.name, f: x.f, master: x.master, s: st(x.s),
      open: typeof mpOpen === 'function' ? (() => { const o = mpOpen({ a: x.a, m: x.m }); return { n: o.n, pnl: n(o.pnl), state: o.state }; })() : null }));
    return { a, picked: d.picked.length, net: n(d.net), masters: n(d.masters), faders: n(d.faders), other: n(d.other), consistent: d.consistent, currencies: d.currencies, noClosed: d.noClosed || null, routes, whole, text: text.slice(0, 1800) };
  }, a);
  // the two CSVs through the page's own buttons
  S.saved.length = 0;
  const pairsBtn = p.locator('#magicPairs button:has-text("Export pairs CSV")');
  if (await pairsBtn.count() && !(await pairsBtn.first().isDisabled())) { await pairsBtn.first().click(); await p.waitForTimeout(250); }
  const pairsCsv = S.saved.length ? S.saved[S.saved.length - 1] : null; S.saved.length = 0;
  await p.locator('#magicPairs button:has-text("All strategies")').first().click().catch(() => {});
  const stratBtn = p.locator('#magicPairs button:has-text("Export strategies CSV")');
  if (await stratBtn.count() && !(await stratBtn.first().isDisabled())) { await stratBtn.first().click(); await p.waitForTimeout(250); }
  const stratCsv = S.saved.length ? S.saved[S.saved.length - 1] : null; S.saved.length = 0;
  if (pairsCsv) writeFileSync(outDir + '/' + a + '_pairs.csv', pairsCsv.bytes);
  if (stratCsv) writeFileSync(outDir + '/' + a + '_strategies.csv', stratCsv.bytes);
  one.csv = { pairs: pairsCsv ? pairsCsv.filename : null, strategies: stratCsv ? stratCsv.filename : null };
  one.ms = Date.now() - t0;
  res.accounts[a] = one;
  console.log(a, 'routes', one.routes.length, 'strategies', one.whole.length, 'closes', one.picked, 'net', one.net, one.consistent ? '' : 'INCONSISTENT', one.ms + ' ms');
}
// the original By magic table keeps its CSV (headers, units): pressed once on the default sort
S.saved.length = 0;
await p.evaluate(() => { mpState.account = ''; state.tab = 'magic'; renderTab(); });
const legacyBtn = p.locator('#tabBody .toolbar button:has-text("Export CSV")');
if (await legacyBtn.count()) { await legacyBtn.first().click(); await p.waitForTimeout(400); if (S.saved.length) { writeFileSync(outDir + '/legacy_by_magic.csv', S.saved[S.saved.length - 1].bytes); res.legacyCsv = S.saved[S.saved.length - 1].filename; } }
res.pageErrors = S.errs.slice(0, 10);
writeFileSync(outDir + '/pairs.json', JSON.stringify(res));
console.log('page errors:', S.errs.length, '| written', outDir + '/pairs.json');
await S.close();
