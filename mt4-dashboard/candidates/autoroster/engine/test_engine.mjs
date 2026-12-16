// Tests of the automatic saved-roster engine. Run: node test_engine.mjs   (exit code 1 on any failure)
// Part A: primitives. Part B: every behaviour of the reference consumer that is kept (30 reference checks, adapted).
// Part C: the defects found in the reference consumer (each fails against the reference, passes here).
// Part D: scans, detachment and receipts. Part E: replay scenarios from the integration notes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
const E = createRequire(import.meta.url)('./roster_engine.js');
const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/Sample.snapshot.json', import.meta.url), 'utf8').replace(/^﻿/, ''));
let passed = 0, failed = 0;
const results = [];
const ok = (v, label) => { try { assert.ok(v, label); passed++; results.push('PASS ' + label); } catch (e) { failed++; results.push('FAIL ' + label); } };
const rejects = (fn, re, label) => { try { fn(); failed++; results.push('FAIL ' + label + ' (accepted)'); } catch (e) { if (re.test(e.message)) { passed++; results.push('PASS ' + label); } else { failed++; results.push('FAIL ' + label + ' (' + e.message + ')'); } } };
const clone = (x) => structuredClone(x);
const time = (i, h = '10') => '2026-12-16T' + h + ':' + String(i).padStart(2, '0') + ':00.0000000Z';
const own = (s) => E.streamOf(s);
// ---- snapshot builder: recompute every hash, as the exporter does
function seal(s) { for (const r of s.rows) r.settings_hash = E.settingsHash(r.settings); s.inventory_hash = E.inventoryHash(s); return s; }
function step(s, i, fn = () => {}, h = '10') { const x = clone(s); x.observed_utc = time(i, h); fn(x, x.rows.find((r) => r.magic === '200')); return seal(x); }
const row = (o) => Object.assign({ chart_id: crypto.createHash('sha256').update('c' + (o.magic || o.expert)).digest('hex'), expert: 'Example_Fader', host_symbol: 'XAUUSD', host_minutes: '5', role: 'fader', magic: '200', source_account: '100001', source_server: 'Example-Demo', source_magics: ['101'], settings: { InpLotMultiplier: '1.0' }, settings_hash: '', flags: [] }, o);
function snap(o) {
  const s = Object.assign({ schema: E.SNAPSHOT, machine_id: 'LAB', terminal: 'Terminal_7', account: '100001', server: 'Example-Demo', profile_id: 'a'.repeat(64), observed_utc: time(0), complete: true, inventory_hash: '', rows: [] }, o);
  return seal(s);
}
const run = (rows, expected = [own(fixture)], opts = {}) => E.mergeHistory(rows, expected, opts);
const strict = (rows, expected) => run(rows, expected, { strict: true });
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

/* ===================== A. primitives ===================== */
{
  let bad = 0;
  for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 121, 128, 1000, 100000]) { const b = crypto.randomBytes(n); if (E.sha256(b) !== sha(b)) bad++; }
  for (let i = 0; i < 200; i++) { const t = 'ab'.repeat(i) + 'é€'; if (E.sha256(t) !== sha(t)) bad++; }
  ok(bad === 0, 'A1 SHA-256 equals the platform implementation (13 sizes around the block boundaries, 200 unicode strings)');
  let v = true; try { E.verifySnapshot(fixture); } catch (e) { v = false; }
  ok(v, 'A2 the snapshot written by the PowerShell exporter verifies (settings hash, inventory hash, field rules)');
}

/* ===================== B. the 30 reference checks (strict mode = the reference behaviour) ===================== */
{
  const baseline = strict([fixture]);
  ok(baseline.versions.length === 4, 'B1 actual PowerShell fixture digest accepted: the two controller methods with explicit enabled magics are read from the saved inputs (audit of v162-a, class Phase4/T7); the remote fader stays held');
  ok(baseline.exceptions.some((v) => v.magic === '400') && baseline.exceptions.filter((v) => v.reasons.includes('controller_methods')).length === 0 && baseline.versions.filter((v) => v.row.flags.includes('controller_methods')).length === 2, 'B2 the remote row stays visible for review; the method rows are saved versions that keep the flag as their provenance');
  const a = step(fixture, 1), key = JSON.stringify([a.server, a.account, 'fader', '200']);
  const x = E.savedAt(strict([a]), key, time(1));
  ok(x.declared_sources.length === 2 && x.state === 'saved only', 'B3 attachment before any ticket plus two sources');
  ok(baseline.versions.some((v) => v.row.role === 'receiver' && v.row.source_account === '100002'), 'B4 direct receiver kept separate');
  const b = step(a, 2, (s, r) => { r.chart_id = '4'.repeat(64); s.rows.reverse(); });
  const c = step(b, 3, (_, r) => { r.settings.InpLotMultiplier = '2.500000'; });
  const d = step(c, 4, (_, r) => { r.source_magics = ['101']; });
  const e = step(d, 5, (s, r) => { s.rows = s.rows.filter((z) => z !== r); });
  const f = step(d, 6);
  const g = step(f, 7, (_, r) => { r.settings.extra_revision = '5'.repeat(64); });
  const h = strict([a, a, b, c, d, e, f, g]);
  ok(h.versions.filter((z) => z.key === key).length === 5, 'B5 reload and reordering do not multiply versions');
  ok(!E.savedAt(h, key, time(0)), 'B6 no backdating');
  ok(E.savedAt(h, key, time(2)).row.settings.InpLotMultiplier !== E.savedAt(h, key, time(3)).row.settings.InpLotMultiplier, 'B7 changed settings under same magic keep prior version');
  ok(E.savedAt(h, key, time(3)).declared_sources.length === 2 && E.savedAt(h, key, time(4)).declared_sources.length === 1, 'B8 source change is effective only from the new observation');
  ok(E.savedAt(h, key, time(5)) === null && E.savedAt(h, key, time(6)).observed_from === time(6), 'B9 absent in complete snapshot and reattached');
  ok(E.savedAt(h, key, time(7)).observed_from === time(7), 'B10 opaque revision captures input outside visible subset');
  const shuffled = strict([g, f, e, d, c, b, a]);
  ok(JSON.stringify(shuffled.versions.map((v) => [v.key, v.observed_from, v.superseded_at, v.reason])) === JSON.stringify(h.versions.map((v) => [v.key, v.observed_from, v.superseded_at, v.reason])), 'B11 out of order and duplicate delivery replay deterministically');
  const dup = step(a, 2, (s, r) => s.rows.push({ ...r, chart_id: '9'.repeat(64) }));
  const held = strict([a, dup]);
  ok(E.savedAt(held, key, time(2)) !== null && held.exceptions.filter((z) => z.reasons.includes('duplicate_magic')).length === 2, 'B12 duplicate magic quarantined (the earlier version stays open and UNCERTAIN instead of ending)');
  const other = step(a, 2, (s) => { s.account = '100009'; s.rows.find((r) => r.magic === '200').source_account = '100009'; });
  const second = E.mergeHistory([a, other], [own(a), own(other)], { strict: true });
  ok(second.versions.filter((z) => z.row.magic === '200').length === 2, 'B13 identical magic across accounts');
  const shadow = step(a, 2, (s) => { s.terminal = 'Relay'; });
  const conflict = step(a, 1, (_, r) => { r.source_magics = ['102']; });
  const bad = clone(a); bad.rows.find((r) => r.magic === '200').settings.InpMaxHoldMinutes = '99';
  const bad2 = clone(a); bad2.rows.find((r) => r.magic === '200').source_magics = ['501'];
  rejects(() => strict([bad]), /settings hash/, 'B14 changed settings with old hash rejected');
  rejects(() => strict([bad2]), /inventory hash/, 'B15 changed source with old hash rejected');
  rejects(() => strict([a, { ...b, complete: false }]), /incomplete/, 'B16 partial snapshot rejected');
  rejects(() => strict([a, conflict]), /timestamp/, 'B17 same time conflicting payload rejected');
  rejects(() => strict([other]), /unmapped/, 'B18 unmapped origin rejected');
  rejects(() => strict([], [own(a)]), /missing|enrolled/, 'B19 missing expected origin rejected');
  rejects(() => E.mergeHistory([a, shadow], [own(a), own(shadow)], { strict: true }), /multiple installations/, 'B20 duplicate installation for the same account rejected');
  rejects(() => E.savedAt(h, key, '2026.12.16 10:00:00'), /UTC/, 'B21 wall-clock trade time cannot masquerade as UTC');
  // the staged index
  const idx = (list, extra = {}) => { const bytesByHash = new Map(), files = []; for (const s of list) { const bytes = Buffer.from(JSON.stringify(s)); const d = sha(bytes); bytesByHash.set(d, new Uint8Array(bytes)); files.push(d); } return { roster: { schema: E.INDEX, files }, bytesByHash, expectedStreams: [own(a)], readUtc: time(10), ...extra }; };
  const first = E.stage(idx([a]));
  ok(first.accepted, 'B22 pinned index accepted');
  const secondRun = E.stage(idx([c, a], { previous: first.state }));
  ok(secondRun.accepted && secondRun.state.history.versions.length === 5, 'B23 later settings applied once');
  const prior = secondRun.state;
  const lost = idx([a, c], { previous: prior }); lost.bytesByHash.delete(lost.roster.files[0]);
  const flip = idx([a, c], { previous: prior }); flip.bytesByHash.get(flip.roster.files[0])[3] ^= 1;
  for (const [name, q] of [['B24 partial transfer', lost], ['B25 changed bytes', flip], ['B26 missing history', idx([c], { previous: prior })]]) {
    const r = E.stage(q); ok(!r.accepted && r.state === prior && r.warnings.length, name + ' (no stream named by the index) keeps the prior roster with a warning');
  }
  const noBytes = E.stage({ roster: { schema: 'nope', files: [] }, bytesByHash: new Map(), expectedStreams: [own(a)], readUtc: time(10), previous: prior });
  ok(!noBytes.accepted && noBytes.state === prior, 'B27 unknown index keeps the prior roster');
  const badClock = E.stage(idx([a], { readUtc: '2026.12.16 10:10' }));
  ok(!badClock.accepted, 'B28 a bad generation clock is refused');
  const empty = E.stage(idx([]));
  ok(empty.accepted && empty.state.history.versions.length === 0 && [...empty.state.history.streams.values()][0].status === 'awaiting', 'B29 no snapshot yet: accepted as "awaiting first scan", nothing invented');
  ok(E.stage(idx([a], { expectedStreams: [] })).accepted === false, 'B30 no enrolled streams is refused');
}

/* ===================== C. defects of the reference consumer ===================== */
{
  const A = snap({ observed_utc: time(1), rows: [row({ expert: 'Example_Fader', magic: '200', source_magics: ['101', '102'] }), row({ role: 'master', expert: 'Example_Master', magic: '101', source_account: '', source_server: '', source_magics: [] })] });
  const S = (o) => snap(Object.assign({ observed_utc: time(2), rows: A.rows.map(clone) }, o));
  // C1 brackets in an expert name were rejected by the consumer although the exporter accepts them
  const br = S({ rows: [row({ expert: 'Fader (copy 2)', magic: '200' })] });
  ok((() => { try { E.verifySnapshot(br); return true; } catch (e) { return false; } })(), 'C1 an expert name with brackets, which the exporter accepts, is accepted');
  // C2 one bad stream must not freeze the others
  const B1 = snap({ machine_id: 'LAB', terminal: 'Terminal_8', account: '100009', observed_utc: time(1), rows: [row({ magic: '300', source_account: '100009', source_magics: ['301'] })] });
  const B2 = clone(B1); B2.observed_utc = time(2); B2.rows[0].flags = ['bad flag!']; seal(B2); B2.rows[0].flags = ['bad flag!'];
  const A2 = S({ observed_utc: time(3), rows: A.rows.map((r, i) => (i ? r : row({ expert: 'Example_Fader', magic: '200', source_magics: ['101', '102'], settings: { InpLotMultiplier: '3.0' } }))) });
  const two = E.mergeHistory([A, A2, B1, B2], [own(A), own(B1)]);
  ok(two.versions.some((v) => v.row.settings.InpLotMultiplier === '3.0') && two.streams.get(own(B1)).status === 'ok' && two.held.some((p) => /flags/.test(p.text)), 'C2 a bad snapshot in one stream is reported; the other stream still updates');
  // C2b one enrolled stream with no snapshot yet
  const three = E.mergeHistory([A], [own(A), own(B1)]);
  ok(three.versions.length === 2 && three.streams.get(own(B1)).status === 'awaiting', 'C2b an enrolled stream with no snapshot yet is "awaiting", not a failure of the fleet');
  // C2c a held stream keeps its last good snapshot
  const flaky = clone(A2); flaky.rows[0].settings.InpLotMultiplier = '9.9'; // hash no longer matches
  const fl = E.mergeHistory([A, flaky, step(A2, 4)], [own(A)]);
  ok(fl.streams.get(own(A)).status === 'ok' && fl.versions.every((v) => v.row.settings.InpLotMultiplier !== '9.9'), 'C2c an invalid snapshot is dropped and later valid snapshots of the stream still apply');
  // C2d a missing file listed by the index holds the stream at the previous snapshot (no skipped transition)
  const prefix = E.mergeHistory([A, step(A2, 5)], [own(A)], { missing: new Map([[own(A), time(3)]]) });
  ok(prefix.streams.get(own(A)).status === 'held' && prefix.streams.get(own(A)).last === time(1) && prefix.versions.length === 2 && prefix.versions.every((v) => v.observed_from === time(1)), 'C2d an unavailable snapshot holds its stream at the last good one (a later snapshot is not used across the gap)');
  // C3 clock
  const ahead = S({ observed_utc: '2026-12-16T10:11:30.0000000Z' });
  const rd = E.mergeHistory([A, ahead], [own(A)], { readUtc: '2026-12-16T10:10:00.0000000Z' });
  ok(rd.streams.get(own(A)).status === 'ok' && rd.streams.get(own(A)).notes.length === 1, 'C3 a producer clock 90 s ahead is accepted and noted');
  const far = S({ observed_utc: '2026-12-16T11:30:00.0000000Z', rows: A.rows.map((r) => ({ ...clone(r), settings: { InpLotMultiplier: '4.0' } })) });
  const rf = E.mergeHistory([A, far, B1], [own(A), own(B1)], { readUtc: '2026-12-16T10:10:00.0000000Z' });
  ok(rf.streams.get(own(A)).status === 'held' && rf.streams.get(own(B1)).status === 'ok' && rf.versions.every((v) => v.row.settings.InpLotMultiplier !== '4.0'), 'C3b 80 minutes ahead holds only that stream');
  // C4 two installations for one account hold only themselves
  const shadow = S({ terminal: 'Relay', observed_utc: time(2) });
  const dupr = E.mergeHistory([A, shadow, B1], [own(A), own(shadow), own(B1)]);
  ok(dupr.streams.get(own(A)).status === 'held' && dupr.streams.get(own(shadow)).status === 'held' && dupr.streams.get(own(B1)).status === 'ok', 'C4 two installations reporting one account are both held; other streams are not affected');
  // C5 key rotation
  const k1 = S({ observed_utc: time(2), key_id: 'aaaaaaaaaaaaaaaa', rows: A.rows.map((r) => ({ ...clone(r), settings: { InpLotMultiplier: '1.0', extra_revision: '1'.repeat(64) } })) });
  const k2 = S({ observed_utc: time(3), key_id: 'bbbbbbbbbbbbbbbb', rows: A.rows.map((r) => ({ ...clone(r), settings: { InpLotMultiplier: '1.0', extra_revision: '2'.repeat(64) } })) });
  const k3 = S({ observed_utc: time(4), key_id: 'bbbbbbbbbbbbbbbb', rows: A.rows.map((r) => ({ ...clone(r), settings: { InpLotMultiplier: '1.0', extra_revision: '3'.repeat(64) } })) });
  const kr = E.mergeHistory([k1, k2, k3], [own(A)]);
  const fv = kr.versions.filter((v) => v.role === 'fader');
  ok(fv.length === 2 && fv[0].rebaselines.length === 1 && fv[1].observed_from === time(4), 'C5 a changed exporter key is a labelled rebaseline; the same key with a new revision is a real change');
  // C6/C7 absence needs two scans; a transient duplicate leaves the version open
  const gone = S({ observed_utc: time(2), rows: [A.rows[1]].map(clone) });
  const g1 = E.presence(E.mergeHistory([A, gone], [own(A)]), new Map(), time(5));
  ok(g1.versions.find((v) => v.role === 'fader').presence === 'detach_pending', 'C6 one scan without the chart is "detachment pending", not a detachment');
  const g2 = E.presence(E.mergeHistory([A, gone, S({ observed_utc: time(3), rows: [A.rows[1]].map(clone), settings: {} })], [own(A)]), new Map(), time(5));
  void g2;
  const dupRow = S({ observed_utc: time(2), rows: [...A.rows.map(clone), { ...clone(A.rows[0]), chart_id: '9'.repeat(64) }] });
  const back = S({ observed_utc: time(3) });
  const tr = E.presence(E.mergeHistory([A, dupRow, back], [own(A)]), new Map(), time(5));
  const fvv = tr.versions.filter((v) => v.role === 'fader');
  ok(fvv.length === 1 && fvv[0].superseded_at === null && fvv[0].uncertain.length === 1 && fvv[0].presence === 'present', 'C7 a transient duplicate leaves the version open (uncertain for one snapshot) and no spurious new version appears');
  // C8 the review list is the newest snapshot only
  const many = E.mergeHistory([S({ observed_utc: time(2), rows: [row({ role: 'fader', magic: '400', source_account: '', source_server: '', source_magics: [], flags: ['remote_unresolved'] })] }), S({ observed_utc: time(3), rows: [row({ role: 'fader', magic: '400', source_account: '', source_server: '', source_magics: [], flags: ['remote_unresolved'] })] }), S({ observed_utc: time(4), rows: [row({ role: 'fader', magic: '400', source_account: '', source_server: '', source_magics: [], flags: ['remote_unresolved'] })] })], [own(A)]);
  ok(many.exceptions.length === 1, 'C8 the review list holds the newest saved state once, not once per stored snapshot');
}

/* ===================== D. scans: receipts, confirmation, age ===================== */
{
  const A = snap({ observed_utc: time(1), rows: [row({ magic: '200', source_magics: ['101'] }), row({ magic: '201', source_magics: ['101'] })] });
  const without = snap({ observed_utc: time(10), rows: [A.rows[0]].map(clone) });
  const stream = own(A);
  const h = E.mergeHistory([A, without], [stream]);
  const rc = (o) => new Map([[stream, Object.assign({ schema: E.RECEIPT, machine_id: 'LAB', terminal: 'Terminal_7', server: 'Example-Demo', account: '100001', scan_utc: time(20), status: 'unchanged', inventory_hash: without.inventory_hash, reason: '' }, o)]]);
  E.presence(h, new Map(), time(30));
  const v201 = () => h.versions.find((v) => v.magic === '201');
  ok(v201().presence === 'detach_pending', 'D1 absent in the newest snapshot and no later scan: pending');
  E.presence(h, rc({ scan_utc: time(10) }), time(30));
  ok(v201().presence === 'detach_pending', 'D2 a scan at the same instant is not a second scan');
  E.presence(h, rc({ scan_utc: time(20) }), time(30));
  ok(v201().presence === 'detached' && v201().confirmedVia === 'a later successful scan', 'D3 a later successful scan of the same inventory confirms the detachment');
  E.presence(h, rc({ scan_utc: time(20), inventory_hash: A.inventory_hash }), time(30));
  ok(v201().presence === 'detach_pending', 'D4 a later scan that saw a DIFFERENT inventory does not confirm it');
  E.presence(h, rc({ scan_utc: time(25), status: 'failed', reason: 'collector status stale', inventory_hash: '' }), time(30));
  const st = h.streams.get(stream);
  ok(v201().presence === 'detach_pending' && st.failedAfter === time(25) && st.lastScanStatus === 'failed', 'D5 a failed scan confirms nothing and the failure is dated');
  E.presence(h, rc({ scan_utc: time(20) }), time(50));
  ok(Math.round(h.streams.get(stream).ageMinutes) === 30, 'D6 the age of the evidence is the newest successful scan (30 min), not the age of the settings version (40 min)');
  E.presence(h, rc({ scan_utc: time(25), status: 'failed', reason: 'collector status stale', inventory_hash: '' }), time(50));
  ok(Math.round(h.streams.get(stream).ageMinutes) === 40 && h.streams.get(stream).lastScanStatus === 'failed', 'D6b a failed scan never refreshes the evidence age (40 min since the newest successful observation)');
  const A3 = snap({ observed_utc: time(11), rows: [A.rows[0]].map(clone), profile_id: 'b'.repeat(64) });
  const h3 = E.presence(E.mergeHistory([A, without, A3], [stream]), new Map(), time(30));
  ok(h3.versions.find((v) => v.magic === '201').presence === 'detached', 'D7 an absence seen in a second snapshot is confirmed without a receipt');
  const back = snap({ observed_utc: time(12), rows: A.rows.map(clone) });
  const h4 = E.presence(E.mergeHistory([A, without, back], [stream]), new Map(), time(30));
  ok(h4.versions.filter((v) => v.magic === '201').length === 2 && h4.versions.find((v) => v.magic === '201' && v.superseded_at).presence === 'detach_pending' && h4.identities.get(JSON.stringify(['Example-Demo', '100001', 'fader', '201'])).observed_from === time(12), 'D8 removal and return: an unconfirmed absence stays a gap in the history, the return is a new version, earlier versions are kept');
  ok(!E.stage({ roster: { schema: E.INDEX, files: [], receipts: [{ nonsense: true }], enrolled: [{ machine_id: 'LAB', terminal: 'Terminal_7', server: 'Example-Demo', account: '100001' }] }, bytesByHash: new Map(), readUtc: time(30) }).held.every((x) => x.code !== 'receipt'), 'D9 an invalid receipt is reported, not trusted');
}

/* ===================== E. replay scenarios from the integration notes ===================== */
{
  const mk = (i, rows, o = {}) => snap(Object.assign({ observed_utc: time(i), rows }, o));
  const F = (m, o = {}) => row(Object.assign({ magic: m, source_magics: ['101'] }, o));
  const stream = own(mk(1, []));
  const keyOf = (r, role = 'fader') => JSON.stringify(['Example-Demo', '100001', role, r]);
  const merge = (list) => E.presence(E.mergeHistory(list, [stream]), new Map(), time(59));
  // E1 new attachment before any trade
  const e1 = merge([mk(1, [F('200')]), mk(2, [F('200'), F('202')])]);
  ok(e1.identities.has(keyOf('202')) && e1.identities.get(keyOf('202')).observed_from === time(2) && e1.identities.get(keyOf('202')).state === 'saved only', 'E1 a newly attached fader appears from its first saved observation, with no trade needed');
  // E2 same magic, set changed
  const e2 = merge([mk(1, [F('200')]), mk(2, [F('200', { source_magics: ['101', '103'] })])]);
  ok(e2.versions.filter((v) => v.magic === '200').length === 2 && E.savedAt(e2, keyOf('200'), time(1)).declared_sources.length === 1 && E.savedAt(e2, keyOf('200'), time(2)).declared_sources.length === 2, 'E2 same magic, changed source list: two dated versions, the earlier one is kept');
  // E3 identical restart
  const e3 = merge([mk(1, [F('200')]), mk(2, [F('200')]), mk(3, [F('200')])]);
  ok(e3.versions.length === 1, 'E3 identical restarts and repeated snapshots never create a version');
  // E4 layout change only (chart numbering, order, timeframe of the window is host data)
  const e4 = merge([mk(1, [F('200'), F('201')]), mk(2, [F('201', { chart_id: 'e'.repeat(64) }), F('200', { chart_id: 'f'.repeat(64) })])]);
  ok(e4.versions.length === 2, 'E4 renumbered or reordered charts do not create versions');
  // E5 account switch on one installation: a different account is a different stream, the old versions remain under the old account
  const sw = snap({ observed_utc: time(5), account: '100005', rows: [row({ magic: '200', source_account: '100005', source_magics: ['101'] })] });
  const e5 = E.mergeHistory([mk(1, [F('200')]), sw], [stream, own(sw)]);
  ok(e5.versions.filter((v) => v.magic === '200').length === 2 && new Set(e5.versions.map((v) => v.account)).size === 2, 'E5 a login switch keeps the earlier account separate (never inferred from an old folder)');
  // E6 profile switch with identical charts
  const e6 = merge([mk(1, [F('200')]), mk(2, [F('200')], { profile_id: 'c'.repeat(64) })]);
  ok(e6.versions.length === 1, 'E6 a profile switch with identical charts is not a settings change');
  // E7 binary replacement under the same name
  const e7 = merge([mk(1, [F('200', { binary_sha256: '1'.repeat(64) })]), mk(2, [F('200', { binary_sha256: '2'.repeat(64) })])]);
  ok(e7.versions.length === 2, 'E7 a replaced binary under an unchanged name is a new version');
  // E8 ambiguous remote link
  const e8 = merge([mk(1, [F('300', { source_account: '', source_server: '', source_magics: [], flags: ['remote_unresolved', 'source_unknown'] })])]);
  ok(e8.versions.length === 0 && e8.exceptions[0].reasons.includes('remote_unresolved'), 'E8 an unresolved remote fader is a review item, never a route');
  // E9 duplicate IDs inside the terminal
  const e9 = merge([mk(1, [F('200'), F('200', { chart_id: 'd'.repeat(64), expert: 'Other_EA' })])]);
  ok(e9.versions.length === 0 && e9.exceptions.length === 2, 'E9 duplicate magic is held for review, nothing is picked');
  // E10 removal and return with identical settings after a confirmed absence
  const e10 = merge([mk(1, [F('200')]), mk(2, []), mk(3, []), mk(4, [F('200')])]);
  ok(e10.versions.length === 2 && e10.versions[0].presence === 'detached' && e10.versions[1].presence === 'present', 'E10 removal confirmed by a second snapshot, then return: two versions, history kept');
  ok(e10.versions[1].firstSeen === e10.versions[0].firstSeen && e10.versions[1].firstSeen === e10.versions[0].observed_from && e10.versions[1].observed_from > e10.versions[0].observed_from, 'E10b a strategy that returns keeps its very first observation (it is not new again); the new version starts at the return');
  // E11 late snapshot is merged in time order and replay stays deterministic
  const order1 = merge([mk(1, [F('200')]), mk(3, [F('200', { source_magics: ['101', '103'] })]), mk(2, [F('200', { source_magics: ['101', '102'] })])]);
  const order2 = merge([mk(2, [F('200', { source_magics: ['101', '102'] })]), mk(1, [F('200')]), mk(3, [F('200', { source_magics: ['101', '103'] })])]);
  ok(order1.versions.length === 3 && JSON.stringify(order1.versions.map((v) => [v.observed_from, v.superseded_at])) === JSON.stringify(order2.versions.map((v) => [v.observed_from, v.superseded_at])), 'E11 a late snapshot is merged in time order; any delivery order gives the same history');
  // E12 a reviewed edit that is only a flag does not rewrite the version
  const e12 = merge([mk(1, [F('200')]), mk(2, [F('200', { flags: ['setting_unparsed'] })]), mk(3, [F('200')])]);
  ok(e12.versions.length === 1 && e12.versions[0].uncertain.length === 1, 'E12 a snapshot with an unparsed setting leaves the version open and uncertain');
  // E13 self source, receiver, controller rows
  const e13 = merge([mk(1, [F('200', { source_magics: ['200'] }), row({ role: 'receiver', magic: '300', source_account: '100002', source_server: 'Second-Demo', source_magics: ['200'] })])]);
  ok(e13.exceptions.some((x) => x.reasons.includes('self_source')) && e13.versions.some((v) => v.role === 'receiver' && v.row.source_account === '100002'), 'E13 a fader that lists its own magic is held; a direct receiver with a declared source is kept as a separate role');
  // E14 index with stream metadata: a missing payload holds only its own stream
  const b1 = snap({ machine_id: 'LAB', terminal: 'Terminal_8', account: '100009', observed_utc: time(1), rows: [row({ magic: '300', source_account: '100009', source_magics: ['301'] })] });
  const sA = mk(1, [F('200')]), sA2 = mk(2, [F('200', { source_magics: ['101', '102'] })]);
  const files = [], bytes = new Map();
  for (const s of [sA, sA2, b1]) { const b = Buffer.from(JSON.stringify(s)); const d = sha(b); files.push({ sha256: d, machine_id: s.machine_id, terminal: s.terminal, server: s.server, account: s.account, observed_utc: s.observed_utc }); if (s !== sA2) bytes.set(d, new Uint8Array(b)); }
  const e14 = E.stage({ roster: { schema: E.INDEX, files, enrolled: [sA, b1].map((s) => ({ machine_id: s.machine_id, terminal: s.terminal, server: s.server, account: s.account })) }, bytesByHash: bytes, readUtc: time(30) });
  ok(e14.accepted && e14.state.history.streams.get(own(sA)).status === 'held' && e14.state.history.streams.get(own(b1)).status === 'ok' && e14.state.history.versions.length === 2, 'E14 a snapshot that has not arrived yet holds its own stream at the last good one; the other terminal keeps updating');
  // E15 append-only: a file used before that is no longer listed holds its stream
  const e15 = E.stage({ roster: { schema: E.INDEX, files: files.slice(0, 1).concat(files.slice(2)), enrolled: [sA, b1].map((s) => ({ machine_id: s.machine_id, terminal: s.terminal, server: s.server, account: s.account })) }, bytesByHash: new Map([...bytes, [files[1].sha256, new Uint8Array(Buffer.from(JSON.stringify(sA2)))]]), readUtc: time(30), previous: E.stage({ roster: { schema: E.INDEX, files, enrolled: [sA, b1].map((s) => ({ machine_id: s.machine_id, terminal: s.terminal, server: s.server, account: s.account })) }, bytesByHash: new Map([...bytes, [files[1].sha256, new Uint8Array(Buffer.from(JSON.stringify(sA2)))]]), readUtc: time(30) }).state });
  ok(e15.accepted && e15.warnings.some((w) => /no longer listed/.test(w)) && e15.state.history.streams.get(own(sA)).status === 'held' && e15.state.history.streams.get(own(b1)).status === 'ok', 'E15 a file used before that is no longer listed is reported and holds ONLY its own installation; the other keeps updating');
  // E17 a snapshot with an unreadable chart is BLIND: it can show new strategies but it ends nothing
  const ph = (i, rest) => mk(i, [...rest, row({ chart_id: 'b'.repeat(64), expert: 'UNPARSED_CHART', host_symbol: 'UNKNOWN', host_minutes: '1', role: 'unknown', magic: '', source_account: '', source_server: '', source_magics: [], settings: {}, flags: ['chart_unparsed', 'unparsed_unsupported_name'] })]);
  const e17 = merge([mk(1, [F('200'), F('201')]), ph(2, [F('202')]), ph(3, [F('202')])]);
  ok(e17.identities.has(keyOf('202')) && e17.identities.get(keyOf('200')).superseded_at === null && e17.identities.get(keyOf('201')).presence === 'uncertain' && e17.exceptions.some((x) => x.reasons.includes('chart_unparsed')), 'E17 a snapshot with an unreadable chart shows the new strategy but ends no earlier one (no false detachment)');
  const e17b = merge([mk(1, [F('200'), F('201')]), ph(2, [F('200')]), mk(3, [F('200'), F('201')])]);
  ok(e17b.versions.length === 2 && e17b.versions.every((v) => v.superseded_at === null), 'E17b when the chart becomes readable again nothing was lost and no version was added');
  const e17c = merge([mk(1, [F('200'), F('201')]), ph(2, [F('200')]), mk(3, [F('200')])]);
  ok(e17c.versions.find((v) => v.magic === '201').presence === 'detach_pending', 'E17c an absence is judged only by snapshots that read every chart');
  // E18 a dated backlog (only the new and changed strategies) is evidence of those and proves nothing about the others
  const part = (i, rest) => mk(i, [...rest, row({ chart_id: 'c'.repeat(64), expert: 'PARTIAL_EVIDENCE', host_symbol: 'UNKNOWN', host_minutes: '1', role: 'unknown', magic: '', source_account: '', source_server: '', source_magics: [], settings: {}, flags: ['partial_evidence'] })]);
  const e18 = merge([mk(1, [F('200'), F('201')]), part(2, [F('202')])]);
  ok(e18.identities.has(keyOf('202')) && e18.identities.get(keyOf('201')).superseded_at === null && e18.exceptions.length === 0 && e18.streams.get(stream).partial === true, 'E18 a partial observation adds what it lists, ends nothing and is not a review line');
  // E18b a partial observation leaves the others as their own last observation (present, not uncertain)
  ok(e18.identities.get(keyOf('201')).presence === 'present' && e18.identities.get(keyOf('200')).presence === 'present', 'E18b strategies a partial observation does not list stay present as last observed (not uncertain, not detached)');
  const e18c = merge([mk(1, [F('200'), F('201')]), part(2, [F('202')]), mk(3, [F('200'), F('202')])]);
  ok(e18c.versions.find((v) => v.magic === '201').presence === 'detach_pending', 'E18c the first complete observation after a partial one judges the absence (one scan = pending)');
  // E19 the dated backlog followed by the first real exporter observation: same visible settings = same version; opaque revision and program fingerprint are recorded, not reported as a change
  const withKey = (o) => o.settings && o.settings.extra_revision ? o : o;
  const backlog = mk(1, [F('200'), part(1, []).rows[0]]); backlog.rows.splice(1, 0);
  const real = (i, mutate) => { const x = mk(i, [F('200', { binary_sha256: '9'.repeat(64), settings: Object.assign({}, F('200').settings, { extra_revision: '7'.repeat(64) }) })], { key_id: 'a1b2c3d4e5f60718' }); if (mutate) mutate(x); return seal(x); };
  const e19 = merge([backlog, real(2), real(3)]);
  ok(e19.versions.filter((v) => v.magic === '200').length === 1 && e19.versions.find((v) => v.magic === '200').row.binary_sha256 === '9'.repeat(64) && e19.versions.find((v) => v.magic === '200').rebaselines.length === 2, 'E19 the first real observation after the dated backlog adds the opaque revision and the program fingerprint to the same version (labelled, not a change)');
  const e19b = merge([backlog, real(2), real(3, (x) => { x.rows[0].binary_sha256 = '8'.repeat(64); })]);
  ok(e19b.versions.filter((v) => v.magic === '200').length === 2, 'E19b a later program replacement is still a new version after the fingerprint was first recorded');
  const e19c = merge([backlog, real(2, (x) => { x.rows[0].expert = 'Example_Fader_v2'; })]);
  ok(e19c.versions.filter((v) => v.magic === '200').length === 2 && e19c.versions.find((v) => v.superseded_at === null).previous === backlog.observed_utc, 'E19c a different EA name after the dated backlog is a new version that keeps the backlog one');
  // E19d/E19e the first COMPLETE observation after a dated PARTIAL one supersedes it prospectively: more recorded values are completeness, a different identity fact is a change
  const sub = (i, extraSettings, o) => { const x = mk(i, [F('200', Object.assign({ settings: Object.assign({}, F('200').settings, extraSettings || {}) }, o || {})), part(i, []).rows[0]]); return x; };
  const fullSnap = (i, extraSettings, o) => mk(i, [F('200', Object.assign({ settings: Object.assign({}, F('200').settings, extraSettings || {}) }, o || {}))], { key_id: 'a1b2c3d4e5f60718' });
  const e19d = merge([sub(1, {}), fullSnap(2, { InpFixedLot: '0.050000', InpSyncCloseWithMaster: 'true' })]);
  ok(e19d.versions.filter((v) => v.magic === '200').length === 1 && e19d.versions[0].rebaselines.some((z) => /first complete observation/.test(z.why)) && e19d.versions[0].partial === false, 'E19d more recorded values after a dated partial observation are completeness: same version, labelled');
  const e19e = merge([sub(1, {}), fullSnap(2, {}, { source_magics: ['101', '102'] })]);
  ok(e19e.versions.filter((v) => v.magic === '200').length === 2 && e19e.versions.find((v) => v.superseded_at === null).previous === time(1), 'E19e a different source list after a dated partial observation is a real change: new version, the dated one kept');
  const e19f = merge([fullSnap(1, {}), fullSnap(2, { InpFixedLot: '0.050000' })]);
  ok(e19f.versions.filter((v) => v.magic === '200').length === 2, 'E19f two complete observations that differ in settings are still a settings change (the completeness rule applies to partial observations only)');
  // E20 the exporter label is plain text from a fixed alphabet (it is shown on the page)
  { const bad = clone(mk(1, [F('200')])); bad.exporter = '<img src=x onerror=alert(1)>'; seal(bad); rejects(() => E.verifySnapshot(bad), /exporter/, 'E20 an exporter label with markup is refused'); const good = clone(mk(1, [F('200')])); good.exporter = 'backlog-dec15'; seal(good); let okv = true; try { E.verifySnapshot(good); } catch (e) { okv = false; } ok(okv, 'E20b a plain exporter label is accepted'); }
  // E16 the unchanged-verification cache: an immutable file is verified once
  const cache = new Map();
  const bytesAll = new Map(); const fl = []; for (const s of [sA, sA2]) { const b = Buffer.from(JSON.stringify(s)); const d = sha(b); fl.push({ sha256: d, machine_id: s.machine_id, terminal: s.terminal, server: s.server, account: s.account, observed_utc: s.observed_utc }); bytesAll.set(d, new Uint8Array(b)); }
  const rq = { roster: { schema: E.INDEX, files: fl, enrolled: [{ machine_id: 'LAB', terminal: 'Terminal_7', server: 'Example-Demo', account: '100001' }] }, bytesByHash: bytesAll, readUtc: time(30), cache };
  E.stage(rq); const filled = cache.size; bytesAll.clear(); const again = E.stage(rq);
  ok(filled === 2 && again.accepted, 'E16 immutable files are verified once: the second stage needs no bytes');
}

for (const r of results) console.log(r);
console.log((failed ? 'FAILED ' : 'TOTAL ') + passed + ' passed' + (failed ? ', ' + failed + ' failed' : ''));
process.exit(failed ? 1 : 0);
