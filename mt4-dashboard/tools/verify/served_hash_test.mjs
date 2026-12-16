// usage: node served_hash_test.mjs <index.html (candidate with the build markers)>        exit code 1 on any failed check
// Files -> Data generation -> "Check the served file": the page reads itself again from where it is served and shows the SHA-256 of the dashboard file (first line to last). Checked here for the
// ways the file can be served: as it is (hosted), with the offline connector tag Serve-Dashboard.ps1 injects after <head>, inside a document skeleton like the one the artifact host puts around a
// page, a page that was changed by one byte (the hash must change), a build without the markers (must say so), and a file:// page (the browser refuses the read: must say so, never a false "verified").
import http from 'http';
import { readFileSync } from 'fs';
import { createHash } from 'crypto';
import { loadPlaywright, launchOptions, fileUrl, tmpFile } from './env.mjs'; const { chromium } = await loadPlaywright();
const [pagePath] = process.argv.slice(2);
const file = readFileSync(pagePath, 'utf8'); const sha = (s) => createHash('sha256').update(s).digest('hex');
const want = sha(readFileSync(pagePath));
const between = (a, b) => { const i = file.indexOf(a) + a.length; return file.slice(i, file.indexOf(b, i)); };
const wantMain = sha(between('<script id="mt4main">', '</' + 'script>')), wantRoster = sha(between('<script type="application/json" id="rosterData">', '</' + 'script>'));
const SKEL_A = '<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>*{box-sizing:border-box}</style></head><body>', SKEL_B = '</body></html>';
const SHIM = '<scr' + 'ipt src="/shim.js"></scr' + 'ipt>';
const variants = {
  plain: file,
  shim: (() => { const at = file.indexOf('<head>'); return file.slice(0, at + 6) + SHIM + file.slice(at + 6); })(),
  wrapped: SKEL_A + file + SKEL_B,
  wrappedShim: (() => { const w = SKEL_A + file + SKEL_B; const at = w.indexOf('<head>'); return w.slice(0, at + 6) + SHIM + w.slice(at + 6); })(),
  changed: file.replace('<title>MT4 Dashboard</title>', '<title>MT4 Dashbaord</title>'),
  noMarkers: file.replace('<!--MT4DASH-' + 'BEGIN-->\n', ''),   // a served copy that lost its markers (another build, or a host that rewrote the page)
};
let cur = 'plain';
const server = http.createServer((req, res) => { if (req.url.startsWith('/shim.js')) { res.writeHead(200, { 'Content-Type': 'application/javascript' }); res.end('/* shim stand-in */'); return; } res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(variants[cur]); });
await new Promise((r) => server.listen(0, '127.0.0.1', r)); const port = server.address().port;
const browser = await chromium.launch(launchOptions()); const bad = [], ok = (c, t) => { if (!c) { bad.push(t); console.log('  FAIL:', t); } else console.log('  ok:', t); };
const check = async (name) => { cur = name; const page = await (await browser.newContext()).newPage(); const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); await page.goto('http://127.0.0.1:' + port + '/'); const fp = await page.evaluate(() => pageFingerprints()); const r = await page.evaluate(() => servedBuildCheck()); r.fp = fp; const txt = await page.evaluate((c) => servedText(c), r); await page.close(); return { r, txt, errs }; };
console.log('file SHA-256 (what the report quotes): ' + want);
for (const [name, expectShim] of [['plain', false], ['shim', true], ['wrapped', false], ['wrappedShim', false]]) {   // wrappedShim: the tag is injected after the HOST's <head>, outside the dashboard file
  const { r, txt, errs } = await check(name); console.log('  ' + name + ': ' + txt.slice(0, 150));
  ok(r.ok && r.hash === want, name + ': the page shows the SHA-256 of the file (' + (r.hash || r.why || '').slice(0, 16) + '…)');
  ok(r.fp && r.fp.script && r.fp.script.hash === wantMain && r.fp.roster && r.fp.roster.hash === wantRoster, name + ': main script and roster data fingerprints equal the ones computed from the file (' + (r.fp && r.fp.script ? r.fp.script.hash.slice(0, 12) : '–') + '… / ' + (r.fp && r.fp.roster ? r.fp.roster.hash.slice(0, 12) : '–') + '…)'); ok(r.bytes === Buffer.byteLength(file) && !!r.shim === expectShim, name + ': ' + r.bytes + ' bytes, shim tag ' + (expectShim ? 'taken out' : 'absent')); ok(!errs.length, name + ': no page error');
}
{ const { r, txt } = await check('changed'); console.log('  changed: ' + txt.slice(0, 120)); ok(r.ok && r.hash !== want && r.hash === sha(variants.changed), 'a one-byte change is visible in the hash'); }
{ const { r, txt } = await check('noMarkers'); console.log('  no markers: ' + txt.slice(0, 160)); ok(!r.ok && /markers/.test(r.why) && !!r.whole, 'a served copy without the markers is reported as such (no false match)'); }
{ const page = await (await browser.newContext()).newPage(); const fs = await import('fs'); const tmp = tmpFile('served_hash_file_test.html'); fs.writeFileSync(tmp, file); await page.goto(fileUrl(tmp)); const r = await page.evaluate(() => servedBuildCheck()); console.log('  file://: ' + JSON.stringify(r).slice(0, 160)); ok(!r.ok && !!r.why, 'a file:// page cannot read itself again and says so (' + String(r.why).slice(0, 60) + ')'); fs.unlinkSync(tmp); }
await browser.close(); server.close();
console.log(bad.length ? '\nFAILED: ' + bad.length : '\nALL CHECKS PASSED'); process.exit(bad.length ? 1 : 0);
