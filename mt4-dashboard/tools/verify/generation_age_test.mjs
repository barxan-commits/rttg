// usage: node generation_age_test.mjs <index.html> <feed_dir>        exit code 1 on any failed check
// The age of the generation on screen against the clock of the person reading it (candidate v161-f): the clock is replaced inside the page, the Drive times of the data files are set, and what the page says is read back.
//   a feed that changed minutes ago is current; hours ago is late; many hours ago looks stopped (banner, mark, export text); Saturdays and Sundays are not counted;
//   a whole stale feed with a FRESH build time still looks stale; a failed refresh always names the age; a manual import says "unknown", never "fresh"
import { loadPlaywright, launchOptions, fileUrl } from './env.mjs'; const { chromium } = await loadPlaywright();
import { readFileSync, readdirSync } from 'fs';
import { gunzipSync } from 'zlib';
const [page, feed] = process.argv.slice(2);
const names = readdirSync(feed).filter((f) => f.endsWith('.csv.gz')).sort();
const items = names.map((n) => ({ name: n, path: 'x', size: 1, text: gunzipSync(readFileSync(feed + '/' + n)).toString('utf8') }));
const b = await chromium.launch(launchOptions()); const p = await b.newPage({ viewport: { width: 1600, height: 1000 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto(fileUrl(page)); await p.evaluate(async (items) => { await loadSources(items); }, items);
const bad = []; const ok = (c, t) => { if (!c) { bad.push(t); console.log('  FAIL:', t); } else console.log('  ok:', t); };
// a Drive-like source: files carry a modified time, the manifest has a build time
const setup = (nowIso, filesIso, builtIso, refreshOk = true) => p.evaluate(([nowIso, filesIso, builtIso, refreshOk]) => {
  const fake = Date.parse(nowIso); Date.now = () => fake;
  SOURCE = { kind: 'drive', manifest: { generatedUtc: builtIso, generatedAt: builtIso, machine: 'test' }, manifestTime: Date.parse(builtIso) };
  for (const f of DB.files) { if (f.kind === 'trades') f.mtime = filesIso; }
  REFRESH = { ok: refreshOk, at: fake, reason: refreshOk ? '' : 'test failure', attempted: '' };
  renderSummary(); renderWarnings(CUR);
  const A = genAgeInfo(); return { level: A.level, feedH: A.feedH, text: genAgeText(A), suffix: genAgeSuffix(), refresh: refreshText(), warn: document.querySelector('#warn').hidden ? '' : document.querySelector('#warn').textContent, header: document.querySelector('#summary').textContent };
}, [nowIso, filesIso, builtIso, refreshOk]);
// Wednesday 2026-12-16 12:00 UTC
let r = await setup('2026-12-16T12:00:00Z', '2026-12-16T11:40:00Z', '2026-12-16T11:45:00Z');
ok(r.level === 'ok' && /newest data file changed 20m ago/.test(r.header) && r.suffix === '', 'feed changed 20 minutes ago: current, header says so, nothing added to the exports (' + r.level + ')');
r = await setup('2026-12-16T12:00:00Z', '2026-12-16T09:00:00Z', '2026-12-16T11:45:00Z');
ok(r.level === 'warn' && /^ · feed late: newest data file changed 3h 0m ago/.test(r.suffix) && /feed late/.test(r.refresh), 'feed changed 3 hours ago, build 15 minutes ago: LATE although the build time looks fresh; the exports say so (' + r.level + ')');
r = await setup('2026-12-16T12:00:00Z', '2026-12-16T02:00:00Z', '2026-12-16T11:45:00Z');
ok(r.level === 'bad' && /FEED STOPPED\?/.test(r.suffix) && /may have stopped/.test(r.warn) && /STOPPED\?/.test(r.text), 'feed changed 10 hours ago behind a fresh build time: the banner and the export text say the feed may have stopped (' + r.level + ')');
// the weekend is not counted: last change Friday 2026-12-18 20:00, now Monday 2026-12-21 01:00 = 4 + 1 trading hours
r = await setup('2026-12-21T01:00:00Z', '2026-12-18T20:00:00Z', '2026-12-21T00:45:00Z');
ok(Math.abs(r.feedH - 5) < 1e-6 && r.level === 'warn', 'Friday 20:00 to Monday 01:00 is 5 trading hours, not 53: ' + r.feedH + ' (' + r.level + ')');
r = await setup('2026-12-20T12:00:00Z', '2026-12-18T23:00:00Z', '2026-12-20T11:45:00Z');
ok(Math.abs(r.feedH - 1) < 1e-6 && r.level === 'ok', 'a quiet Sunday after a Friday-evening change is 1 trading hour: ' + r.feedH + ' (' + r.level + ')');
// a failed refresh always names the age of the generation on screen
r = await setup('2026-12-16T12:00:00Z', '2026-12-16T11:40:00Z', '2026-12-16T11:45:00Z', false);
ok(/generation on screen: built 15m ago, newest data file changed 20m ago/.test(r.refresh), 'failed refresh: the export text names the age of the generation on screen: ' + r.refresh.slice(0, 160));
await p.evaluate(() => { DB.genNote = 'The newest read of the data failed or was not complete (test). Showing the last complete generation.'; renderWarnings(CUR); });
ok(/The generation on screen: built/.test(await p.evaluate(() => document.querySelector('#warn').textContent)), 'the warning of the last verified generation carries its age');
await p.evaluate(() => { DB.genNote = ''; });
// no Drive time on the files: unknown, never fresh
r = await p.evaluate(() => { for (const f of DB.files) f.mtime = ''; const A = genAgeInfo(); renderSummary(); return { level: A.level, text: genAgeText(A), suffix: genAgeSuffix(), header: document.querySelector('#summary').textContent }; });
ok(r.level === 'unknown' && /unknown/.test(r.text) && !/newest data file changed/.test(r.header), 'files without a Drive time: age unknown, no "fresh" mark: ' + r.text.slice(0, 100));
r = await p.evaluate(() => { SOURCE = { kind: 'manual' }; renderSummary(); return { text: genAgeText(genAgeInfo()), refresh: refreshText() }; });
ok(/manual import has no Drive time/.test(r.text) && r.refresh === 'manual import: no automatic refresh', 'manual import: age unknown, refresh text unchanged: ' + r.text.slice(0, 90));
ok(errs.length === 0, 'no page error' + (errs.length ? ': ' + errs.slice(0, 2).join(' | ') : ''));
console.log(bad.length ? '\nFAILED: ' + bad.length + ' check(s)' : '\nALL CHECKS PASSED'); await b.close(); process.exit(bad.length ? 1 : 0);
