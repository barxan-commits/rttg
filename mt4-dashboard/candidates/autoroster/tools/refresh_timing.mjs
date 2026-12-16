// Time of a "Refresh from Drive" when ONLY the manifest and the roster files changed (the closed-trade files are the very same revisions), on ONE open page, for any build.
// The stand-in connector is pointed at the next scenario generation and the page's own refresh button is pressed; the time is from the click to the end of the load (the manifest time changed, nothing frozen after it).
// usage: PLAYWRIGHT_PATH=... node refresh_timing.mjs <page.html> <scenarios dir (make_scenarios.mjs output)> <out.json> [--switch-off]
import { writeFileSync, readFileSync } from 'fs';
import { openStaged } from '/home/user/rttg/mt4-dashboard/tools/verify/stage_drive.mjs';
const [pagePath, scenDir, outFile] = process.argv.slice(2);
const OFF = process.argv.includes('--switch-off');
const names = JSON.parse(readFileSync(scenDir + '/scenarios.json', 'utf8')).map((s) => s.name);
const S = await openStaged({ page: pagePath, gen: scenDir + '/' + names[0], out: outFile + '.work', paging: { recorded: true }, log: () => {}, viewport: { width: 2000, height: 1000 }, initScript: OFF ? "try { localStorage.setItem('mt4dash-autoroster', 'off'); } catch (e) {}" : undefined });
const p = S.page; const steps = [];
const first = await p.evaluate(() => ({ build: DASH_BUILD, trades: DB.trades.length, run: (PERF.runs[PERF.runs.length - 1] || {}).total }));
console.log('open:', JSON.stringify(first));
for (let i = 1; i < names.length; i++) {
  S.switchGen(scenDir + '/' + names[i]);
  const before = await p.evaluate(() => (SOURCE && SOURCE.manifest && SOURCE.manifest.generatedUtc) || '');
  const t0 = Date.now(); await p.click('#driveBtn');
  await p.waitForFunction((b) => typeof DRIVE_BUSY !== 'undefined' && !DRIVE_BUSY && DB.gen && SOURCE && SOURCE.manifest && SOURCE.manifest.generatedUtc && SOURCE.manifest.generatedUtc !== b, before, { timeout: 600000, polling: 200 });
  const ms = Date.now() - t0; await p.waitForTimeout(300);
  const r = await p.evaluate(() => { const c = PERF.runs[PERF.runs.length - 1] || {}; return { kind: c.kind, total: Math.round(c.total), result: c.result, trades: DB.trades.length, files: c.n && c.n.files, cacheHit: c.n && c.n.cacheHit, downloads: c.n && c.n.downloads }; });
  steps.push({ step: names[i], ms, ...r }); console.log(names[i], ms, 'ms', JSON.stringify(r));
}
const ms = steps.map((s) => s.ms).sort((a, b) => a - b);
const med = ms[Math.floor(ms.length / 2)];
console.log('refresh with only the manifest + roster changed: median', med, 'ms, min', ms[0], 'max', ms[ms.length - 1], '· page errors', S.errs.length);
writeFileSync(outFile, JSON.stringify({ build: first.build, off: OFF, median: med, steps, errors: S.errs.slice(0, 3) }, null, 1));
await S.close();
