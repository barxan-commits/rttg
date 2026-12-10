// usage: node staging_load.mjs <index.html> <gen_dir> <out_dir>
// The page reads the generation through ITS OWN Google Drive loader (stand-in connector, see stage_drive.mjs) and this script records what the page says about it
// and what it asked the connector for. Exit code 1 when the read is not a complete generation of the expected shape.
import { writeFileSync, readFileSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, out] = process.argv.slice(2);
const S = await openStaged({ page: pagePath, gen, out });
const plan = JSON.parse(readFileSync(gen + '/connector_listing.json', 'utf8'));
const man = JSON.parse(readFileSync(gen + '/files/mt4dash_manifest.json', 'utf8'));
const m = S.meta, bad = [];
const want = (c, t) => { if (!c) bad.push(t); };
const dl = new Set(S.calls.download.map((d) => d.title)), expect = plan.records.map((r) => r.title);   // the page downloads the manifest as well as every data file
want(m.source === 'drive', 'source is ' + m.source);
want(m.complete === true && m.partial === false, 'generation not complete');
want(m.archiveMode === 'history', 'archive mode ' + m.archiveMode);
want(m.manifestGeneratedUtc === man.generatedUtc, 'manifest generatedUtc ' + m.manifestGeneratedUtc + ' vs ' + man.generatedUtc);
want(m.declared === man.trades && m.market === man.trades, 'manifest trades ' + m.declared + ' vs market rows ' + m.market + ' vs file ' + man.trades);
want(!m.unstable, 'folder judged unstable: ' + m.unstableWhy);
want(m.failedFiles.length === 0, 'failed files ' + m.failedFiles.join(','));
want(m.orphans.length === 0, 'orphans ' + m.orphans.join(','));
want(m.otherManifests.length === 0, 'other manifests ' + JSON.stringify(m.otherManifests));
want(m.problems.filter((p) => /^fail/.test(p)).length === 0, 'problems: ' + m.problems.join(' | '));
want(expect.every((t) => dl.has(t)) && dl.size === expect.length, 'downloaded ' + dl.size + ' distinct files, expected ' + expect.length + ' (missing: ' + expect.filter((t) => !dl.has(t)).slice(0, 5).join(',') + ')');
want(S.errs.length === 0, 'page errors: ' + S.errs.slice(0, 3).join(' | '));
// optional pass condition for one generation, e.g. EXPECT='{"currentTradeFiles":161,"market":676788,"trades":691107}'
if (process.env.EXPECT) { const e = JSON.parse(process.env.EXPECT); for (const [k, v] of Object.entries(e)) want(m[k] === v, 'expected ' + k + ' = ' + v + ', the page says ' + m[k]); }
want(m.filesWithoutDriveId === 0, m.filesWithoutDriveId + ' file record(s) without a Drive id');
const o = { meta: m, calls: { searchQueries: S.calls.search.length, listingPages: S.calls.search.filter((c) => /^parentId/.test(c.query)).length, downloads: S.calls.download.length, distinctDownloads: dl.size, errors: S.calls.errors }, failures: bad };
writeFileSync(out + '/load_meta.json', JSON.stringify(o, null, 1));
console.log(JSON.stringify({ provenance: m.provenance, complete: m.complete, currentTradeFiles: m.currentTradeFiles, currentRows: m.market, manifestDeclares: m.declared, uniqueTradesWithHistory: m.trades, listing: m.listing, nameClashes: m.nameClashes, trades: m.trades, accounts: m.accounts, files: m.files, kinds: m.kinds, archiveOnly: m.archiveOnly, conflicts: m.conflicts, orphans: m.orphans, loadMs: m.loadMs, calls: o.calls, failures: bad }, null, 1));
await S.close();
process.exit(bad.length ? 1 : 0);
