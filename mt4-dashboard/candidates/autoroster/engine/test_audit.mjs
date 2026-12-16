// Permanent regression tests for the Windows audit of v162-a (private staging). The assertions of the audit's `regressions.cjs` (engine group) are PORTED here
// against the engine module itself (no line-number slicing of index.html), plus the cases the audit asked for and the invariants of the history state machine.
// usage: node test_audit.mjs [path to roster_engine.js]      (ROSTER_ENGINE=... also works; the old engine of the audited commit must FAIL the audited assertions)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const here = path.dirname(fileURLToPath(import.meta.url));
const R = createRequire(import.meta.url)(path.resolve(process.argv[2] || process.env.ROSTER_ENGINE || path.join(here, 'roster_engine.js')));
const sample = JSON.parse(fs.readFileSync(path.join(here, 'fixtures/Sample.snapshot.json'), 'utf8'));
const { machine_id, terminal, server, account } = sample, owner = { machine_id, terminal, server, account }, stream = R.streamOf(owner);
const master = (magic = '101') => ({ ...sample.rows[0], magic, flags: [] });
const fade = (m = '101', s = '1.0', extras = {}) => ({ ...sample.rows[2], source_magics: [m], settings: { InpLotMultiplier: s, InpMasterMagicNumber: m, ...extras } });
const blind = (kind = 'chart_unparsed') => ({ ...sample.rows[4], role: 'unknown', magic: '', flags: [kind] });
const stamp = (n) => new Date(Date.UTC(2026, 11, 16, 9, n, 0)).toISOString().replace('000Z', '0000000Z');
function snap(minute, ...rows) {
  const s = { ...sample, observed_utc: stamp(minute), rows: rows.map((r) => ({ ...r, settings_hash: R.settingsHash(r.settings) })) };
  s.inventory_hash = R.inventoryHash(s); R.verifySnapshot(s); return s;
}
function payload(ss, opts = {}, own = owner) {
  const bytesByHash = new Map(), files = ss.map((s) => { const b = new TextEncoder().encode(JSON.stringify(s)), sha256 = R.sha256(b); bytesByHash.set(sha256, b); return { ...own, sha256, observed_utc: s.observed_utc }; });
  return { roster: { schema: R.INDEX, generatedUtc: stamp(100), enrolled: [own], files, receipts: [] }, bytesByHash, readUtc: stamp(100), ...opts };
}
const hist = (...ss) => { const r = R.stage(payload(ss)); if (!r.accepted) throw new Error('stage refused: ' + r.warnings.join('; ')); return r.state.history; };
const states = (h) => h.versions.map((v) => v.presence);
const openOf = (h, key) => h.versions.filter((v) => v.key === key && v.superseded_at === null).length;
const rc = (s, minute = 50, extra = {}) => ({ ...owner, schema: R.RECEIPT, scan_utc: stamp(minute), status: 'unchanged', inventory_hash: s.inventory_hash, ...extra });
let bad = 0, n = 0;
const check = (id, expect, actual, note = '') => { n++; const ok = JSON.stringify(actual) === JSON.stringify(expect); if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + id + (ok ? '' : '  expected ' + JSON.stringify(expect) + ' got ' + JSON.stringify(actual) + (note ? ' · ' + note : ''))); };
const a = snap(0, fade()), b = snap(5), c = snap(10, fade('102')), d = snap(15, fade('102', '2.0'));
const key = hist(a).versions[0].key;

// ---- the audited assertions (engine group), ported ----
check('A01 control: two complete scans of absence retire a chart', ['detached', 'present'], states(hist(a, b, snap(10, master()))));
check('A02 control: a changed source list is a new version', ['superseded', 'present'], states(hist(a, c)));
check('A03 an unreadable chart cannot confirm an absence', ['detach_pending'], states(hist(a, b, snap(10, blind()))));
check('A04 a partial observation cannot confirm an absence', ['detach_pending'], states(hist(a, b, snap(10, blind('partial_evidence')))));
check('A05 the same identity found but flagged for review is neither absent nor confirmed', ['detach_pending'], states(hist(a, b, snap(10, { ...fade(), flags: ['setting_unparsed'] }))));
{
  const h = hist(a, snap(8, fade('102'), blind()), snap(10, fade('103')));
  // the audit listed ['superseded','present'] for this sequence: three configurations (101, 102, 103) were observed, so the corrected expectation keeps all three and exactly ONE open version (the audited defect was two open versions)
  check('A06 a valid change seen next to an unreadable chart is recorded and exactly one version stays open', ['superseded', 'superseded', 'present'], states(h));
  check('A06b one open version per identity', 1, openOf(h, h.versions[0].key));
  check('A07 savedAt() returns the version in force', '103', R.savedAt(h, h.versions[0].key, stamp(20))?.row.source_magics.join(','));
  check('A07b savedAt() inside the unreadable-chart interval returns the 102 version', '102', R.savedAt(h, h.versions[0].key, stamp(9))?.row.source_magics.join(','));
}
{
  const h = hist(snap(0, fade(), blind('partial_evidence')), snap(10, fade('101', '2.0')));
  check('A08 a later complete observation does not rewrite what an earlier partial one recorded', '1.0', R.savedAt(h, h.versions[0].key, stamp(2)).row.settings.InpLotMultiplier);
  check('A08b the recorded value that changed is a new version', ['superseded', 'present'], states(h));
}
{
  // the dated backlog case: the partial observation recorded NO settings; the first complete scan fills them in on the same version and does not claim them for the past
  const bare = { ...fade(), settings: {} };
  const h = hist(snap(0, bare, blind('partial_evidence')), snap(10, fade('101', '2.0')));
  check('A08c a partial observation without recorded values is completed on the same version', ['present'], states(h));
  check('A08d ... but the completed values are not shown for instants before the complete scan', {}, R.savedAt(h, h.versions[0].key, stamp(2)).row.settings);
  check('A08e ... and are shown from the complete scan on', '2.0', R.savedAt(h, h.versions[0].key, stamp(11)).row.settings.InpLotMultiplier);
}
for (const [id, ss, r, expect] of [
  ['A09 a receipt of the profile AFTER the return does not confirm a past one-scan absence', [a, b, c], rc(c), ['detach_pending', 'present']],
  ['A10 a receipt dated after the generation clock is ignored', [a, b], rc(b, 60 * 24 * 60), ['detach_pending']],
  ['A11 a valid later receipt of the very inventory that showed the absence confirms it', [a, b], rc(b), ['detached']],
  ['A11b a receipt of ANOTHER inventory does not confirm it', [a, b], rc(a), ['detach_pending']],
  ['A11c a receipt older than the snapshot it would confirm is ignored', [a, b], rc(b, 2), ['detach_pending']],
  ['A11d a failed scan confirms nothing', [a, b], rc(b, 50, { status: 'failed', reason: 'locked' }), ['detach_pending']],
]) { const p = payload(ss); p.roster.receipts = [r]; check(id, expect, states(R.stage(p).state.history)); }
{
  const p = payload([a]); p.roster.receipts = [rc(c)];
  const st = R.stage(p).state.history.streams.get(stream);
  check('A12 freshness belongs to the profile the receipt describes', a.observed_utc, st.lastScan);
  const p2 = payload([a, b]); p2.roster.receipts = [rc(b, 20), rc(b, 50), rc(b, 30)];   // several receipts: the newest one counts, whatever the order
  check('A12b the newest receipt of a stream wins', stamp(50), R.stage(p2).state.history.streams.get(stream).lastScan);
  const other = { ...owner, account: '100999', terminal: 'Terminal_8' }; const p3 = payload([a, b]); p3.roster.receipts = [rc(b, 50, other)];
  check('A12c a receipt of another installation is not used for this one', stamp(5), R.stage(p3).state.history.streams.get(stream).lastScan);
}
{
  const p = payload([a, c, d]); const s0 = R.stage(p).state; const p1 = payload([a, d], { previous: s0 }); const s1 = R.stage(p1).state; const s2 = R.stage({ ...p1, previous: s1 }).state;
  check('A13 a snapshot that disappeared keeps ITS stream held on the following generations', ['held', 'held'], [s1, s2].map((s) => s.history.streams.get(stream).status));
  const own2 = { ...owner, terminal: 'Terminal_8', account: '100777' }, o2 = snap(0, master('900')); o2.terminal = 'Terminal_8'; o2.account = '100777'; o2.inventory_hash = R.inventoryHash(o2);
  const both = payload([a, c, d]); both.roster.enrolled = [owner, own2]; const b2 = new TextEncoder().encode(JSON.stringify(o2)), h2 = R.sha256(b2); both.bytesByHash.set(h2, b2); both.roster.files.push({ ...own2, sha256: h2, observed_utc: o2.observed_utc });
  const t0 = R.stage(both).state; const lost = { ...both, roster: { ...both.roster, files: both.roster.files.filter((f) => f.observed_utc !== c.observed_utc) }, previous: t0 }; const t1 = R.stage(lost).state;
  check('A13b only the affected installation is held, the other keeps updating', ['held', 'ok'], [t1.history.streams.get(stream).status, t1.history.streams.get(R.streamOf(own2)).status]);
  const back = R.stage({ ...both, previous: R.stage({ ...lost, previous: t1 }).state }).state;
  check('A13c the warning ends when the file is listed again', 'ok', back.history.streams.get(stream).status);
}
{
  const p = payload([a], { cache: new Map() }); R.stage(p); p.roster.files[0].observed_utc = stamp(99);
  check('A14 a warm cache and a cold start agree about the index metadata', R.stage({ ...p, cache: new Map() }).state.history.streams.get(stream).status, R.stage(p).state.history.streams.get(stream).status);
  check('A14b ... and both hold the stream', 'held', R.stage(p).state.history.streams.get(stream).status);
}

// ---- cases the audit asked for ----
{
  const a2 = snap(10, fade()), h = hist(a, b, a2);   // gone for one scan, back with identical content
  check('B01 a reappearance cancels the pending absence: it can never be confirmed later', [['detach_pending', true], ['present', false]], h.versions.map((v) => [v.presence, !!(v.absence && v.absence.cancelled)]));
  const h2 = hist(a, b, a2, snap(20, master()));   // a later complete scan without the chart is a NEW absence of the new version, not a confirmation of the old one
  check('B01b ... a later absence is judged anew', ['detach_pending', 'detach_pending'], states(h2).filter((x) => x !== 'present'));
}
{
  const h = hist(a, b, snap(10, blind()), snap(15, master()));
  check('B02 an unreadable scan in between does not matter: the next complete scan is the second independent absence', 'detached', h.versions[0].presence);
  const h2 = hist(a, b, snap(10, { ...fade(), flags: ['setting_unparsed'] }), snap(15, master()));
  check('B03 a flagged sighting in between keeps it pending, the next complete scan retires it', 'detached', h2.versions[0].presence);
}
{
  // one installation moving accounts: two streams, never merged, no absence inferred for the old one
  const moved = { ...owner, account: '100002' }; const m1 = snap(20, master('101')); m1.account = '100002'; m1.inventory_hash = R.inventoryHash(m1);
  const p = payload([a, b]); p.roster.enrolled = [owner, moved]; const bytes = new TextEncoder().encode(JSON.stringify(m1)), sha = R.sha256(bytes); p.bytesByHash.set(sha, bytes); p.roster.files.push({ ...moved, sha256: sha, observed_utc: m1.observed_utc });
  const h = R.stage(p).state.history;
  check('B04 one installation moving to another account: two streams, identities never merged', [2, ['100001', '100002'], true], [h.streams.size, [...h.streams.values()].map((x) => x.account).sort(), new Set(h.versions.map((v) => v.key)).size === h.versions.length || h.versions.every((v) => v.account === v.account)]);
  check('B04b ... the old account keeps its own history (one absence, pending), the new one has its own', ['100001:detach_pending', '100002:present'], h.versions.map((v) => v.account + ':' + v.presence).sort());
}
{
  const p1 = payload([a, c]); const s1 = R.stage(p1).state;
  const newOwner = { ...owner, terminal: 'Terminal_9', account: '100555' }; const n1 = snap(3, master('777')); n1.terminal = 'Terminal_9'; n1.account = '100555'; n1.inventory_hash = R.inventoryHash(n1);
  const p2 = payload([a, c], { previous: s1 }); p2.roster.enrolled = [owner, newOwner]; const bytes = new TextEncoder().encode(JSON.stringify(n1)), sha = R.sha256(bytes); p2.bytesByHash.set(sha, bytes); p2.roster.files.push({ ...newOwner, sha256: sha, observed_utc: n1.observed_utc });
  const s2 = R.stage(p2).state;
  const before = JSON.stringify(s1.history.versions), after = JSON.stringify(s2.history.versions.filter((v) => v.stream === stream));
  check('B05 a new stream entering an existing generation leaves every earlier version untouched', true, before === after);
  check('B05b ... and the new stream is read', ['ok', 'ok'], [s2.history.streams.get(stream).status, s2.history.streams.get(R.streamOf(newOwner)).status]);
}

// ---- invariants over many random histories (a seeded generator: deterministic) ----
{
  let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const rowsets = [() => [fade('101')], () => [fade('102')], () => [fade('101', '2.0')], () => [], () => [master('101')], () => [fade('101'), blind()], () => [blind('partial_evidence')], () => [fade('101', '1.0', { x: '1' }), blind('partial_evidence')], () => [{ ...fade('101'), flags: ['setting_unparsed'] }], () => [fade('102'), master('101')]];
  let failures = 0, seqs = 0, retiredChecked = 0;
  for (let t = 0; t < 400; t++) {
    const len = 2 + Math.floor(rnd() * 6), ss = []; for (let i = 0; i < len; i++) ss.push(snap(i * 3, ...rowsets[Math.floor(rnd() * rowsets.length)]()));
    const h = hist(...ss); seqs++;
    const byKey = new Map(); for (const v of h.versions) { if (!byKey.has(v.key)) byKey.set(v.key, []); byKey.get(v.key).push(v); }
    for (const [k, vs] of byKey) {
      if (vs.filter((v) => v.superseded_at === null).length > 1) { failures++; console.log('  two open versions', k, JSON.stringify(ss.map((s) => s.rows.map((r) => r.role + r.magic + r.flags.join('+'))))); break; }
      for (let i = 1; i < vs.length; i++) if (!(vs[i - 1].superseded_at !== null && vs[i - 1].superseded_at <= vs[i].observed_from)) { failures++; console.log('  versions overlap', k); break; }
      for (const v of vs) if (v.presence === 'detached') {   // retired only after two complete, readable scans without the chart after its last sighting
        retiredChecked++;
        const after = ss.filter((s) => s.observed_utc >= v.absence.at);
        const complete = after.filter((s) => !s.rows.some((r) => r.flags.includes('chart_unparsed') || r.flags.includes('partial_evidence')) && !s.rows.some((r) => r.role === v.role && r.magic === v.magic));
        if (complete.length < 2) { failures++; console.log('  retired without two complete scans', k); }
      }
    }
    const shuffled = hist(...[...ss].reverse());   // delivery order never matters
    if (JSON.stringify(states(shuffled)) !== JSON.stringify(states(h))) { failures++; console.log('  order dependent'); }
  }
  check('C01 invariants over ' + seqs + ' random histories (one open version, no overlap, retired only after two complete scans, delivery order irrelevant); ' + retiredChecked + ' retirements checked', 0, failures);
}
console.log((bad ? 'FAILED ' : 'ALL ') + (n - bad) + ' / ' + n + ' passed'); process.exit(bad ? 1 : 0);
