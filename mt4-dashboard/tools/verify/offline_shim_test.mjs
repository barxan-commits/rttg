// usage: node offline_shim_test.mjs <index.html> <gen_dir> <dashboard-shim.js> <out_dir>
// The OFFLINE path of the dashboard: a local server that behaves like Serve-Dashboard.ps1 (index.html with the shim injected after <head>, /shim.js, /fs/info, /fs/list, /fs/read),
// the REAL dashboard-shim.js from the user's DASH_OFFLINE folder, and the real generation's files as the "_DASHBOARD" folder.
import http from 'http';
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'fs';
import { loadPlaywright, launchOptions, fileUrl } from './env.mjs'; const { chromium } = await loadPlaywright();
const [pagePath, genDir, shimPath, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const html = readFileSync(pagePath, 'utf8'), shim = readFileSync(shimPath);
const plan = JSON.parse(readFileSync(genDir + '/connector_listing.json', 'utf8'));
const list = plan.records.map((r) => ({ name: r.title, mtime: r.modifiedTime, size: +r.fileSize }));
const hits = { list: 0, read: 0, other: [] };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1'); const send = (code, body, type) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
  if (u.pathname === '/' || u.pathname === '/index.html') { const at = html.indexOf('<head>'); send(200, html.slice(0, at + 6) + '<script src="/shim.js"></script>' + html.slice(at + 6), 'text/html; charset=utf-8'); }
  else if (u.pathname === '/shim.js') send(200, shim, 'application/javascript; charset=utf-8');
  else if (u.pathname === '/fs/info') send(200, JSON.stringify({ root: 'MT4_Terminals', found: true }), 'application/json');
  else if (u.pathname === '/fs/list') { hits.list++; send(200, JSON.stringify(u.searchParams.get('dir') === '_DASHBOARD' ? list : []), 'application/json'); }
  else if (u.pathname === '/fs/read') { hits.read++; const m = /^_DASHBOARD\/([^/]+)$/.exec(u.searchParams.get('path') || ''); const f = m && genDir + '/files/' + m[1]; if (f && existsSync(f)) send(200, readFileSync(f), 'application/octet-stream'); else send(404, 'not found', 'text/plain'); }
  else { hits.other.push(u.pathname); send(404, 'not found', 'text/plain'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await chromium.launch(launchOptions({ args: ['--js-flags=--max-old-space-size=12000'] }));
const ctx = await browser.newContext({ viewport: { width: 1800, height: 1100 }, deviceScaleFactor: 2 });
const page = await ctx.newPage(); const errs = [], cerrs = [];
page.on('pageerror', (e) => errs.push(String(e && e.stack || e).slice(0, 400)));
page.on('console', (m) => { if (m.type() === 'error') cerrs.push(m.text().slice(0, 200)); });
const t0 = Date.now();
await page.goto('http://127.0.0.1:' + port + '/');
await page.waitForFunction(() => typeof DRIVE_BUSY !== 'undefined' && !DRIVE_BUSY && typeof DB !== 'undefined' && DB.gen && DB.gen.id > 0 && !DB.gen.partial && DB.trades.length > 0, null, { timeout: 420000, polling: 2000 });
const o = await page.evaluate(() => {
  state.tab = 'files'; renderTab();
  const panel = [...document.querySelectorAll('#tabBody .gen-box .gen-row')].map((x) => x.textContent.replace(/\s+/g, ' ').trim());
  const cur = DB.files.filter((f) => f.kind === 'trades' && !f.arch);
  return { local: window.__MT4_LOCAL === true, complete: DB.gen.complete, currentTradeFiles: cur.length, currentRows: DB.gen.market, manifestDeclares: DB.gen.declared, uniqueTrades: DB.trades.length,
    listing: SOURCE && SOURCE.listing ? { returned: SOURCE.listing.returned, pages: SOURCE.listing.pages, distinct: SOURCE.listing.distinct, repeats: SOURCE.listing.repeats.length } : null,
    nameClashes: ((SOURCE && SOURCE.nameClashes) || []).length, filesWithoutId: DB.files.filter((f) => !f.id).length, sampleId: cur[0] && cur[0].id, refresh: refreshText(), problems: (DB.gen.problems || []).map((p) => p.level + ': ' + p.text), panel,
    driveBtnHidden: document.querySelector('#driveBtn') ? document.querySelector('#driveBtn').hidden : null, summary: (document.querySelector('#summary') || {}).textContent || '' };
});
o.loadSeconds = Math.round((Date.now() - t0) / 1000); o.pageErrors = errs; o.consoleErrors = cerrs.slice(0, 5); o.serverHits = hits;
writeFileSync(out + '/offline_test.json', JSON.stringify(o, null, 1));
console.log(JSON.stringify({ ...o, panel: undefined }, null, 1)); console.log('--- panel ---'); console.log(o.panel.join('\n'));
await browser.close(); server.close();
process.exit(errs.length || !o.complete ? 1 : 0);
