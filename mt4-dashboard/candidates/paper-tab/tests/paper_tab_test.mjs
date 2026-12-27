// Test of the permanent "Paper experiments" tab against the page's OWN Google Drive loader (stand-in connector, synthetic generation).
// usage: PLAYWRIGHT_PATH=... STAGE_PAGING=recorded node paper_tab_test.mjs <page.html> <work dir> <register: paper_experiments.json or Paper_Experiments.html> [<Paper_Experiments.html for the page-file tests>] [<earlier and later registers, oldest first, comma separated>]
// A. no paper file anywhere: empty state, the two by-name searches, no error.   B. the register (R76 or R77): tiles, columns, status and last evidence, sorting, filters, search, details, every view incl. the Friday review,
//    CSV and JSON exports, every figure equals the file.   C. a new revision is picked up by a normal refresh.   D. a damaged revision never replaces the last good one; the next good one is accepted.
// E. duplicate ids are refused.   F. stale register, partial update, due time.   M. forward portfolio rows and the team line.   L. the file leaves the folder.   I. Paper_Experiments.html in the folder (only its data block is read).
// J/K. the file found by name outside the folder; the folder's own file wins.   V. damaged, incomplete or older registers never replace the one on screen silently (refused or held back; one click accepts a held one): empty, missing / replaced / mostly removed feed IDs, changed or removed control, role, account, source, group, lost check groups, findings, studies, portfolio cases, source files, older session, currency.
//    T. a snapshot time ahead of this computer's clock (11 minutes refused, 9 used; a kept register far ahead is dropped on reopen).   Y. the download fails on reopen: the register this browser kept is shown, labelled, with its own dates and the error.
//    X. the earlier registers (R76, R77) in order: each replaces the one before without a notice, and an older one never replaces a newer.   W. a page opened afresh compares with the register this browser accepted last (reload).   G. files picked by hand (JSON and page).   H. every other tab still draws, no page error anywhere.
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'fs';
import { createHash } from 'crypto';
import path from 'path';
import { openStaged } from '../../../tools/verify/stage_drive.mjs';
import { writeGen } from '../../autoroster/tests/page/lib/world.mjs';
const [page, work, regPath, htmlArg, chainArg] = process.argv.slice(2); if (!page || !work || !regPath) { console.error('usage: node paper_tab_test.mjs <page.html> <work dir> <paper_experiments.json | Paper_Experiments.html> [<Paper_Experiments.html> [<registers oldest first, comma separated>]]'); process.exit(2); }
rmSync(work, { recursive: true, force: true }); mkdirSync(work, { recursive: true });
let bad = 0; const check = (ok, msg) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };
const BLOCK = /<script[^>]*\bid="paper-data"[^>]*>([\s\S]*?)<\/script>/i, isHtml = (p) => /\.html?$/i.test(p);
const RAW = readFileSync(regPath, 'utf8'), REG = isHtml(regPath) ? BLOCK.exec(RAW)[1] : RAW, D = JSON.parse(REG);
const HTMLPATH = htmlArg || (isHtml(regPath) ? regPath : null), HTML = HTMLPATH ? readFileSync(HTMLPATH, 'utf8') : null, HBLOCK = HTML ? BLOCK.exec(HTML)[1] : null, HD = HBLOCK ? JSON.parse(HBLOCK) : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
// ---- a small synthetic generation (the trades are irrelevant here: they only make the dashboard load) ----
let seed = 11; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const T0 = Date.UTC(2026, 10, 2, 8, 0, 0), trades = [];
for (let i = 0; i < 300; i++) { const open = T0 + i * 3600000, close = open + (600 + Math.floor(rnd() * 20000)) * 1000; trades.push({ account: String(100001 + (i % 3)), ticket: String(5000000 + i), openTime: open, closeTime: close, magic: String(1001 + (i % 4)), symbol: ['XAUUSD', 'EURUSD'][i % 2], type: i % 2 ? 'BUY' : 'SELL', lots: 0.1, net: Math.round((rnd() - 0.46) * 4000) / 100, comment: 'GH6', exit: 'TP' }); }
const MOD = '2026-12-16T10:00:05.000Z';
const gen = (name, text, file = 'paper_experiments.json') => { const dir = path.join(work, name); writeGen({ dir, generatedUtc: '2026-12-16T10:00:00Z', modified: MOD, trades, side: text === null ? null : { block: undefined, files: [[file, Buffer.from(text, 'utf8')]] } }); return dir; };
// a new revision of the file inside an existing generation (the trade files keep their revisions): new bytes, new size, new modification time
const setPaper = (dir, text, modified, file = 'paper_experiments.json') => { const lp = path.join(dir, 'connector_listing.json'), L = JSON.parse(readFileSync(lp, 'utf8')); const r = L.records.find((x) => x.title === file); const b = Buffer.from(text, 'utf8'); writeFileSync(path.join(dir, 'files', file), b); r.modifiedTime = modified; r.fileSize = String(b.length); writeFileSync(lp, JSON.stringify(L)); };
// a register file that is NOT in the dashboard folder: only the by-name search finds it (another parent folder, not on the folder's pages)
const addElsewhere = (dir, file, text, modified, id) => { const lp = path.join(dir, 'connector_listing.json'), L = JSON.parse(readFileSync(lp, 'utf8')), b = Buffer.from(text, 'utf8'); writeFileSync(path.join(dir, 'files', file), b); L.records.push({ id, title: file, mimeType: /\.html$/i.test(file) ? 'text/html' : 'application/json', modifiedTime: modified, fileSize: String(b.length), parentId: 'OTHER_FOLDER', trashed: false, owner: '(owner)', localPath: 'files/' + file }); writeFileSync(lp, JSON.stringify(L)); };
const money = (v) => (v === null || v === undefined ? '–' : (v < 0 ? '−' : '') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const intf = (v) => (v === null || v === undefined ? '–' : v.toLocaleString('en-US'));
const open = (g, tag, mutate) => openStaged({ page, gen: g, out: path.join(work, tag), paging: { recorded: true }, log: () => {}, viewport: { width: 1700, height: 1000 }, mutate });
const tabBtn = (S) => S.page.locator('#tabs button', { hasText: 'Paper experiments' });
const bodyText = (S) => S.page.locator('#tabBody').innerText();
const rows = (S) => S.page.locator('#tabBody tbody tr').count();
const view = async (S, label) => { await S.page.locator('#tabBody .toolbar button', { hasText: label }).first().click(); await sleep(150); };
const cells = (S) => S.page.evaluate(() => [...document.querySelectorAll('#tabBody tbody tr')].map((tr) => [...tr.children].map((td) => td.innerText.replace(/\s+/g, ' ').trim())));
const heads = (S) => S.page.evaluate(() => [...document.querySelectorAll('#tabBody thead th')].map((th) => th.innerText.replace(/[▲▼]/g, '').trim()));
const tiles = (S) => S.page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#tabBody .kpis .tile')].map((t) => [t.querySelector('.label').textContent, t.querySelector('.value').textContent])));
const refreshDrive = async (S) => { await S.page.evaluate(() => loadFromDrive(true, false)); await S.page.waitForFunction(() => !DRIVE_BUSY, null, { timeout: 120000 }); await sleep(400); };
const waitData = (S, fn, arg) => S.page.waitForFunction(fn, arg, { timeout: 30000 });
const waitCreated = (S, c) => waitData(S, (x) => PAPER.state.data && PAPER.state.data.created === x && !PAPER.state.loading, c);
const parseCsv = (text) => { const out = []; let row = [], cur = '', q = false; for (let i = 0; i < text.length; i++) { const ch = text[i]; if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; } else if (ch === '"') q = true; else if (ch === ',') { row.push(cur); cur = ''; } else if (ch === '\r' && text[i + 1] === '\n') { row.push(cur); out.push(row); row = []; cur = ''; i++; } else cur += ch; } if (cur !== '' || row.length) { row.push(cur); out.push(row); } return out; };
const csvOf = (S, before) => (S.saved.length > before ? S.saved[S.saved.length - 1] : null);
const REFPATH = process.env.PAPER_REFERENCE, REFMODE = !!REFPATH, NOREFPAGE = process.env.PAPER_NOREF_PAGE;   // REFMODE: the page under test carries the reviewed reference list (production build); the sections that feed it other content are replaced by section R
const [AV, AC, AU] = (process.env.PAPER_AUDIT || '').split(':');   // optional: variant : its control : an unrelated experiment of a reported case; without it the first variant and a control of another group are used
let tickMs = Date.now(); const nowIso = (offsetMs = 0) => { if (offsetMs) return new Date(Date.now() + offsetMs).toISOString(); tickMs = Math.max(tickMs + 1000, Date.now()); return new Date(tickMs).toISOString(); };   // each call: a later snapshot time
const vnum = (v) => { const m = /^R(\d+)/.exec(v || ''); return m ? +m[1] : NaN; };
const restate = (o) => { if (o.states) { const st = {}; for (const r of o.main) st[r.status] = (st[r.status] || 0) + 1; o.states = st; } return o; };   // a register whose rows changed keeps counts that match them
const SCN = (d) => (d.scenario_forward && d.scenario_forward.length ? d.scenario_forward : d.scenarios);

// ---------------- A. no paper file anywhere ----------------
{
  const S = await open(gen('genA', null), 'oA');
  check(await tabBtn(S).count() === 1, 'A: the page has a "Paper experiments" tab');
  await tabBtn(S).click(); await waitData(S, () => PAPER.state.listed === null && !PAPER.state.searching); await sleep(300);
  check(/No Paper_Experiments\.html or paper_experiments\.json was found/.test(await bodyText(S)), 'A: an empty Drive says so and says what to do');
  const qs = S.calls.search.map((c) => c.query);
  check(qs.includes("title = 'Paper_Experiments.html'") && qs.includes("title = 'paper_experiments.json'"), 'A: the folder had none, so the two exact-name searches were made');
  check(!(await S.page.evaluate(() => !!PAPER.state.data)) && S.errs.length === 0 && S.calls.errors.length === 0, 'A: no data, no page error (' + S.errs.length + '), no connector error (' + S.calls.errors.length + ')');
  await S.close();
}
// ---------------- B. the register ----------------
const genB = gen('genB', REG);
const S = await open(genB, 'oB');
await tabBtn(S).click(); await waitData(S, () => !!PAPER.state.data); await sleep(300);
const by = new Map(D.main.map((r) => [r.id, r]));
{
  check(await rows(S) === D.main.length, 'B: the register shows every one of the ' + D.main.length + ' IDs (' + (await rows(S)) + ')');
  const h = await heads(S);
  for (const need of ['Paper ID', 'Experiment', 'Source account', 'Source / strategy', 'Control / compare with', 'Status / last evidence', 'Closed trades', 'Open', 'Profit (net)', 'Floating P/L', 'Drawdown', 'Friday verdict']) check(h.includes(need), 'B: column "' + need + '"');
  const tl = await tiles(S), scoredRows = D.main.filter((r) => r.forward && Number.isFinite(r.forward.net)).length;
  check(tl['IDs checked'] === String(D.main.length), 'B: tile "IDs checked" = ' + D.main.length + ' (' + tl['IDs checked'] + ')');
  check(tl['With scored closes'] === String(D.scored != null ? D.scored : scoredRows), 'B: tile "With scored closes" = the file\'s "scored" (' + tl['With scored closes'] + ')');
  check(tl['Without a score'] === String(D.main.filter((r) => !r.forward).length), 'B: tile "Without a score" = rows without a forward result (' + tl['Without a score'] + ')');
  check(tl['With historical replay'] === String(D.main.filter((r) => r.replay).length), 'B: tile "With historical replay" (' + tl['With historical replay'] + ')');
  check(tl['Offline archive'] === String(D.archive.length) && tl['Portfolio cases'] === String(SCN(D).length), 'B: tiles "Offline archive" and "Portfolio cases" (' + tl['Offline archive'] + ', ' + tl['Portfolio cases'] + ')');
  if (D.session) check(tl['Session target'] === D.session.slice(5), 'B: tile "Session target" = ' + D.session.slice(5));
  const t0 = norm(await bodyText(S)), st = {}; for (const r of D.main) st[r.status] = (st[r.status] || 0) + 1;
  check(Object.entries(st).every(([k, n]) => t0.includes(k + ' ' + n)), 'B: the status chips carry the counts of the file (' + JSON.stringify(st) + ')');
  check(t0.includes('Select an ID for its rule, source, time window and Friday decision.') && t0.includes(D.version === 'R77' ? 'R50 counts baskets before swap.' : 'A dash means no eligible value.'), 'B: the register view opens with its reading note (the owner\'s sentences only for the register version they were written for)');
  if (D.stage) check(t0.includes('Stage: ' + D.stage) && t0.includes('Decision: ' + D.decision), 'B: the header shows the stage "' + D.stage + '" and the decision "' + D.decision + '"');
  check(t0.includes('Register ' + D.version) && /snapshot built \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC/.test(t0) && /file (paper_experiments\.json|Paper_Experiments\.html)/.test(t0), 'B: the line under the title names the register version, the snapshot time and the file');
  // every row: id, account, status with its last-evidence time, verdict, as in the file
  const c = await cells(S); let okRows = 0;
  for (const r of c) { const id = r[0].split(' ')[0], f = by.get(id); if (f && r[2] === (f.account || '–') && r[5] === f.status + ' ' + (f.through || 'No timestamp') && r[r.length - 1] === f.verdict) okRows++; }
  check(okRows === D.main.length, 'B: every row carries its source account, status with its last-evidence time and Friday verdict from the file (' + okRows + ')');
  // a filter and the search
  const stCount = D.main.filter((r) => r.status === 'GAPS').length;
  await S.page.locator('#tabBody select[aria-label="All states"]').selectOption('GAPS'); await sleep(150);
  check(await rows(S) === stCount, 'B: status filter GAPS -> ' + stCount + ' rows (' + (await rows(S)) + ')');
  await S.page.locator('#tabBody select[aria-label="All states"]').selectOption(''); await sleep(100);
  const needle = (D.main.find((r) => r.account) || D.main[0]).account || D.main[0].id, exp = D.main.filter((r) => [r.id, r.title, r.comparison, r.source, r.chart, r.account, r.group, r.rule, r.verdict].join(' ').toLowerCase().includes(needle.toLowerCase())).length;
  await S.page.locator('#tabBody input[type=search]').fill(needle); await sleep(200);
  check(await rows(S) === exp && exp > 0, 'B: search "' + needle + '" -> ' + exp + ' rows (' + (await rows(S)) + ')');
  await S.page.locator('#tabBody input[type=search]').fill(''); await sleep(100);
  // details
  await S.page.locator('#tabBody tbody tr').first().click(); await sleep(200);
  const dt = await S.page.locator('#pxDlg').innerText();
  check(await S.page.locator('#pxDlg[open]').count() === 1 && /Friday review/.test(dt) && /Friday verdict:/.test(dt) && dt.includes(D.main[0].id), 'B: a row opens its details: rule, source, comparison, evidence, Friday review and verdict');
  await S.page.keyboard.press('Escape'); await sleep(100);
  const dr = D.main.find((r) => r.details && Object.keys(r.details).length);
  if (dr) {
    await S.page.locator('#tabBody tbody tr td:first-child .px-link', { hasText: new RegExp('^' + dr.id + '$') }).first().click(); await sleep(200);
    const d2 = norm(await S.page.locator('#pxDlg').innerText());
    check(Object.entries(dr.details).every(([k, v]) => d2.includes(norm(k.replace(/_/g, ' '))) && d2.includes(norm(v))), 'B: the dialog of ' + dr.id + ' lists every detail of the file (' + Object.keys(dr.details).length + ')');
    check(!dr.basis || d2.includes(norm(dr.basis)), 'B: the dialog names the basis of the figures');
    await S.page.keyboard.press('Escape'); await sleep(100);
  }
  const dgr = D.main.find((r) => r.diagnostic);
  if (dgr) {
    await S.page.locator('#tabBody tbody tr td:first-child .px-link', { hasText: new RegExp('^' + dgr.id + '$') }).first().click(); await sleep(200);
    const d3 = norm(await S.page.locator('#pxDlg').innerText()), g = dgr.diagnostic, f0 = (x) => (typeof x === 'number' ? x.toLocaleString('en-US') : '–');
    check(d3.includes('Seen ' + f0(g.seen) + ' · Skipped ' + f0(g.skipped) + ' · In ' + f0(g.entered) + ' · Out ' + f0(g.exited)) && d3.includes('Gaps ' + f0(g.gap_rows) + ' · Invalid ' + f0(g.invalid) + ' · Gross exit P/L ' + (typeof g.exit_gross === 'number' ? money(g.exit_gross) : '–')) && !/undefined|NaN/.test(d3), 'B: the diagnostic counts of ' + dgr.id + ' are shown as in the file');
    await S.page.keyboard.press('Escape'); await sleep(100);
  }
  // the register as CSV: the columns that matter, row by row
  const b0 = S.saved.length; await S.page.locator('#tabBody button', { hasText: 'Export CSV' }).click(); await sleep(400);
  { const f = csvOf(S, b0), p = f ? parseCsv(f.bytes.toString('utf8').replace(/^﻿/, '')) : [], hd = p[0] || [], col = (n) => hd.indexOf(n); let okc = 0;
    p.slice(1).forEach((r, i) => { const m = D.main[i]; if (m && r[col('id')] === m.id && r[col('status')] === m.status && r[col('through')] === (m.through || '') && r[col('verdict')] === m.verdict && r[col('account')] === (m.account || '') && r[col('net')] === (m.forward && m.forward.net !== null && m.forward.net !== undefined ? String(m.forward.net) : '')) okc++; });
    check(!!f && f.filename === 'paper_main.csv' && p.length === D.main.length + 1 && okc === D.main.length && hd.includes('through') && hd.slice(-2).join() === 'Register version,Snapshot built', 'B: Export CSV of the register: ' + D.main.length + ' rows, id, status, last-evidence time, account, net and verdict equal the file (' + okc + ')'); }
  // the other views
  await view(S, 'Historical results'); const hist = D.main.filter((r) => r.replay);
  check(await rows(S) === hist.length, 'B: Historical results -> ' + hist.length + ' rows (' + (await rows(S)) + ')');
  { const tl2 = await S.page.evaluate(() => [...document.querySelectorAll('#tabBody .kpis .tile')].map((x) => [x.querySelector('.label').textContent, x.querySelector('.value').textContent, x.querySelector('.note').textContent])), win = new Map();
    for (const r of hist) win.set(r.window || 'no window given', (win.get(r.window || 'no window given') || 0) + 1);
    check([...win.entries()].every(([w, n]) => tl2.some((x) => x[0] === 'IDs replayed' && x[1] === String(n) && x[2] === w)), 'B: Historical results counts the replayed IDs per window (' + [...win.entries()].map(([w, n]) => n + ' · ' + w).join(' / ') + ')');
    if (D.team_annual && D.team_annual.net !== undefined && D.team_annual.net !== null) check(tl2.some((x) => x[0] === 'Team net' && x[1] === money(D.team_annual.net) && x[2] === 'Shared book · ' + intf(D.team_annual.closed) + ' closes') && tl2.some((x) => x[0] === 'Team drawdown' && x[1] === money(D.team_annual.dd)), 'B: Historical results shows the team net ' + money(D.team_annual.net) + ' and drawdown ' + money(D.team_annual.dd) + ' of the file'); }
  const hc = await cells(S), hh = await heads(S), ix = (n) => hh.indexOf(n); let fig = 0;
  for (const r of hc) {
    const id = r[0].split(' ')[0], f = by.get(id), m = f.replay, ctl = by.get(f.comparison), d = m.net !== null && ctl && ctl.replay && ctl.replay.net !== null && f.window === ctl.window ? +(m.net - ctl.replay.net).toFixed(6) : null;
    if (r[ix('Closed trades')] === intf(m.closed) && r[ix('Open')] === intf(m.open) && r[ix('Profit (net)')] === money(m.net) && r[ix('Floating P/L')] === money(m.floating) && r[ix('Drawdown')] === money(m.drawdown) && r[ix('Δ net vs control')] === money(d)) fig++;
  }
  check(fig === hist.length, 'B: every profit, floating P/L, drawdown, closed / open count and delta equals the file (' + fig + ' of ' + hist.length + ')');
  await S.page.locator('#tabBody thead th', { hasText: 'Profit (net)' }).click(); await sleep(150);
  const nets = (await cells(S)).map((r) => r[ix('Profit (net)')]).map((s) => (s === '–' ? null : parseFloat(s.replace('−', '-').replace(/,/g, ''))));
  const nn = nets.filter((x) => x !== null); check(nn.every((x, i) => i === 0 || nn[i - 1] >= x), 'B: sorting by profit puts the largest first');
  const before = S.saved.length; await S.page.locator('#tabBody button', { hasText: 'Export CSV' }).click(); await sleep(400);
  const csv = S.saved.length > before ? S.saved[S.saved.length - 1] : null; const lines = csv ? csv.bytes.toString('utf8').replace(/^﻿/, '').split(/\r\n/).filter(Boolean) : [];
  check(!!csv && csv.filename === 'paper_history.csv' && lines.length === hist.length + 1 && /Register version,Snapshot built$/.test(lines[0]) && csv.bytes[0] === 0xEF && csv.bytes[1] === 0xBB && csv.bytes[2] === 0xBF, 'B: Export CSV saves the rows of the view with the register version and its build time, with a byte order mark (' + (csv ? csv.filename + ', ' + lines.length + ' lines' : 'nothing saved') + ')');
  const b2 = S.saved.length; await S.page.locator('#tabBody button', { hasText: 'Download full JSON' }).click(); await sleep(400);
  check(S.saved.length > b2 && Buffer.compare(S.saved[S.saved.length - 1].bytes, Buffer.from(REG, 'utf8')) === 0, 'B: Download full JSON returns the register exactly as read');
  await view(S, 'Offline archive'); check(await rows(S) === D.archive.length, 'B: Offline archive -> ' + D.archive.length + ' rows (' + (await rows(S)) + ')');
  { const ah = await heads(S); check(ah.includes('Count') && !ah.includes('Closed trades') && norm(await bodyText(S)).includes('These ' + D.archive.length + ' IDs are separate from the ' + D.main.length + ' in the register.'), 'B: the archive counts are labelled "Count" and the view says it is separate from the register'); }
  await view(S, 'Portfolio'); const sc = await cells(S), sh = await heads(S), SC0 = SCN(D);
  check(sc.length === SC0.length && sc.every((r, i) => r[sh.indexOf('Profit (net)')] === money(SC0[i].net) && r[sh.indexOf('Floating P/L')] === money(SC0[i].floating) && r[sh.indexOf('Drawdown')] === money(SC0[i].drawdown)), 'B: Portfolio -> ' + SC0.length + ' cases, figures equal the file');
  check(sh.includes('Skip test') === !!(D.scenario_forward && D.scenario_forward.length), 'B: the "Skip test" column appears only with forward portfolio rows');
  { const pol = new Set(SC0.map((r) => r.case)).size, cst = new Set(SC0.map((r) => r.cost)).size; check(norm(await bodyText(S)).includes(pol + ' policies across ' + cst + ' cost settings'), 'B: the portfolio note counts ' + pol + ' policies across ' + cst + ' cost settings from the file'); }
  await view(S, 'Other studies'); check(await S.page.locator('#tabBody .px-cards .card').count() === D.studies.filter(Array.isArray).length, 'B: Other studies -> ' + D.studies.length + ' notes');
  await view(S, 'How it works'); check(await S.page.locator('#tabBody .px-cards .card').count() >= 5, 'B: the explanation is there');
  const gt = norm(await bodyText(S)); check(/02:15/.test(gt) && /Drive/.test(gt), 'B: the explanation says when the register is written and how it reaches the dashboard');
  check((D.checks || []).every((x) => gt.includes(x.name + ' (' + x.count + ' IDs)')) && !/simulated/i.test(gt), 'B: the explanation lists the groups the register itself names and claims nothing the file does not say');
  { const covIds = new Set(D.coverage || []), covRows = D.main.filter((r) => covIds.has(r.id)), navLabels = await S.page.locator('#tabBody .toolbar button').allInnerTexts();
    check(covRows.length ? navLabels.some((x) => x.trim() === 'Feed checks · ' + covRows.length) : !navLabels.some((x) => /Feed checks/.test(x)), 'B: the "Feed checks" view appears only when the register lists them (' + covRows.length + ')');
    if (covRows.length) {
      await view(S, 'Feed checks'); const ft = norm(await bodyText(S)), grp = new Map(), det = (r) => Object.entries(r.details || {}).filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v)).map(([a, v]) => [String(a), String(v)]);
      for (const r of covRows) { const k = [r.group, r.account, r.status, r.evidence, JSON.stringify(det(r))].join('|'); if (!grp.has(k)) grp.set(k, []); grp.get(k).push(r); }
      check(ft.includes('Feed checks · ' + covRows.length + ' paper IDs') && await S.page.locator('#tabBody .px-cards .card').count() === grp.size, 'B: Feed checks -> ' + covRows.length + ' IDs in ' + grp.size + ' cards');
      check([...grp.values()].every((l) => { const r = l[0]; return ft.includes(r.status + ' · ' + l.length + ' ID' + (l.length > 1 ? 's' : '')) && ft.includes(norm(r.group + ' · ' + (r.account || 'HOME file data'))) && l.every((x) => ft.includes(x.id)) && det(r).every(([k, v]) => ft.includes(norm(k) + ' · ' + norm(v))); }), 'B: every feed-check card shows its status and ID count, group and account, its IDs and every detail of the file');
      await S.page.locator('#tabBody .px-cards .card button.px-link').first().click(); await sleep(200);
      check(await S.page.locator('#pxDlg[open]').count() === 1, 'B: an ID on a feed-check card opens its details'); await S.page.keyboard.press('Escape'); await sleep(100);
    }
    const bk = D.main.find((r) => r.id.startsWith('261250') && r.previous !== 'Archive only');
    if (bk) { await view(S, 'Register'); await S.page.locator('#tabBody tbody tr td:first-child .px-link', { hasText: new RegExp('^' + bk.id + '$') }).first().click(); await sleep(200);
      const bt = norm(await S.page.locator('#pxDlg').innerText()); check(bt.includes((D.version === 'R77' ? 'Matched baskets · before swap' : 'Forward observation') + ' · ' + D.currency), 'B: the basket rows say "' + (D.version === 'R77' ? 'Matched baskets · before swap' : 'Forward observation') + '" (' + bk.id + ')'); await S.page.keyboard.press('Escape'); await sleep(100); } }
  if (D.checks) {
    await view(S, 'Friday review'); const wt = norm(await bodyText(S)), ncon = (D.conclusions || []).length;
    check(await S.page.locator('#tabBody .px-cards .card').count() === D.checks.length + ncon, 'B: Friday review -> ' + D.checks.length + ' check cards and ' + ncon + ' findings');
    check(D.checks.every((x) => wt.includes(norm(x.name)) && Object.entries(x.states || {}).every(([k, n]) => wt.includes(n + ' ' + k)) && wt.includes(x.latest ? 'Latest group evidence ' + norm(x.latest) : 'Latest group evidence pending')), 'B: every check card names the group, its state counts and the latest evidence time (or "pending")');
    check((D.conclusions || []).every((x) => wt.includes(norm(x.name)) && wt.includes(norm(x.note).slice(0, 60))), 'B: every finding and its next check is shown');
    check((!D.decision || wt.includes('Decision: ' + D.decision)) && (!D.handoff || wt.includes(norm(D.handoff))), 'B: the decision and the hand-off note are shown');
    check(wt.includes('Shared HOME team') === !!D.team_forward, 'B: the shared-team forward line is shown only when the file has it');
    const b3 = S.saved.length; await S.page.locator('#tabBody button', { hasText: 'Export historical portfolio CSV' }).click(); await sleep(400);
    const rc = S.saved.length > b3 ? S.saved[S.saved.length - 1] : null; check(!!rc && rc.filename === 'paper_rehearsal.csv' && parseCsv(rc.bytes.toString('utf8').replace(/^﻿/, '')).length === D.scenarios.length + 1, 'B: the rehearsal CSV has the ' + D.scenarios.length + ' dated cases');
  }
  await view(S, 'Register');
}
// ---------------- C. a new revision is picked up by a normal refresh ----------------
const REG2 = JSON.parse(REG); REG2.created = nowIso(); REG2.main[0].forward = { closed: 5, open: 1, net: 12.5, floating: -3.25, drawdown: -8, bogus: 'x' }; REG2.main[1].status = 'GAPS'; REG2.main[1].verdict = 'Hold for complete coverage'; if (REG2.errors) REG2.errors = []; restate(REG2);
{
  setPaper(genB, JSON.stringify(REG2), '2026-12-27T20:00:00.000Z'); S.switchGen(genB); await refreshDrive(S);
  await waitCreated(S, REG2.created); await sleep(200);
  const c = await cells(S), h = await heads(S), r0 = c.find((r) => r[0].startsWith(REG2.main[0].id));
  check(r0 && r0[h.indexOf('Profit (net)')] === '12.50' && r0[h.indexOf('Floating P/L')] === '−3.25' && r0[h.indexOf('Drawdown')] === '−8.00' && r0[h.indexOf('Closed trades')] === '5' && r0[h.indexOf('Open')] === '1', 'C: a new revision of the file shows its new figures after a refresh');
  check((await tiles(S))['Without a score'] === String(REG2.main.filter((r) => !r.forward).length) && !(await S.page.evaluate(() => JSON.stringify(PAPER.state.data.main[0].forward)).then((x) => /bogus/.test(x))), 'C: the tile counts rows without a forward result again; unknown fields are dropped');
  const m = c.find((r) => r[0].startsWith(REG2.main[1].id)); check(m && m[h.indexOf('Status / last evidence')].startsWith('GAPS') && m[m.length - 1] === 'Hold for complete coverage', 'C: a changed status and verdict are shown');
}
// ---------------- D. a damaged revision never replaces the last good one ----------------
{
  setPaper(genB, REG.slice(0, 1500), '2026-12-27T21:00:00.000Z'); S.switchGen(genB); await refreshDrive(S); await sleep(300);
  const t = await bodyText(S);
  check(/could not be used/.test(t) && /last good copy stays/.test(t) && await rows(S) === D.main.length && await S.page.evaluate((c) => PAPER.state.data.created === c, REG2.created), 'D: a truncated file is reported, the last good register stays on screen');
  const REG3 = JSON.parse(REG); REG3.created = nowIso(); setPaper(genB, JSON.stringify(REG3), '2026-12-27T22:00:00.000Z'); S.switchGen(genB); await refreshDrive(S);
  await waitData(S, (c) => PAPER.state.data && PAPER.state.data.created === c && !PAPER.state.error, REG3.created);
  check(!/could not be used/.test(await bodyText(S)), 'D: the next good revision is accepted and the notice goes');
}
// ---------------- E. duplicate ids are refused ----------------
{
  const dup = JSON.parse(REG); dup.main.push(dup.main[0]); dup.created = nowIso(); setPaper(genB, JSON.stringify(dup), '2026-12-28T01:00:00.000Z'); S.switchGen(genB); await refreshDrive(S); await sleep(300);
  check(/appears twice/.test(await bodyText(S)) && await rows(S) === D.main.length, 'E: a register with a repeated paper id is refused (the last good one stays)');
}
// ---------------- F. stale register, partial update, due time (a register built before the one on screen is held back, so this runs on its own page, oldest snapshot first) ----------------
{
  const f4 = JSON.parse(REG); f4.created = '2026-12-20T19:02:48+02:00'; f4.errors = [];
  const gF = gen('genF', JSON.stringify(f4)), SF = await open(gF, 'oF'); await tabBtn(SF).click(); await waitCreated(SF, f4.created); await sleep(300);
  check(/due 2026-12-21 01:05 UTC/.test(await bodyText(SF)), 'F: the due time is the next day 03:05 in the time zone of the snapshot (2026-12-21 01:05 UTC)');
  const step = async (o, mod) => { setPaper(gF, JSON.stringify(o), mod); SF.switchGen(gF); await refreshDrive(SF); await waitCreated(SF, o.created); await sleep(200); };
  const f1 = JSON.parse(REG); f1.created = nowIso(-60 * 3600000); f1.errors = []; await step(f1, '2026-12-28T02:00:00.000Z');
  check(/older than the next scheduled report/.test(await bodyText(SF)), 'F: a register built 60 hours ago is flagged as older than the next scheduled report');
  const f2 = JSON.parse(REG); f2.created = nowIso(-3600000); f2.errors = []; await step(f2, '2026-12-28T03:00:00.000Z');
  check(!/older than the next scheduled report|Partial update/.test(await bodyText(SF)), 'F: a register built an hour ago raises no age notice');
  const f3 = JSON.parse(REG); f3.created = nowIso(); f3.errors = ['Check A · Thursday file missing', 'Check B · feed gap']; await step(f3, '2026-12-28T04:00:00.000Z');
  check(/Partial update · Check A · Thursday file missing \/ Check B · feed gap/.test(norm(await bodyText(SF))) && /2 errors/.test(await bodyText(SF)), 'F: errors in the file are shown as "Partial update · …" and counted');
  check(SF.errs.length === 0, 'F: no page error'); await SF.close();
}
// ---------------- P. a revision that lost the feed checks is held back; accepting it is a deliberate click, and the open view then returns to the register ----------------
if (!REFMODE && D.coverage && D.coverage.length) {
  await view(S, 'Feed checks'); const pr = JSON.parse(REG); pr.created = nowIso(); pr.errors = []; pr.coverage = [];
  setPaper(genB, JSON.stringify(pr), '2026-12-28T05:30:00.000Z'); S.switchGen(genB); await refreshDrive(S); await waitData(S, () => !!PAPER.state.held); await sleep(300);
  check(/held back/.test(await bodyText(S)) && /no feed checks/.test(await bodyText(S)) && await S.page.evaluate(() => PAPER.state.data.coverage.length > 0) && await S.page.locator('#tabBody .toolbar button', { hasText: 'Feed checks' }).count() === 1, 'P: a revision without the feed checks is held back, the feed checks of the last good register stay');
  await S.page.locator('#tabBody button', { hasText: 'Use the new register anyway' }).click(); await waitCreated(S, pr.created); await sleep(300);
  check(await rows(S) === D.main.length && !(await S.page.locator('#tabBody .toolbar button', { hasText: 'Feed checks' }).count()) && !/held back/.test(await bodyText(S)), 'P: accepted on purpose: the open view returns to the register and the notice goes');
}
// ---------------- M. forward portfolio rows and the team line ----------------
{
  const m = JSON.parse(REG); m.created = nowIso(); m.errors = []; m.scenario_forward = D.scenarios.slice(0, 3).map((r, i) => Object.assign({}, r, { net: 10 + i, floating: -1.5 * i, drawdown: -(5 + i), skip_status: ['WAIT', 'PASS', 'FAIL'][i] })); m.team_forward = { net: 12.5, float: -3.25, dd: -8 };
  setPaper(genB, JSON.stringify(m), '2026-12-28T06:00:00.000Z'); S.switchGen(genB); await refreshDrive(S); await waitCreated(S, m.created); await sleep(200);
  await view(S, 'Portfolio'); const c = await cells(S), h = await heads(S);
  check(c.length === 3 && h.includes('Skip test') && c.every((r, i) => r[h.indexOf('Skip test')] === ['WAIT', 'PASS', 'FAIL'][i] && r[h.indexOf('Profit (net)')] === money(10 + i) && r[h.indexOf('Drawdown')] === money(-(5 + i))), 'M: forward portfolio rows replace the rehearsal and add a "Skip test" column');
  check((await tiles(S))['Portfolio cases'] === '3', 'M: the tile counts the forward portfolio rows');
  await view(S, 'Friday review'); check(/Shared HOME team · net 12\.50 · floating −3\.25 · drawdown −8\.00/.test(norm(await bodyText(S))), 'M: the shared-team forward line is shown');
  await view(S, 'Register');
}
// ---------------- L. the file leaves the folder: the copy read earlier stays, and says so ----------------
{
  const gL = gen('genL', null); S.switchGen(gL); await refreshDrive(S); await sleep(500);
  check(/no longer in the dashboard folder/.test(await bodyText(S)) && await rows(S) === D.main.length, 'L: a folder without the register keeps the last copy on screen and says the file is gone');
}
// ---------------- H. every other tab still draws ----------------
{
  const n = await S.page.locator('#tabs button').count(); let drawn = 0;
  for (let i = 0; i < n; i++) { await S.page.locator('#tabs button').nth(i).click(); await sleep(120); if ((await bodyText(S)).length > 5) drawn++; }
  check(drawn === n, 'H: all ' + n + ' tabs draw (' + drawn + ')');
  check(S.errs.length === 0, 'B-L: no page error in this session (' + S.errs.length + ')' + (S.errs.length ? ' ' + JSON.stringify(S.errs.slice(0, 2)).slice(0, 300) : ''));
  check(S.calls.errors.length === 0, 'B-L: no connector error (' + S.calls.errors.length + ')');
  await S.close();
}
// ---------------- I. Paper_Experiments.html in the folder: the data block is read, nothing of the page runs ----------------
if (HTML) {
  const gI = gen('genI', HTML, 'Paper_Experiments.html'), SI = await open(gI, 'oI');
  await tabBtn(SI).click(); await waitData(SI, () => !!PAPER.state.data); await sleep(300);
  check(await rows(SI) === HD.main.length && await SI.page.evaluate(() => PAPER.state.meta.name) === 'Paper_Experiments.html', 'I: the page file in the folder fills the tab (' + HD.main.length + ' rows)');
  check(norm(await bodyText(SI)).includes('Register ' + HD.version) && (!HD.stage || norm(await bodyText(SI)).includes('Stage: ' + HD.stage)), 'I: the register version and the stage come from the data block');
  { const b = SI.saved.length; await SI.page.locator('#tabBody button', { hasText: 'Download full JSON' }).click(); await sleep(400); check(SI.saved.length > b && Buffer.compare(SI.saved[SI.saved.length - 1].bytes, Buffer.from(HBLOCK, 'utf8')) === 0, 'I: Download full JSON returns the data block exactly'); }
  const cI = await cells(SI), byI = new Map(HD.main.map((r) => [r.id, r]));
  check(cI.every((r) => { const f = byI.get(r[0].split(' ')[0]); return f && r[5] === f.status + ' ' + (f.through || 'No timestamp') && r[r.length - 1] === f.verdict; }), 'I: every row of the page file shows its status, last-evidence time and verdict');
  check(await SI.page.evaluate(() => [...document.scripts].filter((s) => s.id !== 'mt4main' && s.id !== 'rosterData').every((s) => !/paper-data|checkTime|esc\(/.test(s.textContent)) && document.querySelectorAll('iframe,object,embed,link[rel=stylesheet][href*=paper]').length === 0), 'I: nothing of the HOME page was inserted into the dashboard, its script was not run');
  // a page without the data block, then a good one with a new snapshot time
  setPaper(gI, '<!doctype html><html><body><p>no register here</p></body></html>', '2026-12-28T01:00:00.000Z', 'Paper_Experiments.html'); SI.switchGen(gI); await refreshDrive(SI); await sleep(300);
  check(/no paper-data block/.test(await bodyText(SI)) && /last good copy stays/.test(await bodyText(SI)) && await rows(SI) === HD.main.length, 'I: a page without the data block is reported, the last good register stays');
  const HD2 = Object.assign({}, HD, { created: nowIso() }), html2 = HTML.replace(HBLOCK, () => JSON.stringify(HD2));
  setPaper(gI, html2, '2026-12-28T02:00:00.000Z', 'Paper_Experiments.html'); SI.switchGen(gI); await refreshDrive(SI); await waitCreated(SI, HD2.created); await sleep(200);
  check(!/no paper-data block|could not be used/.test(await bodyText(SI)), 'I: the next good page file is accepted and the notice goes');
  check(SI.errs.length === 0 && SI.calls.errors.length === 0, 'I: no page error (' + SI.errs.length + '), no connector error (' + SI.calls.errors.length + ')');
  await SI.close();
}
// ---------------- J. the file is not in the dashboard folder: found by name anywhere in the Drive ----------------
{
  const gJ = gen('genJ', null); addElsewhere(gJ, 'paper_experiments.json', REG, '2026-12-20T10:00:00.000Z', 'ELSE_JSON_OLD'); if (HTML) addElsewhere(gJ, 'Paper_Experiments.html', HTML, '2026-12-27T10:00:00.000Z', 'ELSE_HTML_NEW');
  const SJ = await open(gJ, 'oJ'); await tabBtn(SJ).click(); await waitData(SJ, () => !!PAPER.state.data && !PAPER.state.loading); await sleep(300);
  const want = HTML ? 'Paper_Experiments.html' : 'paper_experiments.json', wt = norm(await bodyText(SJ));
  check(await SJ.page.evaluate(() => PAPER.state.meta.name) === want && await rows(SJ) === (HTML ? HD : D).main.length, 'J: a register outside the dashboard folder is found by name; the newest one is used (' + want + ')');
  check(/found by name in another Drive folder/.test(wt) && (!HTML || /2 files with a register name were found/.test(wt)), 'J: the tab says where the file was found and how many copies exist');
  check(SJ.errs.length === 0 && SJ.calls.errors.length === 0, 'J: no page error (' + SJ.errs.length + '), no connector error (' + SJ.calls.errors.length + ')');
  await SJ.close();
  // K. a file in the dashboard folder wins over a newer one elsewhere
  const gK = gen('genK', REG); if (HTML) addElsewhere(gK, 'Paper_Experiments.html', HTML, '2026-12-28T10:00:00.000Z', 'ELSE_HTML_NEWER');
  const SK = await open(gK, 'oK'); await tabBtn(SK).click(); await waitData(SK, () => !!PAPER.state.data && !PAPER.state.loading); await sleep(300);
  check(await SK.page.evaluate(() => PAPER.state.meta.name) === 'paper_experiments.json' && !/found by name in another Drive folder/.test(await bodyText(SK)), 'K: the file of the dashboard folder is used, a copy elsewhere is not looked for');
  check(!SK.calls.search.some((c) => /^title = 'paper_experiments\.json'|^title = 'Paper_Experiments\.html'/.test(c.query)), 'K: no by-name search is made while the folder has the file');
  await SK.close();
}
// ---------------- G. files picked by hand (the dashboard data stays what it is) ----------------
{
  const S2 = await open(gen('genG', null), 'oG'); const nT = await S2.page.evaluate(() => DB.trades.length);
  const pick = path.join(work, 'paper_experiments.json'); writeFileSync(pick, REG);
  await S2.page.setInputFiles('#fileInput', pick); await waitData(S2, () => !!PAPER.state.data); await sleep(300);
  check(await S2.page.evaluate((n) => DB.trades.length === n && SOURCE.kind === 'drive', nT), 'G: choosing the file does not touch the loaded trades or switch the data source');
  await tabBtn(S2).click(); await sleep(300); check(await rows(S2) === D.main.length && /a file picked by hand/.test(await bodyText(S2)), 'G: the picked file fills the tab and says where it came from');
  if (HTML) {
    const ph = path.join(work, 'Paper_Experiments.html'); writeFileSync(ph, HTML);
    await S2.page.setInputFiles('#fileInput', ph); await waitData(S2, (n) => PAPER.state.meta && PAPER.state.meta.name === 'Paper_Experiments.html', 0); await sleep(300);
    check(await S2.page.evaluate((n) => DB.trades.length === n && SOURCE.kind === 'drive', nT) && await rows(S2) === HD.main.length, 'G: the page file picked by hand fills the tab, the loaded trades and source are untouched');
  }
  check(S2.errs.length === 0, 'G: no page error'); await S2.close();
}
// ---------------- O. an unreadable file and nothing read before: the notice says so, not "not found" ----------------
{
  const SO = await open(gen('genO', REG.slice(0, 1500)), 'oO'); await tabBtn(SO).click(); await waitData(SO, () => !!PAPER.state.error); await sleep(300);
  const t = await bodyText(SO);
  check(/could not be used/.test(t) && !/No Paper_Experiments\.html or paper_experiments\.json was found/.test(t) && !(await SO.page.evaluate(() => !!PAPER.state.data)), 'O: a damaged first file is reported as damaged, not as missing, and nothing is shown');
  check(SO.errs.length === 0, 'O: no page error'); await SO.close();
}
// ---------------- N. a folder picked with the File System Access picker holds two copies: the newest wins and keeps winning ----------------
{
  const SN = await open(gen('genN', null), 'oN'); await tabBtn(SN).click(); await sleep(300);
  const mk = (created, ms, name) => ({ created, ms, name, text: JSON.stringify(Object.assign({}, D, { created })) });
  const A = mk('2026-12-20T08:00:00Z', 1766217600000, 'paper_experiments.json'), B = mk('2026-12-24T08:00:00Z', 1766563200000, 'paper_experiments.json'), C = mk('2026-12-26T08:00:00Z', 1766736000000, 'paper_experiments.json');
  const feed = (x) => SN.page.evaluate(async (x) => { await PAPER.fromHandle({ getFile: async () => new File([x.text], x.name, { lastModified: x.ms }) }); return PAPER.state.data && PAPER.state.data.created; }, x);
  const r1 = await feed(A), r2 = await feed(B), r3 = await feed(A), r4 = await feed(B), r5 = await feed(C);
  check(r1 === A.created && r2 === B.created && r3 === B.created && r4 === B.created && r5 === C.created, 'N: older copy first, newer copy next, the older again: the newest is kept (' + [r1, r2, r3, r4, r5].join(' | ') + ')');
  check(await SN.page.evaluate(() => PAPER.state.meta.source) === 'the data folder', 'N: the source is named "the data folder"');
  check(SN.errs.length === 0, 'N: no page error'); await SN.close();
}
// ---------------- V. a register that is damaged, incomplete or older never replaces the one on screen silently ----------------
if (!REFMODE) {
  const gV = gen('genV', REG), SV = await open(gV, 'oV'); let modN = 0;
  const feed = async (o) => { setPaper(gV, typeof o === 'string' ? o : JSON.stringify(o), new Date(Date.UTC(2026, 11, 29, 0, 0, modN++)).toISOString()); SV.switchGen(gV); await refreshDrive(SV); await sleep(500); };
  const st = () => SV.page.evaluate(() => ({ created: PAPER.state.data && PAPER.state.data.created, rows: PAPER.state.data ? PAPER.state.data.main.length : 0, error: PAPER.state.error, held: !!PAPER.state.held, version: PAPER.state.data && PAPER.state.data.version }));
  const btn = () => SV.page.locator('#tabBody button', { hasText: 'Use the new register anyway' }).count();
  await tabBtn(SV).click(); await waitCreated(SV, D.created); await sleep(300);
  const fresh = () => { const o = JSON.parse(REG); o.created = nowIso(); if (o.errors) o.errors = []; return o; };   // a complete copy with a later snapshot time
  // the user's cases and the others: hold = false: the file is damaged, nothing to accept; hold = true: the owner can accept it with one click
  const refuse = async (name, mutate, phrase, hold) => {
    const before = await st(), o = fresh(); mutate(o); await feed(o);
    await waitData(SV, (ph) => PAPER.state.error && new RegExp(ph).test(PAPER.state.error), phrase).catch(() => {}); const after = await st(), t = await bodyText(SV);
    check(after.created === before.created && after.rows === before.rows && new RegExp(phrase).test(after.error || '') && after.held === hold && (await btn()) === (hold ? 1 : 0) && /stays on screen/.test(t) && await rows(SV) === before.rows,
      'V: ' + name + ' -> ' + (hold ? 'held back, one click accepts it' : 'refused') + '; the register on screen is unchanged (' + (after.error || 'no notice').slice(0, 120) + ')');
  };
  const leaf = (o) => o.main.findIndex((r) => !o.main.some((x) => x.comparison === r.id) && !r.replay), repIx = (o) => o.main.findIndex((r) => r.replay), ctrl = (o) => o.main.findIndex((r) => o.main.some((x) => x.comparison === r.id));
  // damaged: refused
  await refuse('an empty register', (o) => { o.main = []; }, 'no experiments', false);
  await refuse('a missing control row (its variants name an ID that is not there)', (o) => { o.main.splice(ctrl(o), 1); }, 'control or comparison ID', false);
  await refuse('a broken control reference', (o) => { o.main[3].comparison = '999999999'; }, 'control or comparison ID', false);
  await refuse('a row without a status', (o) => { delete o.main[5].status; }, 'has no status', false);
  await refuse('a row without a paper ID', (o) => { delete o.main[6].id; }, 'has no paper ID', false);
  await refuse('a figure that is not a number', (o) => { o.main[repIx(o)].replay.net = '94.85'; }, 'is not a number', false);
  await refuse('no snapshot time', (o) => { delete o.created; }, 'snapshot time', false);
  await refuse('a snapshot dated 12 hours ahead of the clock', (o) => { o.created = new Date(Date.now() + 12 * 3600000).toISOString(); }, 'ahead of this computer', false);
  await refuse('a snapshot dated 25 hours ahead of the clock', (o) => { o.created = new Date(Date.now() + 25 * 3600000).toISOString(); }, 'ahead of this computer', false);
  await refuse('a portfolio case linked to an ID that is not in the register', (o) => { o.scenarios[0].id = '999999999'; }, 'portfolio case', false);
  if (D.coverage && D.coverage.length) await refuse('a feed-check ID that is not in the register', (o) => { o.coverage.push('999999999'); }, 'feed checks name', false);
  if (vnum(D.version) >= 77) await refuse('missing feed checks (no checks at all)', (o) => { delete o.checks; delete o.coverage; }, 'has no checks', false);
  // incomplete or older: held back
  await refuse('a missing experiment (one row left out, the counts of the file still say ' + D.main.length + ')', (o) => { o.main.splice(leaf(o), 1); }, 'is missing', true);
  await refuse('an older register', (o) => { o.created = new Date(Date.parse(D.created) - 86400000).toISOString(); }, 'before the register on screen', true);
  await refuse('the same snapshot time with other content', (o) => { o.created = D.created; o.main[0].title += ' (changed)'; }, 'snapshot time of the register on screen', true);
  if (vnum(D.version) >= 77) await refuse('an older register version', (o) => { o.version = 'R76'; }, 'older than ' + D.version, true);
  if (D.coverage && D.coverage.length) await refuse('lost feed checks', (o) => { o.coverage = []; }, 'no feed checks', true);
  await refuse('a historical replay that disappeared', (o) => { o.main[repIx(o)].replay = null; }, 'lost the historical replay', true);
  await refuse('a lost portfolio section', (o) => { o.scenarios = []; }, 'no portfolio cases', true);
  if (D.states) await refuse('status counts that do not match the rows', (o) => { const k = Object.keys(o.states)[0]; o.states[k] += 1; }, 'status counts do not match', true);
  // the feed-check IDs and the assignments of the register on screen
  if (D.coverage && D.coverage.length > 1) {
    await refuse('one feed-check ID removed (' + (D.coverage.length - 1) + ' of ' + D.coverage.length + ' left)', (o) => { o.coverage.pop(); }, 'feed-check IDs of the register on screen is missing', true);
    await refuse('all but one feed-check ID removed (1 of ' + D.coverage.length + ' left)', (o) => { o.coverage = [o.coverage[0]]; }, (D.coverage.length - 1) + ' of the ' + D.coverage.length + ' feed-check IDs of the register on screen are missing', true);
    await refuse('one feed-check ID replaced by another valid ID', (o) => { o.coverage[0] = o.main.find((r) => !o.coverage.includes(r.id)).id; }, 'feed-check IDs of the register on screen is missing', true);
  }
  const audit = (o) => AV && o.main.find((r) => r.id === AV && r.comparison === AC), vrow = (o) => audit(o) || o.main.find((r) => r.comparison);
  const otherCtl = (o, v) => (audit(o) && AU && o.main.find((r) => r.id === AU)) || o.main.find((r) => r.role === 'Control' && r.id !== v.comparison && r.id !== v.id && r.group !== v.group);
  { const o = JSON.parse(REG), v = vrow(o); await refuse('a comparison changed to an unrelated valid experiment (' + v.id + ': ' + v.comparison + ' → ' + otherCtl(o, v).id + ')', (x) => { const w = vrow(x); w.comparison = otherCtl(x, w).id; }, 'comparison ' + v.comparison + ' → ' + otherCtl(o, v).id, true);
    await refuse('a comparison removed (' + v.id + ': ' + v.comparison + ' → none)', (x) => { vrow(x).comparison = ''; }, 'comparison ' + v.comparison + ' → none', true);
    await refuse('a changed role', (x) => { const w = vrow(x); w.role = w.role === 'Control' ? 'Variant' : 'Control'; }, 'role', true);
    await refuse('a changed account', (x) => { const w = vrow(x); w.account = (w.account || '48700000') + '9'; }, 'account', true);
    await refuse('a changed source', (x) => { const w = vrow(x); w.source += ' (changed)'; }, 'source', true);
    await refuse('a changed group', (x) => { const w = vrow(x); w.group += ' (changed)'; }, 'group', true);
    await refuse('a whole comparison group moved to another timeframe (IDs and relationships unchanged)', (x) => { const g = vrow(x).group; for (const r of x.main) if (r.group === g) r.chart += ' M30'; }, 'chart', true);
    await refuse('a changed title', (x) => { vrow(x).title += ' (renamed)'; }, 'title', true);
    await refuse('a comparison loop (a control made a variant of its own variant, partner lists in step)', (x) => { const w = vrow(x), c = x.main.find((r) => r.id === w.comparison); c.comparison = w.id; for (const r of x.main) r.partners = x.main.filter((y) => y.comparison === r.id).map((y) => y.id); }, 'loops back on itself', false);
    await refuse('a control that stops being a control (its variants no longer reach one)', (x) => { const w = vrow(x); x.main.find((r) => r.id === w.comparison).role = 'Reference'; }, 'not reach a control', true); }
  if (D.checks && D.checks.length > 1) await refuse('one check group lost', (o) => { o.checks.pop(); }, 'check group of the register on screen is missing', true);
  if (D.conclusions && D.conclusions.length > 1) await refuse('one finding lost', (o) => { o.conclusions.pop(); }, 'finding of the register on screen is missing', true);
  if (D.studies && D.studies.length > 1) await refuse('one study lost', (o) => { o.studies.pop(); }, 'study of the register on screen is missing', true);
  if (D.scenarios && D.scenarios.length > 1) await refuse('one portfolio case lost', (o) => { o.scenarios.pop(); }, 'portfolio case of the register on screen is missing', true);
  if (D.sources && Object.keys(D.sources).length > 1) await refuse('one source file lost', (o) => { delete o.sources[Object.keys(o.sources)[0]]; }, 'source file of the register on screen is missing', true);
  await refuse('another currency', (o) => { o.currency = 'EUR'; }, 'its currency is EUR', true);
  if (/^\d{4}-\d{2}-\d{2}$/.test(D.session || '')) await refuse('an older session target', (o) => { o.session = '2026-12-20'; }, 'session target \\(2026-12-20\\) is earlier', true);
  if (/^\d{4}-\d{2}-\d{2}$/.test(D.week || '')) await refuse('an older week', (o) => { o.week = '2026-12-18'; }, 'week \\(2026-12-18\\) is earlier', true);
  // accepting a held register is a deliberate click; a complete newer register replaces a held one by itself; the register on screen served again clears the notice
  { const o = fresh(); o.main.splice(leaf(o), 1); await feed(o); await waitData(SV, () => !!PAPER.state.held);
    await SV.page.locator('#tabBody button', { hasText: 'Use the new register anyway' }).click(); await waitCreated(SV, o.created); await sleep(300);
    check(await rows(SV) === D.main.length - 1 && !(await st()).held && !/held back/.test(await bodyText(SV)) && (await btn()) === 0, 'V: "Use the new register anyway" accepts the held register on purpose (' + (D.main.length - 1) + ' rows) and the notice goes');
    const o2 = fresh(); await feed(o2); await waitCreated(SV, o2.created);
    check(await rows(SV) === D.main.length && !(await st()).error, 'V: a complete newer register replaces it by itself');
    const o3 = fresh(); o3.main.splice(leaf(o3), 1); await feed(o3); await waitData(SV, () => !!PAPER.state.held);
    const raw = await SV.page.evaluate(() => PAPER.state.raw); await feed(raw); await sleep(300);
    check(!(await st()).held && !(await st()).error && await rows(SV) === D.main.length && (await btn()) === 0, 'V: when the file goes back to the register on screen, the notice goes without a click');
    const o4 = fresh(); o4.main.splice(leaf(o4), 1); await feed(o4); await waitData(SV, () => !!PAPER.state.held);
    const o5 = fresh(); await feed(o5); await waitCreated(SV, o5.created); await sleep(200);
    check(!(await st()).held && !/held back/.test(await bodyText(SV)) && await rows(SV) === D.main.length, 'V: a complete newer register after a held one is accepted and the notice goes'); }
  // what is allowed to change from one register to the next: an additional feed ID, new text, new figures
  if (D.coverage && D.coverage.length) { const o = fresh(); o.coverage.push(o.main.find((r) => !o.coverage.includes(r.id)).id); o.main[1].evidence += ' (updated)'; o.main[1].through = '2026-12-31 08:00:00'; await feed(o); await waitCreated(SV, o.created); await sleep(300);
    check(!(await st()).held && !(await st()).error && (await SV.page.evaluate(() => PAPER.state.data.coverage.length)) === D.coverage.length + 1, 'V: an additional feed-check ID and new evidence text are accepted without a notice'); }
  // a version this tab was not tested with is used, with a notice
  if (D.checks) { const o = JSON.parse(await SV.page.evaluate(() => PAPER.state.raw)); o.version = 'R99'; o.created = nowIso(); await feed(o); await waitCreated(SV, o.created); await sleep(300);
    check(/was not tested with this tab/.test(await bodyText(SV)) && await rows(SV) === D.main.length, 'V: an untested register version is used and says so'); }
  else await refuse('a newer register version without checks', (o) => { o.version = 'R99'; }, 'has no checks', false);
  // a deviation the owner accepted on purpose is not reported again with every new register
  { const cur = JSON.parse(await SV.page.evaluate(() => PAPER.state.raw)), vr = (o) => o.main.find((r) => r.comparison), oc = (o, v) => o.main.find((r) => r.role === 'Control' && r.id !== v.comparison && r.id !== v.id && r.group !== v.group);
    const dev = (o) => { const v = vr(o); v.comparison = oc(o, v).id; for (const x of o.main) x.partners = o.main.filter((y) => y.comparison === x.id).map((y) => y.id); };   // another control, partner lists kept in step
    const a = JSON.parse(JSON.stringify(cur)); a.created = nowIso(); dev(a); await feed(a); await waitData(SV, () => !!PAPER.state.held); await sleep(200);
    check(/compares with one of another group or chart/.test(await bodyText(SV)) && /assignment changed or removed/.test(await bodyText(SV)), 'V: a comparison with an experiment of another group or chart is held back even when the partner lists agree');
    await SV.page.locator('#tabBody button', { hasText: 'Use the new register anyway' }).click(); await waitCreated(SV, a.created); await sleep(300);
    const b = JSON.parse(JSON.stringify(a)); b.created = nowIso(); b.main[1].evidence += ' (updated)'; await feed(b); await waitCreated(SV, b.created); await sleep(300);
    check(!(await st()).held && !(await st()).error && !/held back/.test(await bodyText(SV)), 'V: the same deviation in the next register is not reported again (one click, not one a day)'); }
  check(SV.errs.length === 0 && SV.calls.errors.length === 0, 'V: no page error (' + SV.errs.length + '), no connector error (' + SV.calls.errors.length + ')'); await SV.close();
}
// ---------------- T. a snapshot time ahead of this computer's clock ----------------
{
  const gT = gen('genT', REG), ST = await open(gT, 'oT'); let modN = 0; const baseT = () => { const o = JSON.parse(REG); if (o.errors) o.errors = []; return o; };
  const feedT = async (o) => { setPaper(gT, JSON.stringify(o), new Date(Date.UTC(2026, 11, 31, 0, 0, modN++)).toISOString()); ST.switchGen(gT); await refreshDrive(ST); await sleep(500); };
  await tabBtn(ST).click(); await waitCreated(ST, D.created); await sleep(300);
  let o = baseT(); o.created = new Date(Date.now() + 11 * 60000).toISOString(); await feedT(o); await waitData(ST, () => PAPER.state.error && /ahead of this computer/.test(PAPER.state.error));
  check(/more than 10 minutes ahead of this computer's clock/.test(await bodyText(ST)) && await ST.page.evaluate((c) => PAPER.state.data.created === c, D.created), 'T: a snapshot time 11 minutes ahead of the clock is refused, the register on screen stays');
  o = baseT(); o.created = new Date(Date.now() + 9 * 60000).toISOString(); await feedT(o); await waitCreated(ST, o.created); await sleep(200);
  check(!(await ST.page.evaluate(() => PAPER.state.error)), 'T: 9 minutes ahead (a small clock difference between HOME and this computer) is used');
  check(ST.errs.length === 0, 'T: no page error'); await ST.close();
  // a register kept with a snapshot time far ahead (kept by an earlier version) must not hold back every correct register: dropped on reopen, the next correct report is accepted
  const gR = gen('genR', REG), SR = await open(gR, 'oR'); await tabBtn(SR).click(); await waitCreated(SR, D.created); await sleep(300);
  const far = baseT(); far.created = new Date(Date.now() + 12 * 3600000).toISOString();
  await SR.page.evaluate((a) => localStorage.setItem('mt4dash-paper-last-good', JSON.stringify({ raw: JSON.stringify(a), savedAt: Date.now(), meta: { name: 'old.json', modified: '', source: 'Google Drive' } })), far);
  const good = baseT(); good.created = new Date(Date.now() - 60000).toISOString(); setPaper(gR, JSON.stringify(good), '2026-12-31T00:00:01.000Z'); SR.switchGen(gR);
  await SR.page.reload(); await SR.page.waitForFunction(() => typeof DRIVE_BUSY !== 'undefined' && typeof PAPER !== 'undefined' && !DRIVE_BUSY, null, { timeout: 120000 }); await waitData(SR, () => !!PAPER.state.data || !!PAPER.state.error); await sleep(500); await tabBtn(SR).click(); await sleep(300);
  check(await SR.page.evaluate((c) => PAPER.state.data && PAPER.state.data.created === c && !PAPER.state.held && !PAPER.state.error && JSON.parse(JSON.parse(localStorage.getItem('mt4dash-paper-last-good')).raw).created === c, good.created), 'T: a kept register dated far ahead of the clock is dropped on reopen and the next correct report is accepted (and kept)');
  check(SR.errs.length === 0, 'T: no page error after the reopen'); await SR.close();
}
// ---------------- Y. the download fails on reopen: the register this browser kept is shown, labelled, with its own dates and the error ----------------
{
  let outage = ''; const OWN = /^paper_experiments\.(json|html)$/i;
  const mut = (tool, input, ctx) => { if (outage === 'all') throw Object.assign(new Error('Google Drive did not answer (simulated)'), { code: 'tool_error' }); if (outage === 'download' && tool === 'download_file_content') { const r = ctx.byId.get(String(input.fileId || '')); if (r && OWN.test(r.title)) throw Object.assign(new Error('the download failed (simulated)'), { code: 'tool_error' }); } };
  const gY = gen('genY', REG), gNone = gen('genYnone', null), SY = await open(gY, 'oY', mut);
  await tabBtn(SY).click(); await waitCreated(SY, D.created); await sleep(300);
  const reopenY = async (g) => { SY.switchGen(g); await SY.page.reload(); await SY.page.waitForFunction(() => typeof PAPER !== 'undefined' && typeof DRIVE_BUSY !== 'undefined', null, { timeout: 120000 }); await SY.page.waitForFunction(() => !DRIVE_BUSY, null, { timeout: 120000 }).catch(() => {}); await sleep(2500); await tabBtn(SY).click(); await sleep(500); };
  const infoY = () => SY.page.evaluate(() => ({ created: PAPER.state.data && PAPER.state.data.created, cached: !!(PAPER.state.meta && PAPER.state.meta.cached), source: PAPER.state.meta && PAPER.state.meta.source, error: PAPER.state.error }));
  setPaper(gY, REG, '2026-12-31T05:00:00.000Z');   // a new revision of the file: the browser's copy of the download is no use, Drive has to be asked
  outage = 'download'; await reopenY(gY); let s = await infoY(), tx = norm(await bodyText(SY));
  check(s.created === D.created && s.cached && /could not be read \(the download failed \(simulated\)\)/.test(tx) && /The register this browser kept \(built \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC\) is shown instead/.test(tx) && /this browser's memory/.test(tx), 'Y: when the download fails on reopen, the register this browser kept is shown with the error and its own build time');
  check(/file paper_experiments\.json · changed 2026-12-16 10:00:05 UTC · from this browser's memory/.test(tx) && /snapshot built \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC/.test(tx), 'Y: and it keeps the dates of the file it came from (name, changed time) and says where it is shown from');
  outage = ''; await reopenY(gY); s = await infoY(); tx = norm(await bodyText(SY));
  check(s.created === D.created && !s.cached && s.source === 'Google Drive' && !/this browser's memory|could not be read/.test(tx), 'Y: when Google Drive answers again, the register is read from Drive and the label goes');
  await reopenY(gNone); s = await infoY(); tx = norm(await bodyText(SY));
  check(!s.created && /This browser still keeps the register built \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC; it is not shown because Google Drive has no register file/.test(tx), 'Y: with no register file in Drive the tab stays empty and says what the browser still keeps');
  check(SY.errs.every((e) => !/PAPER|adopt|kept/.test(e)), 'Y: no page error comes from the paper tab (' + SY.errs.length + ' from the dashboard\'s own outage handling)'); await SY.close();
}
// ---------------- X. the earlier registers in order: each replaces the one before without a notice, an older one never replaces a newer ----------------
const CHAIN = (chainArg || '').split(',').filter(Boolean);
if (!REFMODE && CHAIN.length >= 2) {
  const regs = CHAIN.map((f) => readFileSync(f, 'utf8')), objs = regs.map((r) => JSON.parse(r)), gX = gen('genX', regs[0]), SX = await open(gX, 'oX'); let modN = 0;
  const feedX = async (text) => { setPaper(gX, text, new Date(Date.UTC(2026, 11, 29, 1, 0, modN++)).toISOString()); SX.switchGen(gX); await refreshDrive(SX); await sleep(500); };
  await tabBtn(SX).click(); await waitCreated(SX, objs[0].created); await sleep(300);
  check(!(await SX.page.evaluate(() => PAPER.state.error)) && await rows(SX) === objs[0].main.length, 'X: ' + objs[0].version + ' (built ' + objs[0].created.slice(0, 16) + ') is the first register and is shown');
  for (let i = 1; i < regs.length; i++) {
    await feedX(regs[i]); await waitCreated(SX, objs[i].created); await sleep(200);
    const s = await SX.page.evaluate(() => ({ held: !!PAPER.state.held, error: PAPER.state.error }));
    check(!s.held && !s.error && await rows(SX) === objs[i].main.length, 'X: ' + objs[i].version + ' (built ' + objs[i].created.slice(0, 16) + ') replaces the register before it without a notice');
  }
  const newest = objs[objs.length - 1];
  for (let i = objs.length - 2; i >= 0; i--) {
    await feedX(regs[i]); await waitData(SX, (c) => PAPER.state.held && PAPER.state.held.text.includes(c), objs[i].created);
    const s = await SX.page.evaluate(() => ({ created: PAPER.state.data.created, held: !!PAPER.state.held }));
    check(s.held && s.created === newest.created, 'X: the older ' + objs[i].version + ' register (built ' + objs[i].created.slice(0, 16) + ') does not replace the newest');
  }
  check(SX.errs.length === 0 && SX.calls.errors.length === 0, 'X: no page error (' + SX.errs.length + '), no connector error (' + SX.calls.errors.length + ')'); await SX.close();
}
// ---------------- W. a page opened afresh compares with the register this browser accepted last ----------------
{
  const gW = gen('genW', REG), SW = await open(gW, 'oW'); let modN = 0; const KEY = 'mt4dash-paper-last-good';
  await tabBtn(SW).click(); await waitCreated(SW, D.created); await sleep(300);
  check(await SW.page.evaluate((k) => { try { return JSON.parse(localStorage.getItem(k)).raw; } catch (e) { return null; } }, KEY) === REG, 'W: the accepted register is kept in the browser (its own storage, nothing is sent anywhere)');
  const reloadWith = async (text) => {
    setPaper(gW, text, new Date(Date.UTC(2026, 11, 30, 0, 0, modN++)).toISOString()); SW.switchGen(gW);
    await SW.page.reload(); await SW.page.waitForFunction(() => typeof DRIVE_BUSY !== 'undefined' && typeof PAPER !== 'undefined' && !DRIVE_BUSY, null, { timeout: 120000 });
    await waitData(SW, () => !!PAPER.state.data || !!PAPER.state.error); await sleep(500); await tabBtn(SW).click(); await sleep(300);
  };
  const info = () => SW.page.evaluate(() => ({ created: PAPER.state.data && PAPER.state.data.created, rows: PAPER.state.data ? PAPER.state.data.main.length : 0, error: PAPER.state.error, held: !!PAPER.state.held, source: PAPER.state.meta && PAPER.state.meta.source }));
  // 1. tomorrow's incomplete report (a feed ID missing) on a page opened afresh
  const inc = JSON.parse(REG); inc.created = nowIso(); if (inc.errors) inc.errors = []; if (inc.coverage && inc.coverage.length) inc.coverage.pop(); else inc.main.splice(inc.main.findIndex((r) => !inc.main.some((x) => x.comparison === r.id) && !r.replay), 1);
  await reloadWith(JSON.stringify(inc)); let s = await info(), tx = await bodyText(SW);
  if (!REFMODE) check(s.held && s.created === D.created && s.rows === D.main.length && s.source === "this browser's memory" && /held back/.test(tx) && /is missing/.test(tx) && (await SW.page.locator('#tabBody button', { hasText: 'Use the new register anyway' }).count()) === 1, 'W: an incomplete register on a freshly opened page is held back; the register this browser accepted last is shown instead');
  else check(!s.held && s.created === D.created && s.rows === D.main.length && s.source === "this browser's memory" && /Unverified paper register/.test(tx) && (await SW.page.locator('#tabBody button', { hasText: 'Use the new register anyway' }).count()) === 0, 'W: an incomplete register on a freshly opened page is refused by the reference; the register this browser accepted last is shown instead');
  // 2. a damaged file on a freshly opened page: the kept register is shown, with the reason
  await reloadWith(REG.slice(0, 1500)); s = await info(); tx = await bodyText(SW);
  check(!s.held && s.created === D.created && /could not be used/.test(tx) && /stays on screen/.test(tx), 'W: a damaged file on a freshly opened page: the register this browser accepted last is shown, with the reason');
  // 3. an older register on a freshly opened page
  const old = JSON.parse(REG); old.created = new Date(Date.parse(D.created) - 86400000).toISOString(); await reloadWith(JSON.stringify(old)); s = await info();
  check(s.held && s.created === D.created && /before the register on screen/.test(await bodyText(SW)), 'W: an older register on a freshly opened page is held back');
  // 4. a complete, newer register on a freshly opened page: accepted, kept
  const good = JSON.parse(REG); good.created = nowIso(); if (good.errors) good.errors = []; await reloadWith(JSON.stringify(good)); s = await info();
  check(!s.held && !s.error && s.created === good.created && s.source === 'Google Drive', 'W: a complete newer register on a freshly opened page is accepted');
  check(await SW.page.evaluate((a) => JSON.parse(JSON.parse(localStorage.getItem('mt4dash-paper-last-good')).raw).created === a, good.created), 'W: and it becomes the one this browser keeps');
  // 5. nothing kept (a new browser): there is nothing to compare with, the register is accepted
  await SW.page.evaluate((k) => localStorage.removeItem(k), KEY); const inc2 = JSON.parse(REG); inc2.created = nowIso(); if (inc2.coverage && inc2.coverage.length) inc2.coverage.pop(); await reloadWith(JSON.stringify(inc2)); s = await info();
  if (!REFMODE) check(!s.held && s.created === inc2.created, 'W: with nothing kept by the browser a first register is accepted (nothing to compare with)');
  else check(!s.held && !s.created && /Unverified paper register/.test(await bodyText(SW)), 'W: with nothing kept by the browser an incomplete first register is refused by the reference (the first-use gap is closed)');
  // 6. nothing kept, and a register that takes the control away from an experiment: the file contradicts itself (a variant without a control, partner lists that disagree), so it is held back even on a first load
  const ar = (o) => (AV && o.main.find((r) => r.id === AV && r.comparison === AC)) || o.main.find((r) => r.comparison), oc2 = (o, v) => (AV && v.id === AV && o.main.find((r) => r.id === AU)) || o.main.find((r) => r.role === 'Control' && r.id !== v.comparison && r.id !== v.id && r.group !== v.group);
  await SW.page.evaluate((k) => localStorage.removeItem(k), KEY); const nc = JSON.parse(REG); nc.created = nowIso(); if (nc.errors) nc.errors = []; ar(nc).comparison = '';
  await reloadWith(JSON.stringify(nc)); s = await info(); tx = await bodyText(SW);
  if (!REFMODE) check(s.held && !s.created && /has no control/.test(tx) && /partner lists/.test(tx) && /Nothing is shown from it unless you accept it/.test(tx) && (await SW.page.locator('#tabBody button', { hasText: 'Use the new register anyway' }).count()) === 1, 'W: a first register that took the control away from an experiment is held back on its own evidence (variant without a control, partner lists that disagree)');
  else check(!s.held && !s.created && /Unverified paper register/.test(tx) && /Nothing from this file is shown/.test(tx) && (await SW.page.locator('#tabBody button', { hasText: 'Use the new register anyway' }).count()) === 0, 'W: a first register that took the control away from an experiment is refused by the reference, nothing is shown');
  // 7. nothing kept, an experiment re-pointed to an unrelated one (another group)
  await SW.page.evaluate((k) => localStorage.removeItem(k), KEY); const nd = JSON.parse(REG); nd.created = nowIso(); if (nd.errors) nd.errors = []; { const v = ar(nd); v.comparison = oc2(nd, v).id; }
  await reloadWith(JSON.stringify(nd)); s = await info(); tx = await bodyText(SW);
  if (!REFMODE) check(s.held && !s.created && /another group or chart/.test(tx) && /partner lists/.test(tx), 'W: a first register that re-points an experiment to an unrelated one is held back on its own evidence (another group, partner lists that disagree)');
  else check(!s.held && !s.created && /Unverified paper register/.test(tx) && /control \/ comparison/.test(tx), 'W: a first register that re-points an experiment to an unrelated one is refused by the reference, nothing is shown');
  // 8. nothing kept: a comparison loop whose partner lists agree has no control at its end, so it is refused on a first use too
  await SW.page.evaluate((k) => localStorage.removeItem(k), KEY); const lp = JSON.parse(REG); lp.created = nowIso(); if (lp.errors) lp.errors = []; { const v = ar(lp), c = lp.main.find((r) => r.id === v.comparison); c.comparison = v.id; for (const r of lp.main) r.partners = lp.main.filter((y) => y.comparison === r.id).map((y) => y.id); }
  await reloadWith(JSON.stringify(lp)); s = await info(); tx = await bodyText(SW);
  if (!REFMODE) check(!s.held && !s.created && /loops back on itself/.test(tx) && /could not be used/.test(tx), 'W: a comparison loop with the partner lists in step is refused on a first use too (no control at its end)');
  else check(!s.held && !s.created && /Unverified paper register/.test(tx), 'W: a comparison loop is refused by the reference on a first use too');
  check(SW.errs.length === 0, 'W: no page error (' + SW.errs.length + ')'); await SW.close();
}

// ---------------- R. the reference list built into the page (the production build) ----------------
if (REFMODE) {
  const refBytes = readFileSync(REFPATH), REFJ = JSON.parse(refBytes.toString('utf8')), sha = (b) => createHash('sha256').update(b).digest('hex'), d8 = sha(refBytes).slice(0, 8), nIds = Object.keys(REFJ.identities).length;
  const hasPartner = (o, r) => o.main.some((x) => x.comparison === r.id);
  const leafRow = (o) => o.main.find((r) => r.role === 'Variant' && r.comparison && !hasPartner(o, r) && !(o.coverage || []).includes(r.id));
  const ruleRow = (o) => o.main.find((r) => /\d/.test(r.rule || ''));
  const varRow = (o) => o.main.find((r) => r.role === 'Variant' && r.comparison && !hasPartner(o, r)) || o.main.find((r) => r.comparison);
  const otherCtl = (o, v) => o.main.find((r) => r.role === 'Control' && r.id !== v.id && r.id !== v.comparison && r.group !== v.group);
  const BADS = {
    'a consistent register that lost one experiment': (v) => { const x = leafRow(v); v.main = v.main.filter((z) => z !== x); for (const r of v.main) if (Array.isArray(r.partners)) r.partners = r.partners.filter((i) => i !== x.id); const c = (v.checks || []).find((z) => z.name === x.group) || (v.checks || []).find((z) => z.count > 0); if (c) { c.count--; if (c.states && c.states[x.status]) c.states[x.status]--; } restate(v); if (typeof v.scope === 'string') v.scope = v.scope.replace(String(D.main.length), String(D.main.length - 1)); },
    'a rule with another size': (v) => { const r = ruleRow(v); r.rule = r.rule.replace(/\d/, (d) => String((+d + 1) % 10)); },
    'a lost feed-check ID': (v) => { v.coverage.pop(); },
    'a comparison pointed at an unrelated control': (v) => { const r = varRow(v); r.comparison = otherCtl(v, r).id; },
  };
  const PREV = CHAIN.length >= 2 ? JSON.parse(readFileSync(CHAIN[CHAIN.length - 2], 'utf8')) : null;   // the register of the cohort before this one (the chain, oldest first, ends with the register under test)
  const cutTo = (o, keep) => {   // a register that holds only the rows in keep, with its partner lists, counts and scope kept in step
    const gone = o.main.filter((r) => !keep.has(r.id)); o.main = o.main.filter((r) => keep.has(r.id));
    for (const r of o.main) if (Array.isArray(r.partners)) r.partners = r.partners.filter((i) => keep.has(i));
    for (const x of gone) { const c = (o.checks || []).find((z) => z.name === x.group) || (o.checks || []).find((z) => z.count > 0); if (c) c.count--; }
    if (o.coverage) o.coverage = o.coverage.filter((i) => keep.has(i));
    restate(o); if (typeof o.scope === 'string') o.scope = o.scope.replace(String(D.main.length), String(o.main.length));
  };
  BADS['a current report cut to the last three rows fewer'] = (v) => { cutTo(v, new Set(D.main.slice(0, -3).map((r) => r.id))); };
  if (PREV && PREV.main.length < D.main.length) BADS['a current report cut back to the previous cohort (' + PREV.main.length + ' IDs)'] = (v) => { cutTo(v, new Set(PREV.main.map((r) => r.id))); };
  const fresh = () => { const o = JSON.parse(REG); o.created = nowIso(); if (o.errors) o.errors = []; return o; };
  const noBtn = async (S) => (await S.page.locator('#tabBody button', { hasText: 'Use the new register anyway' }).count()) === 0;
  // R1. the register that matches
  { const S = await open(gen('genR1', REG), 'oR1'); await tabBtn(S).click(); await waitCreated(S, D.created); await sleep(300);
    let tx = norm(await bodyText(S));
    check(await rows(S) === D.main.length && !(await S.page.evaluate(() => PAPER.state.error)) && !(await S.page.evaluate(() => !!PAPER.state.held)), 'R: the register that matches the reference (' + D.main.length + ' IDs) is shown');
    check(tx.includes('checked against reference ' + d8 + ' (' + nIds + ' IDs)'), 'R: and the line under the title says which reference it was checked against (' + d8 + ')');
    check(tx.includes('Register · ' + D.main.length) && (!(D.coverage || []).length || tx.includes('Feed checks · ' + D.coverage.length)), 'R: with its ' + D.main.length + ' rows and ' + (D.coverage || []).length + ' feed checks on the view buttons');
    check(await S.page.evaluate(() => JSON.stringify(PAPER_TRUSTED)) === JSON.stringify(REFJ) && await S.page.evaluate(() => PAPER_TRUSTED_DIGEST) === sha(refBytes), 'R: the reference inside the page is the reviewed file (SHA-256 ' + sha(refBytes).slice(0, 12) + '…)');
    await view(S, 'How it works'); tx = norm(await bodyText(S));
    check(new RegExp('07 · Reference Checked against a reviewed list Before anything is shown, the register is compared with the reference list built into this dashboard release \\(' + d8 + '\\): the ' + nIds + ' paper IDs').test(tx) && /cannot approve its own changes/.test(tx) && /does not check broker fills/.test(tx), 'R: "How it works" explains the reference, what it covers and what it does not');
    check(S.errs.length === 0 && S.calls.errors.length === 0, 'R: no page error (' + S.errs.length + '), no connector error (' + S.calls.errors.length + ')'); await S.close(); }
  // R2. a freshly opened page (nothing kept): each damaged register shows nothing and keeps nothing
  { let i = 0; for (const [label, change] of Object.entries(BADS)) {
      const o = fresh(); change(o); const S = await open(gen('genRc', JSON.stringify(o)), 'oRc' + i++);
      await tabBtn(S).click(); await waitData(S, () => !!PAPER.state.error && !PAPER.state.loading); await sleep(300);
      const tx = norm(await bodyText(S)), st = await S.page.evaluate(() => ({ data: !!PAPER.state.data, held: !!PAPER.state.held, kept: localStorage.getItem('mt4dash-paper-last-good') }));
      check(!st.data && !st.held && st.kept === null && await rows(S) === 0 && /^Paper experiments .*Unverified paper register\./.test(tx) && /Nothing from this file is shown\./.test(tx) && await noBtn(S), 'R: ' + label + ', on a freshly opened page: nothing is shown, nothing is kept, no button accepts it');
      await S.close(); } }
  // R3. a page that shows the register: each damaged register is refused (also with the override), the complete register stays, the next correct one is accepted
  { const g = gen('genRw', REG), S = await open(g, 'oRw'); let modN = 0, lastGood = D.created;
    const feed = async (text) => { setPaper(g, text, new Date(Date.UTC(2027, 0, 5, 0, 0, modN++)).toISOString()); S.switchGen(g); await refreshDrive(S); await sleep(500); };
    const info = () => S.page.evaluate(() => ({ created: PAPER.state.data && PAPER.state.data.created, rows: PAPER.state.data ? PAPER.state.data.main.length : 0, error: PAPER.state.error, held: !!PAPER.state.held, raw: PAPER.state.raw, cached: !!(PAPER.state.meta && PAPER.state.meta.cached) }));
    await tabBtn(S).click(); await waitCreated(S, D.created); await sleep(300);
    for (const [label, change] of Object.entries(BADS)) {
      const before = await info(), o = fresh(); change(o); const text = JSON.stringify(o); await feed(text);
      await waitData(S, () => /Unverified paper register/.test(PAPER.state.error)).catch(() => {}); const s = await info(), tx = norm(await bodyText(S));
      check(/Unverified paper register\./.test(s.error) && !s.held && s.created === before.created && s.raw === before.raw && s.rows === D.main.length && await rows(S) === D.main.length && /The last verified copy \(built \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC\) stays on screen\./.test(tx) && await noBtn(S), 'R: ' + label + ': refused, the complete register stays on screen, no button');
      await S.page.evaluate((x) => PAPER.ingest(x, { name: 'paper_experiments.json' }, { force: true }), text); const f = await info();
      check(/Unverified paper register\./.test(f.error) && !f.held && f.raw === before.raw, 'R: ' + label + ': the one-click override (force) is refused as well');
      const back = fresh(); await feed(JSON.stringify(back)); await waitCreated(S, back.created); await sleep(200); lastGood = back.created; const a = await info();
      check(!a.error && a.created === back.created && !a.held && await rows(S) === D.main.length, 'R: ' + label + ': the next correct register is accepted and the notice goes');
    }
    // the same on a reopened page: the browser kept the last correct register; the Drive file is damaged again
    const rb = fresh(); BADS['a rule with another size'](rb); await feed(JSON.stringify(rb));
    await S.page.reload(); await S.page.waitForFunction(() => typeof DRIVE_BUSY !== 'undefined' && typeof PAPER !== 'undefined' && !DRIVE_BUSY, null, { timeout: 120000 }); await waitData(S, () => !!PAPER.state.data || !!PAPER.state.error); await sleep(500); await tabBtn(S).click(); await sleep(300);
    { const s = await info(), tx = norm(await bodyText(S)); check(s.created === lastGood && s.cached && /Unverified paper register\./.test(s.error) && !s.held && await noBtn(S) && /this browser's memory/.test(tx) && /The last verified copy/.test(tx), 'R: on a reopened page the register this browser kept is shown, labelled, with the refusal of the damaged Drive file'); }
    // what changes every day is accepted without a notice: other evidence, verdicts, times, order
    { const n = fresh(); for (const r of n.main) { r.evidence = 'evidence of the next day'; r.verdict = 'Review paired results'; r.through = '2027-01-06 01:00'; } n.main.reverse(); if (n.coverage) n.coverage.reverse(); if (n.checks) n.checks.reverse(); if (n.scenarios) n.scenarios.reverse(); restate(n);
      await feed(JSON.stringify(n)); await waitCreated(S, n.created); await sleep(200); const s = await info(); lastGood = n.created;
      check(!s.error && !s.held && s.created === n.created && await rows(S) === D.main.length && (await S.page.evaluate((k) => JSON.parse(JSON.parse(localStorage.getItem(k)).raw).created, 'mt4dash-paper-last-good')) === n.created, 'R: a newer register of the same experiments with other evidence, verdicts, times and order is accepted without a notice, and kept'); }
    // the layers below the reference still apply to a register that matches it
    { const old = fresh(); old.created = new Date(Date.parse(lastGood) - 3600000).toISOString(); await feed(JSON.stringify(old)); await waitData(S, () => !!PAPER.state.held).catch(() => {}); let s = await info();
      check(s.held && s.created === lastGood && /before the register on screen/.test(norm(await bodyText(S))) && (await S.page.locator('#tabBody button', { hasText: 'Use the new register anyway' }).count()) === 1, 'R: an older snapshot with the right experiments is still held back (the layer below the reference)');
      await S.page.locator('#tabBody button', { hasText: 'Use the new register anyway' }).click(); await waitCreated(S, old.created); await sleep(200); s = await info();
      check(!s.error && !s.held && s.created === old.created, 'R: and one click accepts it, because it matches the reference');
      const st = fresh(); st.states = Object.assign({}, st.states, { WAIT: (st.states && st.states.WAIT || 0) + 1 }); await feed(JSON.stringify(st)); await waitData(S, () => !!PAPER.state.held).catch(() => {}); s = await info();
      check(s.held && /status counts do not match/.test(norm(await bodyText(S))), 'R: status counts that do not match the rows are still held back'); }
    check(S.errs.length === 0, 'R: no page error (' + S.errs.length + ')'); await S.close(); }
  // R4. the registers of the earlier days are other cohorts: refused, the register of today stays
  { const days = CHAIN.slice(0, -1); if (days.length) { const g = gen('genRd', REG), S = await open(g, 'oRd'); let modN = 0; await tabBtn(S).click(); await waitCreated(S, D.created); await sleep(300);
      for (const f of days) { const text = readFileSync(f, 'utf8'), o = JSON.parse(text); setPaper(g, text, new Date(Date.UTC(2027, 0, 7, 0, 0, modN++)).toISOString()); S.switchGen(g); await refreshDrive(S); await waitData(S, () => /Unverified paper register/.test(PAPER.state.error)).catch(() => {});
        const s = await S.page.evaluate(() => ({ created: PAPER.state.data && PAPER.state.data.created, error: PAPER.state.error, held: !!PAPER.state.held }));
        check(s.created === D.created && !s.held && /Unverified paper register\./.test(s.error) && new RegExp(String(nIds - o.main.length) + ' experiments? of the reference (is|are) missing').test(s.error), 'R: the ' + o.version + ' register of ' + o.created.slice(0, 10) + ' (' + o.main.length + ' IDs) is another cohort: refused, today\'s register stays'); }
      check(S.errs.length === 0, 'R: no page error (' + S.errs.length + ')'); await S.close(); } }
  // R4b. a browser that holds the register of the previous cohort (kept by an earlier release) is upgraded by the current register: the old one is dropped, not compared with
  if (PREV) { const g = gen('genRu', REG), S = await open(g, 'oRu'); await tabBtn(S).click(); await waitCreated(S, D.created); await sleep(300);
    await S.page.evaluate((a) => localStorage.setItem('mt4dash-paper-last-good', JSON.stringify({ raw: a, savedAt: Date.now(), meta: { name: 'Paper_Experiments.html', modified: '', source: 'Google Drive' } })), JSON.stringify(PREV));
    await S.page.reload(); await S.page.waitForFunction(() => typeof DRIVE_BUSY !== 'undefined' && typeof PAPER !== 'undefined' && !DRIVE_BUSY, null, { timeout: 120000 }); await waitData(S, () => !!PAPER.state.data || !!PAPER.state.error); await sleep(500); await tabBtn(S).click(); await sleep(300);
    const s = await S.page.evaluate((k) => ({ created: PAPER.state.data && PAPER.state.data.created, rows: PAPER.state.data ? PAPER.state.data.main.length : 0, error: PAPER.state.error, held: !!PAPER.state.held, kept: JSON.parse(JSON.parse(localStorage.getItem(k)).raw).created }), 'mt4dash-paper-last-good');
    check(s.created === D.created && s.rows === D.main.length && !s.error && !s.held && s.kept === D.created && await rows(S) === D.main.length, 'R: a browser that kept the register of the previous cohort (' + PREV.main.length + ' IDs) accepts the current register (' + D.main.length + ' IDs): the old one cannot block the upgrade, and the new one is kept');
    check(S.errs.length === 0, 'R: no page error (' + S.errs.length + ')'); await S.close(); }
  // R5. a build without a reference list shows nothing
  if (NOREFPAGE) { const S = await openStaged({ page: NOREFPAGE, gen: gen('genRn', REG), out: path.join(work, 'oRn'), paging: { recorded: true }, log: () => {}, viewport: { width: 1700, height: 1000 } });
    await tabBtn(S).click(); await waitData(S, () => !!PAPER.state.error && !PAPER.state.loading); await sleep(300); const tx = norm(await bodyText(S));
    check(!(await S.page.evaluate(() => !!PAPER.state.data)) && await rows(S) === 0 && /Unverified paper register\. Expected baseline unavailable/.test(tx), 'R: a build without a reference list shows no register and says "Expected baseline unavailable"');
    check(S.errs.length === 0, 'R: no page error (' + S.errs.length + ')'); await S.close(); }
}
console.log(bad ? 'FAILED: ' + bad : 'All checks passed.'); process.exit(bad ? 1 : 0);
