// usage: node info_rows.mjs <index.html> <gen_dir> <out.json> [reference_ledger.csv] [pending_counts.csv]
// The lines of the in-page check (Files / the box under the banner): the pass / fail rows and the information rows, as the page words them, on a REAL generation read through the page's own Drive loader.
// With a reference ledger and a counts file loaded the pending-reference lines are the ones a person sees after loading both.
import { writeFileSync, readFileSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, out, ledgerCsv, countsCsv] = process.argv.slice(2);
const S = await openStaged({ page: pagePath, gen, out: out + '.stage', paging: { recorded: true }, log: () => {}, viewport: { width: 1700, height: 1100 } });
if (ledgerCsv) await S.page.evaluate((t) => { LEDGER = parseLedger(t, 'reference_ledger.csv'); LC = null; COV = null; renderSummary(); }, readFileSync(ledgerCsv, 'utf8'));
if (countsCsv) await S.page.evaluate((t) => { PENDING = parsePending(t, 'Pending_counts_210205Z.csv'); COV = null; renderSummary(); }, readFileSync(countsCsv, 'utf8'));
const r = await S.page.evaluate(() => { const C = consistencyRun(); return { pass: C.pass, fail: C.fail, info: C.info, rows: C.rows.map((x) => ({ id: x.id, status: x.status, what: x.what, detail: x.detail })) }; });
r.errs = S.errs.slice(0, 5); writeFileSync(out, JSON.stringify(r, null, 1));
console.log('in-page check:', r.pass, 'pass', r.fail, 'fail', r.info, 'info');
for (const x of r.rows) if (x.status === 'info') console.log('INFO ·', x.what, '::', String(x.detail).slice(0, 600));
await S.close();
