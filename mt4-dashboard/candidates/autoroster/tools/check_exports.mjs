// Every CSV the saved-profile screen can save, taken through the page's own export button, checked against what the screen shows and what the overlay computed.
// usage: PLAYWRIGHT_PATH=... STAGE_PAGING=recorded node check_exports.mjs <page.html> <gen dir> <out.json> [--switch-off]
import { writeFileSync, mkdirSync } from 'fs';
import { openStaged } from '/home/user/rttg/mt4-dashboard/tools/verify/stage_drive.mjs';
const [pagePath, gen, outFile] = process.argv.slice(2);
const OFF = process.argv.includes('--switch-off');
mkdirSync(outFile + '.work', { recursive: true });
const S = await openStaged({ page: pagePath, gen, out: outFile + '.work', paging: { recorded: true }, log: () => {}, viewport: { width: 2000, height: 1000 }, initScript: OFF ? "try { localStorage.setItem('mt4dash-autoroster', 'off'); } catch (e) {}" : undefined });
const p = S.page;
let bad = 0; const check = (ok, msg) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };
// RFC 4180 reader: quoted cells may hold commas, doubled quotes and line breaks
const parseCsv = (t) => { const rows = []; let r = [], c = '', q = false; for (let i = 0; i < t.length; i++) { const ch = t[i]; if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; } else if (ch === '"') q = true; else if (ch === ',') { r.push(c); c = ''; } else if (ch === '\r') { /* skip */ } else if (ch === '\n') { r.push(c); rows.push(r); r = []; c = ''; } else c += ch; } if (c !== '' || r.length) { r.push(c); rows.push(r); } return rows; };
// the page's own export function is wrapped to record what was exported; the original still builds the file
await p.evaluate(() => {
  window.__exp = []; window.__blobs = [];
  const orig = window.exportCSV; window.exportCSV = function (cols, rows, name, enrich) { window.__exp.push({ name, labels: cols.map((c) => c.label), n: rows.length }); return orig.apply(this, arguments); };
  const OB = window.Blob; window.Blob = function (parts, opts) { const b = new OB(parts, opts); if (opts && opts.type === 'text/csv') window.__blobs.push(parts.join('')); return b; }; window.Blob.prototype = OB.prototype;
});
const info = await p.evaluate(() => ({ on: AUTOROSTER_ON, view: AR.view ? { on: AR.view.on, counts: AR.view.counts } : null }));
console.log('page switch', info.on ? 'ON' : 'OFF', JSON.stringify(info.view && info.view.counts));
if (OFF) {
  check(info.on === false && !(info.view && info.view.on), 'switch OFF: no saved-profile state is built');
  await p.click('#tabs button:text-is("Roster")'); await p.waitForTimeout(600);
  const n = await p.evaluate(() => [...document.querySelectorAll('summary')].filter((s) => /^(Needs review|New strategies|Changed sets|Detachments|Version history)/.test(s.textContent)).length);
  check(n === 0, 'switch OFF: the saved-profile sections are not on the Roster screen');
  check(S.errs.length === 0, 'no page error (' + S.errs.slice(0, 2).join('; ') + ')');
  await S.close(); process.exit(bad ? 1 : 0);
}
await p.click('#tabs button:text-is("Roster")'); await p.waitForTimeout(600);
await p.evaluate(() => { ROS.mode = 'auto'; ROS.limit = 48; renderTab(); }); await p.waitForTimeout(600);
await p.evaluate(() => { document.querySelectorAll('details').forEach((d) => { d.open = true; }); }); await p.waitForTimeout(300);
// press every CSV button of the saved-profile screen, one after the other
const labels = await p.evaluate(() => [...document.querySelectorAll('details button.btn.small')].filter((b) => /CSV/.test(b.textContent)).map((b) => b.textContent));
console.log('export buttons:', labels.length, JSON.stringify(labels));
const nButtons = await p.evaluate(() => [...document.querySelectorAll('details button.btn.small')].filter((b) => /CSV/.test(b.textContent)).length);
for (let i = 0; i < nButtons; i++) {
  await p.evaluate((i) => { [...document.querySelectorAll('details button.btn.small')].filter((b) => /CSV/.test(b.textContent))[i].click(); }, i);
  await p.waitForTimeout(250);
}
const got = await p.evaluate(() => ({ exp: window.__exp, blobs: window.__blobs, counts: AR.view.counts, view: { review: AR.view.review.length, adds: AR.view.adds.length, changes: AR.view.changes.reduce((n, z) => n + z.info.changes.length, 0), history: (AR.view.history || []).length, streams: AR.view.streams.length, absent: AR.view.absent.length } }));
check(got.exp.length === nButtons && got.blobs.length === nButtons, 'every saved-profile button produced one file (' + got.exp.length + ' exports, ' + got.blobs.length + ' files)');
const byName = {}; got.exp.forEach((e, i) => { byName[e.name] = { ...e, text: got.blobs[i] }; });
const files = {}; mkdirSync(outFile + '.csv', { recursive: true }); for (const [name, e] of Object.entries(byName)) writeFileSync(outFile + '.csv/mt4_' + name + '.csv', e.text);
for (const [name, e] of Object.entries(byName)) {
  const rows = parseCsv(e.text); const head = rows[0], data = rows.slice(1).filter((r) => r.length > 1 || (r[0] || '') !== '');
  const tail = ['Data generation', 'Archive mode', 'Dashboard build', 'Generation complete', 'Refresh status', 'Data source'];
  const wide = new Set(data.map((r) => r.length));
  files[name] = { rows: data.length, cols: head.length };
  check(wide.size <= 1 && head.length === e.labels.length + tail.length && tail.every((t, k) => head[e.labels.length + k] === t), name + ': header has the screen columns + the 6 provenance columns, every row has the same number of cells (' + head.length + ')');
  check(data.length === e.n, name + ': ' + data.length + ' data rows = ' + e.n + ' rows on the screen');
  const prov = data.map((r) => r.slice(e.labels.length).join('|')); check(data.length === 0 || (new Set(prov).size === 1 && /v162-a/.test(prov[0] || '')), name + ': every row carries the same data-generation / build / source columns (build v162-a)');
}
const need = (n) => check(!!byName[n], 'export present: ' + n);
['roster_review_groups', 'roster_review_list', 'roster_version_history'].forEach(need);
if (byName.roster_review_list) check(byName.roster_review_list.n === got.view.review && got.view.review === got.counts.review, 'review list CSV = ' + got.view.review + ' lines = counts.review ' + got.counts.review);
if (byName.roster_review_groups) check(byName.roster_review_groups.n <= got.view.review && byName.roster_review_groups.n > 0, 'review short list CSV has ' + byName.roster_review_groups.n + ' groups for ' + got.view.review + ' lines');
if (byName.roster_version_history) check(byName.roster_version_history.n === got.view.history, 'version history CSV = ' + got.view.history + ' versions');
// the new-strategy and changed-set tables: exported rows = shown rows = the overlay's own counts
const newName = Object.keys(byName).find((n) => /new/.test(n)), chgName = Object.keys(byName).find((n) => /chang/.test(n));
if (newName) check(byName[newName].n === got.view.adds, newName + ' CSV = ' + got.view.adds + ' entries added');
if (chgName) check(byName[chgName].n === got.view.changes, chgName + ' CSV = ' + got.view.changes + ' changed fields');
// a cell that starts with = + @ (or - before a non-number) opens as a FORMULA in a spreadsheet: none of the saved-profile files may carry one
const risky = []; for (const [name, e] of Object.entries(byName)) for (const r of parseCsv(e.text).slice(1)) for (const c of r) if (/^[=+@\t\r]/.test(c) || /^-(?![\d.])/.test(c)) risky.push(name + ': ' + c.slice(0, 40));
check(risky.length === 0, 'no saved-profile CSV cell can be read as a spreadsheet formula (' + risky.length + ' found' + (risky.length ? ': ' + risky.slice(0, 3).join(' | ') : '') + ')');
const safe = await p.evaluate(() => ['=1+1', '+SUM(A1)', '@cmd', '-x', '\tTAB', '-655.91', '-.5', 'plain', '', 12, null].map((v) => arCsvSafe(v)));
check(JSON.stringify(safe) === JSON.stringify(["'=1+1", "'+SUM(A1)", "'@cmd", "'-x", "'\tTAB", '-655.91', '-.5', 'plain', '', 12, null]), 'spreadsheet-formula guard: formula-looking text gets an apostrophe, plain text and negative numbers are untouched');
// the Excel workbook of the page: the Roster sheet carries the three saved-profile columns, the Info sheet says what the roster state is
const wb = await p.evaluate(() => ({ heads: arHeads(), info: arInfoRows().map((r) => r[0]) }));
check(JSON.stringify(wb.heads) === JSON.stringify(['Saved profile state', 'Saved profile version since (UTC)', 'Saved profile review reasons']), 'workbook: the Roster sheet adds exactly the three saved-profile columns');
check(wb.info.includes('Automatic roster') && wb.info.includes('Automatic roster generation'), 'workbook: the Info sheet states the automatic-roster state and the generation it came from');
check(S.errs.length === 0, 'no page error (' + S.errs.slice(0, 2).join('; ') + ')');
writeFileSync(outFile, JSON.stringify({ files, counts: got.counts, view: got.view, bad }, null, 1));
await S.close(); process.exit(bad ? 1 : 0);
