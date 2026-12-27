// Test of the reference check of the "Paper experiments" tab, on the page's own module and its own embedded reference list (no browser: the module is run in a vm with a stand-in browser storage).
// usage: node reference_guard_test.mjs <page.html built with the reference> <the reference .json it was built with> <register: Paper_Experiments.html | paper_experiments.json> [<page.html built WITHOUT a reference>]
// 1. the list inside the page is the reviewed file, and the register that matches it is accepted.   2. nine ways to damage a register, each on a freshly opened page (cold), on a page with the register accepted
//    (warm), on a reopened page that kept it, and with the one-click override (force): refused every time, the complete copy stays, and the next correct register is accepted.   3. the wording of the refusals.
// 4. what may change every day is accepted (status, evidence, figures, order, times, the empty text written as null, unknown extra fields).   5. a differential test: random damage to guarded and unguarded fields, the page's check
//    against an independently written comparison of the whole reference-shaped content.   6. a page without a list refuses everything.   7. hostile shapes (rows that are not objects, IDs such as __proto__) never throw a TypeError.
// The test contains no experiment IDs and no rule text: every target is found by structure.
import { readFileSync } from 'fs';
import vm from 'vm';
import crypto from 'crypto';
const [pagePath, refPath, regPath, noRefPath] = process.argv.slice(2);
if (!pagePath || !refPath || !regPath) { console.error('usage: node reference_guard_test.mjs <page.html> <reference.json> <register> [<page without reference>]'); process.exit(2); }
let bad = 0, total = 0; const check = (ok, msg) => { total++; if (!ok) bad++; if (!ok || process.env.VERBOSE) console.log((ok ? 'PASS ' : 'FAIL ') + msg); };
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const page = readFileSync(pagePath, 'utf8'), refBytes = readFileSync(refPath), REF = JSON.parse(refBytes.toString('utf8'));
const BLOCK = /<script[^>]*\bid="paper-data"[^>]*>([\s\S]*?)<\/script>/i, RAWREG = readFileSync(regPath, 'utf8'), GOOD = /\.html?$/i.test(regPath) ? BLOCK.exec(RAWREG)[1] : RAWREG, D = JSON.parse(GOOD);
const parts = (p) => {
  const helpers = p.split('\n').filter((l) => /^(const nf2 = |function (fmtTime|money|pad2)\()/.test(l)).join('\n');
  const c0 = p.indexOf('const PAPER_TRUSTED = '), m0 = p.indexOf('const PAPER = (() => {'), m1 = p.indexOf('function renderTabsNav()', m0);
  if (c0 < 0 || m0 < 0 || m1 < 0 || c0 > m0) throw new Error('the page does not have the reference constants above the paper module');
  return new vm.Script(helpers + '\n' + p.slice(c0, m0) + p.slice(m0, m1) + '\n({ PAPER, ref: PAPER_TRUSTED, digest: PAPER_TRUSTED_DIGEST });', { filename: 'paper-module' });
};
const SCRIPT = parts(page);
const mk = (store = new Map(), script = SCRIPT, extra = {}) => script.runInNewContext(Object.assign({ state: { tab: 'other' }, el: () => ({}), document: {}, renderTab: () => {}, localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } }, extra), { timeout: 3000, contextCodeGeneration: { strings: false, wasm: false } });
const app = (store, script) => mk(store, script).PAPER;
const meta = { name: 'Paper_Experiments.html' }, jmeta = { name: 'paper_experiments.json' };
const clone = (o) => structuredClone(o);
const KEY = 'mt4dash-paper-last-good';

// ---- 1. the list inside the page is the reviewed file ----
{
  const m = mk();
  check(JSON.stringify(m.ref) === JSON.stringify(REF) && m.digest === sha(refBytes), '1: the reference list built into the page is the reviewed file (' + Object.keys(REF.identities).length + ' IDs, SHA-256 ' + m.digest.slice(0, 12) + ')');
  const cold = app(); cold.ingest(GOOD, jmeta);
  check(cold.state.error === '' && cold.state.data && cold.state.data.main.length === D.main.length && !cold.state.held, '1: the register that matches the reference is accepted on a freshly opened page (' + D.main.length + ' IDs)');
  check(cold.state.data.coverage.length === (D.coverage || []).length, '1: with its ' + (D.coverage || []).length + ' feed-check IDs');
  if (/\.html?$/i.test(regPath)) { const h = app(); h.ingest(RAWREG, meta); check(h.state.error === '' && h.state.data && h.state.raw === GOOD, '1: the same register as the page file (only its data block is read) is accepted too'); }
}

// ---- target finders (by structure only) ----
const rowsOf = (d) => d.main;
const hasPartner = (d, r) => d.main.some((x) => x.comparison === r.id);
const inCoverage = (d, r) => (d.coverage || []).includes(r.id);
const leafRow = (d) => d.main.find((r) => r.role === 'Variant' && r.comparison && !hasPartner(d, r) && !inCoverage(d, r));
const variantRow = (d) => d.main.find((r) => r.role === 'Variant' && r.comparison && !hasPartner(d, r)) || d.main.find((r) => r.comparison);
const otherControl = (d, v) => d.main.find((r) => r.role === 'Control' && r.id !== v.id && r.id !== v.comparison && r.group !== v.group);
const ruleRow = (d) => d.main.find((r) => /\d/.test(r.rule || ''));
const restate = (o) => { if (o.states) { const st = {}; for (const r of o.main) st[r.status] = (st[r.status] || 0) + 1; o.states = st; } return o; };

// ---- 2. nine ways to damage a register, four stages each ----
const CASES = {
  'shortened and consistent': (v) => {
    const x = leafRow(v); v.main = v.main.filter((z) => z !== x);
    for (const r of v.main) if (Array.isArray(r.partners)) r.partners = r.partners.filter((i) => i !== x.id);
    if (v.states && v.states[x.status]) v.states[x.status]--;
    const c = (v.checks || []).find((z) => z.name === x.group) || (v.checks || []).find((z) => z.count > 0); if (c) { c.count--; if (c.states && c.states[x.status]) c.states[x.status]--; }
    if (typeof v.scope === 'string') v.scope = v.scope.replace(String(D.main.length), String(D.main.length - 1));
  },
  'rule: a size changed': (v) => { const r = ruleRow(v); r.rule = r.rule.replace(/\d/, (d) => String((+d + 1) % 10)); },
  'rule: text added': (v) => { ruleRow(v).rule += ' altered spacing'; },
  'a feed-check ID lost': (v) => { v.coverage.pop(); },
  'comparison pointed at an unrelated control': (v) => { const r = variantRow(v); r.comparison = otherControl(v, r).id; },
  'an experiment repeated': (v) => { v.main.push(clone(v.main[0])); },
  'a reader group lost': (v) => { v.checks.pop(); },
  'a portfolio cost changed': (v) => { v.scenarios[0].cost = 'other'; },
  'a chart changed': (v) => { variantRow(v).chart += ' H1'; },
  'the currency changed': (v) => { v.currency = 'JPY'; },
};
const results = [];
for (const [label, change] of Object.entries(CASES)) {
  const n = clone(D); change(n); check(JSON.stringify(n) !== JSON.stringify(D), '2: "' + label + '" really changes the register');
  for (const stage of ['cold', 'warm', 'reopen', 'force']) {
    const store = new Map(); let q = app(store);
    if (stage !== 'cold') { q.ingest(GOOD, jmeta); if (!store.size) check(false, '2: ' + label + ' ' + stage + ': the good register was not kept'); }
    const goodRaw = q.state.raw;
    if (stage === 'reopen') q = app(store);
    q.ingest(JSON.stringify(n), jmeta, { force: stage === 'force' });
    const refused = /Unverified paper register/.test(q.state.error) && !q.state.held;
    const kept = stage === 'cold' ? !q.state.data : q.state.raw === goodRaw && !!q.state.data;
    check(refused && kept, '2: ' + label + ' · ' + stage + ' -> refused' + (stage === 'cold' ? ', nothing shown' : ', the complete copy stays') + (refused ? '' : ' (' + String(q.state.error).slice(0, 160) + ')'));
    q.ingest(GOOD, jmeta); check(q.state.error === '' && q.state.data && q.state.data.main.length === D.main.length, '2: ' + label + ' · ' + stage + ' -> the next correct register is accepted');
    results.push(label + ' ' + stage);
  }
}

// ---- 3. the wording ----
{
  const text = (change, stage) => { const store = new Map(), q = app(store); if (stage !== 'cold') q.ingest(GOOD, jmeta); const n = clone(D); change(n); q.ingest(JSON.stringify(n), jmeta); return q.state.error; };
  let e = text(CASES['rule: a size changed'], 'cold'); const rr = ruleRow(D);
  check(e.startsWith('Unverified paper register.') && e.includes(rr.id + ': rule text changed') && /\[[^\]]+\]/.test(e) && /Nothing from this file is shown\.$/.test(e), '3: a changed rule names the ID and shows the changed part of the text; nothing is shown on a freshly opened page');
  e = text(CASES['shortened and consistent'], 'warm'); const lf = leafRow(D);
  check(e.includes('1 experiment of the reference is missing (' + lf.id + ')') && /The last verified copy \(built \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC\) stays on screen\.$/.test(e) && e.includes('reference ' + sha(refBytes).slice(0, 8)) && e.includes('cannot approve its own changes'), '3: a missing experiment is named, the reference is named, and the last verified copy stays on screen');
  e = text((v) => { v.coverage.pop(); }, 'cold'); check(/the feed-check IDs differ from the reference \(1 missing: \d+\)/.test(e), '3: a lost feed-check ID is named');
  e = text((v) => { v.checks[0].count += 1; }, 'cold'); check(/the reader groups differ from the reference \(1 missing: .+ \(\d+\); 1 not in the reference: .+ \(\d+\)\)/.test(e), '3: a reader group with another count shows both versions');
  e = text((v) => { v.scenarios[0].cost = 'other'; }, 'cold'); check(/the portfolio cases differ from the reference \(1 missing/.test(e), '3: a changed portfolio case is named');
  e = text((v) => { v.currency = 'JPY'; }, 'cold'); check(/the currency is JPY, the reference says USD/.test(e), '3: another currency is named');
  e = text((v) => { for (const r of v.main.slice(0, 8)) r.title += ' x'; v.main[9].rule += ' y'; }, 'cold'); check(/9 changes to the reviewed experiments \(.+, … \+6\)/.test(e) && /; /.test(e) === true, '3: many changes are counted and only the first are listed');
  e = text((v) => { v.main.splice(0, 6); v.main.push(Object.assign(clone(v.main[0]), { id: '999000001' }), clone(v.main[1])); v.currency = 'JPY'; v.coverage = []; v.checks = []; v.scenarios = []; }, 'cold'); check(/and \d+ more differences/.test(e), '3: many kinds of difference are counted, the first five listed');
}

// ---- 4. what changes every day is accepted ----
{
  const ok = (label, change, opts) => { const store = new Map(), q = app(store); q.ingest(GOOD, jmeta); const n = clone(D); change(n); restate(n); q.ingest(JSON.stringify(n), jmeta, opts); check(q.state.error === '' && !q.state.held && q.state.data && q.state.raw === JSON.stringify(n), '4: ' + label + ' is accepted'); };
  const later = (n) => { n.created = new Date(Math.min(Date.parse(D.created) + 60000, Date.now() + 5 * 60000)).toISOString(); };   // a minute later, never ahead of this computer's clock
  ok('a newer register with other status, evidence, verdict, times and figures', (n) => { later(n); for (const r of n.main) { r.evidence = 'new evidence'; r.verdict = 'Review paired results'; r.through = '2026-12-28 01:00'; r.friday = r.friday + ' '; if (r.forward) r.forward.net = 1.5; if (r.replay) r.replay.net += 1; } n.errors = []; n.session = '2099-01-01'; n.week = '2099-01-02'; n.stage = 'later'; n.decision = 'later'; });
  ok('a newer register in another order (rows, feed-check IDs, reader groups, portfolio cases)', (n) => { later(n); n.main.reverse(); n.coverage.reverse(); n.checks.reverse(); n.scenarios.reverse(); });
  ok('a newer register with the empty text written as null', (n) => { later(n); for (const r of n.main) { if (r.comparison === '') r.comparison = null; if (r.account === '') r.account = null; } });
  ok('a newer register with fields the reference does not know', (n) => { later(n); n.extra = { a: 1 }; for (const r of n.main) r.novelty = 'x'; for (const c of n.checks) c.novelty = 'x'; });
  ok('a newer register in which statuses changed (and its counts follow)', (n) => { later(n); for (const r of n.main) if (r.status === 'WAIT') r.status = 'WAIT FIRST TICK'; });
  ok('a newer register whose archive and studies changed', (n) => { later(n); n.studies = []; if (n.archive && n.archive[0]) n.archive[0].title += ' changed'; if (n.conclusions) n.conclusions = []; }, { force: true });
}

// ---- 5. a differential test against an independently written comparison ----
{
  const t = (v) => (v === null || v === undefined ? '' : v), lex = (a) => a.map((x) => JSON.stringify(x)).sort();
  const GF = ['role', 'comparison', 'group', 'title', 'chart', 'account', 'source', 'file', 'rule'];
  const shape = (rows, cov, readers, scen, cur) => JSON.stringify({ cur, rows: lex(rows), cov: lex(cov), readers: lex(readers), scen: lex(scen) });
  const refShape = shape(Object.entries(REF.identities).map(([id, a]) => [id, ...GF.map((k) => a[k]), a.partners.slice().sort()]), REF.coverage, REF.readers, REF.scenarios, REF.currency);
  const regShape = (d) => { try { return shape(d.main.map((r) => [String(r.id).trim(), ...GF.map((k) => t(r[k])), (t(r.partners) || []).map((x) => String(x).trim()).sort()]), (d.coverage || []).map((c) => String(c).trim()), (d.checks || []).map((c) => [t(c.name), c.count === undefined ? null : c.count]), (d.scenarios || []).map((r) => [t(r.case), t(r.cost), t(r.id), r.delay_seconds === undefined ? null : r.delay_seconds]), d.currency); } catch (e) { return 'unreadable'; } };
  check(regShape(D) === refShape, '5: the oracle agrees that the real register is the reference');
  let seed = 20261227; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, ri = (n) => Math.floor(rnd() * n), pick = (a) => a[ri(a.length)];
  const texts = ['', ' ', 'x', ' altered', 'ǀ', 'аdd'];   // the last one has a Cyrillic letter
  const OPS = [
    ['change a guarded text', true, (o) => { const r = pick(o.main), k = pick(GF); const v = r[k] === undefined ? '' : r[k]; r[k] = pick([v + 'x', 'y' + v, v.slice(1), pick(texts), String(v).replace(/\d/, '9') + '.']); }],
    ['empty a guarded text', true, (o) => { const r = pick(o.main.filter((x) => x.rule)); r.rule = ''; }],
    ['swap a field between two rows', true, (o) => { const k = pick(GF); const a = pick(o.main), b = pick(o.main); if (a[k] === b[k]) { a[k] += 'z'; } else [a[k], b[k]] = [b[k], a[k]]; }],
    ['delete a row', true, (o) => { o.main.splice(ri(o.main.length), 1); }],
    ['repeat a row', true, (o) => { o.main.push(clone(pick(o.main))); }],
    ['add a row', true, (o) => { const r = clone(pick(o.main)); r.id = r.id + '9'; o.main.push(r); }],
    ['rename an ID', true, (o) => { pick(o.main).id += '0'; }],
    ['change a partner list', true, (o) => { const r = pick(o.main); r.partners = r.partners.length ? r.partners.slice(1) : ['999']; }],
    ['lose or add a feed-check ID', true, (o) => { if (rnd() < 0.5) o.coverage.splice(ri(o.coverage.length), 1); else o.coverage.push(pick(o.main).id); }],
    ['repeat a feed-check ID', true, (o) => { o.coverage.push(pick(o.coverage)); }],
    ['change a reader group', true, (o) => { const c = pick(o.checks); if (rnd() < 0.5) c.count += 1; else c.name += ' x'; }],
    ['change a portfolio case', true, (o) => { const s = pick(o.scenarios), k = pick(['case', 'cost', 'id', 'delay_seconds']); s[k] = k === 'delay_seconds' ? s[k] + 1 : s[k] + 'x'; }],
    ['lose a portfolio case', true, (o) => { o.scenarios.splice(ri(o.scenarios.length), 1); }],
    ['another currency', true, (o) => { o.currency = pick(['EUR', 'usd', '', null, 5]); }],
    ['a number where text belongs', true, (o) => { pick(o.main)[pick(['title', 'rule', 'group'])] = 5; }],
    ['the same digits as a number', true, (o) => { const r = pick(o.main.filter((x) => /^\d{1,12}$/.test(x.source) || /^\d{1,12}$/.test(x.account))); const k = /^\d{1,12}$/.test(r.source) ? 'source' : 'account'; r[k] = Number(r[k]); }],
    ['change status text', false, (o) => { pick(o.main).status = pick(['WAIT', 'GAPS', 'PARTIAL']); }],
    ['change evidence, verdict, window, previous, friday, basis, through', false, (o) => { const r = pick(o.main); r[pick(['evidence', 'verdict', 'window', 'previous', 'friday', 'basis', 'through'])] = 'changed ' + ri(100); }],
    ['change a figure', false, (o) => { const r = pick(o.main.filter((x) => x.replay)); r.replay.net += 1; if (r.forward) r.forward.net = (r.forward.net || 0) + 1; }],
    ['shuffle', false, (o) => { for (const k of ['main', 'coverage', 'checks', 'scenarios']) for (let i = o[k].length - 1; i > 0; i--) { const j = ri(i + 1);[o[k][i], o[k][j]] = [o[k][j], o[k][i]]; } }],
    ['empty text as null', false, (o) => { for (const r of o.main) for (const k of GF) if (r[k] === '') r[k] = null; }],
    ['unknown fields', false, (o) => { o.main[ri(o.main.length)].novelty = { a: [1] }; o.novelty = 1; }],
    ['times and header text', false, (o) => { o.created = new Date(Math.min(Date.parse(D.created) + 60000 * (1 + ri(600)), Date.now() + 5 * 60000)).toISOString(); o.stage = 'changed'; o.decision = 'changed ' + ri(9); }],
  ];
  let agree = 0, wrong = [], kinds = { refused: 0, accepted: 0, other: 0 };
  for (let i = 0; i < 1500; i++) {
    const o = clone(D), picked = []; for (let k = 0; k < 1 + ri(3); k++) { const op = pick(OPS); picked.push(op[0]); try { op[2](o); } catch (e) { /* an operation that cannot apply to this state */ } }
    restate(o); const should = regShape(o) !== refShape, q = app(), json = JSON.stringify(o);
    q.ingest(json, jmeta, { force: true });
    const err = q.state.error, refused = /Unverified paper register/.test(err), accepted = !err && !!q.state.data;
    if (refused) kinds.refused++; else if (accepted) kinds.accepted++; else kinds.other++;
    if (should ? refused && !q.state.data : accepted) agree++; else if (wrong.length < 6) wrong.push({ ops: picked, should: should ? 'refuse' : 'accept', got: err.slice(0, 140) || 'accepted' });
  }
  check(agree === 1500, '5: the page and the independent comparison agree on 1500 random damages (' + kinds.refused + ' refused, ' + kinds.accepted + ' accepted, ' + kinds.other + ' refused for another reason)' + (wrong.length ? ' ' + JSON.stringify(wrong) : ''));
  check(kinds.other === 0, '5: no random damage ended in a refusal for another reason (those would hide the reference check)');
  check(kinds.refused > 300 && kinds.accepted > 100, '5: both outcomes were exercised often enough (' + kinds.refused + ' / ' + kinds.accepted + ')');
}

// ---- 6. a page without a list refuses everything; an unusable list too ----
{
  if (noRefPath) {
    const s2 = parts(readFileSync(noRefPath, 'utf8')), q = app(new Map(), s2); q.ingest(GOOD, jmeta);
    check(/Unverified paper register\. Expected baseline unavailable/.test(q.state.error) && !q.state.data, '6: a page built without a reference list shows nothing and says "Expected baseline unavailable"');
    const store = new Map(), w = app(store); w.ingest(GOOD, jmeta);
    const q2 = app(store, s2); q2.ingest(GOOD, jmeta);
    check(!q2.state.data && /baseline unavailable/.test(q2.state.error), '6: and it does not show a register kept by another build either');
  }
  const broken = [['no identities', (r) => { r.identities = {}; }], ['a field that is not text', (r) => { Object.values(r.identities)[0].rule = 5; }], ['no partner list', (r) => { delete Object.values(r.identities)[0].partners; }], ['another schema', (r) => { r.schema = 2; }], ['no currency', (r) => { delete r.currency; }], ['no feed-check list', (r) => { delete r.coverage; }]];
  for (const [label, f] of broken) {
    const r2 = clone(REF); f(r2); const src = page.replace(/const PAPER_TRUSTED = JSON\.parse\(.*\);\n/, 'const PAPER_TRUSTED = ' + JSON.stringify(r2) + ';\n');
    const q = app(new Map(), parts(src)); q.ingest(GOOD, jmeta);
    check(/baseline unavailable/.test(q.state.error) && !q.state.data, '6: an unusable reference list (' + label + ') shows nothing');
  }
}

// ---- 7. hostile shapes ----
{
  const tryShape = (label, make) => { let thrown = null, q = app(); try { q.ingest(make(), jmeta, { force: true }); } catch (e) { thrown = e; } check(!thrown && !q.state.data && /Unverified paper register|could not be used/.test(q.state.error) && !/TypeError|Cannot read/.test(q.state.error), '7: ' + label + ' is refused with a plain message' + (thrown ? ' (THROWN ' + thrown.message + ')' : '') + (/TypeError|Cannot read/.test(q.state.error) ? ' (' + q.state.error.slice(0, 100) + ')' : '')); };
  tryShape('a register that is null', () => 'null'); tryShape('a register that is a list', () => '[]'); tryShape('a register that is a number', () => '5');
  tryShape('rows that are not objects', () => { const o = clone(D); o.main = [null, 5, 'x', [], ...o.main]; return JSON.stringify(o); });
  tryShape('main that is not a list', () => { const o = clone(D); o.main = {}; return JSON.stringify(o); });
  tryShape('IDs named after object properties', () => { const o = clone(D); for (const [i, name] of ['__proto__', 'constructor', 'toString', 'hasOwnProperty'].entries()) o.main[i].id = name; return JSON.stringify(o); });
  tryShape('partner lists that are not lists', () => { const o = clone(D); o.main[0].partners = 'x'; o.main[1].partners = { a: 1 }; return JSON.stringify(o); });
  tryShape('checks, coverage and scenarios that are not lists', () => { const o = clone(D); o.checks = 'x'; o.coverage = 5; o.scenarios = { a: 1 }; return JSON.stringify(o); });
  tryShape('list entries that are null', () => { const o = clone(D); o.checks = [null, ...o.checks]; o.scenarios = [null, ...o.scenarios]; o.coverage = [null, ...o.coverage]; return JSON.stringify(o); });
  tryShape('a currency that is an object', () => { const o = clone(D); o.currency = {}; return JSON.stringify(o); });
  { const r0 = D.main.find((r) => /^\d{1,12}$/.test(r.source) || /^\d{1,12}$/.test(r.account)); if (r0) { const k = /^\d{1,12}$/.test(r0.source) ? 'source' : 'account', n = clone(D); n.main.find((r) => r.id === r0.id)[k] = Number(r0[k]); const q = app(); q.ingest(JSON.stringify(n), jmeta, { force: true }); check(/Unverified paper register/.test(q.state.error) && new RegExp(r0.id + ': ' + (k === 'source' ? 'source' : 'account') + ' is not text').test(q.state.error) && !q.state.data, '7: the same digits written as a number (' + k + ') are not the reviewed text: refused'); } }
  tryShape('a rule that is a list', () => { const o = clone(D); o.main[0].rule = ['a']; return JSON.stringify(o); });
}

// ---- 8. the browser's memory ----
{
  const store = new Map(), q = app(store); q.ingest(GOOD, jmeta);
  check(store.has(KEY), '8: the accepted register is kept');
  const q2 = app(store); q2.ingest(GOOD, jmeta); check(q2.state.data && q2.state.meta && q2.state.error === '', '8: a reopened page accepts the same register (the identical-content path)');
  // a register kept by an earlier release for another cohort is not trusted by this one: dropped, and the next register decides
  const old = clone(D); old.main = old.main.slice(0, old.main.length - 2); old.created = new Date(Date.parse(D.created) - 86400000).toISOString();
  const store2 = new Map([[KEY, JSON.stringify({ raw: JSON.stringify(old), savedAt: Date.now(), meta: { name: 'old.json', modified: '', source: 'Google Drive' } })]]);
  const q3 = app(store2); q3.ingest(GOOD, jmeta);
  check(q3.state.error === '' && q3.state.data && q3.state.data.main.length === D.main.length && !q3.state.held, '8: a kept register of another cohort does not hold back the register that matches the reference');
  check(JSON.parse(store2.get(KEY)).raw === GOOD || JSON.parse(JSON.parse(store2.get(KEY)).raw).created === D.created, '8: and the browser keeps the new one in its place');
  const store3 = new Map([[KEY, JSON.stringify({ raw: JSON.stringify(old), savedAt: Date.now(), meta: { name: 'old.json', modified: '', source: 'Google Drive' } })]]);
  const q4 = app(store3); q4.ingest(JSON.stringify(old), jmeta);
  check(!q4.state.data && /Unverified paper register/.test(q4.state.error), '8: the kept register of another cohort is not shown when the new one fails the reference as well');
}
console.log((bad ? 'FAILED ' + bad + ' of ' : 'All ') + total + ' checks' + (bad ? '' : ' passed') + ' · ' + results.length + ' damaged-register stages');
process.exit(bad ? 1 : 0);
