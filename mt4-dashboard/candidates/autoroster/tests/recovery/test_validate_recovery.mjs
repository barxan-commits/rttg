// Tests of tools/validate_recovery.mjs on synthetic files only (nothing real is read). usage: node test_validate_recovery.mjs [scratch dir]
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'fs';
import { gzipSync } from 'zlib';
import { createHash } from 'crypto';
import os from 'os';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const { validate } = await import(pathToFileURL(path.join(HERE, '..', '..', 'tools', 'validate_recovery.mjs')).href);
const scratch = mkdtempSync(path.join(process.argv[2] || os.tmpdir(), 'recovery-test-'));
let failed = 0, n = 0;
const check = (id, ok, detail = '') => { n++; if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + id + (ok ? '' : '  ' + detail)); };
const HEAD = 'source,collector_version,machine_label,terminal_label,campaign,account,account_currency,server,ticket,open_time,close_time,type,lots,symbol,digits,magic,comment,profit,commission,swap,net_profit';
const row = (acct, ticket, close, magic, net) => ['LIVE_TRACKER', '2.05', 'HOME', 'Terminal_16', 'goldhunter', acct, 'USD', 'Example-Demo', ticket, close.replace(/\d\d:\d\d:\d\d$/, '10:00:00'), close, 'SELL', '0.01', 'XAUUSD', 2, magic, 'GH6[sl]', net, 0, 0, net].join(',');
const csv = (lines) => [HEAD, ...lines].join('\n') + '\n';
const write = (name, text) => { const p = path.join(scratch, name); writeFileSync(p, text); return p; };
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
try {
  // V1 a clean file
  const f1 = write('HOME_Terminal_16_48745285_QuantV205_DetailedStatementLive.csv', csv([row('48745285', '2050245607', '2026.09.14 14:02:28', '716006', '0.5'), row('48745285', '2050245637', '2026.09.14 14:11:37', '716001', '-0.25'), row('48745285', '2050245700', '2026.09.15 09:00:00', '716001', '1.5')]));
  let r = validate(f1, { account: '48745285' });
  check('V1 a clean file: counts, range, net and magics', r.errors.length === 0 && r.summary.distinctTickets === 3 && r.summary.netSum === 1.75 && r.summary.firstClose === '2026-09-14 14:02:28' && r.summary.lastClose === '2026-09-15 09:00:00' && r.summary.magics['716001'] === 2, JSON.stringify(r));
  // V2 duplicates
  const f2 = write('dup_48745285.csv', csv([row('48745285', '1', '2026.09.14 14:02:28', '7', '1'), row('48745285', '1', '2026.09.14 14:02:28', '7', '1'), row('48745285', '2', '2026.09.14 15:00:00', '7', '2')]));
  r = validate(f2); check('V2a identical repeated rows are one ticket and a warning', r.errors.length === 0 && r.summary.distinctTickets === 2 && r.warnings.some((w) => w.code === 'DUP_IDENTICAL'), JSON.stringify(r));
  const f2b = write('dupc_48745285.csv', csv([row('48745285', '1', '2026.09.14 14:02:28', '7', '1'), row('48745285', '1', '2026.09.14 14:02:28', '7', '9')]));
  r = validate(f2b); check('V2b conflicting repeated rows are an error (nothing is merged)', r.errors.some((e) => e.code === 'DUP_CONFLICT'), JSON.stringify(r));
  // V3 accounts
  const f3 = write('mixed.csv', csv([row('48745285', '1', '2026.09.14 14:02:28', '7', '1'), row('48764299', '2', '2026.09.14 14:02:28', '7', '1')]));
  r = validate(f3); check('V3a two accounts in one recovery file are an error', r.errors.some((e) => e.code === 'ACCOUNT_MIXED'));
  r = validate(f3, { allowMulti: true }); check('V3b ... unless the caller says so', !r.errors.some((e) => e.code === 'ACCOUNT_MIXED'));
  r = validate(f1, { account: '48764299' }); check('V3c the wrong expected account is an error', r.errors.some((e) => e.code === 'ACCOUNT_MISMATCH'));
  const f3d = write('HOME_Terminal_8_48764299_QuantV205_DetailedStatementLive.csv', csv([row('48745285', '1', '2026.09.14 14:02:28', '7', '1')]));
  r = validate(f3d); check('V3d a file named for one account that holds another is an error', r.errors.some((e) => e.code === 'FILENAME_ACCOUNT'));
  // V4 header and rows
  const f4 = write('nohead.csv', 'a,b,c\n1,2,3\n'); r = validate(f4); check('V4a a file without the required columns is an error', r.errors.some((e) => e.code === 'HEADER'));
  const f4b = write('badrow_48745285.csv', csv([row('48745285', 'abc', '2026.09.14 14:02:28', '7', '1'), row('48745285', '5', 'not a time', '7', '1')])); r = validate(f4b);
  check('V4b unusable rows are listed, not silently dropped', r.errors.filter((e) => e.code === 'BAD_ROW').length === 2);
  // V5 against a generation
  const gen = path.join(scratch, 'gen'); mkdirSync(gen);
  const gh = 'account,ticket,close_time,magic,net_profit\n';
  writeFileSync(path.join(gen, 'trades_1_2026-09.csv.gz'), gzipSync(gh + '48745285,2050245607,2026.09.14 14:02:28,716006,0.5\n48745285,2050245637,2026.09.14 14:11:37,716001,99\n48700000,2050245700,2026.09.15 09:00:00,5,1\n'));
  r = validate(f1, { account: '48745285', generation: gen });
  check('V5a identical overlap is counted once and warned; a different net is a conflict; the same ticket under another account is an error', r.generation.identical === 1 && r.generation.conflicting === 1 && r.generation.ticketInOtherAccount === 1 && r.generation.added === 1 && r.errors.some((e) => e.code === 'OVERLAP_CONFLICT') && r.errors.some((e) => e.code === 'TICKET_IN_OTHER_ACCOUNT'), JSON.stringify(r.generation) + JSON.stringify(r.errors));
  const f5 = write('fresh_48745285.csv', csv([row('48745285', '2060000001', '2026.10.01 10:00:00', '716002', '3')]));
  r = validate(f5, { account: '48745285', generation: gen }); check('V5b a file of new tickets is accepted: all new, nothing in conflict', r.errors.length === 0 && r.generation.added === 1 && r.generation.conflicting === 0);
  // V6 gz and read-only
  const f6 = path.join(scratch, 'gz_48745285.csv.gz'); writeFileSync(f6, gzipSync(csv([row('48745285', '9', '2026.09.14 14:02:28', '7', '1')])));
  const before = [f1, f5, f6].map(sha).join() + readdirSync(scratch).sort().join(); r = validate(f6, { account: '48745285', generation: gen }); validate(f1, { generation: gen });
  check('V6a a .csv.gz file is read', r.errors.length === 0 && r.summary.distinctTickets === 1);
  check('V6b the validator writes nothing and changes no input (hashes and folder listing identical)', before === [f1, f5, f6].map(sha).join() + readdirSync(scratch).sort().join());
} finally { rmSync(scratch, { recursive: true, force: true }); }
console.log(failed ? `FAILED ${failed} of ${n}` : `All ${n} checks passed. Synthetic data only.`); process.exit(failed ? 1 : 0);
