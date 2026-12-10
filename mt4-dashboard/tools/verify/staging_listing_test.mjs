// usage: node staging_listing_test.mjs <index.html> <out_dir> <genB> <genF1> <genF2> [new|old]       exit code 1 when an expectation fails
// The page reads a generation through ITS OWN Drive loader (stand-in connector, stage_drive.mjs) while the stand-in behaves like the REAL search_files:
//   pages of different sizes and records returned AGAIN at a page boundary. Scenarios:
//   S0  no repeats at all                                       -> complete, 161 current trade files, market rows = manifest
//   S1  the paging measured on the real folder (5 / 69 / 100 / 86 records, 3 + 1 repeated at the boundaries)
//   S2  the failure seen on the private page: trades_48750213_2026-10_p2 (10,000 rows) and trades_48747502_2026-11 (2,497 rows) returned twice  -> +12,497 market rows
//   S3  one manifest file name with two Drive ids, identical content -> read once, flagged (warning), complete
//   S4  one manifest file name with two Drive ids, DIFFERENT content -> neither copy used, flagged, NOT complete (the completeness check is kept)
// mode new = the fixed page must meet every expectation; mode old = the page without the fix must FAIL S1 or S2 the way the private page did (reproduction).
import { writeFileSync, mkdirSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, outDir, genB, genF1, genF2, mode = 'new'] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const REAL = { sizes: [5, 69, 100, 86], then: 100, repeats: [0, 3, 1], repeatThen: 0 };
const USER = { sizes: [5, 69, 100, 86], then: 100, repeats: [0, 0, 0], repeatThen: 0, extraRepeats: { 2: ['trades_48750213_2026-10_p2.csv.gz', 'trades_48747502_2026-11.csv.gz'] } };
const man = JSON.parse((await import('fs')).readFileSync(genB + '/files/mt4dash_manifest.json', 'utf8'));
const B = { trades: 688195, current: 161, rows: man.trades };
const scenarios = [
  { id: 'S0', gen: genB, paging: null, settle: false, expect: (m) => [m.complete === true, m.currentTradeFiles === B.current, m.market === m.declared && m.market === B.rows, m.trades === B.trades, m.listing && m.listing.repeated.length === 0, m.nameClashes.length === 0] },
  { id: 'S1', gen: genB, paging: REAL, settle: true, expect: (m) => [m.complete === true, m.currentTradeFiles === B.current, m.market === B.rows, m.trades === B.trades, m.listing && m.listing.returned === 256 + 4 && m.listing.repeated.length === 4, m.nameClashes.length === 0] },
  { id: 'S2', gen: genB, paging: USER, settle: true, expect: (m) => [m.complete === true, m.currentTradeFiles === B.current, m.market === B.rows, m.trades === B.trades, m.listing && m.listing.repeated.length === 2] },
  { id: 'S3', gen: genF1, paging: null, settle: true, expect: (m) => [m.complete === true, m.currentTradeFiles === B.current, m.market === B.rows, m.trades === B.trades, m.nameClashes.length === 1 && m.nameClashes[0].identical === true, m.problems.some((p) => /^warn.*resolves to 2 different Drive ids with identical content/.test(p))] },
  { id: 'S4', gen: genF2, paging: null, settle: true, expect: (m) => [m.complete === false, m.nameClashes.length === 1 && m.nameClashes[0].identical === false, m.problems.some((p) => /^fail.*DIFFERENT content: neither copy was read/.test(p)), m.currentTradeFiles === B.current - 1] },
];
const results = []; let failures = 0;
for (const sc of mode === 'old' ? scenarios.slice(0, 3) : scenarios) {
  const S = await openStaged({ page: pagePath, gen: sc.gen, out: outDir + '/' + sc.id, paging: sc.paging, settle: sc.settle, log: () => {} });
  const m = S.meta; const checks = sc.expect(m).map((x) => !!x);
  const row = { id: sc.id, complete: m.complete, currentTradeFiles: m.currentTradeFiles, currentRows: m.market, manifestDeclares: m.declared, uniqueTrades: m.trades, listing: m.listing, nameClashes: m.nameClashes, filesWithoutDriveId: m.filesWithoutDriveId, filesTab: m.filesTab, problems: m.problems, refresh: m.provenance.refresh, pageErrors: S.errs.length, ok: checks.every(Boolean) && S.errs.length === 0 && m.filesWithoutDriveId === 0, checks };
  results.push(row); await S.close();
  console.log(sc.id, 'complete', m.complete, '| current trade files', m.currentTradeFiles, '| current rows', m.market, '(manifest', m.declared + ')', '| unique', m.trades, '| listing', JSON.stringify(m.listing), '| clashes', JSON.stringify(m.nameClashes), '| checks', checks.map((c) => (c ? 'ok' : 'FAIL')).join(','), '| page errors', S.errs.length);
  if (mode === 'new' && !row.ok) failures++;
}
if (mode === 'old') {
  const reproduced = results.some((r) => r.id !== 'S0' && r.complete === false && /\+12497|\(\+\d+\)/.test(r.refresh));
  console.log('\nreproduction of the private-page failure on the page WITHOUT the fix:', reproduced ? 'YES' : 'NO'); if (!reproduced) failures++;
}
writeFileSync(outDir + '/listing_test_' + mode + '.json', JSON.stringify(results, null, 1));
console.log('\n' + (failures ? failures + ' scenario(s) failed' : 'all scenarios as expected'));
process.exit(failures ? 1 : 0);
