// usage: node profile_load.mjs <index.html> <gen_dir> <out_dir> [what=refresh|cold]
// CPU profile (Chrome sampling profiler through CDP) of one load of the page on a real generation through the stand-in connector.
//   what=refresh: the page is opened and loaded once (not profiled), then "Refresh from Drive" is pressed with nothing changed and THAT load is profiled
//   what=cold:    the first load itself is profiled
// Prints the functions with the most SELF time (the page's own functions by name and line of the single-file page) and the share of the whole load.
import { writeFileSync, mkdirSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, out, what = 'refresh'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const S = await openStaged({ page: pagePath, gen, out, paging: { recorded: true }, noWait: true, chromeArgs: ['--enable-precise-memory-info'], log: () => {}, viewport: { width: 1600, height: 1000 } });
const page = S.page;
const cdp = await page.context().newCDPSession(page);
const ready = () => page.waitForFunction(() => typeof DRIVE_BUSY !== 'undefined' && !DRIVE_BUSY && typeof DB !== 'undefined' && DB.gen && DB.gen.id > 0 && !DB.gen.partial && DB.trades.length > 0, null, { timeout: 900000, polling: 500 });
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
if (what === 'cold') { await cdp.send('Profiler.start'); await ready(); }
else {
  await ready(); const id0 = await page.evaluate(() => DB.gen.id);
  await cdp.send('Profiler.start'); await page.evaluate(() => document.querySelector('#driveBtn').click());
  await page.waitForFunction((k) => typeof DRIVE_BUSY !== 'undefined' && !DRIVE_BUSY && DB.gen.id > k, id0, { timeout: 900000, polling: 500 });
}
const { profile } = await cdp.send('Profiler.stop');
const byId = new Map(profile.nodes.map((n) => [n.id, n])); const self = new Map(); const dt = profile.timeDeltas; let total = 0;
profile.samples.forEach((id, i) => { const d = dt[i] || 0; total += d; self.set(id, (self.get(id) || 0) + d); });
const agg = new Map();
for (const [id, t] of self) { const n = byId.get(id), cf = n.callFrame; const k = (cf.functionName || '(anonymous)') + ' @' + (cf.url ? cf.url.split('/').pop() : '') + ':' + cf.lineNumber; agg.set(k, (agg.get(k) || 0) + t); }
const top = [...agg].sort((a, b) => b[1] - a[1]).slice(0, 45);
writeFileSync(out + '/profile_top.json', JSON.stringify(top.map(([k, t]) => [k, Math.round(t / 1000)]), null, 1));
console.log('profiled ' + what + ' load: ' + (total / 1000).toFixed(0) + ' ms of samples');
for (const [k, t] of top) console.log(String(Math.round(t / 1000)).padStart(7) + ' ms ' + ((100 * t) / total).toFixed(1).padStart(5) + '%  ' + k);
// inclusive time (the function and everything it calls), from the call tree: shows which STEP of the load is expensive, not only which helper
{
  const parent = new Map(); for (const n of profile.nodes) for (const c of (n.children || [])) parent.set(c, n.id);
  const incl = new Map();
  for (const [id, t] of self) {   // add the self time of every sample to every distinct function on its stack
    const seen = new Set(); let cur = id;
    while (cur !== undefined) { const cf = byId.get(cur).callFrame; const k = (cf.functionName || '(anonymous)') + ' @' + (cf.url ? cf.url.split('/').pop() : '') + ':' + cf.lineNumber; if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) || 0) + t); } cur = parent.get(cur); }
  }
  const topI = [...incl].filter(([k]) => !/^\((root|program|idle|garbage)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 45);
  writeFileSync(out + '/profile_inclusive.json', JSON.stringify(topI.map(([k, t]) => [k, Math.round(t / 1000)]), null, 1));
  console.log('\ninclusive time (function + callees):');
  for (const [k, t] of topI) console.log(String(Math.round(t / 1000)).padStart(7) + ' ms ' + ((100 * t) / total).toFixed(1).padStart(5) + '%  ' + k);
}
await S.close();
