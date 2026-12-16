// usage: node loader_test.mjs <feed_dir> <page.html>
// A stub Google Drive (search_files / download_file_content) serves the feed files; scenarios exercise the pinned generation, archive mode,
// incomplete reads (kept behind the last complete generation), retry without metadata change, file order and same-ticket conflicts.
import { loadPlaywright, launchOptions, fileUrl } from './env.mjs'; const { chromium } = await loadPlaywright();   // set PLAYWRIGHT_PATH to the playwright index.mjs if it is not installed next to this file
import { readFileSync, readdirSync } from 'fs';
import { gunzipSync, gzipSync } from 'zlib';
const [feed, page] = process.argv.slice(2);
const pick = (re) => readdirSync(feed).filter((f) => f.endsWith('.csv.gz') && re.test(f)).sort();
const names = pick(/48753031_2026-12|48761286_2026-12/);
const bytesOf = new Map(); for (const n of names) bytesOf.set(n, readFileSync(feed + '/' + n));
const textOf = (n) => gunzipSync(bytesOf.get(n)).toString('utf8');
const rows = (txt) => txt.split(/\r?\n/).filter(Boolean);
const marketRows = (txt) => { const r = rows(txt); const h = r[0].split(','); const ti = h.indexOf('type'); return r.slice(1).filter((l) => /,(BUY|SELL),/.test(l)).length; };

let clock = 1000;
let epoch = 0;
const mkFile = (title, bytes, extra) => Object.assign({ id: 'id_' + epoch + '_' + title, title, parentId: 'F1', modifiedTime: new Date(Date.UTC(2026, 11, 9, 23, 0, 0) + (clock++) * 1000).toISOString(), fileSize: String(bytes.length), bytes }, extra || {});
const drive = { files: [], failTitles: new Set(), mutateAfterListings: 0, listings: 0, downloads: 0 };
function manifestFor(listed, declared) {
  const json = JSON.stringify({ generatedAt: '2026-12-10 00:42:03', generatedUtc: '2026-12-09T23:42:03Z', builder: 'test', machine: 'VMI', trades: declared, files: listed });
  return Buffer.from(json, 'utf8');
}
const total = names.reduce((a, n) => a + marketRows(textOf(n)), 0);
// an archive copy: 40 extra trades (new tickets) of account 48753031 + 20 copies of rows already in the current file
const baseTxt = textOf(names.find((n) => n.includes('48753031')));
const lines = rows(baseTxt); const head = lines[0]; const body = lines.slice(1).filter((l) => /,(BUY|SELL),/.test(l));
const arch = [head];
for (let i = 0; i < 40; i++) { const f = body[i].split(','); const idx = head.split(',').indexOf('ticket'); f[idx] = '77' + String(i).padStart(8, '0'); arch.push(f.join(',')); }
for (let i = 0; i < 20; i++) arch.push(body[i]);
const archiveBytes = gzipSync(Buffer.from(arch.join('\n') + '\n', 'utf8'));
const orphanBytes = gzipSync(Buffer.from(head + '\n', 'utf8'));
function resetDrive(opts) {
  epoch++; drive.files = []; drive.failTitles = new Set(); drive.listings = 0; drive.downloads = 0; drive.mutate = null;
  for (const n of names) drive.files.push(mkFile(n, bytesOf.get(n)));
  drive.files.push(mkFile('archive_trades_48753031_2026-09.csv.gz', archiveBytes));
  drive.files.push(mkFile('trades_99999999_2026-12.csv.gz', orphanBytes));      // not in the manifest
  drive.files.push(mkFile('mt4dash_manifest.json', manifestFor(names, (opts && opts.declared) || total)));
}
const b = await chromium.launch(launchOptions()); const p = await b.newPage({ viewport: { width: 1600, height: 1000 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.exposeFunction('stubCall', async (tool, input) => {
  if (tool === 'search_files') {
    const q = input.query || '';
    if (/title = 'mt4dash_manifest.json'/.test(q)) return { files: drive.files.filter((f) => f.title === 'mt4dash_manifest.json').map(({ bytes, ...r }) => r) };
    drive.listings++;
    if (drive.mutate && drive.listings === drive.mutate.at) drive.mutate.fn();
    return { files: drive.files.map(({ bytes, ...r }) => r) };
  }
  if (tool === 'download_file_content') {
    const f = drive.files.find((x) => x.id === input.fileId); drive.downloads++;
    if (!f || drive.failTitles.has(f.title)) throw Object.assign(new Error('simulated failure'), { code: 'tool_error' });
    return { content: Buffer.from(f.bytes).toString('base64') };
  }
  return { files: [] };
});
await p.goto(fileUrl(page));
await p.evaluate(() => { MCP = {}; driveCall = (t, i) => window.stubCall(t, i); window.claude = window.claude || {}; GEN_TRIES = 99; localStorage.removeItem('mt4dash-archive-mode'); ARCH_MODE = 'history'; DRIVE_SIG = ''; });
const out = {};
const snap = () => p.evaluate(() => ({ trades: DB.trades.length, digest: DB.gen.digest, complete: DB.gen.complete, partial: !!DB.gen.partial, gid: DB.gen.id, note: DB.genNote || '', archiveOnly: DB.gen.archiveOnly, archiveOnlyNet: +DB.gen.archiveOnlyNet.toFixed(2), archFiles: DB.gen.archiveFiles, orphans: (SOURCE.orphans || []).length, skipped: DB.files.filter((f) => f.kind === 'skipped').map((f) => f.name + ' | ' + f.note), problems: DB.gen.problems.map((x) => x.level + ': ' + x.text.slice(0, 120)), mode: ARCH_MODE, drvSig: !!DRIVE_SIG, banner: document.querySelector('#warn').hidden ? '' : document.querySelector('#warn').textContent.slice(0, 220) }));

// S1 normal load, history included
resetDrive(); await p.evaluate(() => loadFromDrive(false, false)); out.S1_history = await snap();
// second load unchanged inputs -> identical digest
const d1 = out.S1_history.digest; await p.evaluate(() => loadFromDrive(true, false)); const again = await snap(); out.S1_secondLoadSameDigest = again.digest === d1 && again.trades === out.S1_history.trades; out.S1_secondLoadGenIdChanged = again.gid !== out.S1_history.gid;
// auto refresh with unchanged files does nothing
const g0 = again.gid; await p.evaluate(() => loadFromDrive(true, true)); out.S1_autoUnchangedSkipped = (await snap()).gid === g0;
// S1b current build only
await p.evaluate(() => { setArchMode('current'); return loadFromDrive(true, false); }); out.S1_current = await snap();
out.S1_currentDroppedArchiveOnly = out.S1_history.trades - out.S1_current.trades;
await p.evaluate(() => { setArchMode('history'); return loadFromDrive(true, false); });
// S4 file order independence (same files, reversed read order)
const rev = await p.evaluate(async () => { const keep = DB.gen.digest; const items = []; for (const f of DB.files) { /* not available: re-read from the stub */ } return keep; });
// S2 manifest count mismatch (declared +7)
resetDrive({ declared: total + 7 }); await p.evaluate(() => { GEN_TRIES = 99; DRIVE_SIG = ''; return loadFromDrive(true, false); }); out.S2_mismatch_fallback = await snap();   // previous complete generation (S1) must stay
// S3 download failure: a complete generation is on screen, then one file changes in Drive and its download fails
resetDrive(); await p.evaluate(() => { GEN_TRIES = 99; DRIVE_SIG = ''; return loadFromDrive(true, false); }); out.S3_start = await snap();
{ const f = drive.files.find((x) => x.title === 'trades_48761286_2026-12.csv.gz'); f.id = 'changed_' + f.id; f.modifiedTime = '2026-12-10T01:00:00.000Z'; drive.failTitles.add(f.title); }
await p.evaluate(() => { GEN_TRIES = 99; return loadFromDrive(true, true); });
out.S3_failed_whileCompleteShown = await snap();
drive.failTitles.clear();
// same metadata as the failed attempt: an automatic refresh must still retry because the last read was incomplete
await p.evaluate(() => { GEN_TRIES = 99; return loadFromDrive(true, true); }); out.S3_retry_unchangedMetadata = await snap();
// S3b first load with a failing file: no previous generation -> an incomplete state stays visible
resetDrive(); await p.evaluate(() => { Object.assign(DB, { trades: [], open: [], gen: { id: 0, digest: '', openDigest: '' } }); DRIVE_SIG = ''; });
drive.failTitles.add('trades_48761286_2026-12.csv.gz');
await p.evaluate(() => { GEN_TRIES = 99; return loadFromDrive(false, false); }); out.S3b_firstLoadFailing = await snap();
drive.failTitles.clear();
await p.evaluate(() => { GEN_TRIES = 99; return loadFromDrive(true, true); }); out.S3b_retryAfterFix = await snap();
// S6 the folder changes while it is read (a second listing differs)
resetDrive(); await p.evaluate(() => { GEN_TRIES = 99; DRIVE_SIG = ''; return loadFromDrive(true, false); }); out.S6_start = await snap();
drive.listings = 0; drive.mutate = { at: 2, fn: () => { drive.files.push(mkFile('trades_48761286_2026-12.csv.gz', bytesOf.get('trades_48761286_2026-12.csv.gz'))); drive.files = drive.files.filter((f, i, a) => a.findIndex((x) => x.title === f.title) === i || true); const f = drive.files.find((x) => x.title === 'trades_48761286_2026-12.csv.gz'); f.modifiedTime = new Date(Date.UTC(2026, 11, 10, 1, 0, 0)).toISOString(); } };
await p.evaluate(() => { GEN_TRIES = 99; return loadFromDrive(true, false); }); out.S6_unstable = await snap();

// S4 file order independence and same-ticket conflicts (loadSources straight from texts, local source)
const mkItems = (extra) => names.map((n) => ({ name: n, path: 'x', size: 1, text: textOf(n) })).concat(extra || []);
const confl = (() => {   // an archive copy whose first 5 tickets carry a different net, plus a current-file duplicate with a different comment
  const l = [head]; const idx = head.split(','); const ni = idx.indexOf('net_profit'), pi = idx.indexOf('profit');
  for (let i = 0; i < 5; i++) { const f = body[i].split(','); f[ni] = String((parseFloat(f[ni]) + 1.11).toFixed(2)); l.push(f.join(',')); }
  return { name: 'archive_trades_48753031_2026-12.csv.gz', path: 'x', size: 1, text: l.join('\n') + '\n' };
})();
const digestOf = async (items) => p.evaluate(async (items) => { SOURCE = { kind: 'local' }; await loadSources(items); return { digest: DB.gen.digest, trades: DB.trades.length, conflicts: CONFLICT_N, net: +DB.trades.reduce((a, t) => a + t.net, 0).toFixed(2), kept: DB.trades.filter((t) => t.src && /^archive_/i.test(t.src)).length }; }, items);
const fwd = await digestOf(mkItems([confl])); const reversed = await digestOf(mkItems([confl]).reverse()); const shuffled = await digestOf([mkItems([confl])[2], mkItems([confl])[0], mkItems([confl])[1]]);
out.S4_order = { fwd, reversed, shuffled, identical: fwd.digest === reversed.digest && fwd.digest === shuffled.digest };
const noConfl = await digestOf(mkItems());
out.S5_conflict_changes_digest = noConfl.digest !== fwd.digest; out.S5_noConflict = noConfl;
console.log(JSON.stringify(out, null, 1)); if (errs.length) console.log('PAGE ERRORS', errs);
await b.close();
