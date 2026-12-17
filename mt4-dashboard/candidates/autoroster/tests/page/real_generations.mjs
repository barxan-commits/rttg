// Successive COMPLETE real generations in one browser session, and interrupted / damaged refreshes in front of the newest one. The generations are frozen real Drive generations (read-only reads), replayed through the stand-in connector.
// The page is opened on the first generation, then the stand-in is pointed at each next generation and the page's own refresh runs. Before the NEWEST one is accepted, three failures are replayed in front of it:
// a download that fails, a download that arrives damaged (not a gzip stream) and a part file that cannot be read (a split in progress); each must leave the previous complete generation on screen with its own saved profile.
// The failures run in FRESH browser sessions (a new browser has an empty file cache): the page keeps every file it downloaded correctly in a per-viewer cache, so a file that arrived intact during one attempt would never be asked for again in the next one.
// What the page shows is compared with the manifest the way the page defines it: closed trades on screen = the manifest's current rows + the rows only an archive file holds (DB.gen.archiveOnly).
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
const snapOf = (S) => S.page.evaluate(() => ({ trades: DB.trades.length, archiveOnly: DB.gen && Number.isFinite(DB.gen.archiveOnly) ? DB.gen.archiveOnly : 0, gen: DB.gen && DB.gen.manifest, genId: DB.gen && DB.gen.id, complete: !!(DB.gen && DB.gen.complete), accounts: DB.accounts.size, open: DB.open.length, overlay: !!(AR.view && AR.view.on), forGen: AR.forGen, genKey: arGenKey(), faders: ROSTER.faders.length, masters: ROSTER.masters.length, review: AR.view && AR.view.review ? AR.view.review.length : -1, files: DB.files.length }));
const at = (g) => String(g.generatedUtc);
const errsAll = [];
function session(genDir) {
  const fail = { on: false, mode: 'throw', titles: new Set() };
  return openStaged({ page: pagePath, gen: genDir, out: outFile + '.work', paging: { recorded: true }, log: () => {}, viewport: { width: 1800, height: 1000 },
    mutate: (tool, input, ctx) => { if (fail.on && tool === 'download_file_content') { const r = ctx.byId.get(String(input.fileId || '')); if (r && fail.titles.has(r.title)) {
      if (fail.mode === 'garbage') return { id: r.id, title: r.title, mimeType: r.mimeType, content: Buffer.from('this is not a gzip file, the download was cut or damaged').toString('base64') };
      throw Object.assign(new Error('simulated interruption of ' + r.title), { code: 'tool_error' }); } } } }).then((S) => Object.assign(S, { fail }));
}
const rows = (s) => s.trades - s.archiveOnly;   // the page's closed trades without the rows only an archive file holds = what the manifest counts
// ---- 1. successive complete generations in ONE session: the page is opened on the first, the stand-in then serves each next one and the page's own refresh runs
let S = await session(gens[0]);
let s0 = await snapOf(S);
check('R1-first-generation-loaded', [at(M[0]), M[0].trades, true], [String(s0.gen).includes(at(M[0]).slice(0, 16)) ? at(M[0]) : s0.gen, rows(s0), s0.complete], 'oldest generation ' + at(M[0]) + ': ' + s0.trades + ' closed trades on screen = ' + rows(s0) + ' current rows + ' + s0.archiveOnly + ' only in archive files; the manifest says ' + M[0].trades + ' rows');
let prev = s0;
const last = gens.length - 1;
const recs = lst(gens[last]), prevTitles = new Set(lst(gens[last - 1]).map((r) => r.title));
const changed = recs.find((r) => /^trades_\d+_2026-12\.csv\.gz$/.test(r.title) && prevTitles.has(r.title) && r.title !== 'trades_1420829734_2026-12.csv.gz');
const created = recs.filter((r) => /^trades_\d+_2026-12_p\d\.csv\.gz$/.test(r.title) && !prevTitles.has(r.title)).map((r) => r.title);
let prevOfLast = null;
for (let i = 1; i <= last; i++) {
  if (i === last) prevOfLast = prev;
  S.switchGen(gens[i]); const ms = await timed('refresh to generation ' + (i + 1) + ' (' + at(M[i]) + ')', () => refresh(S)); const s = await snapOf(S), st = await state(S.page);
  check('R2.' + i + '-generation-' + (i + 1) + '-replaces-the-previous-one', [true, M[i].trades - M[i - 1].trades, M[i].trades, true], [st.refreshOk, s.trades - prev.trades, rows(s), s.complete], at(M[i]) + ' adds ' + (M[i].trades - M[i - 1].trades) + ' current rows; the page shows exactly the manifest count (+ ' + s.archiveOnly + ' only in archive files); same-session refresh ' + ms + ' ms');
  check('R2.' + i + '-roster-belongs-to-the-data-shown', [true, true], [s.overlay, s.forGen === s.genKey], 'saved profile ' + s.forGen + ' / ' + s.genKey + '; ' + s.faders + ' faders, ' + s.masters + ' masters, ' + s.review + ' review lines');
  prev = s;
}
errsAll.push(...S.errs); await S.close();
// ---- 2. failures in front of the newest generation, each in a fresh session opened on the generation before it
async function failures(label, steps) {
  const F = await session(gens[last - 1]); const before = await snapOf(F); F.switchGen(gens[last]);
  for (const step of steps) {
    F.fail.on = true; F.fail.mode = step.mode; F.fail.titles = new Set([step.title]); await refresh(F); const s = await snapOf(F), st = await state(F.page);
    check(step.id, [false, before.genId, before.trades, true, true], [st.refreshOk, s.genId, s.trades, s.complete, s.overlay && s.forGen === s.genKey], step.title + ' ' + step.what + ': ' + String(st.refreshReason).slice(0, 110));
  }
  F.fail.on = false; const ms = await timed('refresh to the newest generation after ' + label + ' (' + at(M[last]) + ')', () => refresh(F)); const s = await snapOf(F), st = await state(F.page);
  check('R4-' + label + '-recovery-the-newest-generation-is-read-completely', [true, M[last].trades, M[last].trades - M[last - 1].trades, true, true], [st.refreshOk, rows(s), s.trades - before.trades, s.complete, s.overlay && s.forGen === s.genKey], at(M[last]) + ': all ' + M[last].trades + ' current rows, ' + (M[last].trades - M[last - 1].trades) + ' more than the generation before; refresh ' + ms + ' ms');
  errsAll.push(...F.errs); await F.close();
}
await failures('download-and-damaged-file', [
  { id: 'R3a-a-failed-download-keeps-the-last-complete-generation', mode: 'throw', title: changed.title, what: 'cannot be downloaded' },
  { id: 'R3b-a-damaged-file-is-refused-and-the-last-complete-generation-stays', mode: 'garbage', title: changed.title, what: 'arrives as something that is not a gzip stream' }]);
if (created.length) await failures('part-file', [{ id: 'R3c-a-new-part-file-that-cannot-be-read-keeps-the-last-complete-generation', mode: 'throw', title: created[0], what: '(a new part file of a split account) cannot be downloaded' }]);
check('R5-no-page-errors', [], errsAll);
writeFileSync(outFile, JSON.stringify({ generations: M.map(at), changedFile: changed.title, createdFiles: created, timings, failed, reports }, null, 1));
console.log(failed ? `FAILED ${failed} of ${reports.length}` : `All ${reports.length} checks passed.`);
process.exit(failed ? 1 : 0);
