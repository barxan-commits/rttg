// Cross-implementation checks: (1) the page engine reads what the PowerShell pipeline (exporter -> hook -> sidecar) produced;
// (2) the PowerShell validator of the build and the page engine accept and refuse the same files (corpus written here, judged by both).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const E = createRequire(import.meta.url)('./roster_engine.js');
const [DASH, PWSH, SIDECAR, WORK] = process.argv.slice(2);   // dashboard folder written by Test-RosterSidecar.ps1 -KeepOutput, the pwsh binary, Roster-Sidecar.ps1, a scratch folder
let pass = 0, fail = 0; const out = [];
const ok = (v, label) => { if (v) { pass++; out.push('PASS ' + label); } else { fail++; out.push('FAIL ' + label); } };
// ---- (1) engine over the real pipeline output
const index = JSON.parse(fs.readFileSync(path.join(DASH, 'mt4dash_roster_index.json'), 'utf8'));
const bytesByHash = new Map();
for (const f of fs.readdirSync(DASH)) if (/^roster_[0-9a-f]{64}\.json$/.test(f)) bytesByHash.set(f.slice(7, 71), new Uint8Array(fs.readFileSync(path.join(DASH, f))));
const r = E.stage({ roster: index, bytesByHash, readUtc: new Date(Date.now() + 60000).toISOString().replace(/\.(\d{3})Z$/, '.$10000Z') });
ok(r.accepted && r.held.length === 0, 'P1 the page engine accepts the index and every file the PowerShell pipeline produced, with nothing held');
const h = r.state.history;
const fader = h.versions.filter((v) => v.role === 'fader' && v.magic === '200'), master = h.versions.filter((v) => v.role === 'master' && v.magic === '101');
ok(fader.length === 2 && fader[0].row.source_magics.join() === '101' && fader[1].row.source_magics.join() === '101,102' && fader[1].row.settings.InpLotMultiplier === '1.5', 'P2 the changed saved profile became two dated versions of the same fader');
ok(master.length === 1 && /\(copy\)/.test(master[0].row.expert), 'P3 an expert name with brackets travelled exporter -> hook -> sidecar -> engine');
ok(r.state.receipts.size === 1 && [...h.streams.values()].some((s) => s.status === 'ok') && [...h.streams.values()].some((s) => s.status === 'awaiting'), 'P4 one stream has a snapshot and a receipt, the enrolled VPS stream is "awaiting"');
// ---- (2) validator equivalence
const base = JSON.parse(fs.readFileSync(path.join(DASH, fs.readdirSync(DASH).filter((f) => f.startsWith('roster_'))[0]), 'utf8'));
const seal = (s) => { for (const x of s.rows) x.settings_hash = E.settingsHash(x.settings); s.inventory_hash = E.inventoryHash(s); return s; };
const clone = (x) => structuredClone(x);
const corpus = [];
const add = (name, fn, reseal = true) => { const s = clone(base); fn(s); if (reseal) seal(s); corpus.push([name, s]); };
add('valid_unchanged', () => {}, false);
add('valid_new_setting', (s) => { s.rows[0].settings.InpLotMultiplier = '2.25'; });
add('valid_brackets', (s) => { s.rows[0].expert = 'Name (2)'; });
add('valid_no_optional_fields', (s) => { delete s.key_id; delete s.semantic_hash; delete s.exporter; for (const r of s.rows) delete r.binary_sha256; });
add('bad_role', (s) => { s.rows[0].role = 'boss'; });
add('bad_magic_zero', (s) => { s.rows[0].magic = '0'; });
add('bad_magic_big', (s) => { s.rows[0].magic = '2147483648'; });
add('bad_magic_text', (s) => { s.rows[0].magic = 'abc'; });
add('bad_source_account', (s) => { s.rows[0].source_account = '0'; });
add('bad_setting_pipe', (s) => { s.rows[0].settings.InpLotMultiplier = '1|2'; });
add('bad_setting_long', (s) => { s.rows[0].settings.InpLotMultiplier = '1'.repeat(181); });
add('bad_setting_key_secret', (s) => { s.rows[0].settings.ApiPassword = '1'; });
add('bad_extra_revision', (s) => { s.rows[0].settings.extra_revision = 'zz'; });
add('bad_flag_space', (s) => { s.rows[0].flags = ['not ok']; });
add('bad_expert_char', (s) => { s.rows[0].expert = 'Bad!'; });
add('bad_expert_start', (s) => { s.rows[0].expert = '(Bad)'; });
add('bad_minutes', (s) => { s.rows[0].host_minutes = '0'; });
add('bad_symbol', (s) => { s.rows[0].host_symbol = 'EUR/USD'; });
add('bad_time_six_digits', (s) => { s.observed_utc = s.observed_utc.replace(/(\.\d{6})\dZ$/, '$1Z'); });
add('bad_time_no_z', (s) => { s.observed_utc = s.observed_utc.replace(/Z$/, ''); });
add('bad_incomplete', (s) => { s.complete = false; });
add('bad_top_field', (s) => { s.note = 'x'; });
add('bad_row_field', (s) => { s.rows[0].login = '1'; });
add('bad_binary', (s) => { s.rows[0].binary_sha256 = 'abc'; });
add('bad_chart_id', (s) => { s.rows[0].chart_id = 'abc'; });
add('bad_key_id', (s) => { s.key_id = 'xyz'; });
add('bad_semantic', (s) => { s.semantic_hash = 'xyz'; });
add('bad_inventory_hash', (s) => { s.inventory_hash = '0'.repeat(64); }, false);
add('bad_settings_hash_not_resealed', (s) => { s.rows[0].settings.InpLotMultiplier = '7'; s.inventory_hash = E.inventoryHash(s); }, false);
add('bad_account', (s) => { s.account = '0123'; });
add('bad_server', (s) => { s.server = 'bad/server'; });
add('bad_profile', (s) => { s.profile_id = 'abc'; });
const dir = fs.mkdtempSync(path.join(WORK || process.env.TMPDIR || '/tmp', 'corpus-'));
const expected = {};
for (const [name, s] of corpus) {
  fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(s));
  let accepted = true; try { E.verifySnapshot(s); } catch (e) { accepted = false; }
  expected[name] = accepted;
}
const psScript = path.join(dir, 'judge.ps1');
fs.writeFileSync(psScript, `param([string]$Dir,[string]$Lib)
. $Lib
$started = '2099-01-01T00:00:00Z'
foreach ($f in Get-ChildItem -LiteralPath $Dir -Filter '*.json' -File | Sort-Object Name) {
  $name = [IO.Path]::GetFileNameWithoutExtension($f.Name)
  try { $raw = [IO.File]::ReadAllText($f.FullName); $s = ConvertFrom-Json -InputObject $raw; $code = Test-RosterSnapshotObject $s $started $raw } catch { $code = 'unreadable' }
  Write-Output ($name + '=' + $(if ($code) { 'REJECT:' + $code } else { 'ACCEPT' }))
}
`);
const judged = execFileSync(PWSH, ['-NoProfile', '-File', psScript, dir, SIDECAR], { encoding: 'utf8' }).trim().split(/\r?\n/);
const ps = {}; for (const l of judged) { const i = l.indexOf('='); ps[l.slice(0, i)] = l.slice(i + 1); }
let mism = [];
for (const [name] of corpus) { const psAcc = ps[name] === 'ACCEPT'; if (psAcc !== expected[name] && name !== 'valid_unchanged') mism.push(name + ' js=' + expected[name] + ' ps=' + ps[name]); }
ok(mism.length === 0, 'P5 the PowerShell validator of the build and the page engine accept and refuse the same ' + corpus.length + ' files' + (mism.length ? ' — DIFFERENT: ' + mism.join('; ') : ''));
ok(ps['valid_unchanged'] === 'ACCEPT' && expected['valid_unchanged'] && ps['valid_brackets'] === 'ACCEPT' && ps['valid_no_optional_fields'] === 'ACCEPT', 'P6 the files that must pass do pass in both (unchanged real file, brackets in a name, no optional fields)');
fs.rmSync(dir, { recursive: true, force: true });
for (const l of out) console.log(l);
console.log((fail ? 'FAILED ' : 'TOTAL ') + pass + ' passed' + (fail ? ', ' + fail + ' failed' : ''));
process.exit(fail ? 1 : 0);
