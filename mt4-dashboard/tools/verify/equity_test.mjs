import { loadPlaywright, launchOptions, fileUrl } from './env.mjs'; const { chromium } = await loadPlaywright();   // set PLAYWRIGHT_PATH to the playwright index.mjs if it is not installed next to this file
const [page] = process.argv.slice(2);
const mk = (rows, extra) => 'account,time,balance,equity,floating_net,margin_level_pct,open_market_orders,total_market_lots' + (extra ? ',equity_min,equity_min_time,equity_max,floating_min' : '') + '\n' + rows.join('\n') + '\n';
const raw = (acc, pts) => mk(pts.map(([t, eq]) => [acc, t, 1000, eq, eq - 1000, 500, 1, 0.1].join(',')));
const cases = {
  'peak then trough (110 -> 90, 1 s apart)': raw('A1', [['2026.12.01 10:00:00', 110], ['2026.12.01 10:00:01', 90]]),
  'trough then peak (90 -> 110)': raw('A2', [['2026.12.01 10:00:00', 90], ['2026.12.01 10:00:01', 110]]),
  'peak then trough across slots (110, then 90 five minutes later)': raw('A3', [['2026.12.01 10:00:00', 110], ['2026.12.01 10:06:00', 90]]),
  'compressed feed row (equity_min column, no ordered DD)': mk(['C1,2026.12.01 10:00:00,1000,90,-10,500,1,0.1,90,2026.12.01 10:00:01,110,-10'], true),
};
const b = await chromium.launch(launchOptions()); const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto(fileUrl(page));
const res = await p.evaluate(async (cases) => {
  const out = {};
  for (const [name, text] of Object.entries(cases)) {
    await loadSources([{ name: 'X_account_snapshots.csv', path: 'x', size: 1, text }]);
    const acc = [...DB.snaps.keys()][0]; const es = equityStats(acc); out[name] = { maxDD: es.maxDD, lowerBound: es.lowerBound };
  }
  return out;
}, cases);
console.log(JSON.stringify(res, null, 1), errs); await b.close();
