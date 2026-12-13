// usage: node e_equivalence_fader.mjs <page_old.html> <page_new.html> <gen_dir/files>        exit code 1 on any difference
// faderInfo(comment, magic) of the old and the new page, compared on EVERY (comment, magic) pair of the real generation (current and archive trade files) plus the range edges of the
// magic. The function is cut out of each page's own source (from "const FADER_TYPES" to just before "const faderOf") and run as it is, so what is compared is the shipped code.
import { readFileSync, readdirSync } from 'fs';
import { gunzipSync } from 'zlib';
const [oldPage, newPage, filesDir] = process.argv.slice(2);
const load = (p) => {
  const t = readFileSync(p, 'utf8');
  const a = t.indexOf('const FADER_TYPES = ['), b = t.indexOf('const faderOf = (x) =>'); if (a < 0 || b < a) throw new Error('faderInfo not found in ' + p);
  const sm = /function stripSuffix\(c\) \{[^\n]*\}/.exec(t); if (!sm) throw new Error('stripSuffix not found in ' + p);
  return new Function(sm[0] + '\n' + t.slice(a, b) + '\nreturn faderInfo;')();
};
const oldF = load(oldPage), newF = load(newPage);
const split = (l) => { if (l.indexOf('"') < 0) return l.split(','); const f = []; let s = '', q = false; for (let i = 0; i < l.length; i++) { const c = l[i]; if (q) { if (c === '"') { if (l[i + 1] === '"') { s += '"'; i++; } else q = false; } else s += c; } else if (c === '"') q = true; else if (c === ',') { f.push(s); s = ''; } else s += c; } f.push(s); return f; };
const pairs = new Map(); let rows = 0;
for (const name of readdirSync(filesDir)) {
  if (!/^(archive_)?trades_.*\.csv\.gz$/.test(name)) continue;
  const lines = gunzipSync(readFileSync(filesDir + '/' + name)).toString('utf8').split('\n'); const h = split(lines[0]); const ic = h.indexOf('comment'), im = h.indexOf('magic'); if (ic < 0 || im < 0) continue;
  for (let i = 1; i < lines.length; i++) { if (!lines[i]) continue; const r = split(lines[i]); rows++; const k = (r[ic] || '') + '\u0000' + (r[im] || ''); if (!pairs.has(k)) pairs.set(k, [(r[ic] || '').trim(), (r[im] || '').trim()]); }
}
const edges = ['77799', '77800', '78399', '78400', '7790444', '7790443', '7550000', '7550099', '7550100', '0', '', 'abc', 'NaN', '1e5', ' 77800 ']; const comments = [...new Set([...pairs.values()].map((p) => p[0]))].slice(0, 400);
for (const c of comments) for (const m of edges) pairs.set(c + '\u0000' + m + '\u0001', [c, m]);
let diff = 0, n = 0, isTrue = 0; const seen = [];
for (const [c, m] of pairs.values()) {
  const o = JSON.stringify(oldF(c, m)), w = JSON.stringify(newF(c, m)); n++; if (JSON.parse(w).is) isTrue++;
  if (o !== w) { diff++; if (seen.length < 5) seen.push({ c, m, o, w }); }
}
console.log('rows read ' + rows + ' · distinct (comment, magic) pairs compared ' + n + ' · copy orders among them ' + isTrue + ' · differences ' + diff);
if (diff) { console.log(JSON.stringify(seen, null, 1)); process.exit(1); }
console.log('IDENTICAL: the new faderInfo returns the same answer for every pair');
