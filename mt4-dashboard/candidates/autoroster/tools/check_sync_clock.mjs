// The sync clock fixture of the review (checks/sync_clock_fixture.txt) fed to a page's own parser (ingestSync) and health model (buildHealthRows), in several file orders.
// usage: PLAYWRIGHT_PATH=... node check_sync_clock.mjs <page.html> <fixture.txt> [--expect-regression] [--switch-off] [--legacy]
//   --switch-off  the automatic-roster switch is OFF: the corrected sync-health reading must be unchanged (it is not part of that switch)
//   --legacy      the separate legacy sync reading (v161-f) is chosen in the Files tab: use it with --expect-regression, it must reproduce the earlier page
import { readFileSync } from 'fs';
import { loadPlaywright, launchOptions, fileUrl } from '../../../tools/verify/env.mjs'; const { chromium } = await loadPlaywright();
const [pagePath, fixturePath] = process.argv.slice(2); const expectRegression = process.argv.includes('--expect-regression');
const blocks = readFileSync(fixturePath, 'utf8').replace(/^﻿/, '').split(/^#FILE: /m).slice(1).map((b) => { const i = b.indexOf('\n'); return [b.slice(0, i).trim(), b.slice(i + 1)]; });
const later = {   // a later dated success for just Terminal_2: as its own report, and as a later VPS summary
  report: ['Terminal_2/_sync_status.txt', 'Logical terminal: Terminal_2\nExpected account: 48733632\nRun started: 2026-12-16 09:10:02\nSTATUS: OK\n'],
  summary: ['_sync_status_VPS.txt', 'Sync profile: VPS\nRun: 2026-12-16 09:10:14\nTerminal_2 account=48733632 copied=32 mismatches=0\nTerminal_9 account=48740502 SOURCE_NOT_DISCOVERED\n'],
};
const shuffle = (a, seed) => { const r = [...a]; let s = seed; for (let i = r.length - 1; i > 0; i--) { s = (s * 1103515245 + 12345) & 0x7fffffff; const j = s % (i + 1); [r[i], r[j]] = [r[j], r[i]]; } return r; };
const orders = [['normal', blocks], ['reversed', [...blocks].reverse()], ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ['shuffle' + n, shuffle(blocks, n * 7919)])];
const switchOff = process.argv.includes('--switch-off'), legacy = process.argv.includes('--legacy');
const browser = await chromium.launch(launchOptions()); const ctx0 = await browser.newContext(); if (switchOff) await ctx0.addInitScript(() => { try { localStorage.setItem('mt4dash-autoroster', 'off'); } catch (e) { /* none */ } });
if (legacy) await ctx0.addInitScript(() => { try { localStorage.setItem('mt4dash-synchealth', 'legacy'); } catch (e) { /* none */ } });
const page = await ctx0.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto(fileUrl(pagePath)); await page.waitForFunction(() => typeof ingestSync === 'function' && typeof buildHealthRows === 'function');
const run = (list) => page.evaluate((list) => {
  Object.assign(DB, { trades: [], snaps: new Map(), open: [], openMeta: new Map(), status: new Map(), accounts: new Map(), files: [], health: [], sync: { terminals: new Map(), identity: new Map(), unmapped: [] } });
  for (const [name, text] of list) ingestSync(text, name);
  const rows = buildHealthRows(), by = {}; for (const r of rows) by[r.terminal] = { bad: r.syncBad, old: r.syncOld, sync: r.sync, level: r.level, label: r.label, age: r.syncAge || '', run: r.syncRunText || '' };
  return { by, n: DB.sync.terminals.size, unmapped: DB.sync.unmapped.map((u) => u.account + '/' + u.profile), summary: healthModel().summary };
}, list);
let bad = 0; const note = (ok, msg) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };
const FAILS = ['Terminal_2', 'Terminal_8', 'Terminal_9', 'Terminal_18'];
for (const [label, list] of orders) {
  const r = await run(list), failing = FAILS.filter((t) => r.by[t] && r.by[t].bad);
  if (expectRegression) { note(failing.length < 4, label + ': the earlier page hides failures (' + failing.join(',') + ')'); continue; }
  note(failing.length === 4 && r.n === 4 && r.unmapped.length === 6 && r.summary.notSyncing === 4, label + ': four distinct explicit failures (' + failing.join(',') + '), ' + r.n + ' terminals, ' + r.unmapped.length + ' unmapped (' + r.unmapped.join(' ') + '), notSyncing=' + r.summary.notSyncing);
  note(FAILS.every((t) => r.by[t] && /SOURCE NOT DISCOVERED/.test(r.by[t].sync) && r.by[t].level === 'critical'), label + ': every failure keeps its details and critical level');
  note(r.by.Terminal_8.age !== r.by.Terminal_2.age && /HOME/.test(r.by.Terminal_8.age) && /VPS/.test(r.by.Terminal_2.age) && /09:27:36/.test(r.by.Terminal_8.age) && /08:47:14/.test(r.by.Terminal_2.age), label + ': separate machine age labels (' + r.by.Terminal_8.age + ' | ' + r.by.Terminal_2.age + ')');
  note(!r.by.Terminal_2.old && !r.by.Terminal_8.old, label + ': no PC is called behind on two local clocks with no UTC offset');
  for (const [kind, extra] of Object.entries(later)) {
    const lst = label === 'normal' || label.startsWith('shuffle') ? [...list, extra] : [extra, ...list];     // the later report may arrive before or after the older ones
    const r2 = await run(lst);
    note(!r2.by.Terminal_2.bad && r2.by.Terminal_9.bad && r2.by.Terminal_8.bad && r2.by.Terminal_18.bad && r2.summary.notSyncing === 3, label + ' + later ' + kind + ' for Terminal_2: only Terminal_2 clears (notSyncing=' + r2.summary.notSyncing + ')');
  }
}
if (!expectRegression) {   // UTC stamps: a PC more than 25 minutes behind IS labelled behind, and its failure still shows
  const u1 = ['_sync_status_HOME.txt', 'Sync profile: HOME\nRun: 2026-12-16 11:27:36\nRun UTC: 2026-12-16T09:27:36Z\nTerminal_8 account=48745453 SOURCE_NOT_DISCOVERED\n'];
  const u2 = ['_sync_status_VPS.txt', 'Sync profile: VPS\nRun: 2026-12-16 09:47:14\nRun UTC: 2026-12-16T08:47:14Z\nTerminal_2 account=48733632 SOURCE_NOT_DISCOVERED\nTerminal_3 account=48735541 copied=3 mismatches=0\n'];
  const r = await run([u1, u2]);
  note(r.by.Terminal_2.bad && r.by.Terminal_2.old && /behind/.test(r.by.Terminal_2.age) && !r.by.Terminal_8.old && /UTC/.test(r.by.Terminal_2.run), 'with UTC stamps the PC that is 40 minutes behind is labelled behind and its explicit failure is still shown');
  note(r.by.Terminal_3.level === 'idle' && !r.by.Terminal_3.bad, 'a healthy terminal of a PC that is behind (UTC) is still Inactive as before');
}
note(errs.length === 0, 'no page error (' + errs.slice(0, 2).join('; ') + ')');
await browser.close(); process.exit(bad ? 1 : 0);
