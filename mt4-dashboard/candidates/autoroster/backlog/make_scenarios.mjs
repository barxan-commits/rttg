// Replay scenarios for the automatic roster, built on the staged backlog: every step adds immutable snapshot files for a REAL enrolled installation of the backlog (never a terminal),
// runs the real PowerShell sidecar builder over the whole project folder, and writes a generation (the frozen trade files of the base generation + the new roster files + a new manifest).
//   node make_scenarios.mjs <engine.js> <backlog out dir> <base generation dir> <pwsh> <Roster-Sidecar.ps1> <run_sidecar.ps1> <make_gen_roster.py> <out dir>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const [ENGINE, BACK, BASE, PWSH, SIDECAR, RUNSIDE, MAKEGEN, OUT] = process.argv.slice(2);
const E = createRequire(import.meta.url)(path.resolve(ENGINE));
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const project = path.join(OUT, 'project'); fs.cpSync(path.join(BACK, 'project'), project, { recursive: true });
const enroll = path.join(BACK, 'ROSTER_ENROLLED.txt');
const bucketOf = (m, t, s, a) => sha(m + '|' + t + '|' + s + '|' + a);
const ticksOf = (utc) => (BigInt(Date.parse(utc.slice(0, 23) + 'Z')) * 10000n + 621355968000000000n + BigInt(utc.slice(23, 27))).toString();
const latest = (term) => { const d = path.join(project, term, 'Roster'); return fs.readdirSync(d).filter((f) => f.endsWith('.snapshot.json')).map((f) => ({ f, s: read(path.join(d, f)) })).sort((a, b) => (a.s.observed_utc < b.s.observed_utc ? -1 : 1)); };
const seal = (s) => { for (const r of s.rows) r.settings_hash = E.settingsHash(r.settings); s.inventory_hash = E.inventoryHash(s); E.verifySnapshot(s); return s; };
const write = (s) => { const d = path.join(project, s.terminal, 'Roster'); fs.mkdirSync(d, { recursive: true }); const name = bucketOf(s.machine_id, s.terminal, s.server, s.account) + '.' + ticksOf(s.observed_utc) + '.snapshot.json'; fs.writeFileSync(path.join(d, name), JSON.stringify(s), 'utf8'); return name; };
const rowsOf = (term) => { const all = latest(term); const byKey = new Map(); for (const { s } of all) for (const r of s.rows) if (r.flags.includes('partial_evidence')) continue; else byKey.set(r.role + '|' + r.magic + '|' + r.expert + '|' + r.chart_id, r); return [...byKey.values()].map((r) => structuredClone(r)); };
const complete = (term, utc, rows, extra) => { const base = latest(term).pop().s; const s = Object.assign({ schema: base.schema, machine_id: base.machine_id, terminal: base.terminal, account: base.account, server: base.server, profile_id: base.profile_id, observed_utc: utc, complete: true, inventory_hash: '', exporter: 'scenario' }, extra || {}); s.rows = rows; return seal(s); };
const gens = [];
function build(name, started, post, enrollFile) {
  const side = path.join(OUT, 'sidecar_' + name); fs.mkdirSync(side, { recursive: true });
  const block = execFileSync(PWSH, ['-NoProfile', '-File', RUNSIDE, '-Project', project, '-Out', side, '-Enroll', enrollFile || enroll, '-Started', started, '-Script', SIDECAR], { encoding: 'utf8' });
  fs.writeFileSync(path.join(OUT, 'block_' + name + '.json'), block);
  const gen = path.join(OUT, name);
  execFileSync('python3', ['-I', MAKEGEN, BASE, gen, side, path.join(OUT, 'block_' + name + '.json'), started.replace('Z', '.000Z'), '--generated', started], { encoding: 'utf8' });
  if (post) post(gen);
  gens.push({ name, started, dir: gen, block: JSON.parse(block) });
}
// ---- the scenario steps (cumulative: each generation holds every earlier file; files are immutable and never rewritten)
const T36 = 'Terminal_36', T37 = 'Terminal_37', T40 = 'Terminal_40';
const key = (r) => r.role + '|' + r.magic;
const t36rows = rowsOf(T36), t37rows = rowsOf(T37);
const pick = (rows, role, magic) => rows.find((r) => r.role === role && r.magic === magic);
const exp = { key_id: 'a1b2c3d4e5f60718' };
const withRev = (rows, tag) => rows.map((r) => { const x = structuredClone(r); if (r.role === 'fader' || r.role === 'master') { x.settings.extra_revision = sha('rev|' + tag + '|' + r.magic); x.binary_sha256 = sha('bin|' + r.expert); } return x; });
// B0: the backlog alone
build('S0_backlog', '2026-12-16T08:30:00Z');
// S1 09:00 a COMPLETE rescan of Terminal_36 with the exporter's first full observation (opaque revision + program fingerprint recorded for the first time; nothing changed)
write(complete(T36, '2026-12-16T09:00:00.1000000Z', withRev(t36rows, 'k1'), exp));
build('S1_first_full_scan', '2026-12-16T09:05:00Z');
// S2 10:00 fader 4103948 is missing from the saved profile: ONE scan = detachment pending
const without = (rows, magic) => rows.filter((r) => !(r.role === 'fader' && r.magic === magic));
write(complete(T36, '2026-12-16T10:00:00.2000000Z', withRev(without(t36rows, '4103948'), 'k1'), exp));
build('S2_one_scan_missing', '2026-12-16T10:05:00Z');
// S3 11:00 still missing: confirmed by a LATER snapshot (two scans) = detached
write(complete(T36, '2026-12-16T11:00:00.3000000Z', withRev(without(t36rows, '4103948'), 'k1'), exp));
build('S3_two_scans_detached', '2026-12-16T11:05:00Z');
// S4 11:30 it is back (a new version, first seen kept) and fader 4103941 now declares a second source master (a changed set: the earlier version is kept)
{ const rows = withRev(t36rows, 'k1'); const f = pick(rows, 'fader', '4103941'); f.source_magics = [...new Set([...f.source_magics, '3103942'])].sort((a, b) => a - b); write(complete(T36, '2026-12-16T11:30:00.4000000Z', rows, exp)); }
build('S4_return_and_changed_set', '2026-12-16T11:35:00Z');
// S5 11:40 Terminal_37 saves a profile with one chart the exporter cannot read: it shows what it could read and ends nothing (blind)
{ const rows = withRev(t37rows.slice(0, 3), 'k2'); rows.push({ chart_id: sha('unparsed'), expert: 'UNPARSED_CHART', host_symbol: 'UNKNOWN', host_minutes: '1', role: 'unknown', magic: '', source_account: '', source_server: '', source_magics: [], settings: {}, flags: ['chart_unparsed', 'unparsed_unsupported_name'] }); write(complete(T37, '2026-12-16T11:40:00.5000000Z', rows, { key_id: 'b1b2c3d4e5f60718', exporter: 'scenario' })); }
build('S5_unreadable_chart_blind', '2026-12-16T11:45:00Z');
// S6 11:50 a lost key: Terminal_36's exporter cache was lost, a new key re-bases the opaque revision (same visible settings): labelled, not a change
write(complete(T36, '2026-12-16T11:50:00.6000000Z', withRev(withRev(t36rows, 'k1').map((r) => r), 'k3').map((r) => { if (r.role === 'fader' && r.magic === '4103941') r.source_magics = [...new Set([...r.source_magics, '3103942'])].sort((a, b) => a - b); return r; }), { key_id: 'c1b2c3d4e5f60718' }));
build('S6_lost_key_rebaseline', '2026-12-16T11:55:00Z');
// S7 a payload that the index lists is not in the folder yet (still syncing): only that installation is held at its last good snapshot, the others keep updating
{ const d = path.join(project, T40, 'Roster'); const rows = rowsOf(T40); const s = complete(T40, '2026-12-16T11:56:00.7000000Z', withRev(rows, 'k4'), { key_id: 'd1b2c3d4e5f60718' }); const name = write(s);
  build('S7_payload_missing', '2026-12-16T11:58:00Z', (gen) => { const bytes = fs.readFileSync(path.join(d, name)); const h = sha(bytes); const li = path.join(gen, 'connector_listing.json'); const L = read(li); const rec = L.records.find((r) => r.title === 'roster_' + h + '.json'); if (!rec) throw new Error('payload record not found'); L.records = L.records.filter((r) => r !== rec); L.order = L.order.filter((i) => i !== rec.id); L.pages = L.pages.map((p) => p.filter((i) => i !== rec.id)); fs.writeFileSync(li, JSON.stringify(L, null, 1)); fs.rmSync(path.join(gen, 'files', 'roster_' + h + '.json')); fs.writeFileSync(path.join(gen, 'MISSING_PAYLOAD.txt'), h); }); }
// S8 an OLD snapshot arrives late (observed 09:30, after the 11:30 one): merged in time order, deterministic
write(complete(T36, '2026-12-16T09:30:00.8000000Z', withRev(t36rows, 'k1'), exp));
build('S8_late_snapshot', '2026-12-16T12:00:00Z');
// S9 a second installation reports the SAME account number on ANOTHER broker server (enrolled for this test): the roster keys entries by account and magic, so nothing of that account is merged or added; the clash is on the review list
{ const enr = path.join(OUT, 'enroll_s9.txt'); fs.writeFileSync(enr, fs.readFileSync(enroll, 'utf8') + 'HOME | 48765100 | Terminal_36b | OtherServer-Demo | HOME\r\n');
  const base = latest(T36).pop().s; const rows = withRev(t36rows.slice(0, 2), 'k9');
  const s = Object.assign({}, base, { terminal: 'Terminal_36b', server: 'OtherServer-Demo', observed_utc: '2026-12-16T12:05:00.1000000Z', profile_id: sha('other profile'), exporter: 'scenario', key_id: 'e1b2c3d4e5f60718' }); s.rows = rows; write(seal(s));
  build('S9_server_collision', '2026-12-16T12:10:00Z', null, enr); }
fs.writeFileSync(path.join(OUT, 'scenarios.json'), JSON.stringify(gens.map((g) => ({ name: g.name, started: g.started, dir: g.dir, files: g.block.files, rejected: g.block.rejected, streams: g.block.streams, observedStreams: g.block.observedStreams })), null, 1));
console.log(gens.map((g) => g.name + ' files=' + g.block.files + ' rejected=' + g.block.rejected).join('\n'));
