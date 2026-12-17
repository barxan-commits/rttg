// What the page shows for the headline numbers (Net, trades, win rate, profit factor, drawdown ...), the four charts (cumulative net, drawdown, daily net, one bar per account + magic) and
// every grouping tab (By magic in all its modes, By comment base / raw, By symbol, By account, Exit reasons, Hour / weekday, Added (first trade), Magic x comment, Trades), for a list of
// selections made through the page's OWN filter controls (account, symbol, magic, side, dates). Read-only; one browser job. tabs_check.py compares the output with an independent ledger.
//
// usage: PLAYWRIGHT_PATH=... STAGE_PAGING=recorded node tabs_collect.mjs <page.html> <gen dir> <out.json> [--switch-off] [--quick]
//   --quick  only three selections (all trades, one account, one account + symbol + dates): for a smoke run
// What is captured is what the page hands to its own drawing functions (lineChart / columnChart / barChartH and table()), plus the headline tiles as drawn; nothing is recomputed here.
import { writeFileSync, mkdirSync } from 'fs';
import { openStaged } from '../../../tools/verify/stage_drive.mjs';
const [pagePath, gen, outFile] = process.argv.slice(2);
const OFF = process.argv.includes('--switch-off'), QUICK = process.argv.includes('--quick');
mkdirSync(outFile + '.work', { recursive: true });
const S = await openStaged({ page: pagePath, gen, out: outFile + '.work', paging: { recorded: true }, log: () => {}, viewport: { width: 1800, height: 1000 },
  initScript: OFF ? "try { localStorage.setItem('mt4dash-autoroster', 'off'); } catch (e) {}" : undefined });
const p = S.page;
const meta = await p.evaluate((LIMIT) => {
  const cap = window.__cap = { charts: {}, tables: [] };
  const scal = (o, skip) => { const r = {}; for (const k of Object.keys(o)) { if (skip && skip.has(k)) continue; const v = o[k]; if (typeof v === 'number' || typeof v === 'boolean' || (typeof v === 'string' && v.length <= 300)) r[k] = v; } return r; };
  window.__scal = scal;
  for (const name of ['lineChart', 'columnChart', 'barChartH']) {
    const orig = window[name]; if (typeof orig !== 'function') continue; let seq = 0;
    window[name] = function (host, a, b) {
      const id = (host && host.id) || ('anon' + (seq++));
      if (name === 'lineChart') cap.charts[id] = { kind: name, series: (a || []).map((s) => ({ name: s.name, pts: (s.pts || []).map((q) => [q[0], q[1]]) })) };
      else cap.charts[id] = { kind: name, items: (a || []).map((it) => scal(it, new Set(['arr']))) };
      return orig.apply(this, arguments);
    };
  }
  const origTable = window.table;
  window.table = function (host, cols, rows, opts) {
    const rec = { tabId: opts && opts.tabId, n: rows.length, cols: cols.map((c) => ({ key: c.key, label: c.label })) };
    if (!(opts && opts.tabId === 'trades')) {
      // a table with more than LIMIT rows (the raw-comment view has one row per copy order) keeps its LIMIT largest rows and the sums of ALL rows: the checker then compares every kept row, the row count and the sums
      if (rows.length > LIMIT) {
        let sn = 0, sx = 0; for (const r of rows) { if (typeof r.n === 'number') sn += r.n; if (typeof r.net === 'number') sx += r.net; }
        const top = rows.slice().sort((a, b) => (b.n || 0) - (a.n || 0) || (String(a.label) < String(b.label) ? -1 : 1)).slice(0, LIMIT);
        rec.rows = top.map((r) => scal(r)); rec.partial = true; rec.fullN = rows.length; rec.sumN = sn; rec.sumNet = sx;
      } else rec.rows = rows.map((r) => scal(r));
      if (opts && opts.footer && typeof opts.footer === 'object') rec.footer = scal(opts.footer);
    }
    cap.tables.push(rec);
    return origTable.apply(this, arguments);
  };
  const cnt = (f, pred) => { const m = new Map(); for (const t of DB.trades) { if (pred && !pred(t)) continue; const k = f(t); m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]); };
  const acc = cnt((t) => t.account)[0][0], sym = cnt((t) => t.symbol)[0][0], mag = cnt((t) => t.magic, (t) => t.magic !== '0')[0][0];
  const accSym = cnt((t) => t.symbol, (t) => t.account === acc)[0][0];
  return { build: DASH_BUILD, genManifest: DB.gen && DB.gen.manifest, trades: DB.trades.length, switch: typeof AUTOROSTER_ON !== 'undefined' ? (AUTOROSTER_ON ? 'on' : 'off') : 'n/a',
    picks: { account: acc, symbol: sym, magic: mag, accountSymbol: accSym, maxDay: fmtDate(dataMaxTime()) } };
}, +process.env.TABS_ROW_LIMIT || 3000);
const pk = meta.picks;
const addDays = (ymd, d) => { const t = new Date(ymd + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10); };
const ymd = (s) => s.replace(/\./g, '-');
const maxDay = ymd(pk.maxDay);
const SELECTIONS = [
  { name: 'all trades', f: {} },
  { name: 'busiest account', f: { account: pk.account } },
  { name: 'busiest account + its busiest symbol + from 2026-11-15', f: { account: pk.account, symbol: pk.accountSymbol, from: '2026-11-15' } },
  { name: 'last 30 days of the data', f: { from: addDays(maxDay, -29) } },
  { name: 'window 2026-10-01 .. 2026-11-15', f: { from: '2026-10-01', to: '2026-11-15' } },
  { name: 'busiest symbol', f: { symbol: pk.symbol } },
  { name: 'BUY only', f: { side: 'BUY' } },
  { name: 'busiest magic', f: { magic: pk.magic } },
];
const use = QUICK ? SELECTIONS.filter((s, i) => [0, 1, 2].includes(i)) : SELECTIONS;
// every tab and the grouping modes of each (the toggles the page offers on that tab)
const MODES = [
  { tab: 'magic', label: 'By magic: one row per account + magic', set: { 'SPLIT.magic': true, 'SPLIT.fm': false, 'SPLIT.nt': false } },
  { tab: 'magic', label: 'By magic: faders split by master', set: { 'SPLIT.magic': true, 'SPLIT.fm': true, 'SPLIT.nt': false } },
  { tab: 'magic', label: 'By magic: fleet aggregate', set: { 'SPLIT.magic': false, 'SPLIT.fm': false, 'SPLIT.nt': false } },
  { tab: 'magic', label: 'By magic: roster entries without trades', set: { 'SPLIT.magic': true, 'SPLIT.fm': false, 'SPLIT.nt': true } },
  { tab: 'comment', label: 'By comment: base', set: { 'state.commentMode': 'base' } },
  { tab: 'comment', label: 'By comment: raw', set: { 'state.commentMode': 'raw' } },
  { tab: 'magiccomment', label: 'Magic x comment: account + magic', set: { 'SPLIT.magic': true, 'state.commentMode': 'base' } },
  { tab: 'magiccomment', label: 'Magic x comment: fleet aggregate', set: { 'SPLIT.magic': false, 'state.commentMode': 'base' } },
  { tab: 'symbol', label: 'By symbol', set: {} },
  { tab: 'account', label: 'By account', set: {} },
  { tab: 'firsttrade', label: 'Added (first trade): account + magic', set: { 'SPLIT.magic': true } },
  { tab: 'firsttrade', label: 'Added (first trade): fleet aggregate', set: { 'SPLIT.magic': false } },
  { tab: 'exit', label: 'Exit reasons', set: {} },
  { tab: 'time', label: 'Hour / weekday', set: {} },
  { tab: 'trades', label: 'Trades', set: {} },
];
const out = { meta, quick: QUICK, selections: [] };
for (const sel of use) {
  const t0 = Date.now();
  await p.click('#resetBtn'); await p.waitForTimeout(150);
  if (sel.f.account) await p.selectOption('#fAccount', sel.f.account);
  if (sel.f.symbol) await p.selectOption('#fSymbol', sel.f.symbol);
  if (sel.f.side) await p.selectOption('#fSide', sel.f.side);
  if (sel.f.magic) await p.selectOption('#fMagic', sel.f.magic);
  if (sel.f.from) { await p.fill('#fFrom', sel.f.from); await p.dispatchEvent('#fFrom', 'change'); }
  if (sel.f.to) { await p.fill('#fTo', sel.f.to); await p.dispatchEvent('#fTo', 'change'); }
  const head = await p.evaluate(() => {
    const cap = window.__cap; cap.charts = {}; cap.tables = [];
    state.tab = 'trades'; render();   // the headline tiles and the four charts are drawn by every render
    const s = stats(CUR);
    return { current: CUR.length, state: { from: state.from, to: state.to, account: state.account, symbol: state.symbol, side: state.side, magic: state.magic, commentMode: state.commentMode },
      stats: window.__scal(s), tiles: [...document.querySelectorAll('#kpis .tile')].map((t) => ({ label: (t.querySelector('.label') || {}).textContent, value: (t.querySelector('.value') || {}).textContent, note: (t.querySelector('.note') || {}).textContent || '' })),
      charts: JSON.parse(JSON.stringify(cap.charts)), cumSub: ($('#cumSub') || {}).textContent || '', magicChartSub: ($('#magicChartSub') || {}).textContent || '' };
  });
  const rec = { name: sel.name, filters: sel.f, ...head, tabs: {} };
  for (const m of MODES) {
    const tabs = await p.evaluate(({ m }) => {
      for (const [k, v] of Object.entries(m.set)) { const [o, f] = k.split('.'); (o === 'SPLIT' ? SPLIT : state)[f] = v; }
      window.__cap.tables = []; state.tab = m.tab; state.page = {}; try { renderTabsNav(); renderTab(); } catch (e) { return { error: String(e && e.stack ? e.stack : e).slice(0, 500) }; }
      return { tables: JSON.parse(JSON.stringify(window.__cap.tables)) };
    }, { m });
    rec.tabs[m.label] = tabs;
  }
  rec.ms = Date.now() - t0;
  out.selections.push(rec);
  console.log('selection', sel.name, '| trades in view', rec.current, '| tables', Object.values(rec.tabs).reduce((a, x) => a + (x.tables ? x.tables.length : 0), 0), '|', rec.ms, 'ms');
}
out.pageErrors = S.errs.slice(); out.connectorErrors = S.calls.errors.slice(0, 3);
writeFileSync(outFile, JSON.stringify(out));
console.log('page errors', out.pageErrors.length, out.pageErrors.slice(0, 3));
await S.close();
