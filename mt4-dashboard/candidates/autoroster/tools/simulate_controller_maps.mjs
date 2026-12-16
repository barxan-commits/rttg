// SIMULATION ONLY. What the reviewed controller maps would do to a sidecar, without touching a terminal, an exporter or an operational file.
// A map line (ROSTER_CONTROLLER_MAPS.txt) binds <account> | <expert> | <sha256 of the .ex4> | <magic>,<magic>,... . The exporter (v1.3) applies it on the PC only when the account, the expert name AND the build fingerprint of
// the .ex4 on that PC match. This tool reproduces that expansion on a COPY of a sidecar (the controller row with no magic becomes one master row per mapped magic) so that the page and the checks can show the effect.
// Nothing is approved or applied by running it; the output folder is a new, private test sidecar.
// usage: node simulate_controller_maps.mjs <sidecar dir (mt4dash_roster_index.json + roster_<sha256>.json)> <maps file> <out dir>
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const R = createRequire(import.meta.url)(path.resolve(HERE, '..', 'engine', 'roster_engine.js'));
const [DIR, MAPS, OUT] = process.argv.slice(2);
if (!DIR || !MAPS || !OUT) { console.error('usage: node simulate_controller_maps.mjs <sidecar dir> <maps file> <out dir>'); process.exit(2); }
const sha = (b) => createHash('sha256').update(b).digest('hex');
// the same line rules as Read-ControllerMaps in Export-SavedRoster.ps1: a line with any unreadable field is ignored as a whole
function readMaps(file) {
  const out = [];
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const t = line.trim(); if (!t || t.startsWith('#')) continue;
    const p = t.split(/\s*\|\s*/);
    if (p.length < 4 || !/^[1-9][0-9]{0,11}$/.test(p[0]) || !/^[A-Za-z0-9_][A-Za-z0-9_. ()-]{0,119}$/.test(p[1]) || !/^[0-9a-f]{64}$/.test(p[2])) continue;
    const parts = p[3].split(/\s*,\s*/), good = parts.filter((x) => /^[1-9][0-9]{0,9}$/.test(x) && +x <= 2147483647);
    if (!good.length || good.length !== parts.length) continue;
    const magics = [...new Set(good)].sort((a, b) => +a - +b);
    out.push({ account: p[0], expert: p[1], sha: p[2], magics, id: sha(Buffer.from(p[0] + '|' + p[1] + '|' + p[2] + '|' + magics.join(','))).slice(0, 12) });
  }
  return out;
}
// the exporter's semantic hash of a snapshot (see Get-SemanticHash): ordinal-sorted per-row lines
const semanticHash = (s) => {
  const lines = s.rows.map((r) => [r.expert, r.host_symbol, r.host_minutes, r.role, r.magic, r.source_account, r.source_server, r.source_magics.join(','), r.settings_hash, r.flags.join(','), r.binary_sha256 === undefined ? '' : r.binary_sha256].join('|'));
  lines.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return sha(Buffer.from(['sem1', s.machine_id, s.terminal, s.account, s.server, ...lines].join('\n')));
};
const maps = readMaps(MAPS);
const index = JSON.parse(fs.readFileSync(path.join(DIR, 'mt4dash_roster_index.json'), 'utf8'));
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const report = { maps: maps.length, expanded: [], untouched: 0 };
const newFiles = [];
for (const f of index.files) {
  const s = JSON.parse(fs.readFileSync(path.join(DIR, 'roster_' + f.sha256 + '.json'), 'utf8')); let touched = false; const rows = [];
  for (const r of s.rows) {
    const m = maps.find((x) => x.account === s.account && x.expert === r.expert);
    if (m && r.role === 'master' && !r.magic && r.flags.includes('magic_unknown')) {
      touched = true;
      for (const magic of m.magics) {   // the build on the PC is the one the map names: the exporter records its fingerprint on every expanded row
        const st = { ...r.settings, controller_map: m.id };
        rows.push({ ...r, magic, flags: r.flags.filter((z) => z !== 'magic_unknown'), settings: st, settings_hash: R.settingsHash(st), binary_sha256: m.sha });
      }
      report.expanded.push({ terminal: s.terminal, account: s.account, expert: r.expert, magics: m.magics.length, map: m.id });
    } else rows.push(r);
  }
  if (touched) { s.rows = rows; s.inventory_hash = R.inventoryHash(s); if (s.semantic_hash) s.semantic_hash = semanticHash(s); R.verifySnapshot(s); } else report.untouched++;
  const bytes = Buffer.from(JSON.stringify(s)), h = sha(bytes);
  fs.writeFileSync(path.join(OUT, 'roster_' + h + '.json'), bytes);
  newFiles.push({ ...f, sha256: h });
}
const idx2 = { ...index, files: newFiles };
fs.writeFileSync(path.join(OUT, 'mt4dash_roster_index.json'), Buffer.from(JSON.stringify(idx2)));
console.log(JSON.stringify(report));
