// Replay scenarios on ONE open page: the stand-in connector is pointed at the next generation and the page's own "Refresh from Drive" is pressed (roster-only refreshes).
// After every step the roster state the page built (AR.view) is recorded and checked against what that step must show.
// usage: PLAYWRIGHT_PATH=... node scenarios.mjs <page.html> <scenarios dir (make_scenarios.mjs output)> <out.json>
import { writeFileSync, readFileSync } from 'fs';
import { openStaged } from '/home/user/rttg/mt4-dashboard/tools/verify/stage_drive.mjs';
const [pagePath, scenDir, outFile] = process.argv.slice(2);
const names = JSON.parse(readFileSync(scenDir + '/scenarios.json', 'utf8')).map((s) => s.name);
const S = await openStaged({ page: pagePath, gen: scenDir + '/' + names[0], out: outFile + '.work', paging: { recorded: true }, log: () => {}, viewport: { width: 2000, height: 1000 } });
const p = S.page;
const T36 = '48765100', T37 = '48765110', T40 = '48765147';
const grab = () => p.evaluate(() => {
  const V = AR.view || {}; const st = (a) => (V.streams || []).find((s) => s.account === a) || {};
  const adds = new Map((V.adds || []).map((z) => [z.e.a + '|' + z.e.m, z.info]));
  const one = (a, m) => { const i = adds.get(a + '|' + m); return i ? { state: i.state, versions: i.versions, first: i.first, since: i.since, rebaselines: i.rebaselines, uncertain: i.uncertain } : null; };
  const files = DB.files.map((f) => f.modified || f.mtime || 0);
  return {
    on: !!V.on, err: AR.err, warn: AR.warn, counts: V.counts,
    absent: (V.absent || []).filter((z) => !z.info.registryOnly).map((z) => ({ account: z.e.a, magic: z.e.m, state: z.info.state, via: z.info.confirmedVia })),
    t36: { f3948: one('48765100', '4103948'), f3941: one('48765100', '4103941'), f3940: one('48765100', '4103940') },
    streams: { T36: st('48765100'), T37: st('48765110'), T40: st('48765147') },
    t37states: [...adds].filter(([k]) => k.startsWith('48765110|')).reduce((m, [, i]) => { m[i.state] = (m[i.state] || 0) + 1; return m; }, {}),
    review: (V.review || []).filter((z) => z.account === '48765110' || z.account === '48765100').map((z) => z.account + '|' + (z.magic || '') + '|' + z.reasons.join('+')),
    hist: (V.history || []).filter((h) => h.account === '48765100' && ['4103948', '4103941'].includes(h.magic)).map((h) => h.magic + ':' + h.n + '/' + h.of + ':' + h.how),
    t36adds: [...adds.keys()].filter((k) => k.startsWith('48765100|')).length,
    trades: DB.trades.length, digest: DB.gen.digest, openDigest: DB.gen.openDigest, genId: DB.gen.id, manifestUtc: (SOURCE.manifest || {}).generatedUtc, rosterBlock: !!(SOURCE.manifest && SOURCE.manifest.roster),
    dataTimes: { max: Math.max(...files.filter(Number.isFinite)), n: files.length },
    perf: (typeof PERF !== 'undefined' && PERF) ? Object.fromEntries(Object.entries(PERF.t || {}).filter(([k]) => /roster|arIngest|load|read/i.test(k))) : null,
    versions: V.counts ? V.counts.versions : null,
    run: (typeof PERF !== 'undefined' && PERF.runs.length) ? (({ kind, total, ph, n, marks, result, stall }) => ({ kind, total, ph, n, marks, result, stall }))(PERF.runs[PERF.runs.length - 1]) : null,
    headerAge: (document.querySelector('#meta, #status, header') || {}).innerText ? (document.querySelector('#meta, #status, header').innerText.match(/newest data file changed [^·]*/) || [''])[0] : '',
  };
});
const steps = []; let bad = 0;
const check = (ok, msg) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };
steps.push({ name: names[0], ms: 0, ...(await grab()) });
for (let i = 1; i < names.length; i++) {
  S.switchGen(scenDir + '/' + names[i]);
  const before = await p.evaluate(() => (SOURCE && SOURCE.manifest && SOURCE.manifest.generatedUtc) || '');
  const t0 = Date.now(); await p.click('#driveBtn');
  let ok = true; try { await p.waitForFunction((b) => typeof DRIVE_BUSY !== 'undefined' && !DRIVE_BUSY && DB.gen && DB.gen.complete === true && SOURCE && SOURCE.manifest && SOURCE.manifest.generatedUtc && SOURCE.manifest.generatedUtc !== b, before, { timeout: 900000, polling: 250 }); } catch (e) { ok = false; }
  await p.waitForTimeout(300);
  const g = await grab(); steps.push({ name: names[i], ms: Date.now() - t0, refreshed: ok, ...g });
  console.log('step', names[i], 'refresh ms', Date.now() - t0, 'ok', ok);
}
const by = Object.fromEntries(steps.map((s) => [s.name.split('_')[0], s]));
// ---- what each step must show
check(by.S0.on && by.S0.counts.streams === 30 && by.S0.counts.ok === 23 && by.S0.streams.T36.partial === true, 'S0 the dated backlog alone: 23 of 30 installations read, Terminal_36 partial');
check(by.S1.streams.T36.partial === false && by.S1.streams.T36.snapshots === 3 && by.S1.versions === by.S0.versions && by.S1.t36.f3940.rebaselines >= 1, 'S1 the first complete scan records the opaque revision and fingerprint on the SAME versions (no version added, labelled)');
check(by.S2.absent.some((a) => a.account === T36 && a.magic === '4103948' && a.state === 'detach_pending') && by.S2.counts.pending === 1 && by.S2.counts.detached === 0, 'S2 one scan without fader 4103948 = detachment PENDING, nothing ended');
check(by.S3.absent.some((a) => a.account === T36 && a.magic === '4103948' && a.state === 'detached' && /later snapshot/.test(a.via)) && by.S3.counts.detached === 1 && by.S3.counts.pending === 0, 'S3 a second scan without it = DETACHED (confirmed by a later snapshot)');
check(!by.S4.absent.some((a) => a.magic === '4103948') && by.S4.t36.f3948 && by.S4.t36.f3948.versions === 2 && by.S4.t36.f3948.state === 'present' && by.S4.t36.f3948.first.startsWith('2026-12-15'), 'S4 it returns as a new version; its first observation (2026-12-15) is kept');
check(by.S4.t36.f3941 && by.S4.t36.f3941.versions === 2, 'S4 the changed source list of fader 4103941 is a second version; the earlier one is kept');
check(by.S4.hist.includes('4103948:1/2:absent in a later saved profile (confirmed)') && by.S4.hist.includes('4103948:2/2:in force') && by.S4.hist.includes('4103941:1/2:replaced by a changed version') && by.S4.hist.includes('4103941:2/2:in force'), 'S4 the version history lists both versions of each strategy: how the first ended and the one in force (' + by.S4.hist.join(' | ') + ')');
check(by.S5.streams.T37.blind === true && by.S5.counts.detached === by.S4.counts.detached && by.S5.counts.pending === 0 && (by.S5.t37states.uncertain || 0) >= 1 && by.S5.review.some((r) => r.startsWith(T37) && /chart_unparsed/.test(r)), 'S5 an unreadable chart ends nothing: strategies it does not list are UNCERTAIN, the chart is on the review list');
check(by.S6.versions === by.S5.versions && by.S6.t36.f3940.rebaselines >= by.S4.t36.f3940.rebaselines, 'S6 a lost key re-bases the opaque revision: labelled, no version added');
check(by.S7.streams.T40.status === 'held' && by.S7.streams.T36.status === 'ok' && !by.S7.err, 'S7 a payload that is not in the folder yet holds ONLY Terminal_40 at its last good snapshot; the rest of the fleet updates');
check(by.S8.t36.f3948.versions === by.S7.t36.f3948.versions && by.S8.t36.f3941.versions === by.S7.t36.f3941.versions && by.S8.counts.detached === by.S7.counts.detached && by.S8.counts.pending === by.S7.counts.pending, 'S8 an old snapshot that arrives late is merged in time order: the final state does not change');
check(by.S9.review.some((r) => /server_collision/.test(r)) && by.S9.t36adds === 0 && by.S8.t36adds > 0, 'S9 an account number saved on two broker servers is never merged: its entries are on the review list (' + by.S8.t36adds + ' entries before, ' + by.S9.t36adds + ' after)');
check(steps.every((s) => s.trades === by.S0.trades && s.digest === by.S0.digest && s.openDigest === by.S0.openDigest && s.dataTimes.max === by.S0.dataTimes.max), 'every step: closed trades, digest, open digest and the newest data-file time are the same (no double counting; roster refreshes do not touch the age of trades or open positions)');
check(steps.slice(1).every((s) => s.refreshed), 'every roster-only refresh completed');
check(S.errs.length === 0, 'no page error (' + S.errs.slice(0, 2).join('; ') + ')');
writeFileSync(outFile, JSON.stringify({ steps, errors: S.errs, connector: S.calls.errors.slice(0, 5) }, null, 1));
console.log('refresh ms per step:', steps.map((s) => s.name.split('_')[0] + '=' + s.ms).join(' '));
await S.close(); process.exit(bad ? 1 : 0);
