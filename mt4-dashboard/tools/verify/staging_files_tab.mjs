// usage: node staging_files_tab.mjs <index.html> <gen_dir> <out_dir>        exit code 1 on any failed check
// What the page RECORDS about the generation it read (real-like Drive paging: the 4 boundary repeats measured on the real folder PLUS the two trade files of the private-page failure, 262 records for 256 files): the "Data generation" panel, the Files tab (one row per file with its Drive ID, rows and how
// often the search returned it), the CSV the "Save the file list" button writes (one line per file) and the Info sheet of the saved Excel.
import { writeFileSync, mkdirSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const REAL = { sizes: [5, 69, 100, 86], then: 100, repeats: [0, 3, 1], repeatThen: 0, extraRepeats: { 2: ['trades_48750213_2026-10_p2.csv.gz', 'trades_48747502_2026-11.csv.gz'] } };
const S = await openStaged({ page: pagePath, gen, out, paging: REAL, log: () => {} });
const p = S.page; const bad = [], ok = (c, t) => { if (!c) bad.push(t); };
const r = await p.evaluate(() => {
  state.tab = 'files'; renderTab();
  const panel = [...document.querySelectorAll('#tabBody .gen-box .gen-row')].map((x) => x.textContent.replace(/\s+/g, ' ').trim());
  const heads = [...document.querySelectorAll('#tabBody table thead th')].map((th) => (th.childNodes[0] ? th.childNodes[0].textContent : th.textContent).trim());
  const rows = [...document.querySelectorAll('#tabBody table tbody tr')].slice(0, 3).map((tr) => [...tr.children].map((td) => td.textContent.replace(/\s+/g, ' ').trim()));
  return { panel, heads, rows, csv: fileListCsv(), files: DB.files.map((f) => ({ name: f.name, id: f.id, kind: f.kind, arch: !!f.arch, rows: f.rows, other: f.other, listed: f.listed })), gen: { market: DB.gen.market, declared: DB.gen.declared, complete: DB.gen.complete, trades: DB.trades.length } };
});
const pv = (k) => (r.panel.find((x) => x.startsWith(k)) || '');
console.log(r.panel.join('\n'));
const cur = r.files.filter((f) => f.kind === 'trades' && !f.arch);
ok(r.gen.complete === true, 'generation not complete');
ok(cur.length === 161, 'current trade files ' + cur.length);
ok(/Current trade files\s*161 read/.test(pv('Current trade files')) && /= manifest ✓/.test(pv('Current trade files')), 'panel line "Current trade files": ' + pv('Current trade files'));
ok(/Closed trades\s*688,195 unique/.test(pv('Closed trades')), 'panel line "Closed trades": ' + pv('Closed trades'));
ok(/Drive listing\s*262 records returned in 4 pages · 256 distinct Drive ids · 6 repeated id\(s\) counted once/.test(pv('Drive listing')) && /no file name with two Drive ids/.test(pv('Drive listing')), 'panel line "Drive listing": ' + pv('Drive listing'));
ok(r.heads.includes('Drive ID') && r.heads.includes('Times listed') && r.heads.includes('Rows'), 'Files tab columns: ' + r.heads.join(' | '));
ok(r.files.every((f) => f.id), 'a file record without a Drive id');
ok(new Set(r.files.map((f) => f.id)).size === r.files.length && new Set(r.files.map((f) => f.name)).size === r.files.length, 'a Drive id or a file name appears twice among the file records');
ok(r.files.filter((f) => f.listed > 1).map((f) => f.name).sort().join(',') === 'archive_equity_48738775.csv.gz,archive_equity_48740517.csv.gz,archive_equity_48741426.csv.gz,equity_48761260.csv.gz,trades_48747502_2026-11.csv.gz,trades_48750213_2026-10_p2.csv.gz', 'files returned more than once: ' + r.files.filter((f) => f.listed > 1).map((f) => f.name + 'x' + f.listed).join(','));
// the CSV the button writes
const w = new Promise((res) => { const t = setInterval(() => { if (S.saved.length) { clearInterval(t); res(S.saved[0]); } }, 200); });
await p.click('text=Save the file list (CSV)'); const saved = await Promise.race([w, new Promise((res) => setTimeout(() => res(null), 20000))]);
ok(saved && /^mt4_generation_files_.*\.csv$/.test(saved.filename), 'the button saved ' + (saved && saved.filename));
if (saved) {
  const text = saved.bytes.toString('utf8').replace(/^﻿/, ''); writeFileSync(out + '/' + saved.filename, saved.bytes);
  ok(text.replace(/\r\n/g, '\n') === r.csv.replace(/\r\n/g, '\n'), 'the saved CSV differs from the file list in memory');
  const lines = text.split(/\r\n/).filter(Boolean); const data = lines.filter((l) => !l.startsWith('#') && !l.startsWith('Drive ID'));
  ok(data.length === r.files.length, 'CSV lines ' + data.length + ' vs files ' + r.files.length);
  ok(lines.some((l) => l.startsWith('# generation')) && lines.some((l) => l.startsWith('# Drive listing')), 'CSV generation / listing footer lines missing');
  console.log('\nsaved file list:', saved.filename, lines.length, 'lines; first data line:', data[0].slice(0, 160)); console.log(lines.filter((l) => l.startsWith('#')).join('\n'));
}
// the saved Excel carries the same facts in its Info sheet
await p.evaluate(() => { state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = true; ROS.q = '48753031'; ROS.limit = 100; renderTab(); });
await S.excel(out + '/workbook.xlsx');
writeFileSync(out + '/files_tab.json', JSON.stringify({ panel: r.panel, heads: r.heads, rows: r.rows, failures: bad, errors: S.errs }, null, 1));
ok(S.errs.length === 0, 'page errors: ' + S.errs.slice(0, 2).join(' | '));
console.log('\n' + (bad.length ? 'FAIL: ' + bad.join('\n      ') : 'files tab, panel, CSV: all checks pass'));
await S.close(); process.exit(bad.length ? 1 : 0);
