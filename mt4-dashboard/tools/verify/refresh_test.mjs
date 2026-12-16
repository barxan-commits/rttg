// usage: node refresh_test.mjs <feed_dir> <page.html>        exit code 1 on any failed assertion
// Interrupted / failed refreshes must retain the LAST VERIFIED generation together with its ORIGINAL source.
// A stub Google Drive (search_files / download_file_content) and a stub folder handle (File System Access API shape) serve two small accounts.
// For every failure case the test asserts: the completion flag, the generation id / digest / manifest, the internal source (identity and manifest), the
// failed-refresh reason on screen (banner, header, Files tab), the export provenance (CSV tail columns, workbook info rows), that no refresh signature was
// recorded as successful, and that a retry is scheduled. Cases: manifest gone from the final listing, final listing throws, manifest changed during the read,
// data file rewritten during the read, count mismatch, unreadable manifest, invalid manifest; for Drive AND for the offline folder loader. Plus: recovery,
// a first load with nothing complete on screen (must be flagged incomplete), and the manual import mode (separately labelled).
import { loadPlaywright, launchOptions, fileUrl } from './env.mjs'; const { chromium } = await loadPlaywright();   // set PLAYWRIGHT_PATH to the playwright index.mjs if it is not installed next to this file
import { readFileSync, readdirSync } from 'fs';
import { gunzipSync, gzipSync } from 'zlib';
import { createHash } from 'crypto';
const [feed, page] = process.argv.slice(2);
const pick = (re) => readdirSync(feed).filter((f) => f.endsWith('.csv.gz') && re.test(f)).sort();
const names = pick(/48753031_2026-12|48761286_2026-12/);
const bytesOf = new Map(); for (const n of names) bytesOf.set(n, readFileSync(feed + '/' + n));
const textOf = (n) => gunzipSync(bytesOf.get(n)).toString('utf8');
const rows = (txt) => txt.split(/\r?\n/).filter(Boolean);
const marketRows = (txt) => rows(txt).slice(1).filter((l) => /,(BUY|SELL),/.test(l)).length;
const total = names.reduce((a, n) => a + marketRows(textOf(n)), 0);
const GEN_A = '2026-12-09T23:42:03Z', GEN_B = '2026-12-10T01:12:44Z', GEN_C = '2026-12-10T02:12:44Z', GEN_D = '2026-12-10T03:12:44Z';
const manifestJson = (declared, utc, extra) => Buffer.from(JSON.stringify(Object.assign({ generatedAt: utc.replace('T', ' ').replace('Z', ''), generatedUtc: utc, builder: 'test', machine: 'VMI', trades: declared, files: names }, extra || {})), 'utf8');

const fails = []; let nchecks = 0;
const check = (cond, msg) => { nchecks++; if (!cond) { fails.push(msg); console.log('  FAIL  ' + msg); } };
const section = (t) => console.log('\n== ' + t);

let clock = 1000, epoch = 0;
const mkFile = (title, bytes) => ({ id: 'id_' + epoch + '_' + title, title, parentId: 'F1', modifiedTime: new Date(Date.UTC(2026, 11, 9, 23, 0, 0) + (clock++) * 1000).toISOString(), fileSize: String(bytes.length), md5Checksum: createHash('md5').update(bytes).digest('hex'), bytes });
const drive = { files: [], listings: 0, downloads: 0, mutate: null };
function resetDrive(o) {
  o = o || {}; epoch++; drive.files = []; drive.listings = 0; drive.downloads = 0; drive.mutate = null;
  for (const n of names) drive.files.push(mkFile(n, bytesOf.get(n)));
  drive.files.push(mkFile('mt4dash_manifest.json', o.manifestBytes || manifestJson(o.declared === undefined ? total : o.declared, o.utc || GEN_A, o.extra)));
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
    if (!f) throw Object.assign(new Error('simulated failure'), { code: 'tool_error' });
    return { content: Buffer.from(f.bytes).toString('base64') };
  }
  return { files: [] };
});
await p.goto(fileUrl(page));
await p.evaluate((blobs) => {
  MCP = {}; driveCall = (t, i) => window.stubCall(t, i); window.claude = window.claude || {}; GEN_TRIES = 0; GEN_RETRY_MS = 3600000; localStorage.removeItem('mt4dash-archive-mode'); ARCH_MODE = 'history'; DRIVE_SIG = '';
  window.__bytes = {}; for (const [n, b64] of Object.entries(blobs)) { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); window.__bytes[n] = u; }
  // folder stub: the File System Access API shape (kind / name / entries() / getFile() with size, lastModified, text(), arrayBuffer()), with scripted misbehaviour per scan number
  window.__mkFolder = (spec) => ({ kind: 'directory', name: 'DASH_STUB', async *entries() {
    spec.scans++; const fb = window.__fb || {};
    if (fb.throwAtScan === spec.scans) throw new Error('simulated: the folder listing failed');
    for (const [name, f] of Object.entries(spec.files)) {
      const isMan = /manifest/i.test(name);
      if (fb.dropManifestAtScan === spec.scans && isMan) continue;
      yield [name, { kind: 'file', name, async getFile() {
        let modified = f.modified; if (fb.touchManifestAtScan === spec.scans && isMan) modified += 7000; if (fb.touchDataAtScan === spec.scans && name === fb.touchName) modified += 5000;
        return { size: f.bytes.length, lastModified: modified, async text() { return new TextDecoder().decode(f.bytes); }, async arrayBuffer() { return f.bytes.buffer.slice(f.bytes.byteOffset, f.bytes.byteOffset + f.bytes.byteLength); } };
      } }];
    }
  } });
  window.__folderSpec = (utc, declared, manifestBytes, withManifest) => {
    const files = {}; let t = 1.7e12;
    for (const n of Object.keys(window.__bytes)) files[n] = { bytes: window.__bytes[n], modified: t++ };
    if (withManifest !== false) files['mt4dash_manifest.json'] = { bytes: manifestBytes ? new Uint8Array(manifestBytes) : new TextEncoder().encode(JSON.stringify({ generatedAt: utc.replace('T', ' ').replace('Z', ''), generatedUtc: utc, builder: 'test', machine: 'VMI', trades: declared, files: Object.keys(window.__bytes) })), modified: t++ };
    return { files, scans: 0 };
  };
  window.__state = () => ({
    complete: DB.gen.complete, gid: DB.gen.id, digest: DB.gen.digest, manifest: DB.gen.manifest, trades: DB.trades.length, genNote: DB.genNote || '', archive: DB.gen.archive,
    srcKind: SOURCE.kind, srcManifest: SOURCE.manifest ? (SOURCE.manifest.generatedUtc || '') : '', srcError: SOURCE.manifestError || '', srcUnstable: !!SOURCE.unstable,
    refreshOk: typeof REFRESH === 'undefined' ? null : REFRESH.ok, refreshReason: typeof REFRESH === 'undefined' ? '' : REFRESH.reason, refreshAttempted: typeof REFRESH === 'undefined' ? '' : REFRESH.attempted, sig: DRIVE_SIG, timer: GEN_TIMER !== null, tries: GEN_TRIES,
    warn: $('#warn').hidden ? '' : $('#warn').textContent, summary: $('#summary').textContent, marks: [...$('#summary').querySelectorAll('span[title]')].map((x) => x.title).join(' | '), prov: Object.assign({ complete: '', refresh: '', source: '' }, provenance()),
  });
  window.__ui = () => { const keep = state.tab; state.tab = 'files'; renderTab(); const files = $('#tabBody').textContent; state.tab = keep; renderTab(); return files; };
  window.__csv = async () => { let txt = ''; const old = DOWNLOADS; DOWNLOADS = { save: async (o) => { txt = await o.data.text(); } }; exportCSV([{ key: 'a', label: 'A' }], [{ a: 1 }], 'refresh_test'); await new Promise((r) => setTimeout(r, 80)); DOWNLOADS = old; return txt; };
  window.__info = () => Object.fromEntries(rosInfoRows(1, 1, '').map((r) => [r[0], String(r[1])]));
  window.__savePrev = () => { window.__prev = window.__state(); window.__prevSource = SOURCE; window.__prevTrades = DB.trades; };
  window.__sameSource = () => SOURCE === window.__prevSource && DB.trades === window.__prevTrades;
}, Object.fromEntries([...bytesOf].map(([n, v]) => [n, Buffer.from(v).toString('base64')])));
const csvLine = (t) => { const out = []; let cur = '', q = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"' && t[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; } else if (c === '"') q = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; };
const clearTimer = () => p.evaluate(() => { if (GEN_TIMER) { clearTimeout(GEN_TIMER); GEN_TIMER = null; } GEN_TRIES = 0; });

// one failure case, everything asserted
async function assertRetained(label, prev, reasonRe, opts) {
  opts = opts || {}; const s = await p.evaluate(() => window.__state());
  check(s.complete === true, label + ': the completion flag stays TRUE (the last verified generation is on screen) - got ' + s.complete);
  check(s.gid === prev.gid && s.digest === prev.digest && s.manifest === prev.manifest && s.trades === prev.trades, label + ': generation id/digest/manifest/trades are the previous ones (' + JSON.stringify([s.gid, s.digest, s.manifest, s.trades]) + ' vs ' + JSON.stringify([prev.gid, prev.digest, prev.manifest, prev.trades]) + ')');
  check(await p.evaluate(() => window.__sameSource()), label + ': the internal SOURCE is the ORIGINAL object (not the rejected manifest) and the trade list is the previous one');
  check(s.srcKind === prev.srcKind && s.srcManifest === prev.srcManifest && !s.srcError, label + ': SOURCE kind/manifest are the previous ones (' + s.srcKind + ' ' + s.srcManifest + ' vs ' + prev.srcKind + ' ' + prev.srcManifest + ')');
  check(s.refreshOk === false && reasonRe.test(s.refreshReason), label + ': the failed-refresh reason is recorded (' + s.refreshReason.slice(0, 140) + ')');
  check(/^build (\d{4}-\d\d-\d\dT|unknown)/.test(s.refreshAttempted), label + ': the attempted build is recorded (' + s.refreshAttempted + ')');
  check(s.sig === '' || opts.folder, label + ': no refresh signature was recorded as successful (DRIVE_SIG=' + JSON.stringify(s.sig) + ')');
  check(s.timer && s.tries >= 1, label + ': a retry is scheduled (timer ' + s.timer + ', tries ' + s.tries + ')');
  check(/last complete generation/i.test(s.warn) && reasonRe.test(s.warn) && /original source/i.test(s.warn), label + ': the banner shows the failure, the reason and that the original source is kept - ' + JSON.stringify(s.warn.slice(0, 160)));
  check(prev.manifest && s.summary.includes(prev.manifest.replace('T', ' ').replace('Z', ' UTC')) && /newest refresh failed/i.test(s.marks), label + ': the header still names the retained generation and carries the failed-refresh mark');
  const files = await p.evaluate(() => window.__ui());
  check(/Last refresh\s*FAILED/.test(files.replace(/\s+/g, ' ').replace('Last refresh ', 'Last refresh')) || /Last refreshFAILED/.test(files), label + ': the Files tab shows "Last refresh: FAILED ..."');
  check(/complete, but the newest refresh failed/.test(files), label + ': the Files tab status says complete but the newest refresh failed');
  const csv = await p.evaluate(() => window.__csv()); const [h, d] = csv.split(/\r?\n/); const hh = csvLine(h), dd = csvLine(d);
  const col = (n) => dd[hh.indexOf(n)];
  check(hh.slice(-6).join('|') === 'Data generation|Archive mode|Dashboard build|Generation complete|Refresh status|Data source', label + ': the CSV tail columns are present - ' + hh.slice(-6).join('|'));
  check((col('Data generation') || '').startsWith(prev.manifest) && col('Generation complete') === 'yes' && /^FAILED /.test(col('Refresh status') || '') && reasonRe.test(col('Refresh status') || ''), label + ': CSV provenance = retained generation + "FAILED" refresh status + reason - ' + JSON.stringify([col('Data generation'), col('Generation complete'), (col('Refresh status') || '').slice(0, 90)]));
  const info = await p.evaluate(() => window.__info());
  check(/^FAILED /.test(info['Refresh status'] || '') && info['Generation complete'] === 'yes' && (info['Data generation (manifest)'] || '').startsWith(prev.srcManifest), label + ': the workbook info rows show the retained generation and the failed refresh - ' + JSON.stringify([info['Data source'], (info['Refresh status'] || '').slice(0, 60), info['Generation complete'], info['Data generation (manifest)']]));
  return s;
}

// =========================================================================== Google Drive
section('Google Drive: a good generation A is on screen');
resetDrive({ utc: GEN_A }); await p.evaluate(() => loadFromDrive(false, false));
const A = await p.evaluate(() => window.__state());
check(A.complete && A.srcKind === 'drive' && A.srcManifest === GEN_A && A.trades === total && A.refreshOk, 'Drive A: complete, kind drive, manifest ' + GEN_A + ', ' + total + ' trades, refresh ok - ' + JSON.stringify([A.complete, A.srcKind, A.srcManifest, A.trades, A.refreshOk]));
check(A.sig !== '' && A.prov.complete === 'yes' && A.prov.refresh.startsWith('ok') && /Google Drive \(managed/.test(A.prov.source), 'Drive A: signature recorded, provenance complete=yes, refresh ok, source labelled managed Drive - ' + JSON.stringify(A.prov));
await clearTimer();

const driveCases = [
  ['D1 manifest missing from the FINAL listing', { utc: GEN_B }, (d) => { d.mutate = { at: 2, fn: () => { d.files = d.files.filter((f) => f.title !== 'mt4dash_manifest.json'); } }; }, /manifest is missing from the final folder listing/],
  ['D2 the FINAL listing throws', { utc: GEN_B }, (d) => { d.mutate = { at: 2, fn: () => { throw Object.assign(new Error('simulated listing failure'), { code: 'tool_error' }); } }; }, /final folder listing failed/],
  ['D3 manifest changed while the files were read', { utc: GEN_B }, (d) => { d.mutate = { at: 2, fn: () => { d.files = d.files.filter((f) => f.title !== 'mt4dash_manifest.json'); d.files.push(mkFile('mt4dash_manifest.json', manifestJson(total, GEN_C))); } }; }, /manifest changed while the files were read/],
  ['D3b manifest content changed with the SAME id, time and size (only its checksum differs)', { utc: GEN_B }, (d) => { d.mutate = { at: 2, fn: () => { const f = d.files.find((x) => x.title === 'mt4dash_manifest.json'); f.md5Checksum = 'ffffffffffffffffffffffffffffffff'; } }; }, /manifest changed while the files were read/],
  ['D4 a data file was rewritten during the read', { utc: GEN_B }, (d) => { d.mutate = { at: 2, fn: () => { const f = d.files.find((x) => x.title === names[0]); f.modifiedTime = '2026-12-10T05:00:00.000Z'; } }; }, /data files were added, removed or rewritten/],
  ['D5 count mismatch (manifest declares +7)', { utc: GEN_B, declared: total + 7 }, null, /declares .* trades but the files of this build hold/],
  ['D6 unreadable manifest', { utc: GEN_B, manifestBytes: Buffer.from('{ this is not json', 'utf8') }, null, /manifest could not be read or is not valid/],
  ['D7 invalid manifest (no file list)', { utc: GEN_B, manifestBytes: Buffer.from(JSON.stringify({ generatedUtc: GEN_B, trades: total }), 'utf8') }, null, /manifest could not be read or is not valid .*lists no files/],
];
for (const [label, opt, setup, re] of driveCases) {
  section('Google Drive: ' + label);
  await p.evaluate(() => window.__savePrev()); const prev = await p.evaluate(() => window.__prev); await clearTimer();
  resetDrive(opt); if (setup) setup(drive);
  await p.evaluate(() => loadFromDrive(true, false));
  await assertRetained(label.split(' ')[0], prev, re);
  if (/^D[67]/.test(label)) check(drive.downloads <= 1, label.split(' ')[0] + ': an unusable manifest stops the refresh before any data file is downloaded (downloads ' + drive.downloads + ')');
}
section('Google Drive: recovery (the next read is complete)');
await clearTimer(); resetDrive({ utc: GEN_C }); await p.evaluate(() => loadFromDrive(true, false));
{ const s = await p.evaluate(() => window.__state());
  check(s.complete && s.refreshOk && s.srcManifest === GEN_C && s.manifest === GEN_C && s.genNote === '' && s.gid > A.gid && s.sig !== '', 'D8 recovery: new generation ' + GEN_C + ' is shown, genNote cleared, refresh ok - ' + JSON.stringify([s.complete, s.refreshOk, s.srcManifest, s.genNote.slice(0, 30), s.sig !== '']));
  check(!/FAILED/.test(s.prov.refresh) && /newest refresh failed/.test(s.marks) === false, 'D8 recovery: provenance and header carry no failed-refresh mark'); }

section('Google Drive: a metadata-only change of the manifest between the two listings is NOT a change');
await clearTimer(); resetDrive({ utc: GEN_D }); drive.mutate = { at: 2, fn: () => { const f = drive.files.find((x) => x.title === 'mt4dash_manifest.json'); f.version = '99'; f.viewedByMeTime = '2026-12-10T09:00:00Z'; } };
await p.evaluate(() => loadFromDrive(true, false));
{ const s = await p.evaluate(() => window.__state());
  check(s.complete && s.refreshOk && s.srcManifest === GEN_D && s.genNote === '' && s.sig !== '', 'D8b a changed Drive "version" / view time (content, time, size and checksum unchanged) does not fail the refresh - ' + JSON.stringify([s.complete, s.refreshOk, s.srcManifest, s.genNote.slice(0, 40)])); }

section('Google Drive: first load, nothing complete on screen (must be flagged incomplete)');
await p.evaluate(() => { Object.assign(DB, { trades: [], open: [], gen: { id: 0, digest: '', openDigest: '', complete: false } }); DB.genNote = ''; DRIVE_SIG = ''; REFRESH = { ok: true, at: 0, reason: '', attempted: '' }; });
await clearTimer(); resetDrive({ utc: GEN_B }); drive.mutate = { at: 2, fn: () => { throw Object.assign(new Error('simulated listing failure'), { code: 'tool_error' }); } };
await p.evaluate(() => loadFromDrive(false, false));
{ const s = await p.evaluate(() => window.__state());
  check(s.complete === false && s.trades === total, 'D9 first load: the data are shown but the generation is marked NOT complete - ' + JSON.stringify([s.complete, s.trades]));
  check(s.refreshOk === false && /final folder listing failed/.test(s.refreshReason) && s.sig === '' && s.timer, 'D9 first load: failed refresh recorded, no signature, retry scheduled');
  check(s.prov.complete === 'NO' && /FAILED .*no earlier complete generation/.test(s.prov.refresh) && /NOT complete/.test(s.warn), 'D9 first load: provenance says NO / FAILED / no earlier complete generation, and the banner says NOT complete - ' + JSON.stringify([s.prov.complete, s.prov.refresh.slice(0, 120)]));
  const csv = await p.evaluate(() => window.__csv()); const [h, d] = csv.split(/\r?\n/); const hh = csvLine(h), dd = csvLine(d);
  check(dd[hh.indexOf('Generation complete')] === 'NO', 'D9 first load: the CSV says Generation complete = NO'); }

// =========================================================================== offline folder loader
async function folderLoad(utc, declared, opts) {
  opts = opts || {}; await clearTimer();
  const spec = await p.evaluate(({ utc, declared, mb, wm }) => { window.__fspec = window.__folderSpec(utc, declared, mb, wm); FOLDER.handle = window.__mkFolder(window.__fspec); return true; }, { utc, declared, mb: opts.manifestBytes ? [...opts.manifestBytes] : null, wm: opts.withManifest });
  await p.evaluate((fb) => { window.__fb = fb; }, opts.fb || {});
  await p.evaluate(() => loadFromFolder(true));
}
section('Offline folder: a good generation A is on screen');
await p.evaluate(() => { Object.assign(DB, { trades: [], open: [], gen: { id: 0, digest: '', openDigest: '', complete: false } }); DB.genNote = ''; REFRESH = { ok: true, at: 0, reason: '', attempted: '' }; });
await folderLoad(GEN_A, total);
const FA = await p.evaluate(() => window.__state());
check(FA.complete && FA.srcKind === 'folder' && FA.srcManifest === GEN_A && FA.trades === total && FA.refreshOk, 'Folder A: complete, kind folder, manifest ' + GEN_A + ', refresh ok - ' + JSON.stringify([FA.complete, FA.srcKind, FA.srcManifest, FA.trades, FA.refreshOk]));
check(FA.prov.complete === 'yes' && /Offline data folder \(managed/.test(FA.prov.source), 'Folder A: provenance labels the managed offline folder - ' + FA.prov.source);
const enc = (o) => [...Buffer.from(typeof o === 'string' ? o : JSON.stringify(o), 'utf8')];
const folderCases = [
  ['F1 unreadable manifest (not JSON)', GEN_B, total, { manifestBytes: Buffer.from('{ garbage', 'utf8') }, /manifest could not be read or is not valid/],
  ['F2 no manifest in the folder', GEN_B, total, { withManifest: false }, /manifest could not be read or is not valid .*no mt4dash_manifest/],
  ['F3 invalid manifest (no file list)', GEN_B, total, { manifestBytes: Buffer.from(JSON.stringify({ generatedUtc: GEN_B, trades: total }), 'utf8') }, /manifest could not be read or is not valid .*lists no files/],
  ['F4 manifest changed during the read', GEN_B, total, { fb: { touchManifestAtScan: 2 } }, /manifest changed while the files were read/],
  ['F5 the final listing throws', GEN_B, total, { fb: { throwAtScan: 2 } }, /final check could not be completed/],
  ['F6 manifest gone from the final listing', GEN_B, total, { fb: { dropManifestAtScan: 2 } }, /manifest is missing from the final folder listing/],
  ['F7 a data file was rewritten during the read', GEN_B, total, { fb: { touchDataAtScan: 2, touchName: names[0] } }, /data files were added, removed or rewritten/],
  ['F8 count mismatch (manifest declares +7)', GEN_B, total + 7, {}, /declares .* trades but the files of this build hold/],
];
for (const [label, utc, declared, opts, re] of folderCases) {
  section('Offline folder: ' + label);
  await p.evaluate(() => window.__savePrev()); const prev = await p.evaluate(() => window.__prev);
  await folderLoad(utc, declared, opts);
  const noAttempt = /^F[123]/.test(label);   // the build time of an unreadable manifest is unknown: the attempt is reported as such
  await assertRetained(label.split(' ')[0], prev, re, { folder: true, noAttempt });
  const s = await p.evaluate(() => window.__state());
  check(s.srcKind === 'folder', label.split(' ')[0] + ': the source did not silently turn into generic local files (kind ' + s.srcKind + ')');
}
section('Offline folder: recovery');
await folderLoad(GEN_C, total);
{ const s = await p.evaluate(() => window.__state());
  check(s.complete && s.refreshOk && s.srcKind === 'folder' && s.srcManifest === GEN_C && s.genNote === '' && s.gid > FA.gid, 'F9 recovery: ' + JSON.stringify([s.complete, s.refreshOk, s.srcKind, s.srcManifest, s.genNote.slice(0, 20)])); }
section('Offline folder: first load, unreadable manifest, nothing complete on screen');
await p.evaluate(() => { Object.assign(DB, { trades: [], open: [], gen: { id: 0, digest: '', openDigest: '', complete: false } }); DB.genNote = ''; REFRESH = { ok: true, at: 0, reason: '', attempted: '' }; });
await folderLoad(GEN_B, total, { manifestBytes: Buffer.from('{ garbage', 'utf8') });
{ const s = await p.evaluate(() => window.__state());
  check(s.srcKind === 'folder' && s.complete === false, 'F10 first load: still a managed folder source and NOT complete (never "local files, complete, no id") - ' + JSON.stringify([s.srcKind, s.complete, s.manifest]));
  check(s.prov.complete === 'NO' && /FAILED .*no earlier complete generation/.test(s.prov.refresh) && /NOT complete/.test(s.warn) && /manifest could not be read or is not valid/.test(s.warn), 'F10 first load: provenance NO / FAILED, banner explains the manifest - ' + JSON.stringify([s.prov.complete, s.prov.refresh.slice(0, 100)])); }

// =========================================================================== manual import = its own mode
section('Manual file import: a separately labelled mode');
await p.evaluate(async () => { const files = Object.entries(window.__bytes).map(([n, u]) => new File([u], n)); FOLDER.handle = null; await loadFiles(files); });
{ const s = await p.evaluate(() => window.__state()); const files = await p.evaluate(() => window.__ui()); const info = await p.evaluate(() => window.__info());
  check(s.srcKind === 'manual' && /Manual file import \(files you picked: not pinned to a build manifest\)/.test(s.prov.source), 'M1: source kind manual with its own label - ' + JSON.stringify([s.srcKind, s.prov.source]));
  check(s.prov.refresh === 'manual import: no automatic refresh' && /Manual file import/.test(files) && /Manual file import/.test(info['Data source'] || '') && /manual import/.test(info['Refresh status'] || ''), 'M1: the Files tab and the workbook info rows say manual import - ' + JSON.stringify([info['Data source'], info['Refresh status']]));
  check(s.complete === true && s.trades === total, 'M1: a manual import of complete files is complete (' + s.trades + ' trades)'); }

section('Manual file import: automatic refreshes and the archive switch do not replace it');
{ const r = await p.evaluate(async () => {
    window.__fspec = window.__folderSpec('2026-12-10T05:00:00Z', 0); FOLDER.handle = window.__mkFolder(window.__fspec);   // a remembered folder exists behind the manual import
    const files = Object.entries(window.__bytes).map(([n, u]) => new File([u], n)); await loadFiles(files);
    const out = { kind0: SOURCE.kind, autoOk: typeof autoRefreshOk === 'function' ? autoRefreshOk() : 'helper missing', timer: GEN_TIMER !== null };   /* tolerant: an older build has no such helper (that build fails this check instead of stopping the test) */
    setArchMode('current'); await new Promise((res) => { reloadForArchiveMode(); setTimeout(res, 1500); });
    out.kind1 = SOURCE.kind; out.arch1 = DB.gen.archive; out.trades1 = DB.trades.length; setArchMode('history'); await loadFiles(files); out.kind2 = SOURCE.kind; out.arch2 = DB.gen.archive;
    return out; });
  check(r.kind0 === 'manual' && r.autoOk === false && r.timer === false, 'M2: after a manual import the periodic refreshes are off (autoRefreshOk ' + r.autoOk + ') and no retry timer is pending - ' + JSON.stringify(r));
  check(r.kind1 === 'manual' && r.arch1 === 'current' && r.kind2 === 'manual' && r.arch2 === 'history', 'M2: switching the archive mode re-reads the files the user picked (still manual, mode follows) - ' + JSON.stringify([r.kind1, r.arch1, r.kind2, r.arch2])); }
await clearTimer(); resetDrive({ utc: GEN_D }); await p.evaluate(() => loadFromDrive(true, false));
check(await p.evaluate(() => SOURCE.kind === 'drive' && typeof autoRefreshOk === 'function' && autoRefreshOk()), 'M3: the Refresh button goes back to the managed source and the periodic refreshes are on again');

check(errs.length === 0, 'no page errors: ' + errs.slice(0, 2).join(' | '));
console.log('\n' + nchecks + ' checks, ' + fails.length + ' failures');
for (const f of fails) console.log('FAIL', f.slice(0, 300));
await b.close();
process.exit(fails.length ? 1 : 0);
