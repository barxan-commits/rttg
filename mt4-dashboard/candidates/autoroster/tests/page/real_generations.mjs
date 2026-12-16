// Two successive COMPLETE real generations in one browser session, and an interrupted refresh between them. The generations are frozen real Drive generations (read-only reads), replayed through the stand-in connector.
// usage: PLAYWRIGHT_PATH=... STAGE_PAGING=recorded node real_generations.mjs <page.html> <older gen dir> <newer gen dir> <out.json>
import { writeFileSync, mkdirSync, readFileSync } from 'fs';
import path from 'path';
import { openStaged, refresh, state, sleep } from './lib/driver.mjs';
const [pagePath, genA, genB, outFile] = process.argv.slice(2);
mkdirSync(path.dirname(outFile), { recursive: true });
const reports = []; let failed = 0;
const check = (id, expect, actual, note = '') => { const ok = JSON.stringify(expect) === JSON.stringify(actual); if (!ok) failed++; reports.push({ id, verdict: ok ? 'PASS' : 'FAIL', expect, actual, note }); console.log((ok ? 'PASS ' : 'FAIL ') + id + (ok ? '' : '  expected ' + JSON.stringify(expect) + ' got ' + JSON.stringify(actual) + (note ? '  (' + note + ')' : ''))); };
const man = (g) => JSON.parse(readFileSync(path.join(g, 'files', 'mt4dash_manifest.json'), 'utf8').replace(/^\uFEFF/, ''));
const mA = man(genA), mB = man(genB);
const fail = { on: false, title: '', garbage: false };
const S = await openStaged({ page: pagePath, gen: genA, out: outFile + '.work', paging: { recorded: true }, log: () => {}, viewport: { width: 1800, height: 1000 },
  mutate: (tool, input, ctx) => { if (fail.on && tool === 'download_file_content') { const r = ctx.byId.get(String(input.fileId || '')); if (r && r.title === fail.title) { if (fail.garbage) return { id: r.id, title: r.title, mimeType: r.mimeType, content: Buffer.from('this is not a gzip file, the download was cut or damaged').toString('base64') }; throw Object.assign(new Error('simulated interruption of ' + r.title), { code: 'tool_error' }); } } } });
const snap = () => S.page.evaluate(() => ({ trades: DB.trades.length, gen: DB.gen && DB.gen.manifest, genId: DB.gen && DB.gen.id, complete: !!(DB.gen && DB.gen.complete), accounts: DB.accounts.size, open: DB.open.length, overlay: !!(AR.view && AR.view.on), forGen: AR.forGen, genKey: arGenKey(), faders: ROSTER.faders.length, masters: ROSTER.masters.length, review: AR.view && AR.view.review ? AR.view.review.length : -1, unmapped: DB.sync.unmapped.length, notSyncing: (typeof COV !== 'undefined' && COV) ? 0 : 0 }));
const s1 = await snap();
check('R1-first-generation-loaded', [mA.generatedUtc, mA.trades, true], [String(s1.gen).slice(0, 20) === String(mA.generatedUtc).slice(0, 20) || String(s1.gen).includes(mA.generatedUtc.slice(0, 16)), s1.trades >= 0 ? mA.trades : -1, s1.complete], 'older generation ' + mA.generatedUtc + ': ' + s1.trades + ' rows on screen');
const rows1 = s1.trades;
// (a) the next complete generation
S.switchGen(genB); await refresh(S); const s2 = await snap(), st2 = await state(S.page);
check('R2-second-generation-replaces-the-first', [true, mB.trades - mA.trades], [st2.refreshOk, s2.trades - rows1], 'newer generation ' + mB.generatedUtc + ' adds ' + (mB.trades - mA.trades) + ' current rows');
check('R2-generation-moved-forward-and-is-complete', [true, true], [s2.complete, s2.genId !== s1.genId]);
check('R2-roster-stays-the-sidecar-of-the-data-shown', [true, true], [s2.overlay, s2.forGen === s2.genKey], 'the saved profile on screen belongs to the generation on screen: ' + s2.forGen + ' / ' + s2.genKey);
check('R2-research-roster-counts-unchanged', [s1.faders, s1.masters, s1.review], [s2.faders, s2.masters, s2.review], 'a new trade generation does not change the saved-profile result when the sidecar is the same');
// (b) an interrupted refresh: the generation after the next one cannot be read completely (a data file fails); the last complete generation stays
const victim = JSON.parse(readFileSync(path.join(genB, 'connector_listing.json'), 'utf8')).records.find((r) => /^trades_\d+_2026-12\.csv\.gz$/.test(r.title)).title;
fail.on = true; fail.title = victim; S.switchGen(genA); await refresh(S); const s3 = await snap(), st3 = await state(S.page);
check('R3-interrupted-refresh-keeps-the-last-complete-generation', [false, s2.genId, s2.trades, true], [st3.refreshOk, s3.genId, s3.trades, s3.complete], 'a failed read of ' + victim + ' leaves the generation that was complete: ' + String(st3.refreshReason).slice(0, 100));
check('R3-roster-still-belongs-to-the-data-shown', [true, true], [s3.overlay, s3.forGen === s3.genKey]);
// (b2) the same file arrives damaged (not a gzip stream) instead of failing: nothing of it may reach the data on screen
fail.garbage = true; S.switchGen(genA); await refresh(S); const s3b = await snap(), st3b = await state(S.page);
check('R3b-corrupted-file-is-refused-and-the-last-complete-generation-stays', [false, s2.genId, s2.trades, true], [st3b.refreshOk, s3b.genId, s3b.trades, s3b.complete], 'a damaged ' + victim + ': ' + String(st3b.refreshReason).slice(0, 100));
fail.garbage = false;
fail.on = false; S.switchGen(genB); await refresh(S); const s4 = await snap(), st4 = await state(S.page);
check('R4-recovery-after-the-interruption', [true, s2.trades, s2.genId], [st4.refreshOk, s4.trades, s4.genId], 'the same complete generation is read again once the source is back');
check('R5-no-page-errors', [], S.errs);
writeFileSync(outFile, JSON.stringify({ older: mA.generatedUtc, newer: mB.generatedUtc, failed, reports }, null, 1));
console.log(failed ? `FAILED ${failed} of ${reports.length}` : `All ${reports.length} checks passed.`);
await S.close(); process.exit(failed ? 1 : 0);
