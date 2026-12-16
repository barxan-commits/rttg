// Page-level regression tests for the defects of the independent audit of v162-a (Fix 1, 2, 3 and the labels), run against the REAL page in headless Chromium.
// usage: PLAYWRIGHT_PATH=<playwright index.mjs> node page_audit.mjs <page.html> <scratch dir> [results.json] [--only <prefix>]
// The page is fed by synthetic data only (lib/world.mjs). The audit's own harness (tests/audit/regressions.cjs) is kept unchanged next to it: it slices function blocks by line number and a SHA, so it can only
// run against the pinned v162-a; the same assertions are ported here against the real page, with the same ids.
import path from 'path';
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'fs';
import { R, ACCOUNT, stamp, master, fade, blind, snap, sidecar, writeGen, pageWithRoster, registry, entryMaster, entryFader, mt, openBlock, statementFile } from './lib/world.mjs';
import { openStaged, openFolder, folderRefresh, openManual, chooseFiles, refresh, state, waitIdle, sleep, copyDir, filesOf } from './lib/driver.mjs';

const [pagePath, scratch, outFile = path.join(process.argv[3] || '.', 'page_audit_results.json')] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : '';
if (!pagePath || !scratch) { console.error('usage: node page_audit.mjs <page.html> <scratch dir> [results.json] [--only <prefix>]'); process.exit(2); }
mkdirSync(scratch, { recursive: true });
const reports = [];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function check(id, expect, actual, note = '') { const ok = same(actual, expect); reports.push({ id, verdict: ok ? 'PASS' : 'FAIL', expect, actual, note }); console.log((ok ? 'PASS ' : 'FAIL ') + id + (ok ? '' : '  expected ' + JSON.stringify(expect) + ' got ' + JSON.stringify(actual) + (note ? '  (' + note + ')' : ''))); }
const want = (id) => !only || id.startsWith(only) || only.split(',').some((o) => id.startsWith(o));
// a scenario that throws is a failed test (with the message), never a crash that hides the tests after it
async function scenario(name, fn) { if (!want(name)) return; try { await fn(); } catch (e) { reports.push({ id: name + '-CRASHED', verdict: 'FAIL', expect: 'no exception', actual: String(e && e.stack || e).slice(0, 600), note: '' }); console.log('FAIL ' + name + ' crashed: ' + String(e && e.message || e).slice(0, 300)); } }

// ---- worlds ----
const T0 = Date.parse('2026-12-01T09:00:00Z'), DAY = 86400000;
const a = snap(0, fade()), b = snap(5), c = snap(10, fade('102')), d = snap(15, fade('102', '2.0'));
const emptyReg = { masters: [], faders: [], copiers: [], history: [], pretty: {}, fam: [], updated: '2026-12-06: synthetic' };
// ordinary closed trades: a master trade and the fader copy of it (the ticket is in the comment)
const plainTrades = (n = 3) => { const rows = []; for (let i = 0; i < n; i++) { const o = T0 + i * 3600000; rows.push({ account: ACCOUNT, ticket: String(2060000000 + i), magic: '101', comment: 'MASTER', openTime: o, closeTime: o + 600000, net: 5 + i }); rows.push({ account: ACCOUNT, ticket: String(2060100000 + i), magic: '200', comment: 'MP T7 #' + (2060000000 + i), openTime: o + 2000, closeTime: o + 601000, net: 2 }); } return rows; };
let genNo = 0;
const gen = (name, side, trades = plainTrades(), extra = {}) => writeGen({ dir: path.join(scratch, 'gens', name), generatedUtc: extra.generatedUtc || '2026-12-16T10:00:00Z', modified: extra.modified || '2026-12-16T10:00:05.000Z', trades, side, noRosterBlock: extra.noRosterBlock, openRows: extra.openRows || null, open: extra.open || null });
const pageFor = (name, reg) => pageWithRoster(pagePath, path.join(scratch, 'pages', name + '.html'), reg);
mkdirSync(path.join(scratch, 'pages'), { recursive: true });
const open = (name, reg, g, opts = {}) => openStaged({ page: pageFor(name, reg), gen: g.dir, out: path.join(scratch, 'out', name), log: () => {}, viewport: { width: 1500, height: 900 }, paging: null, ...opts });

// ======================================================================= Fix 1: the switch, on every path
await scenario('F1-drive-a', async () => {
  // managed (Drive stand-in)
  const g1 = gen('f1_g1', sidecar([a], { generatedUtc: stamp(100) }));
  let S = await open('f1_drive', emptyReg, g1);
  let s0 = await state(S.page);
  check('F1-drive-control-overlay', [true, true, 1], [s0.on, s0.overlay, s0.faders], JSON.stringify(s0.shown));
  await S.page.evaluate(() => arSetEnabled(false)); let s1 = await state(S.page);
  check('F1-drive-off-immediate', [false, false, 0, 0], [s1.on, s1.overlay, s1.faders, s1.masters], 'overlay gone at once, no reload needed');
  check('F1-drive-off-no-sidecar-label', ['off: the research roster of 2026-12-06: synthetic is shown unchanged'], s1.info.map((r) => r.split(' = ')[1]));
  await S.page.evaluate(() => arSetEnabled(true)); let s2 = await state(S.page);
  check('F1-drive-on-again-from-memory', [true, true, 1, s0.gen.id], [s2.on, s2.overlay, s2.faders, s2.gen.id], 'same generation: the sidecar in memory is used, nothing is read again');
  await S.close();
});

await scenario('F1-drive-b', async () => {
  // ---- a refresh while the switch is off drops the old sidecar; switching on reads the new generation's own
  const g1 = gen('f1b_g1', sidecar([a], { generatedUtc: stamp(100) }), plainTrades(3), { generatedUtc: '2026-12-16T10:00:00Z' });
  const g2 = gen('f1b_g2', sidecar([a, c], { generatedUtc: stamp(120) }), plainTrades(3), { generatedUtc: '2026-12-16T10:30:00Z', modified: '2026-12-16T10:30:05.000Z' });
  const fail = { on: false };
  let S = await open('f1_drive_b', emptyReg, g1, { mutate: (tool) => { if (fail.on) throw Object.assign(new Error('simulated outage'), { code: 'tool_error' }); } });
  let s = await state(S.page);
  check('F1-drive-g1-source-101', ['100001|200|101|1'], s.faderIds, 'overlay of generation 1');
  await S.page.evaluate(() => arSetEnabled(false));
  S.switchGen(g2.dir); await refresh(S);
  s = await state(S.page);
  check('F1-drive-refresh-while-off', [false, false, 0, 2, 'generation 2'], [s.on, s.overlay, s.faders, s.gen.id, s.gen.manifest.startsWith('2026-12-16T10:30') ? 'generation 2' : s.gen.manifest], 'the read with the switch off carries no roster');
  check('F1-drive-off-load-drops-old-sidecar', [null, ''], [s.shown, s.forGen], 'nothing of generation 1 stays attached to generation 2');
  await S.page.evaluate(() => arSetEnabled(true)); await sleep(100); await waitIdle(S.page);
  s = await state(S.page);
  check('F1-drive-on-reads-new-generation', [true, true, ['100001|200|102|1'].join(), s.gen.id], [s.on, s.overlay, s.faderIds.join(), String(s.forGen || '').split('|')[0] === String(s.gen.id) ? s.gen.id : s.forGen], 'source 102 = the newest sidecar, stamped with this generation');
  check('F1-drive-label-pinned', true, s.info.some((r) => r.includes('pinned by the manifest')) && !s.info.some((r) => r.includes('not pinned')), s.info.join(' || '));
  // failure between the steps
  fail.on = true; await refresh(S); s = await state(S.page);
  check('F1-drive-failed-refresh-keeps-overlay-and-says-so', [false, true, 1], [s.refreshOk, s.overlay, s.faders], s.refreshReason);
  await S.page.evaluate(() => arSetEnabled(false)); s = await state(S.page);
  check('F1-drive-off-after-failed-refresh', [false, false, 0], [s.on, s.overlay, s.faders]);
  await refresh(S); s = await state(S.page);
  check('F1-drive-failed-refresh-while-off-stays-off', [false, false, 0, false], [s.on, s.overlay, s.faders, s.refreshOk]);
  await S.page.evaluate(() => arSetEnabled(true)); s = await state(S.page);
  check('F1-drive-on-after-failures-uses-displayed-generation', [true, true, 1], [s.on, s.overlay, s.faders], 'the failed reads restored the generation shown before, with its own sidecar');
  fail.on = false; await refresh(S); s = await state(S.page);
  check('F1-drive-recovers', [true, true, true], [s.on, s.overlay, s.refreshOk]);
  await S.close();
  // cold open with the switch OFF, then ON while the source is down, then back up
  const fail2 = { on: false };
  S = await open('f1_drive_c', emptyReg, g1, { initScript: "try { localStorage.setItem('mt4dash-autoroster', 'off'); } catch (e) {}", mutate: () => { if (fail2.on) throw Object.assign(new Error('simulated outage'), { code: 'tool_error' }); } });
  s = await state(S.page);
  check('F1-drive-cold-off', [false, false, 0], [s.on, s.overlay, s.faders]);
  fail2.on = true; await S.page.evaluate(() => arSetEnabled(true)); await sleep(200); await waitIdle(S.page); s = await state(S.page);
  check('F1-drive-on-while-source-down', [true, false, 0, false], [s.on, s.overlay, s.faders, s.refreshOk], 'switch says on, nothing is shown, the page says the read failed');
  fail2.on = false; await refresh(S); s = await state(S.page);
  check('F1-drive-on-after-recovery', [true, true, 1, true], [s.on, s.overlay, s.faders, s.refreshOk]);
  await S.close();
});

await scenario('F1-folder', async () => {
  const g1 = gen('f1f_g1', sidecar([a], { generatedUtc: stamp(100) }), plainTrades(3), { generatedUtc: '2026-12-16T10:00:00Z' });
  const g2 = gen('f1f_g2', sidecar([a, c], { generatedUtc: stamp(120) }), plainTrades(3), { generatedUtc: '2026-12-16T10:30:00Z' });
  const dir = path.join(scratch, 'folder_f1'); copyDir(g1.dir, dir);
  const F = await openFolder({ page: pageFor('f1_folder', emptyReg), dir });
  let s = await state(F.page);
  check('F1-folder-control-overlay', ['folder', true, true, 1, true], [s.source, s.on, s.overlay, s.faders, s.shown && s.shown.origin === 'manifest'], JSON.stringify(s.shown));
  await F.page.evaluate(() => arSetEnabled(false)); s = await state(F.page);
  check('F1-folder-off-immediate', [false, false, 0, 0], [s.on, s.overlay, s.faders, s.masters], 'no reload needed');
  copyDir(g2.dir, dir); await folderRefresh(F); s = await state(F.page);
  check('F1-folder-refresh-while-off', [false, false, 0, true, null], [s.on, s.overlay, s.faders, s.refreshOk, s.shown], 'the new folder read carries no roster while the switch is off');
  await F.page.evaluate(() => arSetEnabled(true)); await sleep(100); await F.page.waitForFunction(() => !FOLDER.busy, null, { timeout: 120000, polling: 50 }); s = await state(F.page);
  check('F1-folder-on-reads-new-generation', [true, true, ['100001|200|102|1'].join(), true], [s.on, s.overlay, s.faderIds.join(), s.shown && s.shown.origin === 'manifest']);
  // an interrupted read: a data file of the manifest is missing: the last complete generation stays, with its own sidecar
  const before = await F.page.evaluate(() => ({ id: DB.gen.id, shown: AR.shown && AR.shown.indexSha256 }));
  const victim = filesOf(g2.dir).find((n) => /^trades_/.test(n)); rmSync(path.join(dir, victim)); await folderRefresh(F); s = await state(F.page);
  check('F1-folder-interrupted-keeps-last-complete', [false, before.id, before.shown, true], [s.refreshOk, s.gen.id, s.shown && s.shown.indexSha256, s.overlay], s.refreshReason);
  await F.page.evaluate(() => arSetEnabled(false)); s = await state(F.page);
  check('F1-folder-off-after-interrupted', [false, false, 0], [s.on, s.overlay, s.faders]);
  await F.page.evaluate(() => arSetEnabled(true)); s = await state(F.page);
  check('F1-folder-on-after-interrupted-no-reload', [true, true, 1], [s.on, s.overlay, s.faders], 'the displayed generation is the old one: its own sidecar is in memory');
  copyDir(g2.dir, dir); await folderRefresh(F); s = await state(F.page);
  check('F1-folder-recovers', [true, true, true], [s.on, s.overlay, s.refreshOk]);
  await F.close();
});

await scenario('F1-manual', async () => {
  const g1 = gen('f1m_g1', sidecar([a], { generatedUtc: stamp(100) }), plainTrades(3));
  const g2 = gen('f1m_g2', sidecar([a, c], { generatedUtc: stamp(120) }), plainTrades(3), { generatedUtc: '2026-12-16T10:30:00Z' });
  const M = await openManual({ page: pageFor('f1_manual', emptyReg) });
  await chooseFiles(M, g1.dir, filesOf(g1.dir)); let s = await state(M.page);
  check('F1-manual-overlay-and-label', ['manual', true, 1, 'manual', false], [s.source, s.overlay, s.faders, s.shown && s.shown.origin, s.info.some((r) => r.includes('pinned by the manifest'))], s.info.join(' || '));
  await M.page.evaluate(() => arSetEnabled(false)); s = await state(M.page);
  check('F1-manual-off-immediate', [false, false, 0], [s.on, s.overlay, s.faders]);
  await M.page.evaluate(() => arSetEnabled(true)); s = await state(M.page);
  check('F1-manual-on-again-from-memory', [true, true, 1], [s.on, s.overlay, s.faders]);
  await chooseFiles(M, g2.dir, filesOf(g2.dir)); s = await state(M.page);
  check('F1-manual-new-selection', [true, ['100001|200|102|1'].join()], [s.overlay, s.faderIds.join()]);
  await M.page.evaluate(() => arSetEnabled(false));
  await chooseFiles(M, g1.dir, filesOf(g1.dir)); s = await state(M.page);
  check('F1-manual-selection-while-off', [false, false, 0], [s.on, s.overlay, s.faders]);
  await M.page.evaluate(() => arSetEnabled(true)); await sleep(200); await waitIdle(M.page); s = await state(M.page);
  check('F1-manual-on-rereads-the-chosen-files', [true, true, ['100001|200|101|1'].join()], [s.on, s.overlay, s.faderIds.join()]);
  await M.close();
});

// ======================================================================= Fix 2: closed orders keep their source when a source list is edited later
await scenario('F2-attribution', async () => {
  const closeTime = Date.parse('2026-12-01T09:01:00Z'), openTime = closeTime - 60000, ACC2 = '300003';
  const adult = (t, m, acc = ACCOUNT) => ({ account: acc, ticket: t, magic: m, comment: 'MASTER', openTime, closeTime, net: m === '101' ? -20 : 60, symbol: 'EURUSD' });
  const child = (comment, ticket, t0 = openTime) => ({ account: ACCOUNT, ticket, magic: '200', comment, openTime: t0 + 2000, closeTime: t0 + 61000, net: 10, symbol: 'EURUSD' });
  const trades = [adult('2052488935', '101'), adult('2052488935', '102', ACC2), adult('2052888812', '101'), adult('2052888833', '102'),
    child('MP T10 #2052488935', '2052588011'), child('MP PW#BIG20528888', '2052888855')];
  const later = [...trades, child('MP T10 #2052488935', '2053000001', Date.parse('2026-12-17T10:00:00Z'))];   // an order placed AFTER the source list changed
  const g1 = gen('f2_g1', sidecar([a], { generatedUtc: stamp(100) }), trades, { generatedUtc: '2026-12-16T10:00:00Z' });
  const g2 = gen('f2_g2', sidecar([a, c], { generatedUtc: stamp(120) }), later, { generatedUtc: '2026-12-16T10:30:00Z', modified: '2026-12-16T10:30:05.000Z' });
  const S = await open('f2', registry(), g1);
  const links = () => S.page.evaluate(() => DB.trades.filter((t) => t.magic === '200').sort((x, y) => (x.ticket < y.ticket ? -1 : 1)).map((x) => { const s = srcOf(x); return x.ticket + ' <- ' + (s ? s.account + '|' + s.ticket + '|' + s.magic + '|' + s.net : 'unresolved'); }));
  const pairs = () => S.page.evaluate(() => { const e = ROSTER.faders.find((f) => f.m === '200'), arr = DB.trades.filter((t) => t.magic === '200' && t.openTime < Date.parse('2026-12-10')); const R = rosPairs(e, arr); return { fnet: R.fnet, mnet: R.mnet, parents: [...R.parents.keys()].sort(), link: [...R.parents.values()].map((p) => p.link).sort() }; });
  const pre = await links(), prePairs = await pairs(), preDeclared = await S.page.evaluate(() => ROSTER.faders.find((f) => f.m === '200').src);
  check('F2-before-edit', ['2052588011 <- 100001|2052488935|101|-20', '2052888855 <- 100001|2052888812|101|-20'], pre);
  S.switchGen(g2.dir); await refresh(S);
  const post = await links(), postPairs = await pairs(), s = await state(S.page), postDeclared = await S.page.evaluate(() => ROSTER.faders.find((f) => f.m === '200').src);
  check('F2-today-declares-the-new-source', ['101', '102', true], [preDeclared, postDeclared, s.overlay], 'the card shows the newest saved list');
  check('same-closed-trades-after-new-source', pre, post.slice(0, 2), 'Dec 1 orders keep master 101 (net -20) after the Dec 16 edit 101 -> 102');
  check('F2-per-route-tickets-fader-and-master-net-unchanged', prePairs, postPairs, JSON.stringify(postPairs));
  check('F2-order-placed-after-the-edit-uses-the-new-list', ['2053000001 <- 300003|2052488935|102|60'], post.slice(2), 'the saved version is valid from its first observation: a LATER order is matched with it');
  check('master-followers-consistent', ['', '200'], await S.page.evaluate(() => ROSTER.masters.map((m) => m.fby)), 'source changed from 101 to 102: master 101 no longer lists fader 200, master 102 does');
  await S.page.evaluate(() => arSetEnabled(false)); const off = await links();
  check('F2-switch-off-restores-research-lists', [pre[0], pre[1]], off.slice(0, 2));
  check('F2-switch-off-restores-followers', ['200', ''], await S.page.evaluate(() => ROSTER.masters.map((m) => m.fby)));
  await S.close();
});

// ======================================================================= Fix 3: a settings change is listed, shown, and keeps both values
await scenario('F3-settings', async () => {
  const run = async (name, snaps, reg = registry()) => { const g = gen('f3_' + name, sidecar(snaps, { generatedUtc: stamp(100) }), plainTrades(2)); const S = await open('f3_' + name, reg, g); const r = await S.page.evaluate(() => ({ changes: AR.view.changes.flatMap((z) => z.info.changes.map((c) => ({ role: z.role, m: z.e.m, field: c.field, from: c.from, to: c.to, basis: c.basis }))), fader: (() => { const f = ROSTER.faders.find((x) => x.m === '200'); return f ? { sz: f.sz, fg: f.fg, em: f.em, pw: f.pw, b: f.b, src: f.src, k: f.k, p: f.p } : null; })(), review: AR.view.review.map((z) => z.magic + ':' + z.reasons.join('+')), masters: ROSTER.masters.map((m) => m.m + ':' + (m.fby || '')) })); await S.close(); return r; };
  let r = await run('mult', [a, snap(10, fade('101', '2.0'))]);
  check('same-name-multiplier-change-listed', 1, r.changes.length, JSON.stringify(r.changes));
  check('same-name-multiplier-reflected', 2, r.fader && r.fader.sz[0]);
  check('F3-multiplier-both-values', [{ field: 'lot multiplier', from: '1', to: '2' }], r.changes.map((c) => ({ field: c.field, from: c.from, to: c.to })), 'the card shows 2; the research value 1 stays in the change list');
  check('F3-multiplier-size-pill', 'Size: 2× source', (r.fader.p.find((q) => /^Size/.test(q[0])) || [])[0]);
  r = await run('same', [a, snap(10, fade('101', '1.0'))]);
  check('F3-no-change-no-listing', [0, 1], [r.changes.length, r.fader.sz[0]]);
  r = await run('many', [snap(0, fade('101', '1.0', { InpFixedLot: '0', InpAddCopy: '2', InpUseDailyLossGuard: 'true', InpDailyLossLimit: '150', InpFaderDisasterSLPips: '80', InpFaderSLMultiplier: '1.5', InpMinMasterAgeSeconds: '5', InpMaxMasterAgeSeconds: '120', InpUseMasterGroupLossCap: 'true', InpMasterGroupLossUSD: '300', InpFaderMaxFloatingLossUSD: '50', InpPreWindowAddon: 'true', InpSyncCloseWithMaster: 'false', InpSymbols: 'XAUUSD,EURUSD' }))]);
  const f = Object.fromEntries(r.changes.map((c) => [c.field, c.from + ' -> ' + c.to]));
  check('F3-additions-caps-stops-entry-window', { 'extra copies (mode)': '0 -> 2', 'pre-window add-on': 'off -> on', 'source loss cap': 'off -> on', 'source loss cap amount (USD)': '(none) -> 300', 'floating loss cap (USD)': '0 -> 50', 'daily loss guard': 'off -> on', 'daily loss limit (USD)': '(none) -> 150', 'stop ceiling (pips)': '0 -> 80', 'stop multiplier': '0 -> 1.5', 'entry age window': '0–300 seconds -> 5–120 seconds', 'close handling': 'Follow source close -> Does not follow source close', 'symbols': 'All -> XAUUSD,EURUSD' }, f);
  check('F3-card-follows-saved-values', [2, true, 80, 1, 300, 'Extra copies', 'Daily guard on'], [r.fader.em, r.fader.fg[0], r.fader.fg[5], r.fader.pw, r.fader.fg[1], ...['Extra copies', 'Daily guard on'].map((n) => (r.fader.p.find((q) => q[0] === n) || [])[0])]);
  r = await run('missing', [snap(0, fade('101', '3.0'))], registry());
  check('F3-an-input-not-in-the-saved-subset-is-not-a-change', ['lot multiplier'], r.changes.map((c) => c.field), 'only the multiplier is in the saved subset of this chart: nothing else is compared');
  r = await run('name', [a, snap(10, fade('101', '1.0', {}, { expert: 'Example_Fader_v2' }))]);
  check('F3-ea-name-card-and-list', [['EA name'], 'Example_Fader_v2', 'Example_Fader_v2'], [r.changes.map((c) => c.field), r.fader.b, (r.fader.k.find((q) => q[0] === 'EA version') || [])[1]], 'the card shows the saved EA name (the research name stays in the change list)');
  r = await run('build', [snap(0, fade('101', '1.0', {}, { binary_sha256: 'aa'.repeat(32) })), snap(10, fade('101', '1.0', {}, { binary_sha256: 'bb'.repeat(32) }))]);
  check('F3-same-name-rebuilt-program', ['compiled build (same EA name)'], r.changes.map((c) => c.field));
  r = await run('opaque', [snap(0, fade('101', '1.0', { extra_revision: '11'.repeat(32) })), snap(10, fade('101', '1.0', { extra_revision: '22'.repeat(32) }))]);
  check('F3-opaque-revision-is-marked-unknown', [['saved inputs outside the stored subset', 'earlier values not recorded', 'changed (value unknown)']], r.changes.map((c) => [c.field, c.from, c.to]));
  r = await run('sources', [a, snap(10, fade('102'))]);
  check('F3-source-change-and-followers', [['source masters'], ['101:', '102:200']], [r.changes.map((c) => c.field), r.masters]);
  r = await run('reused', [a, snap(5, master('200')), snap(10, master('200'), master('102'))], emptyReg);
  check('reused-magic-roles-flagged', true, r.review.some((q) => q.startsWith('200:') && q.includes('magic_reused_across_roles')), JSON.stringify(r.review));
});

// ======================================================================= labels: what the roster on screen came from
await scenario('F-labels', async () => {
  const g1 = gen('fl_g1', sidecar([a], { generatedUtc: stamp(100) }), plainTrades(2), { generatedUtc: '2026-12-16T10:00:00Z' });
  const p2 = sidecar([a, c], { generatedUtc: stamp(120) }); p2.block.indexSha256 = 'b'.repeat(64);   // the manifest pins another index than the one that is there: a build still being written
  const g2 = gen('fl_g2', p2, plainTrades(2), { generatedUtc: '2026-12-16T10:30:00Z', modified: '2026-12-16T10:30:05.000Z' });
  const S = await open('fl', emptyReg, g1);
  const items = [...sidecar([a, c], { generatedUtc: stamp(120) }).files].map(([name, bytes]) => ({ name, b64: Buffer.from(bytes).toString('base64') }));
  await S.page.evaluate(async (its) => { await arManualImport(its.map((i) => { const bin = atob(i.b64), u8 = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k); return { name: i.name, bytes: u8 }; })); }, items);
  let s = await state(S.page);
  check('manual-unpinned-sidecar-labelled', [false, true, 'manual'], [s.info.some((r) => r.includes('pinned by the manifest')), s.info.some((r) => r.includes('not pinned (test files')), s.shown && s.shown.origin], s.info.join(' || '));
  check('F-labels-manual-import-replaced-the-roster', [true, ['100001|200|102|1'].join()], [s.overlay, s.faderIds.join()]);
  S.switchGen(g2.dir); await refresh(S); s = await state(S.page);
  check('failed-refresh-pinned-label', [false, true, true], [s.info.some((r) => r.includes('pinned by the manifest')), s.info.some((r) => r.includes('not accepted')), s.info.some((r) => r.includes('not pinned (test files'))], s.err + ' || ' + s.info.join(' || '));
  check('F-labels-stage-not-attached-to-the-new-generation', true, s.forGen !== s.genKey, 'the roster on screen is not the sidecar of the data on screen, and the page says so: ' + s.forGen + ' vs ' + s.genKey);
  check('F-labels-says-so', true, s.info.some((r) => r.includes('NOT the sidecar of the data shown')), s.info.join(' || '));
  await S.close();
});

// ======================================================================= Fix 8: open positions - what the build selected per account (flat, missing, stale), closed tickets in the open inventory
await scenario('F8-open-evidence', async () => {
  const ACCS = { flat: '300003', ghost: '300004', missing: '300005', stale: '300006', behind: '300007', flatButRows: '300008', rowsButNone: '300009' };
  const closed = (acc, n = 1) => { const rows = []; for (let i = 0; i < n; i++) rows.push({ account: acc, ticket: acc + '000' + (i + 1), magic: '900', comment: 'MASTER', openTime: T0 + i * 3600000, closeTime: T0 + i * 3600000 + 600000, net: 3 }); return rows; };
  const trades = [...plainTrades(2), ...Object.values(ACCS).flatMap((acc) => closed(acc, 2))];
  const NEWEST = Date.parse('2026-12-16T09:55:00Z');
  const openRow = (acc, ticket, magic, last) => ({ account: acc, ticket, magic, comment: 'live', openTime: last - 3600000, lastSeen: last, profit: 7 });
  const rows = [openRow(ACCOUNT, '2070000001', '200', NEWEST - 300000), openRow(ACCOUNT, '2070000002', '101', NEWEST - 300000),
    openRow(ACCS.ghost, ACCS.ghost + '0001', '900', NEWEST), openRow(ACCS.ghost, ACCS.ghost + '0002', '900', NEWEST),
    openRow(ACCS.stale, '2070000003', '900', Date.parse('2026-12-15T03:00:00Z')), openRow(ACCS.behind, '2070000004', '900', Date.parse('2026-12-16T06:00:00Z')),
    openRow(ACCS.flatButRows, '2070000005', '900', NEWEST)];
  const rec = (account, written, nRows, over = {}) => ({ account, file: 'open_' + account + '_QuantOpenSnap_open_now.csv', written: mt(written), rows: nRows, ...over });
  const records = [rec(ACCOUNT, NEWEST - 300000, 2), rec(ACCS.flat, NEWEST, 0), rec(ACCS.ghost, NEWEST, 2), rec(ACCS.stale, Date.parse('2026-12-15T03:00:00Z'), 1), rec(ACCS.behind, Date.parse('2026-12-16T06:00:00Z'), 1),
    rec(ACCS.flatButRows, NEWEST, 0), rec(ACCS.rowsButNone, NEWEST, 3)];
  const withRec = gen('f8_with', null, trades, { openRows: rows, open: openBlock(records) });
  const without = gen('f8_without', null, trades, { openRows: rows });
  const probe = (S) => S.page.evaluate(() => { const ev = openEvidence(), by = {}; for (const x of ev.accounts.values()) by[x.account] = { state: x.state, stale: x.stale, behind: x.behind, rows: x.rows, ghost: x.ghost };
    const csv = exceptionsCsv().split(/\r?\n/).filter(Boolean).slice(1).map((l) => l.split(',')[0]).filter((t) => /^OPEN_/.test(t)); const cnt0 = {}; for (const t of csv) cnt0[t] = (cnt0[t] || 0) + 1; const cnt = Object.fromEntries(Object.entries(cnt0).sort());
    const snap = (a) => { const r = rosOpenSnap(a); return r.evidence + '/' + r.state; };
    return { by, present: ev.selection.present, openRows: DB.open.length, ghost: DB.openGhost, ghostTickets: (DB.openGhostRows || []).map((g) => g.account + '|' + g.ticket).sort(), csv: cnt, snaps: { flat: snap('300003'), ghost: snap('300004'), missing: snap('300005'), stale: snap('300006'), behind: snap('300007'), rowsAcc: snap('100001') },
      audit: (typeof auditFindings === 'function' ? [] : []) , accounts: DB.accounts.size }; });
  let S = await open('f8_with', emptyReg, withRec);
  let r = await probe(S);
  check('F8-records-present', true, r.present);
  check('F8-states-are-distinct', { '100001': 'rows', '300003': 'flat', '300004': 'ghost', '300005': 'missing', '300006': 'rows', '300007': 'rows', '300008': 'unclear', '300009': 'unclear' },
    Object.fromEntries(Object.entries(r.by).map(([k, v]) => [k, v.state])), 'positions / explicit zero / every row already closed / no snapshot / stale / behind / record says flat but the file has rows / record says 3 rows but the file has none');
  check('F8-flat-is-not-missing', ['flat', 'missing'], [r.by['300003'].state, r.by['300005'].state]);
  check('F8-stale-and-behind-flags', { '300006': [true, false], '300007': [false, true], '100001': [false, false] }, { '300006': [r.by['300006'].stale, r.by['300006'].behind], '300007': [r.by['300007'].stale, r.by['300007'].behind], '100001': [r.by['100001'].stale, r.by['100001'].behind] }, '30 h behind = stale; 3 h 55 min behind = behind; the newest are neither');
  check('F8-closed-ticket-stays-excluded-and-is-counted', [2, ['300004|3000040001', '300004|3000040002'], 5], [r.ghost, r.ghostTickets, r.openRows], 'the 2 reappearing tickets are excluded from the open inventory (5 = 2 + 1 + 1 + 1 live positions) and listed by ticket');
  check('F8-exceptions-export', { OPEN_RECORD_MISMATCH: 2, OPEN_ROW_ALREADY_CLOSED: 2, OPEN_SNAPSHOT_MISSING: 1, OPEN_SNAPSHOT_STALE: 1 }, r.csv);
  check('F8-roster-treats-flat-as-a-known-snapshot', ['flat/current', 'ghost/current', 'missing/unknown', 'rows/stale'].join(), [r.snaps.flat, r.snaps.ghost, r.snaps.missing, r.snaps.stale].join(), 'a flat account has a dated snapshot (zero is a figure); a missing one is unknown, never zero; a stale one keeps its positions out of the figures');
  await S.close();
  // an older builder: no records at all -> the page behaves like v161-f (no flat/missing claim, nothing invented)
  S = await open('f8_without', emptyReg, without); r = await probe(S);
  check('F8-no-records-no-claims', [false, { '300003': 'unknown', '300005': 'unknown', '300004': 'unknown', '100001': 'rows' }, {}], [r.present, { '300003': r.by['300003'].state, '300005': r.by['300005'].state, '300004': r.by['300004'].state, '100001': r.by['100001'].state }, Object.fromEntries(Object.entries(r.csv).filter(([k]) => k !== 'OPEN_ROW_ALREADY_CLOSED'))], 'without the build record the page cannot tell flat from missing, and says "no evidence"');
  check('F8-ghost-rows-still-excluded-without-records', [2, 5], [r.ghost, r.openRows]);
  await S.close();
});

// ======================================================================= Fix 7: one sync record per (label, account): two logins that share a label are never folded into one
await scenario('F7-sync-accounts', async () => {
  const g1 = gen('f7_g1', null, plainTrades(2));
  const S = await open('f7', emptyReg, g1);
  const summary = ['AutoSync version: MT4-T-AUTOID-3.6-HOME-QUANT', 'Sync profile: HOME', 'Run: 2026-12-16 11:00:05', 'Run UTC: 2026-12-16T10:00:05Z', 'Project: x', '',
    'Terminal_8 account=48745453 SOURCE_NOT_DISCOVERED', 'Terminal_8 account=48764299 hash=abc copied=7 mismatches=0', 'Terminal_9 account=48740502 hash=def copied=5 mismatches=0'].join('\r\n');
  const own = (label, acct, expected, status, at) => ['AutoSync version: MT4-T-AUTOID-3.6-HOME-QUANT', 'Logical terminal: ' + label, expected ? 'Expected account: ' + acct : 'Account: ' + acct, 'Run started: 2026-12-16 11:00:' + at, 'Run started UTC: 2026-12-16T10:00:' + at + 'Z', 'STATUS: ' + status].join('\r\n');
  const texts = [[summary, '_sync_status_HOME.txt'], [own('Terminal_8', '48764299', false, 'OK', '01'), 'Terminal_8/_sync_status.txt'], [own('Terminal_8', '48745453', true, 'SOURCE NOT DISCOVERED', '00'), 'Terminal_8_old/_sync_status.txt']];
  const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  const run = (ord, fix) => S.page.evaluate(({ ts, fix }) => {
    const keep = DB.sync, fixKeep = SYNC_FIX; SYNC_FIX = fix; DB.sync = { terminals: new Map(), identity: new Map(), unmapped: [], raw: new Map() };
    try { for (const [t, n] of ts) ingestSync(t, n);
      const recs = [...DB.sync.terminals].map(([k, v]) => k + '=' + v.account + ':' + v.status).sort();
      const rows = buildHealthRows().filter((r) => /^Terminal_[89]/.test(r.terminal)).map((r) => r.terminal + '=' + r.account + ':' + r.sync + ':' + (r.syncBad ? 'BAD' : 'ok')).sort();
      const adv = buildHealthRows().filter((r) => r.syncBad).map((r) => r.account);
      return { recs, rows, bad: adv }; }
    finally { DB.sync = keep; SYNC_FIX = fixKeep; } }, { ts: ord.map((i) => texts[i]), fix });
  const want = { recs: ['Terminal_8 (48745453)=48745453:SOURCE NOT DISCOVERED', 'Terminal_8=48764299:OK', 'Terminal_9=48740502:OK'], bad: ['48745453'] };
  const got = []; for (const o of orders) { const r = await run(o, true); got.push(r); }
  check('F7-two-accounts-one-label-never-merged', { recs: want.recs, bad: want.bad }, { recs: got[0].recs, bad: got[0].bad }, 'the failing old account and the working new account are two records');
  check('F7-order-independent', true, got.every((r) => JSON.stringify(r) === JSON.stringify(got[0])), 'all six orders of the three reports give one result');
  check('F7-health-rows-per-account', ['Terminal_8 (48745453)=48745453:SOURCE NOT DISCOVERED:BAD', 'Terminal_8=48764299:OK:ok', 'Terminal_9=48740502:OK:ok'], got[0].rows, 'the failure sits on the account that failed, the live account is healthy');
  const legacy = await run([0, 1, 2], false);
  check('F7-legacy-reading-unchanged-merges-by-label', 2, legacy.recs.length, 'the legacy (v161-f) reading keeps one record per label: Terminal_8 and Terminal_9');
  // the label guard of the patched sync scripts: a label that selects no file is a failure with advice, in the per-terminal report and in the PC summary
  const guardSummary = summary.replace('Terminal_8 account=48764299 hash=abc copied=7 mismatches=0', 'Terminal_8 account=48764299 hash=abc copied=0 mismatches=0 labelmismatch=1');
  const guardOwn = own('Terminal_8', '48764299', false, 'LABEL MISMATCH - NO FILES COPIED', '01');
  const guard = await S.page.evaluate(({ ts }) => { const keep = DB.sync, fixKeep = SYNC_FIX; SYNC_FIX = true; DB.sync = { terminals: new Map(), identity: new Map(), unmapped: [], raw: new Map() };
    try { for (const [t, n] of ts) ingestSync(t, n); const r = buildHealthRows().find((x) => x.terminal === 'Terminal_8'); COV = null; const csv = exceptionsCsv(); COV = null; return { sync: r.sync, bad: r.syncBad, label: r.label, advice: healthAdvice(r), csv: csv.split(/\r?\n/).filter((l) => l.startsWith('NOT_SYNCING') && l.includes('LABEL MISMATCH')).length }; }
    finally { DB.sync = keep; SYNC_FIX = fixKeep; } }, { ts: [[guardSummary.replace('Terminal_8 account=48745453 SOURCE_NOT_DISCOVERED\r\n', ''), '_sync_status_HOME.txt']] });
  check('F7-label-mismatch-in-the-pc-summary-is-a-failure', ['LABEL MISMATCH - NO FILES COPIED', true, 'Not syncing', true, true], [guard.sync, guard.bad, guard.label, /do not add the account number/.test(guard.advice), guard.csv >= 1], 'a label that selects no file must not read as a healthy sync');
  const guard2 = await S.page.evaluate(({ ts }) => { const keep = DB.sync, fixKeep = SYNC_FIX; SYNC_FIX = true; DB.sync = { terminals: new Map(), identity: new Map(), unmapped: [], raw: new Map() };
    try { for (const [t, n] of ts) ingestSync(t, n); const r = buildHealthRows().find((x) => x.terminal === 'Terminal_8'); return { sync: r.sync, bad: r.syncBad }; }
    finally { DB.sync = keep; SYNC_FIX = fixKeep; } }, { ts: [[guardOwn, 'Terminal_8/_sync_status.txt']] });
  check('F7-label-mismatch-in-the-terminal-report-is-a-failure', ['LABEL MISMATCH - NO FILES COPIED', true], [guard2.sync, guard2.bad]);
  await S.close();
});

// ======================================================================= recovery rehearsal: the closed trades of an account the sync never mapped come in as a statement file, next to a generation
await scenario('F9-recovery', async () => {
  const REC = '48745285', g1 = gen('f9_g1', sidecar([a], { generatedUtc: stamp(100) }), plainTrades(3));
  const rec = (i, net, magic = '716001') => ({ account: REC, ticket: String(2050245600 + i), magic, comment: 'GH6[sl]', openTime: T0 + i * 3600000, closeTime: T0 + i * 3600000 + 240000, net });
  const base = [rec(1, 0.5), rec(2, -0.25, '716006'), rec(3, 1.5), rec(4, 0.25, '716006')];
  const stmt = 'HOME_Terminal_16_' + REC + '_QuantV205_DetailedStatementLive.csv';
  const M = await openManual({ page: pageFor('f9', emptyReg) });
  const per = () => M.page.evaluate((acc) => { const by = {}; for (const t of DB.trades) { const o = by[t.account] || (by[t.account] = { n: 0, net: 0 }); o.n++; o.net = Math.round((o.net + t.net) * 100) / 100; } return { by, total: DB.trades.length, conflicts: (typeof CONFLICTS !== 'undefined' ? CONFLICTS.length : -1), term: (DB.accounts.get(acc) || {}).terminal || '', routes: DB.trades.filter((t) => t.account === acc).map((t) => { const s = srcOf(t); return s ? 'assigned' : ''; }).join('') }; }, REC);
  await chooseFiles(M, g1.dir, filesOf(g1.dir)); const before = await per();
  writeFileSync(path.join(g1.dir, 'files', stmt), statementFile(base));
  await chooseFiles(M, g1.dir, [...filesOf(g1.dir).filter((n) => n !== stmt), stmt]); const after = await per();
  const others = (o) => JSON.stringify(Object.entries(o.by).filter(([k]) => k !== REC));
  check('F9-recovery-accounts-stay-apart', [before.total + 4, others(before), { n: 4, net: 2 }, 'Terminal_16'], [after.total, others(after), after.by[REC], after.term], 'the four recovered tickets are their own account; every other account has the same trades and the same net as before');
  check('F9-recovery-assigns-nothing-to-a-master', '', after.routes, 'recovered tickets of unmapped accounts are shown as closed trades only: no master, no route is assigned');
  writeFileSync(path.join(g1.dir, 'files', stmt), statementFile([...base, rec(3, 7.5)]));    // the same ticket twice with different nets: nothing is averaged or merged
  await chooseFiles(M, g1.dir, [...filesOf(g1.dir).filter((n) => n !== stmt), stmt]); const dup = await per();
  check('F9-recovery-conflicting-duplicate-is-one-ticket-and-a-reported-conflict', [4, 1], [dup.by[REC].n, dup.conflicts], JSON.stringify(dup.by[REC]));
  writeFileSync(path.join(g1.dir, 'files', stmt), statementFile([...base, rec(3, 1.5)]));    // the same ticket twice with the same values: counted once
  await chooseFiles(M, g1.dir, [...filesOf(g1.dir).filter((n) => n !== stmt), stmt]); const same = await per();
  check('F9-recovery-identical-duplicate-is-counted-once', [4, 0], [same.by[REC].n, same.conflicts], JSON.stringify(same.by[REC]));
  await M.close();
});
console.log('done'); writeFileSync(outFile, JSON.stringify({ tests: reports.length, failed: reports.filter((r) => r.verdict === 'FAIL').length, reports }, null, 1));
process.exit(reports.some((r) => r.verdict === 'FAIL') ? 1 : 0);
