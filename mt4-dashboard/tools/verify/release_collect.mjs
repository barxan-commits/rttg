// usage: node release_collect.mjs <feed_dir> <page.html> <out_dir> [cutoffDate cutoffTime] [fromDate] [files-regex]
// Loads the feed into the dashboard and reads what each SURFACE shows for every route:
//   feed    = Feed / Faders tab (one row per route), text of the rendered cells
//   roster  = Roster -> Faders -> One row per fader <-> master: card tiles + the opened capture / bucket sections
//   compare = Roster Compare panel for pairs of routes of the same receiver account (every route appears in at least one pair)
//   xlsx    = the workbook the Export Excel button saves (written to out_dir/workbook.xlsx, read back by release_table.py)
import { loadPlaywright, launchOptions, fileUrl } from './env.mjs'; const { chromium } = await loadPlaywright();   // set PLAYWRIGHT_PATH to the playwright index.mjs if it is not installed next to this file
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'fs';
import { gunzipSync } from 'zlib';
const [feed, page, outDir, cutDate, cutTime, fromDate, filt] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const names = readdirSync(feed).filter((f) => f.endsWith('.csv.gz') && (!filt || new RegExp(filt).test(f))).sort();
const items = names.map((n) => ({ name: n, path: 'x', size: 1, text: gunzipSync(readFileSync(feed + '/' + n)).toString('utf8') }));
const b = await chromium.launch(launchOptions()); const ctx = await b.newContext({ acceptDownloads: true, viewport: { width: 2400, height: 1300 } }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto(fileUrl(page));
await p.evaluate(async (items) => { await loadSources(items); }, items);
if (cutDate || fromDate) {
  await p.evaluate(({ f, t, tt }) => { if (f) $('#fFrom').value = f; if (t) $('#fTo').value = t; if (tt && $('#fToTime')) $('#fToTime').value = tt; $('#fFrom').dispatchEvent(new Event('change')); $('#fTo').dispatchEvent(new Event('change')); if ($('#fToTime')) $('#fToTime').dispatchEvent(new Event('change')); }, { f: fromDate || '', t: cutDate || '', tt: cutTime || '' });
  await p.waitForTimeout(800);
}
const meta = await p.evaluate(() => ({ build: DASH_BUILD, digest: DB.gen.digest, archive: ARCH_MODE, trades: DB.trades.length, from: state.from, to: state.to, toTime: state.toTime || '', gen: DB.gen.manifest || '', complete: DB.gen.complete }));
const out = { meta, feed: {}, roster: {}, compare: {}, errors: [] };

// ---------------- A. Feed / Faders
const t0 = Date.now();
out.feed = await p.evaluate(() => {
  state.tab = 'faders'; SPLIT.fm = true; renderTab();
  const tbl = document.querySelector('#tabBody table'); const heads = [...tbl.querySelectorAll('thead th')].map((th) => th.childNodes[0] ? th.childNodes[0].textContent.trim() : th.textContent.trim());
  const rows = {}; let dupKeys = 0, shown = 0;
  for (const tr of tbl.querySelectorAll('tbody tr')) {
    const cells = [...tr.children].map((td) => td.textContent.replace(/\s+/g, ' ').trim()); const o = {}; heads.forEach((h, i) => { o[h] = cells[i]; });
    const a = o['Receiver account'], m = o['Fader (magic)'], sa = o['Source account'], sm = o['Master magic'];
    if (!a || !m) continue; shown++;
    const key = a + '|' + m + '|' + (sa === 'unassigned' || sa === 'all routes' ? '' : sa) + '|' + (sm === '—' || sm === '' ? '' : sm);
    if (rows[key]) dupKeys++; rows[key] = o;
  }
  return { heads, rows, total: FD_ROWS.length, pages: Math.max(1, Math.ceil(FD_ROWS.length / 500)), shown, dupKeys };
});
console.log('feed rows', Object.keys(out.feed.rows).length, 'ms', Date.now() - t0);

// ---------------- B. Roster -> Faders (one row per fader <-> master)
const t1 = Date.now();
out.roster = await p.evaluate(() => {
  state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = true; ROS.q = ''; ROS.limit = 100000; ROS.cmp = []; renderTab();
  const cards = {}; const dups = []; const want = /^(Loss captured|Matched trades|Missing copies)/; const all = [...document.querySelectorAll('.ros-card[data-route]')];
  const txt = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  for (const c of all) {
    const o = { tiles: {}, tips: {}, cls: {}, rows: [], name: txt(c.querySelector('.ros-name')), chips: [...c.querySelectorAll('.ros-chip')].map(txt) };
    for (const t of c.querySelectorAll('.ros-tile')) { const l = t.querySelector('.label').textContent.trim(); o.tiles[l] = t.querySelector('.value').textContent.trim(); o.tips[l] = t.title || ''; o.cls[l] = t.className + ' | ' + t.querySelector('.value').className; }
    const det = c.querySelector('details.ros-det');
    if (det) { det.open = true; det.dispatchEvent(new Event('toggle')); for (const d of det.querySelectorAll('details')) { const sm = d.querySelector('summary'); if (sm && want.test(sm.textContent)) { d.open = true; d.dispatchEvent(new Event('toggle')); } } }
    for (const tr of c.querySelectorAll('details.ros-det tr')) { const cells = [...tr.children].map((x) => x.textContent.replace(/\s+/g, ' ').trim()); if (cells.length >= 2 && cells[0]) o.rows.push([cells[0], cells.slice(1)]); }
    const k = c.getAttribute('data-route'); if (cards[k]) dups.push(k); cards[k] = o;
  }
  return { cards, meta: { count: all.length, unique: Object.keys(cards).length, dups } };
});
out.rosterMeta = out.roster.meta; out.roster = out.roster.cards;
console.log('roster cards', Object.keys(out.roster).length, 'ms', Date.now() - t1);

// ---------------- C. Compare: pairs of routes of the same receiver account
const t2 = Date.now();
const pairs = await p.evaluate(() => {
  const by = new Map();
  for (const r of FD_ROWS) { if (!r.sa || r.sa === 'unassigned' || r.sa === 'all routes' || !(r.n > 0) || !rosFind(r.key)) continue; /* every eligible route: a roster fader with orders and an assigned master (also those with no matched master trade) */ const k = r.account; let a = by.get(k); if (!a) by.set(k, a = []); a.push(r); }
  const pr = [];
  for (const [acc, rs] of by) { rs.sort((x, y) => y.n - x.n); for (let i = 0; i < rs.length; i += 2) { const a = rs[i], bb = rs[i + 1] || rs[0]; if (a.key !== bb.key) pr.push([a.key, bb.key]); } }
  return pr;
});
out.compare = await p.evaluate((pairs) => {
  state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = true; ROS.q = '48761286'; ROS.limit = 10; renderTab();   // builds ROS_CTX.byAM (the panel needs it); the panel itself is rendered once per pair below
  const res = {};
  for (const [k1, k2] of pairs) {
    ROS.cmp = [k1, k2]; const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:-99999px;width:1800px'; document.body.appendChild(host);
    try { rosterComparePanel(host, ROS_CTX.byAM); } catch (e) { res[k1 + '~' + k2] = { keys: [k1, k2], error: String(e && e.stack ? e.stack : e).slice(0, 400) }; host.remove(); continue; } /* kept in the output: release_table.py fails both routes of a pair that threw */
    const heads = [...host.querySelectorAll('.cmp-table thead th')].map((th) => th.textContent.trim().slice(0, 80));
    const rows = {}; for (const tr of host.querySelectorAll('.cmp-table tbody tr')) { const c = [...tr.children].map((x) => x.textContent.replace(/\s+/g, ' ').trim()); if (c[0] && c.length >= 3) rows[c[0]] = [c[1], c[2]]; }
    res[k1 + '~' + k2] = { keys: [k1, k2], heads, rows }; host.remove();
  }
  ROS.cmp = []; return res;
}, pairs);
console.log('compare pairs', Object.keys(out.compare).length, 'ms', Date.now() - t2);

// ---------------- D. saved Excel (Roster -> Faders, every route)
const t3 = Date.now();
await p.evaluate(() => { state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = true; ROS.q = ''; ROS.limit = 100000; renderTab(); });
const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 300000 }), p.click('.controls .btn:has-text("Export Excel")')]);
await dl.saveAs(outDir + '/workbook.xlsx');
console.log('xlsx saved ms', Date.now() - t3);
out.errors = errs;
writeFileSync(outDir + '/surfaces.json', JSON.stringify(out));
console.log('page errors', errs.length, errs.slice(0, 3));
await b.close();
