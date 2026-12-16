// usage: node cross_collect.mjs <feed_dir> <page.html> <out_dir> [files-regex]
// Cross-account Compare: for every two loaded accounts, the largest eligible route (roster fader with orders and an assigned master) of each is put
// side by side in the Roster Compare panel. The panel counts the orders of both inside the COMMON window of the two accounts; this script saves the rows it shows,
// the window the dashboard used and the window text. cross_compare_check.py derives the common window from the data files and checks every number
// against an independent ledger run limited to that window.
import { loadPlaywright, launchOptions, fileUrl } from './env.mjs'; const { chromium } = await loadPlaywright();   // set PLAYWRIGHT_PATH to the playwright index.mjs if it is not installed next to this file
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'fs';
import { gunzipSync } from 'zlib';
const [feed, page, outDir, filt] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const names = readdirSync(feed).filter((f) => f.endsWith('.csv.gz') && (!filt || new RegExp(filt).test(f))).sort();
const items = names.map((n) => ({ name: n, path: 'x', size: 1, text: gunzipSync(readFileSync(feed + '/' + n)).toString('utf8') }));
const b = await chromium.launch(launchOptions()); const p = await b.newPage({ viewport: { width: 2400, height: 1300 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto(fileUrl(page));
await p.evaluate(async (items) => { await loadSources(items); }, items);
const out = await p.evaluate(() => {
  state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = true; ROS.q = ''; ROS.only = ''; ROS.flt = {}; ROS.limit = 100000; ROS.cmp = []; renderTab();   // the route cards exist (rosFind resolves route keys from them)
  state.tab = 'faders'; SPLIT.fm = true; renderTab();   // builds FD_ROWS (the route table of the Faders tab)
  const by = new Map();
  for (const r of FD_ROWS) { if (!r.sa || r.sa === 'unassigned' || r.sa === 'all routes' || !(r.n > 0) || !rosFind(r.key)) continue; let a = by.get(r.account); if (!a) by.set(r.account, a = []); a.push(r); }
  const accs = [...by.keys()].sort(); const top = (a) => by.get(a).slice().sort((x, y) => y.n - x.n || (x.key < y.key ? -1 : 1))[0];
  const pairs = []; for (let i = 0; i < accs.length; i++) for (let j = i + 1; j < accs.length; j++) pairs.push([top(accs[i]).key, top(accs[j]).key]);
  state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = true; ROS.q = pairs.length ? pairs[0][0].split('|')[1] : ''; ROS.limit = 10; ROS.flt = {}; renderTab();   // builds ROS_CTX.byAM
  const res = [];
  for (const [k1, k2] of pairs) {
    const a1 = k1.split('|')[0], a2 = k2.split('|')[0]; const w = rosWindow([a1, a2]);
    const rec = { keys: [k1, k2], accounts: [a1, a2], win: w.win, cov: w.cov };
    ROS.cmp = [k1, k2]; const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:-99999px;width:1800px'; document.body.appendChild(host);
    try {
      rosterComparePanel(host, ROS_CTX.byAM); const rows = {};
      for (const tr of host.querySelectorAll('.cmp-table tbody tr')) { const c = [...tr.children].map((x) => x.textContent.replace(/\s+/g, ' ').trim()); if (c[0] && c.length >= 3) rows[c[0]] = [c[1], c[2]]; }
      rec.rows = rows;
    } catch (e) { rec.error = String(e && e.stack ? e.stack : e).slice(0, 400); }
    host.remove(); res.push(rec);
  }
  ROS.cmp = []; return { pairs: res };
});
out.errors = errs;
writeFileSync(outDir + '/cross_surfaces.json', JSON.stringify(out));
console.log('cross pairs', out.pairs.length, 'thrown', out.pairs.filter((x) => x.error).length, 'page errors', errs.length, errs.slice(0, 2));
await b.close();
