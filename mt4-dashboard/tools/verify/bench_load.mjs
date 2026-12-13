// usage: node bench_load.mjs <index.html> <gen_dir> <out_dir> <label> [reps=3] [downloadMs=0] [searchMs=0] [conditions=cold,warm,unchanged,changed,interrupted]
// Load benchmark of the page on a real generation through the stand-in connector (stage_drive.mjs, the real listing pages replayed exactly, `recorded` paging).
// Conditions, each timed from the page's own loadFromDrive call to its end:
//   cold         first open, nothing cached in this browser context
//   warm         the page reloaded in the same context (the IndexedDB text cache is filled)
//   unchanged    "Refresh from Drive" pressed again, nothing changed in the folder
//   changed      one trade file got a new modifiedTime (cache miss for that file only; same bytes, so the generation stays complete)
//   interrupted  the same, and the download of that file fails (3 tries): the generation must stay the last complete one
// Phase timers, long-task and heap sampling come from bench_perf_inject.js (it only wraps the page's functions). downloadMs / searchMs emulate the Drive round trip of the connector.
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import { fileURLToPath } from 'url';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, outDir, label, repsArg, dlArg, seArg, condArg] = process.argv.slice(2);
const reps = +repsArg || 3, downloadMs = +dlArg || 0, searchMs = +seArg || 0;
const conds = (condArg || 'cold,warm,unchanged,changed,interrupted').split(',');
mkdirSync(outDir, { recursive: true });
const inject = readFileSync(dirname(fileURLToPath(import.meta.url)) + '/bench_perf_inject.js', 'utf8');
const fail = new Set();
const mutate = (tool, input) => { if (tool === 'download_file_content' && fail.has(String(input.fileId || ''))) throw Object.assign(new Error('injected download failure'), { code: 'tool_error' }); return undefined; };
const sum = (spans, names, a, b) => spans.filter((s) => names.includes(s[0]) && s[1] >= a && s[2] <= b).reduce((t, s) => t + (s[2] - s[1]), 0);
const cnt = (spans, names, a, b) => spans.filter((s) => names.includes(s[0]) && s[1] >= a && s[2] <= b).length;
async function perf(page) { return page.evaluate(() => ({ spans: window.__PERF.spans, longtasks: window.__PERF.longtasks, heap: window.__PERF.heap, idb: window.__PERF.idb, now: performance.now() })); }
function metrics(P, loadIndex, nav) {
  const loads = P.spans.filter((s) => s[0] === 'loadFromDrive'); const L = loads[loadIndex]; if (!L) return null; const [, a, b] = L;
  const renders = P.spans.filter((s) => s[0] === 'render' && s[1] >= a && s[2] <= b).sort((x, y) => x[2] - y[2]);
  const lt = P.longtasks.filter((t) => t[0] >= a && t[0] <= b).map((t) => t[1]); const hp = P.heap.filter((h) => h[0] >= a && h[0] <= b).map((h) => h[1]);
  const base = nav ? 0 : a;   // cold / warm: time since navigation start; refreshes: since the button press
  return {
    totalMs: Math.round(b - base), loadFnMs: Math.round(b - a),
    firstViewMs: renders.length ? Math.round(renders[0][2] - base) : null, verifiedViewMs: renders.length ? Math.round(renders[renders.length - 1][2] - base) : null, renders: renders.length,
    loadSourcesRuns: cnt(P.spans, ['loadSourcesRun'], a, b), loadSourcesMs: Math.round(sum(P.spans, ['loadSourcesRun'], a, b)),
    parseCsvCalls: cnt(P.spans, ['parseCSV'], a, b), parseCsvMs: Math.round(sum(P.spans, ['parseCSV'], a, b)),
    ingestMs: Math.round(sum(P.spans, ['ingestTrades', 'ingestSnaps', 'ingestOpen'], a, b)),
    deriveMs: Math.round(sum(P.spans, ['fixBrokerComments', 'finalizeSnaps', 'finalizeOpen', 'computeDerived', 'genCheck', 'computeActivity', 'stampGeneration'], a, b)),
    renderMs: Math.round(sum(P.spans, ['render'], a, b)),
    renderParts: Object.fromEntries(['filtered', 'stats', 'renderChips', 'renderWarnings', 'renderKPIs', 'renderCharts', 'renderTabsNav', 'renderTab', 'linkCaches', 'trackHistory'].map((n) => [n, Math.round(sum(P.spans, [n], a, b))])),
    downloadCalls: cnt(P.spans, ['driveCall:download_file_content'], a, b), downloadSumMs: Math.round(sum(P.spans, ['driveCall:download_file_content'], a, b)),
    gunzipMs: Math.round(sum(P.spans, ['gunzipText'], a, b)),
    longestStallMs: lt.length ? Math.round(Math.max(...lt)) : 0, stallsOver100ms: lt.filter((x) => x > 100).length, heapMaxMB: hp.length ? Math.round(Math.max(...hp) / 1048576) : null,
  };
}
const wait = (page, n, ms = 900000) => page.waitForFunction((k) => window.__PERF && window.__PERF.spans.filter((s) => s[0] === 'loadFromDrive').length >= k && typeof DRIVE_BUSY !== 'undefined' && !DRIVE_BUSY && typeof DB !== 'undefined' && DB.gen && DB.gen.id > 0 && !DB.gen.partial && DB.trades.length > 0, n, { timeout: ms, polling: 500 });
const all = [];
for (let rep = 1; rep <= reps; rep++) {
  const S = await openStaged({ page: pagePath, gen, out: outDir + '/rep' + rep, paging: { recorded: true }, noWait: true, initScript: inject, chromeArgs: ['--enable-precise-memory-info'], latency: { download: downloadMs, search: searchMs }, mutate, log: () => {}, viewport: { width: 1600, height: 1000 } });
  const page = S.page; const { plan } = S.getPlan();
  const pick = plan.records.find((r) => r.title === 'trades_48761286_2026-12.csv.gz') || plan.records.find((r) => /^trades_/.test(r.title) && !/^archive_/.test(r.title));
  const state = async () => page.evaluate(() => ({ complete: DB.gen.complete, trades: DB.trades.length, partial: !!DB.gen.partial, refresh: refreshText(), files: DB.files.length, failed: DB.files.filter((f) => f.kind === 'failed').length }));
  const row = { rep, build: label };
  if (conds.includes('cold')) { await wait(page, 1); const P = await perf(page); row.cold = { ...metrics(P, 0, true), idb: P.idb, state: await state() }; row.nativeCold = await page.evaluate(() => (typeof PERF === 'undefined' ? null : PERF.runs.map((c) => ({ kind: c.kind, result: c.result, total: Math.round(c.total), ph: Object.fromEntries(Object.entries(c.ph).map(([k, v]) => [k, Math.round(v)])), n: c.n, stall: Math.round(perfStalls(c).stall), stalls: perfStalls(c).stalls, heap: c.heap })))).catch(() => null); }
  if (conds.includes('warm')) { await page.reload(); await wait(page, 1); const P = await perf(page); row.warm = { ...metrics(P, 0, true), idb: P.idb, state: await state() }; }
  let n = 1;
  const press = async (name, prep) => {
    if (!conds.includes(name)) return; if (prep) prep(); n++;
    await page.evaluate(() => { document.querySelector('#driveBtn').click(); });
    await wait(page, n); const P = await perf(page); row[name] = { ...metrics(P, n - 1, false), idb: P.idb, state: await state() };
  };
  await press('unchanged');
  await press('changed', () => { pick.modifiedTime = '2026-12-13T09:59:59.000Z'; });
  await press('interrupted', () => { pick.modifiedTime = '2026-12-13T10:00:01.000Z'; fail.add(pick.id); });
  // what the page itself measured (candidate builds only: the native load timings of the Files tab); null for a page without them
  row.native = await page.evaluate(() => (typeof PERF === 'undefined' ? null : PERF.runs.map((c) => ({ kind: c.kind, result: c.result, total: Math.round(c.total), first: c.marks.firstView === undefined ? null : Math.round(c.marks.firstView), verified: c.marks.verified === undefined ? null : Math.round(c.marks.verified),
    ph: Object.fromEntries(Object.entries(c.ph).map(([k, v]) => [k, Math.round(v)])), n: c.n, stall: Math.round(perfStalls(c).stall), stalls: perfStalls(c).stalls, heap: c.heap })))).catch(() => null);
  fail.clear(); all.push(row); writeFileSync(outDir + '/bench_' + label + '.json', JSON.stringify({ label, reps, downloadMs, searchMs, pageErrors: S.errs.slice(0, 5), rows: all }, null, 1));
  console.log('rep', rep, JSON.stringify(Object.fromEntries(conds.map((c) => [c, row[c] && { total: row[c].totalMs, first: row[c].firstViewMs, verified: row[c].verifiedViewMs, runs: row[c].loadSourcesRuns, parse: row[c].parseCsvMs, render: row[c].renderMs, stall: row[c].longestStallMs, heap: row[c].heapMaxMB, ok: row[c].state.complete }]))));
  await S.close();
}
const med = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const mx = (a) => { const s = a.filter((x) => x != null); return s.length ? Math.max(...s) : null; };
console.log('\n' + label + ' · ' + reps + ' runs · emulated Drive round trip: download ' + downloadMs + ' ms, search ' + searchMs + ' ms');
console.log('condition     | total median / worst | first view | verified view | longest stall (worst) | heap MB (worst) | parseCSV ms | render ms | loadSources runs');
for (const c of conds) {
  const R = all.map((r) => r[c]).filter(Boolean); if (!R.length) continue;
  console.log(c.padEnd(13), '|', med(R.map((x) => x.totalMs)) + ' / ' + mx(R.map((x) => x.totalMs)), '|', med(R.map((x) => x.firstViewMs)), '|', med(R.map((x) => x.verifiedViewMs)), '|', mx(R.map((x) => x.longestStallMs)), '|', mx(R.map((x) => x.heapMaxMB)), '|', med(R.map((x) => x.parseCsvMs)), '|', med(R.map((x) => x.renderMs)), '|', med(R.map((x) => x.loadSourcesRuns)));
}
