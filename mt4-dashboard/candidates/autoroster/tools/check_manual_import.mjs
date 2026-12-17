// The "Choose folder" import (no Google Drive connector at all): the folder of a generation WITH the saved-roster files is read by the page's own file loader.
// The same closed-trade digest and the same roster counts as the Drive path must come out; with the switch off the roster files are ignored and the page is v161-f.
// usage: PLAYWRIGHT_PATH=... node check_manual_import.mjs <page.html> <gen dir> <reference scenarios.json (S0 step)> <out.json> [--switch-off]
import { writeFileSync, readFileSync, copyFileSync, mkdirSync, realpathSync, mkdtempSync, readdirSync, lstatSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { loadPlaywright, launchOptions, fileUrl } from '../../../tools/verify/env.mjs'; const { chromium } = await loadPlaywright();
const [pagePath, gen, refFile, outFile] = process.argv.slice(2);
const OFF = process.argv.includes('--switch-off');
const ref = JSON.parse(readFileSync(refFile, 'utf8')).steps[0];
const browser = await chromium.launch(launchOptions({ args: ['--no-sandbox', '--js-flags=--max-old-space-size=8192'] }));
const ctx = await browser.newContext({ viewport: { width: 1800, height: 1000 }, acceptDownloads: true });
if (OFF) await ctx.addInitScript("try { localStorage.setItem('mt4dash-autoroster', 'off'); } catch (e) {}");
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e && e.message || e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let bad = 0; const check = (ok, msg) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };
await p.goto(fileUrl(pagePath));
await p.waitForSelector('#dirInput', { state: 'attached', timeout: 60000 });
const t0 = Date.now();
// the folder the page is given must hold REAL files: Playwright's directory upload silently skips symbolic links, and a replay generation keeps its unchanged files as links to the frozen generation
let dir = gen + '/files'; let tmp = null;
if (readdirSync(dir).some((n) => lstatSync(path.join(dir, n)).isSymbolicLink())) { tmp = mkdtempSync(path.join(tmpdir(), 'manual_import_')); mkdirSync(tmp + '/files'); let n = 0; for (const name of readdirSync(dir)) { copyFileSync(realpathSync(path.join(dir, name)), tmp + '/files/' + name); n++; } dir = tmp + '/files'; console.log('the generation folder holds symbolic links (a link may point to another link): using a copy of ' + n + ' real files', dir); }
await p.setInputFiles('#dirInput', dir);
await p.waitForFunction(() => typeof PERF !== 'undefined' && PERF.runs.length > 0 && !PERF.cur && DB.trades.length > 0, null, { timeout: 600000, polling: 500 });
await p.waitForTimeout(1500);
const got = await p.evaluate(() => ({ on: AUTOROSTER_ON, trades: DB.trades.length, digest: DB.gen.digest, openDigest: DB.gen.openDigest, complete: DB.gen.complete, partial: !!DB.gen.partial, source: SOURCE && SOURCE.kind, run: (({ kind, total, result }) => ({ kind, total, result }))(PERF.runs[PERF.runs.length - 1]),
  counts: AR.view && AR.view.on ? AR.view.counts : null, err: AR.err, roster: { faders: ROSTER.faders.length, masters: ROSTER.masters.length, copiers: ROSTER.copiers.length },
  orphans: (SOURCE && SOURCE.orphans || []).length, problems: (DB.gen.problems || []).filter((x) => x.level === 'fail').length }));
console.log('manual import of the folder took', Math.round((Date.now() - t0) / 1000), 's ·', JSON.stringify(got).slice(0, 400));
check(got.source === 'manual' && got.trades > 0 && got.run.kind === 'manual import', 'the folder is read by the manual loader (' + got.trades + ' closed trades, ' + got.run.result + ')');
const other = (() => { try { return JSON.parse(readFileSync(outFile.replace(OFF ? 'manual_off' : 'manual_on', OFF ? 'manual_on' : 'manual_off'), 'utf8')).got; } catch (e) { return null; } })();
if (other) check(got.trades === other.trades && got.digest === other.digest && got.openDigest === other.openDigest, 'closed trades (' + got.trades + '), digest and open-position digest are identical with the switch on and off');
if (OFF) {
  check(got.on === false && got.counts === null, 'switch OFF: the saved-roster files in the folder are not read, no saved-profile state exists');
  check(got.roster.faders === 560 && got.roster.masters === 818 && got.roster.copiers === 28, 'switch OFF: the research roster is the embedded one (560 faders, 818 masters, 28 receivers)');
} else {
  check(got.on === true && got.counts && got.counts.newFaders === ref.counts.newFaders && got.counts.newMasters === ref.counts.newMasters && got.counts.newReceivers === ref.counts.newReceivers && got.counts.review === ref.counts.review && got.counts.changed === ref.counts.changed && got.counts.streams === ref.counts.streams && got.counts.ok === ref.counts.ok, 'switch ON: the same saved-profile result as through the Drive path (' + JSON.stringify(got.counts) + ')');
  check(got.roster.faders === 560 + ref.counts.newFaders && got.roster.masters === 818 + ref.counts.newMasters && got.roster.copiers === 28 + ref.counts.newReceivers, 'switch ON: research roster ' + got.roster.faders + ' faders / ' + got.roster.masters + ' masters / ' + got.roster.copiers + ' receivers');
  check(!got.err, 'no saved-profile error (' + got.err + ')');
}
check(errs.length === 0, 'no page error (' + errs.slice(0, 2).join('; ') + ')');
writeFileSync(outFile, JSON.stringify({ got, errs: errs.slice(0, 5), bad }, null, 1));
await browser.close(); if (tmp) { try { rmSync(tmp, { recursive: true, force: true }); } catch (e) {} } process.exit(bad ? 1 : 0);
