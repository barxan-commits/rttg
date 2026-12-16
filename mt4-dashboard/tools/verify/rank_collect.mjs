// usage: node rank_collect.mjs <feed_dir> <page.html> <out_dir> <ledger2.json> [routeA routeB] [files-regex]
// Ranking regression, collection half. Loads the feed into the dashboard and, for every named sort of
// Roster -> Faders -> "One row per fader <-> master":
//   * reads the order of ALL route cards and saves the workbook the Export Excel button writes   (out_dir/rank_<sort>_all.xlsx)
//   * selects only the two chosen routes (default: the two T15 routes 7691 / 7692 that copy master 2604172), reads their card
//     order and tile values, and saves that workbook too                                         (out_dir/rank_<sort>_pair.xlsx)
// then, for the pair, applies a threshold on each named population (all orders / matched first copies) and reads which routes stay,
// and reads the Compare panel. rank_check.py compares all of it with the independent ledger.
import { loadPlaywright, launchOptions, fileUrl } from './env.mjs'; const { chromium } = await loadPlaywright();   // set PLAYWRIGHT_PATH to the playwright index.mjs if it is not installed next to this file
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'fs';
import { gunzipSync } from 'zlib';
const [feed, page, outDir, ledgerFile, ra, rb, filt] = process.argv.slice(2);
const PAIR = [ra || '48753031|7691|48753031|2604172', rb || '48753031|7692|48753031|2604172'];
const L = JSON.parse(readFileSync(ledgerFile, 'utf8')).routes;
mkdirSync(outDir, { recursive: true });
const names = readdirSync(feed).filter((f) => f.endsWith('.csv.gz') && (!filt || new RegExp(filt).test(f))).sort();
const items = names.map((n) => ({ name: n, path: 'x', size: 1, text: gunzipSync(readFileSync(feed + '/' + n)).toString('utf8') }));
const b = await chromium.launch(launchOptions()); const ctx = await b.newContext({ acceptDownloads: true, viewport: { width: 2400, height: 1300 } }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto(fileUrl(page));
await p.evaluate(async (items) => { await loadSources(items); }, items);
const MODES = ['effFc', 'effAll', 'netFc', 'netAll', 'lossFc', 'lossAll', 'ddFcLow', 'ddAllLow'];
const out = { build: await p.evaluate(() => DASH_BUILD), pair: PAIR, modes: {}, filters: [], compare: null, errors: [] };
const magics = PAIR.map((k) => k.split('|')[1]);

const show = (mode, q, flt) => p.evaluate(({ mode, q, flt }) => {
  state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = true; ROS.q = q; ROS.only = ''; ROS.limit = 100000; ROS.cmp = []; ROS.flt = flt || {}; ROS.sort = mode; renderTab();
  const keys = [...document.querySelectorAll('.ros-card[data-route]')].map((c) => c.getAttribute('data-route'));
  const ranked = [...document.querySelectorAll('.ros-sum')].map((x) => x.textContent).find((x) => /^Ranked by/.test(x)) || '';
  const tiles = {};
  for (const c of document.querySelectorAll('.ros-card[data-route]')) { const o = {}; for (const t of c.querySelectorAll('.ros-tile')) o[t.querySelector('.label').textContent.trim()] = t.querySelector('.value').textContent.trim(); tiles[c.getAttribute('data-route')] = o; }
  return { keys, ranked, tiles, sortKey: rosSortKey(), label: rosSortLabel() };
}, { mode, q, flt });
const save = async (name) => { const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 300000 }), p.click('.controls .btn:has-text("Export Excel")')]); await dl.saveAs(outDir + '/' + name); };

for (const mode of MODES) {
  const t0 = Date.now();
  const all = await show(mode, '', {}); await save('rank_' + mode + '_all.xlsx');
  const pair = await show(mode, magics.join(', '), {}); await save('rank_' + mode + '_pair.xlsx');
  out.modes[mode] = { all: { keys: all.keys, ranked: all.ranked, sortKey: all.sortKey, label: all.label }, pair: { keys: pair.keys, ranked: pair.ranked, sortKey: pair.sortKey, label: pair.label, tiles: Object.fromEntries(PAIR.map((k) => [k, pair.tiles[k] || null])) } };
  console.log(mode, 'routes', all.keys.length, 'pair list', pair.keys.length, 'ms', Date.now() - t0);
}

// ---- threshold filters on each named population (pair only). Thresholds are the midpoint of the two routes' ledger values, so exactly one route should stay.
const f = (k, fld) => Number(L[k][fld]);
const meas = [['net', 'net_all', 1], ['netFc', 'first_net', 1], ['dd', 'dd_all', 1], ['ddFc', 'dd', 1], ['eff', 'net_dd_all', 1], ['effFc', 'net_dd', 1]];
for (const [m, fld] of meas.map((x) => x.slice(0, 2))) {
  const v = PAIR.map((k) => L[k] && L[k][fld] !== null && L[k][fld] !== undefined ? f(k, fld) : null);
  if (v.some((x) => x === null) || Math.abs(v[0] - v[1]) < 1e-6) { out.filters.push({ measure: m, skipped: 'ledger values ' + JSON.stringify(v) }); continue; }
  const mid = Math.round(((v[0] + v[1]) / 2) * 10000) / 10000;
  for (const bound of ['min', 'max']) {
    const flt = { [m]: { on: true, min: bound === 'min' ? String(mid) : '', max: bound === 'max' ? String(mid) : '' } };
    const r = await show('effFc', magics.join(', '), flt);
    const rec = { measure: m, ledger: fld, bound, threshold: mid, kept: r.keys, ranked: r.ranked };
    if (m === 'effFc' || m === 'eff') { await save('rank_filter_' + m + '_' + bound + '.xlsx'); rec.xlsx = 'rank_filter_' + m + '_' + bound + '.xlsx'; }
    out.filters.push(rec);
  }
}
await show('effFc', '', {});

// ---- Compare panel of the pair
out.compare = await p.evaluate((pair) => {
  state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = true; ROS.q = pair[0].split('|')[1]; ROS.limit = 10; ROS.flt = {}; renderTab();   // builds ROS_CTX.byAM
  ROS.cmp = pair; const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:-99999px;width:1800px'; document.body.appendChild(host);
  let res;
  try { rosterComparePanel(host, ROS_CTX.byAM); const rows = {}; for (const tr of host.querySelectorAll('.cmp-table tbody tr')) { const c = [...tr.children].map((x) => x.textContent.replace(/\s+/g, ' ').trim()); if (c[0] && c.length >= 3) rows[c[0]] = [c[1], c[2]]; } res = { rows }; } catch (e) { res = { error: String(e) }; }
  host.remove(); ROS.cmp = []; return res;
}, PAIR);
out.errors = errs;
writeFileSync(outDir + '/rank_surfaces.json', JSON.stringify(out));
console.log('page errors', errs.length, errs.slice(0, 3));
await b.close();
