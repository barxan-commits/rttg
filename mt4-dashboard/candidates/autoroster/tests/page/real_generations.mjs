// Successive COMPLETE real generations in one browser session, and interrupted / damaged refreshes in front of the newest one. The generations are frozen real Drive generations (read-only reads), replayed through the stand-in connector.
// The page is opened on the first generation, then the stand-in is pointed at each next generation and the page's own refresh runs. Before the NEWEST one is accepted, three failures are replayed in front of it:
// a download that fails, a download that arrives damaged (not a gzip stream) and a part file that is missing (a split in progress); each must leave the previous complete generation on screen with its own saved profile.
// usage: PLAYWRIGHT_PATH=... STAGE_PAGING=recorded node real_generations.mjs <page.html> <out.json> <gen 1 (oldest)> <gen 2> [<gen 3> ...]
import { writeFileSync, mkdirSync, readFileSync } from 'fs';
import path from 'path';
import { openStaged, refresh, state } from './lib/driver.mjs';
const [pagePath, outFile, ...gens] = process.argv.slice(2);
if (!pagePath || !outFile || gens.length < 2) { console.error('usage: node real_generations.mjs <page.html> <out.json> <gen 1> <gen 2> [<gen 3> ...]'); process.exit(2); }
mkdirSync(path.dirname(outFile), { recursive: true });
const reports = [], timings = []; let failed = 0;
const timed = async (label, fn) => { const t0 = Date.now(); await fn(); const ms = Date.now() - t0; timings.push({ label, ms }); return ms; };
const check = (id, expect, actual, note = '') => { const ok = JSON.stringify(expect) === JSON.stringify(actual); if (!ok) failed++; reports.push({ id, verdict: ok ? 'PASS' : 'FAIL', expect, actual, note }); console.log((ok ? 'PASS ' : 'FAIL ') + id + (ok ? '' : '  expected ' + JSON.stringify(expect) + ' got ' + JSON.stringify(actual) + (note ? '  (' + note + ')' : ''))); };
const man = (g) => JSON.parse(readFileSync(path.join(g, 'files', 'mt4dash_manifest.json'), 'utf8').replace(/^\uFEFF/, ''));
const lst = (g) => JSON.parse(readFileSync(path.join(g, 'connector_listing.json'), 'utf8')).records;
const M = gens.map(man);
const fail = { on: false, mode: 'throw', titles: new Set() };
const S = await openStaged({ page: pagePath, gen: gens[0], out: outFile + '.work', paging: { recorded: true }, log: () => {}, viewport: { width: 1800, height: 1000 },
  mutate: (tool, input, ctx) => { if (fail.on && tool === 'download_file_content') { const r = ctx.byId.get(String(input.fileId || '')); if (r && fail.titles.has(r.title)) {
    if (fail.mode === 'garbage') return { id: r.id, title: r.title, mimeType: r.mimeType, content: Buffer.from('this is not a gzip file, the download was cut or damaged').toString('base64') };
    throw Object.assign(new Error('simulated interruption of ' + r.title), { code: 'tool_error' }); } } } });
const snap = () => S.page.evaluate(() => ({ trades: DB.trades.length, gen: DB.gen && DB.gen.manifest, genId: DB.gen && DB.gen.id, complete: !!(DB.gen && DB.gen.complete), accounts: DB.accounts.size, open: DB.open.length, overlay: !!(AR.view && AR.view.on), forGen: AR.forGen, genKey: arGenKey(), faders: ROSTER.faders.length, masters: ROSTER.masters.length, review: AR.view && AR.view.review ? AR.view.review.length : -1, files: DB.files.length }));
const at = (g) => String(g.generatedUtc);
const s0 = await snap();
check('R1-first-generation-loaded', [at(M[0]), M[0].trades, true], [String(s0.gen).includes(at(M[0]).slice(0, 16)) ? at(M[0]) : s0.gen, s0.trades, s0.complete], 'oldest generation ' + at(M[0]) + ': ' + s0.trades + ' rows on screen, manifest says ' + M[0].trades);
let prev = s0;
const last = gens.length - 1;
for (let i = 1; i < last; i++) {
  S.switchGen(gens[i]); const ms = await timed('refresh to generation ' + (i + 1) + ' (' + at(M[i]) + ')', () => refresh(S)); const s = await snap(), st = await state(S.page);
  check('R2.' + i + '-generation-' + (i + 1) + '-replaces-the-previous-one', [true, M[i].trades - M[i - 1].trades, M[i].trades, true], [st.refreshOk, s.trades - prev.trades, s.trades, s.complete], at(M[i]) + ' adds ' + (M[i].trades - M[i - 1].trades) + ' current rows; the page shows exactly the manifest count; same-session refresh ' + ms + ' ms');
  check('R2.' + i + '-roster-belongs-to-the-data-shown', [true, true, prev.faders, prev.masters], [s.overlay, s.forGen === s.genKey, s.faders, s.masters], 'saved profile ' + s.forGen + ' / ' + s.genKey);
  prev = s;
}
// the three failures in front of the newest generation
const recs = lst(gens[last]), prevTitles = new Set(lst(gens[last - 1]).map((r) => r.title));
const changed = recs.find((r) => /^trades_\d+_2026-12\.csv\.gz$/.test(r.title) && prevTitles.has(r.title) && r.title !== 'trades_1420829734_2026-12.csv.gz');
const created = recs.filter((r) => /^trades_\d+_2026-12_p\d\.csv\.gz$/.test(r.title) && !prevTitles.has(r.title)).map((r) => r.title);
S.switchGen(gens[last]);
fail.on = true; fail.mode = 'throw'; fail.titles = new Set([changed.title]); await refresh(S); let s = await snap(), st = await state(S.page);
check('R3a-a-failed-download-keeps-the-last-complete-generation', [false, prev.genId, prev.trades, true, true], [st.refreshOk, s.genId, s.trades, s.complete, s.overlay && s.forGen === s.genKey], changed.title + ': ' + String(st.refreshReason).slice(0, 100));
fail.mode = 'garbage'; await refresh(S); s = await snap(); st = await state(S.page);
check('R3b-a-damaged-file-is-refused-and-the-last-complete-generation-stays', [false, prev.genId, prev.trades, true], [st.refreshOk, s.genId, s.trades, s.complete], changed.title + ' arrives as ' + 'not a gzip stream' + ': ' + String(st.refreshReason).slice(0, 100));
if (created.length) { fail.mode = 'throw'; fail.titles = new Set([created[0]]); await refresh(S); s = await snap(); st = await state(S.page);
  check('R3c-a-new-part-file-that-cannot-be-read-keeps-the-last-complete-generation', [false, prev.genId, prev.trades, true], [st.refreshOk, s.genId, s.trades, s.complete], created[0] + ' (split of an account in progress): ' + String(st.refreshReason).slice(0, 100)); }
fail.on = false; const msLast = await timed('refresh to the newest generation (' + at(M[last]) + ')', () => refresh(S)); s = await snap(); st = await state(S.page);
check('R4-recovery-the-newest-generation-is-read-completely', [true, M[last].trades, M[last].trades - M[last - 1].trades, true], [st.refreshOk, s.trades, s.trades - prev.trades, s.complete], at(M[last]) + ': all ' + M[last].trades + ' current rows, ' + (M[last].trades - M[last - 1].trades) + ' more than the generation before; same-session refresh ' + msLast + ' ms');
check('R4-roster-belongs-to-the-newest-data', [true, true, prev.faders, prev.masters], [s.overlay, s.forGen === s.genKey, s.faders, s.masters]);
check('R5-no-page-errors', [], S.errs);
writeFileSync(outFile, JSON.stringify({ generations: M.map(at), changedFile: changed.title, createdFiles: created, timings, failed, reports }, null, 1));
console.log(failed ? `FAILED ${failed} of ${reports.length}` : `All ${reports.length} checks passed.`);
await S.close(); process.exit(failed ? 1 : 0);
