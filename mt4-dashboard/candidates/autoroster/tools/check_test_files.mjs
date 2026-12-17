// "Load a staged sidecar from files…" (Files tab > Automatic roster): a generation WITHOUT a roster sidecar is open; the index and the roster files of a staged sidecar are picked by hand.
// They are read in this browser only, replace the roster of the open generation, and are labelled "not pinned (test files)". A forced re-read of the folder restores the generation's own state.
// usage: PLAYWRIGHT_PATH=... STAGE_PAGING=recorded node check_test_files.mjs <page.html> <gen dir WITHOUT sidecar> <staged sidecar dir> <out.json>
import { writeFileSync, readdirSync } from 'fs';
import { openStaged } from '../../../tools/verify/stage_drive.mjs';
const [pagePath, gen, sideDir, outFile] = process.argv.slice(2);
const S = await openStaged({ page: pagePath, gen, out: outFile + '.work', paging: { recorded: true }, log: () => {}, viewport: { width: 1800, height: 1000 } });
const p = S.page; let bad = 0; const check = (ok, msg) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };
const state = () => p.evaluate(() => ({ on: AUTOROSTER_ON, view: AR.view && AR.view.on, counts: AR.view && AR.view.on ? AR.view.counts : null, err: AR.err, roster: [ROSTER.faders.length, ROSTER.masters.length, ROSTER.copiers.length], trades: DB.trades.length, digest: DB.gen.digest, info: arInfoRows().map((r) => r.join(': ')), source: SOURCE.kind }));
const before = await state();
console.log('before:', JSON.stringify(before).slice(0, 420));
check(before.on && !before.view && before.roster[0] === 560, 'the open generation has no roster sidecar: the embedded research roster (560 faders), nothing added');
await p.click('#tabs button:text-is("Files")'); await p.waitForTimeout(800);
const input = await p.$('input[type=file][accept=".json"]');
check(!!input, 'the Files tab offers the staged-sidecar loader');
const files = readdirSync(sideDir).filter((f) => /^(mt4dash_roster_index\.json|roster_[0-9a-f]{64}\.json)$/.test(f)).map((f) => sideDir + '/' + f);
console.log('picking', files.length, 'files');
await input.setInputFiles(files); await p.waitForTimeout(4000);
const after = await state();
console.log('after:', JSON.stringify(after).slice(0, 420));
check(after.view && after.counts && after.counts.newFaders === 62 && after.counts.newMasters === 30 && after.counts.newReceivers === 1 && after.counts.review === 29 && after.counts.changed === 46 && after.counts.ok === 23 && after.counts.streams === 30, 'the picked files give the same saved-profile result as the Drive path (62 faders, 30 masters, 1 receiver, 29 review lines, 46 changed identities, 23 of 30 installations read)');
check(after.roster[0] === 622 && after.roster[1] === 848 && after.roster[2] === 29, 'research roster ' + after.roster.join(' / ') + ' (560+62, 818+30, 28+1)');
check(after.trades === before.trades && after.digest === before.digest, 'closed trades and digest are untouched by the roster files');
check(after.info.some((r) => /not pinned \(test files/.test(r)), 'the workbook Info sheet says the roster is not pinned (test files loaded by hand)');
// a forced re-read of the folder (Shift+click on Refresh) restores the generation's own state: no sidecar, the embedded roster
await p.click('#driveBtn', { modifiers: ['Shift'] });
await p.waitForFunction(() => typeof DRIVE_BUSY !== 'undefined' && !DRIVE_BUSY, null, { timeout: 600000 }); await p.waitForTimeout(1500);
const reread = await state();
console.log('re-read:', JSON.stringify(reread).slice(0, 300));
check(!reread.view && reread.roster[0] === 560 && reread.trades === before.trades, 'a forced re-read of the folder restores the generation\'s own roster (none), the closed trades are the same');
check(S.errs.length === 0, 'no page error (' + S.errs.slice(0, 2).join('; ') + ')');
writeFileSync(outFile, JSON.stringify({ before, after, reread, bad }, null, 1));
await S.close(); process.exit(bad ? 1 : 0);
