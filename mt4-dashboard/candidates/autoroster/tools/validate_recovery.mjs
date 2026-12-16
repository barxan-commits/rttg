// Read-only validator for a RECOVERY file: closed trades of ONE account that are not in the dashboard data yet (for example the history of a terminal whose account the sync never mapped).
// It checks the file and, when a generation folder is given, how the file relates to what the dashboard already holds. It never merges, never writes, never contacts anything:
// a ticket is never invented, never moved to another account and never assigned to a master. The page does its own de-duplication and conflict handling when the file is loaded.
//
// usage: node validate_recovery.mjs <statement.csv|.csv.gz> [--account <number>] [--generation <folder with trades_*.csv.gz>] [--json <report.json>] [--allow-multi]
// exit code: 0 = no error (warnings are listed), 1 = at least one error, 2 = usage
import { readFileSync, readdirSync, existsSync, statSync, writeFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import path from 'path';
import { pathToFileURL } from 'url';

export function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false;
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.length > 1 || row[0] !== '') rows.push(row); row = []; }
    else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); if (row.length > 1 || row[0] !== '') rows.push(row); }
  return rows;
}
const readText = (p) => { const b = readFileSync(p); return (p.toLowerCase().endsWith('.gz') ? gunzipSync(b) : b).toString('utf8'); };
const normTime = (s) => { const m = /^(\d{4})[.\-](\d\d)[.\-](\d\d)[ T](\d\d):(\d\d):(\d\d)/.exec(String(s || '').trim()); return m ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}` : ''; };
const num = (s) => { const t = String(s ?? '').trim(); return t !== '' && Number.isFinite(+t) ? +t : NaN; };

export function readTrades(p) {
  const rows = parseCsv(readText(p)); if (!rows.length) return { header: [], recs: [] };
  const header = rows[0].map((h) => h.trim().toLowerCase()), ix = Object.fromEntries(header.map((h, i) => [h, i]));
  const g = (r, k) => (ix[k] === undefined ? '' : (r[ix[k]] || '').trim());
  const recs = rows.slice(1).map((r, i) => ({ line: i + 2, account: g(r, 'account'), ticket: g(r, 'ticket'), open: normTime(g(r, 'open_time')), close: normTime(g(r, 'close_time')), magic: g(r, 'magic'), symbol: g(r, 'symbol'),
    net: ix.net_profit !== undefined ? num(g(r, 'net_profit')) : num(g(r, 'profit')) + (num(g(r, 'commission')) || 0) + (num(g(r, 'swap')) || 0) }));
  return { header, recs };
}

export function validate(file, { account = '', generation = '', allowMulti = false } = {}) {
  const out = { file: path.basename(file), errors: [], warnings: [], info: [], summary: {}, generation: null };
  const E = (code, text) => out.errors.push({ code, text }), W = (code, text) => out.warnings.push({ code, text });
  const { header, recs } = readTrades(file);
  for (const need of ['account', 'ticket', 'close_time', 'magic']) if (!header.includes(need)) E('HEADER', `the file has no "${need}" column`);
  if (!header.includes('net_profit') && !header.includes('profit')) E('HEADER', 'the file has neither "net_profit" nor "profit"');
  if (out.errors.length) return out;
  const bad = recs.filter((r) => !/^\d+$/.test(r.ticket) || !r.close || !Number.isFinite(r.net) || !r.account);
  for (const r of bad.slice(0, 20)) E('BAD_ROW', `line ${r.line}: ticket "${r.ticket}", close "${r.close}", net ${r.net}, account "${r.account}" cannot be used`);
  if (bad.length > 20) E('BAD_ROW', `${bad.length - 20} more unusable rows`);
  const good = recs.filter((r) => !bad.includes(r));
  const accounts = [...new Set(good.map((r) => r.account))];
  if (accounts.length > 1 && !allowMulti) E('ACCOUNT_MIXED', `the file holds ${accounts.length} accounts (${accounts.slice(0, 5).join(', ')}): a recovery file is one account`);
  if (account && accounts.some((a) => a !== account)) E('ACCOUNT_MISMATCH', `the file holds account(s) ${accounts.join(', ')}, expected ${account}`);
  const fileAcct = (/(?:^|[_-])(\d{6,12})(?:[_.-]|$)/.exec(path.basename(file)) || [])[1];
  if (fileAcct && accounts.length === 1 && accounts[0] !== fileAcct) E('FILENAME_ACCOUNT', `the file name names account ${fileAcct} but its rows are account ${accounts[0]}`);
  // duplicates inside the file: identical rows are one ticket, conflicting rows are an error (nothing is merged)
  const by = new Map(); let dupIdentical = 0; const conflicts = [];
  for (const r of good) {
    const k = r.account + '|' + r.ticket, p = by.get(k);
    if (!p) { by.set(k, r); continue; }
    if (p.close === r.close && Math.abs(p.net - r.net) < 0.005 && p.magic === r.magic) dupIdentical++; else conflicts.push([p, r]);
  }
  if (dupIdentical) W('DUP_IDENTICAL', `${dupIdentical} repeated row(s) with identical values: counted once`);
  for (const [a, b] of conflicts.slice(0, 20)) E('DUP_CONFLICT', `ticket ${a.ticket}: line ${a.line} says close ${a.close} net ${a.net} magic ${a.magic}, line ${b.line} says close ${b.close} net ${b.net} magic ${b.magic}`);
  if (conflicts.length > 20) E('DUP_CONFLICT', `${conflicts.length - 20} more conflicting duplicates`);
  const uniq = [...by.values()], mag = {}; for (const r of uniq) mag[r.magic] = (mag[r.magic] || 0) + 1;
  const closes = uniq.map((r) => r.close).sort(), opens = uniq.map((r) => r.open).filter(Boolean).sort();
  out.summary = { rows: recs.length, distinctTickets: uniq.length, accounts, firstOpen: opens[0] || '', lastOpen: opens[opens.length - 1] || '', firstClose: closes[0] || '', lastClose: closes[closes.length - 1] || '', netSum: Math.round(uniq.reduce((a, r) => a + r.net, 0) * 100) / 100, magics: mag };
  if (generation) {
    if (!existsSync(generation) || !statSync(generation).isDirectory()) { E('GENERATION', `not a folder: ${generation}`); return out; }
    const names = readdirSync(generation).filter((n) => /^(archive_)?trades_.*\.csv\.gz$/i.test(n)), gen = new Map(), tickets = new Map();
    for (const n of names) for (const r of readTrades(path.join(generation, n)).recs) { if (!/^\d+$/.test(r.ticket)) continue; gen.set(r.account + '|' + r.ticket, r); let l = tickets.get(r.ticket); if (!l) tickets.set(r.ticket, l = new Set()); l.add(r.account); }
    const g = { files: names.length, trades: gen.size, identical: 0, conflicting: 0, added: 0, ticketInOtherAccount: 0, accountsInGeneration: [...new Set([...gen.values()].map((r) => r.account))].length, accountAlreadyThere: 0 };
    const mine = new Set(accounts); for (const r of gen.values()) if (mine.has(r.account)) g.accountAlreadyThere++;
    for (const r of uniq) {
      const h = gen.get(r.account + '|' + r.ticket);
      if (!h) g.added++; else if (h.close === r.close && Math.abs(h.net - r.net) < 0.005) g.identical++; else { g.conflicting++; E('OVERLAP_CONFLICT', `ticket ${r.ticket} of account ${r.account}: the generation says close ${h.close} net ${h.net}, the file says close ${r.close} net ${r.net}`); }
      const others = [...(tickets.get(r.ticket) || [])].filter((a) => a !== r.account);
      if (others.length) { g.ticketInOtherAccount++; E('TICKET_IN_OTHER_ACCOUNT', `ticket ${r.ticket} is account ${r.account} in the file but ${others.join(', ')} in the generation: broker ticket numbers do not repeat across accounts, so one of the two files is mislabelled`); }
    }
    if (g.identical) W('OVERLAP_IDENTICAL', `${g.identical} ticket(s) are already in the generation with the same close time and net: the page counts each once`);
    if (g.accountAlreadyThere) W('ACCOUNT_ALREADY_IN_GENERATION', `the generation already holds ${g.accountAlreadyThere} trade(s) of this account: the file fills history around them, it does not replace them`);
    out.generation = g;
  }
  out.info.push('read-only: nothing was merged, written or sent; a ticket missing from the file is not invented');
  return out;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const a = process.argv.slice(2), opt = {}, pos = [];
  for (let i = 0; i < a.length; i++) { if (a[i] === '--allow-multi') opt.allowMulti = true; else if (['--account', '--generation', '--json'].includes(a[i])) opt[a[i].slice(2)] = a[++i]; else pos.push(a[i]); }
  const file = pos[0];
  if (!file || !existsSync(file)) { console.error('usage: node validate_recovery.mjs <statement.csv|.csv.gz> [--account <number>] [--generation <folder>] [--json <report.json>] [--allow-multi]'); process.exit(2); }
  const r = validate(file, { account: opt.account || '', generation: opt.generation || '', allowMulti: !!opt.allowMulti });
  console.log(`${r.file}: ${r.errors.length} error(s), ${r.warnings.length} warning(s)`);
  const s = r.summary; if (s.distinctTickets !== undefined) console.log(`  ${s.distinctTickets} distinct closed tickets (${s.rows} rows), account ${s.accounts.join(', ')}, opened ${s.firstOpen} .. ${s.lastOpen}, closed ${s.firstClose} .. ${s.lastClose}, net ${s.netSum}, ${Object.keys(s.magics).length} magic numbers`);
  if (r.generation) console.log(`  against the generation (${r.generation.files} trade files, ${r.generation.trades} tickets): ${r.generation.added} new, ${r.generation.identical} identical, ${r.generation.conflicting} conflicting, ${r.generation.ticketInOtherAccount} in another account`);
  for (const e of r.errors) console.log('  ERROR ' + e.code + ': ' + e.text);
  for (const w of r.warnings) console.log('  warn  ' + w.code + ': ' + w.text);
  for (const x of r.info) console.log('  ' + x);
  if (opt.json) writeFileSync(opt.json, JSON.stringify(r, null, 1));
  process.exit(r.errors.length ? 1 : 0);
}
