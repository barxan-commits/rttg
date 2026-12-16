// usage: node smoke_tabs.mjs <feed_dir> <page.html>   : render every tab (and the roster modes) and report page errors
import { loadPlaywright, launchOptions, fileUrl } from './env.mjs'; const { chromium } = await loadPlaywright();   // set PLAYWRIGHT_PATH to the playwright index.mjs if it is not installed next to this file
import { readFileSync, readdirSync } from 'fs';
import { gunzipSync } from 'zlib';
const [feed, page] = process.argv.slice(2);
const names = readdirSync(feed).filter((f) => f.endsWith('.csv.gz')).sort();
const items = names.map((n) => ({ name: n, path: 'x', size: 1, text: gunzipSync(readFileSync(feed + '/' + n)).toString('utf8') }));
const b = await chromium.launch(launchOptions()); const p = await b.newPage({ viewport: { width: 2000, height: 1000 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await p.goto(fileUrl(page));
await p.evaluate(async (items) => { await loadSources(items); }, items);
const tabs = await p.$$eval('#tabs button', (bs) => bs.map((x) => x.textContent));
const res = {};
for (const t of tabs) {
  const before = errs.length; const t0 = Date.now();
  await p.click('#tabs button:text-is("' + t + '")'); await p.waitForTimeout(400);
  const len = await p.$eval('#tabBody', (e) => e.innerText.length);
  res[t] = { chars: len, ms: Date.now() - t0, errors: errs.slice(before) };
}
// roster modes with route rows on
await p.click('#tabs button:text-is("Roster")');
for (const mode of ['families', 'masters', 'faders', 'copiers', 'history', 'missing']) {
  const before = errs.length;
  await p.evaluate((m) => { ROS.mode = m; ROS.fpm = true; ROS.limit = 48; renderTab(); }, mode); await p.waitForTimeout(500);
  res['Roster/' + mode] = { chars: await p.$eval('#tabBody', (e) => e.innerText.length), errors: errs.slice(before) };
}
let bad = 0; for (const [k, v] of Object.entries(res)) { const flag = v.errors.length ? 'ERR' : v.chars < 20 ? 'EMPTY?' : 'ok'; if (flag !== 'ok') bad++; console.log(flag.padEnd(7), k.padEnd(22), String(v.chars).padStart(7), v.ms ? v.ms + 'ms' : '', v.errors.slice(0, 2).join(' | ').slice(0, 200)); }
console.log('tabs:', Object.keys(res).length, 'problems:', bad, 'page errors total:', errs.length); await b.close();
