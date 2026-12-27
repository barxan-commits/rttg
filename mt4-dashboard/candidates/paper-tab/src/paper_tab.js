/* ================= Paper experiments tab =================
   One permanent tab for the paper register of the HOME research project: every test, its control, source account, strategy, profit, floating P/L, drawdown,
   trade count, status, the time of its last evidence and the Friday verdict, plus the weekly review (stage, decision, checks, next checks).
   The register is written every morning at 02:15 HOME time by the existing HOME task, as Paper_Experiments.html (the page carries the register as a data block) or as
   paper_experiments.json. This tab reads whichever of the two is newest in the dashboard's Drive folder (_DASHBOARD), or else the newest one with that name anywhere in the Drive,
   on every Drive refresh (a page left open checks every 15 minutes; the offline copy does the same through its shim). A file can also be picked by hand (Choose files / Choose folder).
   First of all a register is compared with the reference list built into this dashboard release: the reviewed experiments with their control, role, group, title, chart, account, source, source file and rule text,
   the feed-check IDs, the reader groups, the portfolio cases and the currency (see requirePaperReference). Anything that differs is refused, on a freshly opened page as well, and no click accepts it:
   only a new release with a reviewed reference changes the list. The daily report can never approve its own changes.
   A register is checked before it is used. A damaged file (broken JSON, no experiments, a row without ID / title / group / status, a repeated ID, a figure that is not a number,
   a control or feed-check ID that is not in the register, no checks, no snapshot time) is never used. A register that is incomplete or older than the one on screen (missing IDs, lost
   sections, lost feed-check IDs, a changed control / role / account / source / group / chart / title, lost replays, an older snapshot or version, counts that do not match its rows) is held back with the reasons;
   only the owner can accept it, with one click. A page opened afresh compares with the register this browser accepted last (kept in its own storage), not with nothing.
   Either way the last good register stays on screen. A value that is missing stays "–" (never zero).
   Only the data block is read: nothing of the HOME page is run. Nothing in this block touches trades, routes, the roster or any figure of another tab. */
const PAPER = (() => {
  const MAX_BYTES = 5 * 1024 * 1024, NAME = /^paper_experiments\.(json|html)$/i, BLOCK = /<script[^>]*\bid=["']paper-data["'][^>]*>([\s\S]*?)<\/script>/i, NAMES = ['paper_experiments.json', 'Paper_Experiments.html'];
  const S = { data: null, raw: '', meta: null, error: '', held: null, base: undefined, seen: '', loading: false, searching: false, listed: undefined, elsewhere: false, copies: 0, checked: NaN, view: 'main', q: '', f: {}, sort: {} };
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const str = (v) => (v === null || v === undefined ? '' : String(v));
  const vnum = (v) => { const m = /^R(\d+)/.exec(str(v)); return m ? +m[1] : NaN; };
  const KNOWN = ['R76', 'R77'];
  const CLOCK_SKEW_MS = 10 * 60 * 1000;   // how far ahead of this computer's clock a snapshot time may be (the clocks of HOME and of this computer differ a little); beyond it the file is refused
  // a figure is a finite number, or it is missing (null / absent). Anything else (text, a list, 1e999) means the file is damaged: it is never turned into a dash.
  const nstrict = (v, what) => { if (v === null || v === undefined) return null; if (isNum(v)) return v; throw new Error(what + ' is not a number'); };
  const mx = (m, id, kind) => {
    if (m === null || m === undefined) return null;
    if (typeof m !== 'object' || Array.isArray(m)) throw new Error('the ' + kind + ' figures of ' + id + ' are not a set of numbers');
    return { closed: nstrict(m.closed, 'closed trades (' + kind + ') of ' + id), open: nstrict(m.open, 'open trades (' + kind + ') of ' + id), net: nstrict(m.net, 'net (' + kind + ') of ' + id), floating: nstrict(m.floating, 'floating P/L (' + kind + ') of ' + id), drawdown: nstrict(m.drawdown, 'drawdown (' + kind + ') of ' + id) };
  };
  const VERDICT = { WAIT: 'Awaiting evidence', 'NO FEED': 'Wait for continuous observations', GAPS: 'Review coverage gaps', 'NO PAIRS': 'Wait for matching baskets', REPLAY: 'Historical only', PLANNED: 'Protocol only' };
  const scen = (a, name) => {
    if (a === undefined || a === null) return [];
    if (!Array.isArray(a)) throw new Error('"' + name + '" is not a list');
    return a.map((r, i) => {
      if (!r || typeof r !== 'object' || Array.isArray(r)) throw new Error('"' + name + '" entry ' + (i + 1) + ' is not a case');
      const n = (k) => nstrict(r[k], k.replace(/_/g, ' ') + ' of "' + name + '" entry ' + (i + 1));
      return { case: str(r.case), cost: str(r.cost), id: str(r.id), closed: n('closed'), open: n('open'), net: n('net'), floating: n('floating'), drawdown: n('drawdown'), skip_status: str(r.skip_status), skipped: n('skipped'), skipped_net: n('skipped_net'), excluding_worst: n('excluding_worst'), missing_minutes: n('missing_minutes'), delay_seconds: n('delay_seconds') };
    });
  };
  // ---- the reference list ----
  // PAPER_TRUSTED is put into the page by the build (apply.py) from a file the owner reviewed; PAPER_TRUSTED_DIGEST is that file's SHA-256. The list is never read from Google Drive or from this browser's storage and is never
  // made from the register being checked. Without a usable list nothing is shown ("Expected baseline unavailable").
  const REF = typeof PAPER_TRUSTED !== 'undefined' ? PAPER_TRUSTED : null, REF_ID = typeof PAPER_TRUSTED_DIGEST !== 'undefined' ? String(PAPER_TRUSTED_DIGEST).slice(0, 8) : '';
  const REF_FIELDS = [['role', 'role'], ['comparison', 'control / comparison'], ['group', 'group'], ['title', 'title'], ['chart', 'chart'], ['account', 'account'], ['source', 'source'], ['file', 'source file'], ['rule', 'rule text']];
  const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const refOk = (r) => !!(r && typeof r === 'object' && r.schema === 1 && typeof r.currency === 'string' && r.currency && Array.isArray(r.coverage) && Array.isArray(r.readers) && Array.isArray(r.scenarios) && r.identities && typeof r.identities === 'object' && Object.keys(r.identities).length
    && Object.values(r.identities).every((a) => a && typeof a === 'object' && REF_FIELDS.every(([k]) => typeof a[k] === 'string') && Array.isArray(a.partners)));
  // two lists compared as bags of values: what the first lacks and what it adds (order does not matter, a repeat does)
  const bagDiff = (actual, expected) => {
    const key = (v) => JSON.stringify(v), left = new Map(), extra = [], missing = [];
    for (const v of expected) left.set(key(v), (left.get(key(v)) || 0) + 1);
    for (const v of actual) { const k = key(v), n = left.get(k) || 0; if (n > 0) left.set(k, n - 1); else extra.push(v); }
    for (const v of expected) { const k = key(v), n = left.get(k) || 0; if (n > 0) { left.set(k, n - 1); missing.push(v); } }
    return { missing, extra };
  };
  // the part of two texts that differs, with a little text around it
  const around = (a, b) => {
    let p = 0, q = 0; const m = Math.min(a.length, b.length);
    while (p < m && a[p] === b[p]) p++;
    while (q < m - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
    const cut = (t) => { const mid = t.slice(p, t.length - q); return (p > 24 ? '…' : '') + t.slice(Math.max(0, p - 24), p) + '[' + (mid.length > 60 ? mid.slice(0, 60) + '…' : mid) + ']' + t.slice(t.length - q, t.length - q + 24) + (q > 24 ? '…' : ''); };
    return [cut(a), cut(b)];
  };
  // everything in which a register differs from the reference list (empty: it matches). The register's own words are compared, not what the dashboard makes of them; a missing or null text is the empty text.
  function referenceFindings(raw, ref) {
    const out = [], few = (a, f) => a.slice(0, 3).map(f || String).join(', ') + (a.length > 3 ? ', … +' + (a.length - 3) : ''), s = (n) => (n > 1 ? 's' : ''), list = (v) => (v === undefined || v === null ? [] : v);
    if (!Array.isArray(raw.main)) return ['the file has no list of experiments (main)'];
    if (raw.currency !== ref.currency) out.push('the currency is ' + (typeof raw.currency === 'string' && raw.currency ? raw.currency : 'not stated') + ', the reference says ' + ref.currency);
    const rows = new Map(), twice = [], odd = [];
    raw.main.forEach((r, i) => {
      const id = r && typeof r === 'object' && !Array.isArray(r) && (typeof r.id === 'string' || typeof r.id === 'number') ? String(r.id).trim() : '';
      if (!id) { odd.push(i + 1); return; }
      if (rows.has(id)) twice.push(id); else rows.set(id, r);
    });
    if (odd.length) out.push(odd.length + ' row' + s(odd.length) + ' without a paper ID (row ' + few(odd) + ')');
    if (twice.length) out.push('paper ID' + s(twice.length) + ' ' + few(twice) + ' appear' + (twice.length > 1 ? '' : 's') + ' twice');
    const refIds = Object.keys(ref.identities), lost = refIds.filter((id) => !rows.has(id)), extra = [...rows.keys()].filter((id) => !hasOwn(ref.identities, id));
    if (lost.length) out.push(lost.length + ' experiment' + s(lost.length) + ' of the reference ' + (lost.length > 1 ? 'are' : 'is') + ' missing (' + few(lost) + ')');
    if (extra.length) out.push(extra.length + ' experiment' + s(extra.length) + ' ' + (extra.length > 1 ? 'are' : 'is') + ' not in the reference (' + few(extra) + ')');
    const chg = [];
    for (const [id, r] of rows) {
      if (!hasOwn(ref.identities, id)) continue;
      const a = ref.identities[id];
      for (const [k, label] of REF_FIELDS) {
        const v = r[k], was = a[k], now = typeof v === 'string' ? v : v === undefined || v === null ? '' : null;
        if (now === was) continue;
        if (now === null) chg.push(id + ': ' + label + ' is not text');
        else if (k === 'rule') { const [x, y] = around(was, now); chg.push(id + ': ' + label + ' changed: “' + x + '” → “' + y + '” ([ ] marks the changed part)'); }
        else chg.push(id + ': ' + label + ' ' + (was || 'none') + ' → ' + (now || 'none'));
      }
      const pl = Array.isArray(r.partners) ? r.partners.map((x) => String(x).trim()).sort() : r.partners === undefined || r.partners === null ? [] : null, rp = a.partners.slice().sort();
      if (!pl || pl.length !== rp.length || pl.some((x, i) => x !== rp[i])) chg.push(id + ': partner list ' + (rp.join(', ') || 'none') + ' → ' + (pl ? pl.join(', ') || 'none' : 'not a list'));
    }
    if (chg.length) out.push(chg.length + ' change' + s(chg.length) + ' to the reviewed experiments (' + few(chg) + ')');
    const bag = (what, actual, expected, show) => {
      if (!Array.isArray(actual)) { out.push(what + ' is not a list'); return; }
      const d = bagDiff(actual, expected);
      if (d.missing.length || d.extra.length) out.push(what + ' differ from the reference (' + [d.missing.length ? d.missing.length + ' missing: ' + few(d.missing, show) : '', d.extra.length ? d.extra.length + ' not in the reference: ' + few(d.extra, show) : ''].filter(Boolean).join('; ') + ')');
    };
    bag('the feed-check IDs', list(raw.coverage).map((x) => String(x).trim()), ref.coverage, String);
    bag('the reader groups', list(raw.checks).map((c) => [c && typeof c === 'object' ? str(c.name) : '', c && typeof c === 'object' ? (c.count === undefined ? null : c.count) : null]), ref.readers, (c) => c[0] + ' (' + c[1] + ')');
    bag('the portfolio cases', list(raw.scenarios).map((r) => { const o = r && typeof r === 'object' ? r : {}; return [str(o.case), str(o.cost), str(o.id), o.delay_seconds === undefined ? null : o.delay_seconds]; }), ref.scenarios, (c) => c[0] + ' · ' + c[1] + (c[2] ? ' → ' + c[2] : ''));
    return out;
  }
  // The first line of clean(): the register must be the reviewed list. Failing it is final (no click accepts it) and is told apart by e.unverified.
  function requirePaperReference(raw) {
    const fail = (m) => { const e = new Error('Unverified paper register. ' + m); e.unverified = true; throw e; };
    if (!refOk(REF)) fail('Expected baseline unavailable: this dashboard build carries no usable reference list of the paper experiments, so no register can be checked.');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('The file is not a register object.');
    const f = referenceFindings(raw, REF);
    if (f.length) fail('It does not match the reference list built into this dashboard (reference ' + REF_ID + ', ' + Object.keys(REF.identities).length + ' experiments): ' + f.slice(0, 5).join('; ') + (f.length > 5 ? '; and ' + (f.length - 5) + ' more differences' : '') + '. Only a new dashboard release with a reviewed list can change it; the daily report cannot approve its own changes.');
  }
  function clean(raw) {
    requirePaperReference(raw);   // REFERENCE-CHECK
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('the file is not a register object');
    if (!/^R\d+/.test(str(raw.version))) throw new Error('unknown register version "' + str(raw.version).slice(0, 20) + '"');
    const version = str(raw.version), createdMs = Date.parse(str(raw.created)), few = (a, f) => a.slice(0, 3).map(f).join(', ') + (a.length > 3 ? ', …' : ''), s = (n) => (n > 1 ? 's' : '');
    if (!Number.isFinite(createdMs)) throw new Error('the snapshot time (created) is missing or unreadable');
    if (createdMs > Date.now() + CLOCK_SKEW_MS) throw new Error('the snapshot time (' + str(raw.created) + ') is more than ' + Math.round(CLOCK_SKEW_MS / 60000) + ' minutes ahead of this computer\'s clock (' + fmtTime(Date.now()) + ' UTC)');
    const book = (list, name) => {
      if (!Array.isArray(list)) throw new Error('"' + name + '" is missing or is not a list');
      const out = [], seen = new Set();
      list.forEach((r, i) => {
        if (!r || typeof r !== 'object' || Array.isArray(r)) throw new Error('"' + name + '" entry ' + (i + 1) + ' is not an experiment');
        const id = str(r.id).trim(); if (!id) throw new Error('"' + name + '" entry ' + (i + 1) + ' has no paper ID');
        if (seen.has(id)) throw new Error('paper id ' + id + ' appears twice in "' + name + '"');
        seen.add(id);
        for (const f of ['title', 'group', 'status']) if (!str(r[f]).trim()) throw new Error('paper ID ' + id + ' has no ' + f);
        const det = r.details && typeof r.details === 'object' && !Array.isArray(r.details) ? Object.entries(r.details).filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v)).map(([k, v]) => [str(k), str(v)]) : [];
        out.push({ id, comparison: str(r.comparison), role: str(r.role), group: str(r.group), title: str(r.title), account: str(r.account), source: str(r.source), chart: str(r.chart), status: str(r.status), rule: str(r.rule), evidence: str(r.evidence), friday: str(r.friday), file: str(r.file), previous: str(r.previous), window: str(r.window),
          basis: str(r.basis), through: str(r.through), filePartners: Array.isArray(r.partners) ? r.partners.map(str) : null, details: det, forward: mx(r.forward, id, 'forward'), replay: mx(r.replay, id, 'replay'), verdict: str(r.verdict) || VERDICT[str(r.status)] || 'Review paired results', diagnostic: r.diagnostic && typeof r.diagnostic === 'object' && !Array.isArray(r.diagnostic) ? r.diagnostic : null });
      });
      return out;
    };
    const main = book(raw.main, 'main');
    if (!main.length) throw new Error('the register has no experiments');
    const archive = raw.archive === undefined ? [] : book(raw.archive, 'archive'), ids = new Set(main.map((r) => r.id));
    for (const r of archive) if (ids.has(r.id)) throw new Error('paper id ' + r.id + ' is in both lists');
    const everyId = new Set([...ids, ...archive.map((r) => r.id)]);
    const dang = [...main, ...archive].filter((r) => r.comparison && (r.comparison === r.id || !everyId.has(r.comparison)));
    if (dang.length) throw new Error(dang.length + ' row' + s(dang.length) + ' ' + (dang.length > 1 ? 'have' : 'has') + ' a control or comparison ID that is not another ID of the register (' + few(dang, (r) => r.id + ' → ' + r.comparison) + ')');
    { const byId = new Map([...main, ...archive].map((r) => [r.id, r]));   // a chain of comparisons (a variant of a variant of a control) is fine; one that loops back on itself has no control at its end
      for (const r of byId.values()) { const path = []; let cur = r; while (cur && cur.comparison) { if (path.includes(cur.id)) throw new Error('the comparison chain of ' + r.id + ' loops back on itself (' + [...path, cur.id].slice(0, 6).join(' → ') + ')'); path.push(cur.id); cur = byId.get(cur.comparison); } } }
    for (const b of [main, archive]) for (const r of b) r.partners = b.filter((x) => x.comparison === r.id).map((x) => x.id);
    const coverage = Array.isArray(raw.coverage) ? [...new Set(raw.coverage.map(str).filter(Boolean))] : [], badCov = coverage.filter((c) => !ids.has(c));
    if (badCov.length) throw new Error('the feed checks name ' + badCov.length + ' ID' + s(badCov.length) + ' that ' + (badCov.length > 1 ? 'are' : 'is') + ' not in the register (' + few(badCov, (c) => c) + ')');
    const scenarios = scen(raw.scenarios, 'scenarios'), scenarioForward = scen(raw.scenario_forward, 'scenario_forward'), badLink = [...scenarios, ...scenarioForward].filter((r) => r.id && !everyId.has(r.id));
    if (badLink.length) throw new Error(badLink.length + ' portfolio case' + s(badLink.length) + ' name' + (badLink.length > 1 ? '' : 's') + ' an ID that is not in the register (' + few(badLink, (r) => r.case + ' → ' + r.id) + ')');
    if (raw.checks !== undefined && raw.checks !== null && !Array.isArray(raw.checks)) throw new Error('"checks" is not a list');
    const checks = (raw.checks || []).map((c, i) => {
      if (!c || typeof c !== 'object' || Array.isArray(c)) throw new Error('check ' + (i + 1) + ' is not a group');
      return { name: str(c.name), count: nstrict(c.count, 'the count of check ' + (i + 1)), basis: str(c.basis), latest: str(c.latest), states: c.states && typeof c.states === 'object' ? Object.entries(c.states).filter(([, n]) => isNum(n)).map(([k, n]) => [str(k), n]) : [] };
    });
    if (vnum(version) >= 77 && !checks.length) throw new Error('the register has no checks');
    const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null), ta = obj(raw.team_annual), tf = obj(raw.team_forward), sc = obj(raw.states);
    const studies = Array.isArray(raw.studies) ? raw.studies.filter(Array.isArray).map((a) => [str(a[0]), str(a[1]), str(a[2])]) : [];
    const src = obj(raw.sources) ? Object.entries(raw.sources).map(([k, v]) => [str(k), str(v)]) : [];
    const concl = Array.isArray(raw.conclusions) ? raw.conclusions.filter((c) => c && typeof c === 'object').map((c) => ({ name: str(c.name), note: str(c.note) })) : [];
    const errors = Array.isArray(raw.errors) ? raw.errors.map(str).filter(Boolean) : [];
    return { version, created: str(raw.created), createdMs, scope: str(raw.scope), currency: str(raw.currency) || 'USD', baseRoster: str(raw.base_roster), session: str(raw.session), week: str(raw.week), stage: str(raw.stage), decision: str(raw.decision), handoff: str(raw.handoff), archiveLabel: str(raw.archive_label),
      scored: nstrict(raw.scored, 'scored'), checks, conclusions: concl, errors, coverage, main, archive, scenarios, scenarioForward, studies, sources: src, states: sc ? Object.fromEntries(Object.entries(sc).filter(([, n]) => isNum(n))) : null,
      team: ta ? { net: nstrict(ta.net, 'team net'), dd: nstrict(ta.dd, 'team drawdown'), closed: nstrict(ta.closed, 'team closed trades') } : null, teamForward: tf ? { net: nstrict(tf.net, 'team forward net'), float: nstrict(tf.float, 'team forward floating P/L'), dd: nstrict(tf.dd, 'team forward drawdown') } : null };
  }
  function extract(text, name) {
    if (/\.html?$/i.test(name || '')) { const m = BLOCK.exec(text); if (!m) throw new Error('the page has no paper-data block'); return m[1]; }
    return text;
  }
  // The register this browser accepted last. A page opened afresh has no register on screen to compare with; this is what it compares a new register with (and shows, when the new one is held back or damaged).
  const KEPT_KEY = 'mt4dash-paper-last-good';
  function kept() {
    if (S.base !== undefined) return S.base;
    S.base = null;
    try {
      const v = JSON.parse(localStorage.getItem(KEPT_KEY) || 'null');
      if (v && typeof v.raw === 'string') S.base = { data: clean(JSON.parse(v.raw)), raw: v.raw, savedAt: Number(v.savedAt) || 0, meta: v.meta && typeof v.meta === 'object' ? { name: str(v.meta.name), modified: str(v.meta.modified), source: str(v.meta.source) } : {} };
    } catch (e) { S.base = null; try { localStorage.removeItem(KEPT_KEY); } catch (e2) { /* storage unavailable */ } }   // a kept register that is not valid any more (damaged, dated ahead of the clock) is dropped, never trusted
    return S.base;
  }
  function keep(data, json, meta) {
    S.base = { data, raw: json, savedAt: Date.now(), meta: { name: str(meta && meta.name), modified: str(meta && meta.modified), source: str(meta && meta.source) } };
    try { localStorage.setItem(KEPT_KEY, JSON.stringify({ raw: json, savedAt: S.base.savedAt, meta: S.base.meta })); } catch (e) { /* storage unavailable or full: the memory is optional */ }
  }
  function adopt() {   // nothing on screen: show the register this browser kept, labelled as such (with the file it came from and when it was built)
    const b = S.data ? null : kept(); if (!b) return;
    S.data = b.data; S.raw = b.raw; S.meta = { name: b.meta.name || 'the register this browser kept', modified: b.meta.modified, source: "this browser's memory", cached: true, savedAt: b.savedAt, readAt: Date.now() };
  }
  // What the file says about itself. A variant has a control, a control has none, an experiment and its control share group and chart, and the partner lists the file carries agree with its comparison assignments.
  // Each finding has a kind and a key; one the register to compare with already had is not reported again (the owner accepted it), so a design that deviates on purpose asks for one click, not one a day.
  function selfIssues(d) {
    const out = [], all = [...d.main, ...d.archive], byId = new Map(all.map((r) => [r.id, r])), derived = new Map();
    for (const r of all) if (r.comparison) { if (!derived.has(r.comparison)) derived.set(r.comparison, []); derived.get(r.comparison).push(r.id); }
    for (const r of all) {
      if (r.role === 'Variant' && !r.comparison) out.push({ kind: 'novar', key: r.id, item: r.id });
      if (r.role === 'Control' && r.comparison) out.push({ kind: 'ctlcmp', key: r.id + '>' + r.comparison, item: r.id + ' → ' + r.comparison });
      const tg = r.comparison && byId.get(r.comparison);
      if (tg && (tg.group !== r.group || tg.chart !== r.chart)) out.push({ kind: 'cross', key: r.id + '>' + r.comparison, item: r.id + ' → ' + r.comparison });
      if (r.comparison) { let cur = r, hops = 0; while (cur.comparison && byId.get(cur.comparison) && hops++ < 50) cur = byId.get(cur.comparison); if (cur.role !== 'Control') out.push({ kind: 'noroot', key: r.id + '>' + cur.id, item: r.id + ' → ' + cur.id }); }
      if (r.filePartners && r.filePartners.slice().sort().join() !== (derived.get(r.id) || []).slice().sort().join()) out.push({ kind: 'partners', key: r.id, item: r.id });
    }
    if (d.states) { const st = {}; for (const r of d.main) st[r.status] = (st[r.status] || 0) + 1; if ([...new Set([...Object.keys(st), ...Object.keys(d.states)])].some((k) => (st[k] || 0) !== (d.states[k] || 0))) out.push({ kind: 'states', key: 'states', item: '' }); }
    const cc = d.checks.reduce((a, c) => a + (c.count || 0), 0); if (d.checks.length && cc !== d.main.length) out.push({ kind: 'checksum', key: 'checksum', item: cc + ' IDs but it has ' + d.main.length + ' rows' });
    return out;
  }
  // Reasons to hold a valid register back. With a register to compare with (on screen, or kept by this browser) it must not lose or change anything that identifies an experiment, and it must not be older.
  // Without one, the file is only checked against itself.
  function holdBack(n, p) {
    const out = [], few = (a) => a.slice(0, 3).join(', ') + (a.length > 3 ? ', …' : ''), s = (c) => (c > 1 ? 's' : ''), are = (c) => (c > 1 ? 'are' : 'is');
    const rowsOf2 = (d) => [...d.main, ...d.archive], idsN = new Set(rowsOf2(n).map((r) => r.id));
    if (p) {
      const lost = rowsOf2(p).map((r) => r.id).filter((id) => !idsN.has(id));
      if (lost.length) out.push(lost.length + ' paper ID' + s(lost.length) + ' of the register on screen ' + are(lost.length) + ' missing (' + few(lost) + ')');
      if (n.createdMs < p.createdMs) out.push('it was built ' + fmtTime(n.createdMs) + ' UTC, before the register on screen (' + fmtTime(p.createdMs) + ' UTC)');
      else if (n.createdMs === p.createdMs) out.push('it has the snapshot time of the register on screen but other content');
      if (vnum(n.version) < vnum(p.version)) out.push('its version ' + n.version + ' is older than ' + p.version);
      for (const [k, label] of [['session', 'session target'], ['week', 'week']]) if (/^\d{4}-\d{2}-\d{2}$/.test(n[k]) && /^\d{4}-\d{2}-\d{2}$/.test(p[k]) && n[k] < p[k]) out.push('its ' + label + ' (' + n[k] + ') is earlier than the register on screen (' + p[k] + ')');
      if (n.currency !== p.currency) out.push('its currency is ' + n.currency + ', the register on screen shows ' + p.currency);
      const gone = [['checks', 'checks'], ['coverage', 'feed checks'], ['conclusions', 'findings'], ['scenarios', 'portfolio cases'], ['scenarioForward', 'forward portfolio cases'], ['studies', 'studies'], ['sources', 'source files']].filter(([k]) => p[k].length && !n[k].length).map(([, l]) => l);
      if (gone.length) out.push('it has no ' + gone.join(' and no ') + ', the register on screen has');
      // what is still there must be all of it: the IDs of the feed checks, the check groups, the findings, studies, portfolio cases and source files of the register on screen
      const missing = (pa, na, key, one, many, ofAll) => { if (!pa.length || !na.length) return; const have = new Set(na.map(key)), lostK = pa.map(key).filter((x) => !have.has(x)); if (lostK.length) out.push(lostK.length + (ofAll ? ' of the ' + pa.length : '') + ' ' + (ofAll || lostK.length > 1 ? many : one) + ' of the register on screen ' + are(lostK.length) + ' missing (' + few(lostK) + ')'); };
      missing(p.coverage, n.coverage, (x) => x, 'feed-check ID', 'feed-check IDs', true);
      missing(p.checks, n.checks, (c) => c.name, 'check group', 'check groups');
      missing(p.conclusions, n.conclusions, (c) => c.name, 'finding', 'findings');
      missing(p.studies, n.studies, (a) => a[0], 'study', 'studies');
      missing(p.scenarios, n.scenarios, (r) => r.case + ' @ ' + r.cost, 'portfolio case', 'portfolio cases');
      missing(p.scenarioForward, n.scenarioForward, (r) => r.case + ' @ ' + r.cost, 'forward portfolio case', 'forward portfolio cases');
      missing(p.sources, n.sources, (a) => a[0], 'source file', 'source files');
      // an ID keeps its control, role, account, source, group, chart and title from one register to the next: a changed or removed assignment is a different experiment
      const pm = new Map(rowsOf2(p).map((r) => [r.id, r])), chg = [];
      for (const r of rowsOf2(n)) { const o = pm.get(r.id); if (!o) continue; for (const [f, label] of [['comparison', 'comparison'], ['role', 'role'], ['account', 'account'], ['source', 'source'], ['group', 'group'], ['chart', 'chart'], ['title', 'title']]) if (o[f] !== r[f]) chg.push(r.id + ': ' + label + ' ' + (o[f] || 'none') + ' → ' + (r[f] || 'none')); }
      if (chg.length) out.push(chg.length + ' assignment' + s(chg.length) + ' changed or removed (' + few(chg) + ')');
      const nm = new Map(rowsOf2(n).map((r) => [r.id, r])), noRep = rowsOf2(p).filter((r) => r.replay && nm.has(r.id) && !nm.get(r.id).replay).map((r) => r.id);
      if (noRep.length) out.push(noRep.length + ' ID' + s(noRep.length) + ' lost the historical replay ' + (noRep.length > 1 ? 'they' : 'it') + ' had (' + few(noRep) + ')');
    }
    const had = new Set(p ? selfIssues(p).map((i) => i.kind + ':' + i.key) : []), fresh = selfIssues(n).filter((i) => !had.has(i.kind + ':' + i.key)), of = (k) => fresh.filter((i) => i.kind === k).map((i) => i.item), c = (k) => of(k).length;
    if (c('novar')) out.push(c('novar') + ' variant' + s(c('novar')) + ' ' + (c('novar') > 1 ? 'have' : 'has') + ' no control (' + few(of('novar')) + ')');
    if (c('ctlcmp')) out.push(c('ctlcmp') + ' control' + s(c('ctlcmp')) + ' ' + (c('ctlcmp') > 1 ? 'compare' : 'compares') + ' with another experiment (' + few(of('ctlcmp')) + ')');
    if (c('cross')) out.push(c('cross') + ' experiment' + s(c('cross')) + ' ' + (c('cross') > 1 ? 'compare' : 'compares') + ' with one of another group or chart (' + few(of('cross')) + ')');
    if (c('noroot')) out.push(c('noroot') + ' experiment' + s(c('noroot')) + ' ' + (c('noroot') > 1 ? 'do' : 'does') + ' not reach a control through its comparisons (' + few(of('noroot')) + ')');
    if (c('partners')) out.push('the partner lists of ' + c('partners') + ' ID' + s(c('partners')) + ' do not match the comparison assignments of the file (' + few(of('partners')) + ')');
    if (c('states')) out.push('its status counts do not match its rows');
    if (c('checksum')) out.push('its checks cover ' + of('checksum')[0]);
    return out;
  }
  function ingest(text, meta, opt) {
    try {
      if (typeof text !== 'string' || text.length > MAX_BYTES) throw new Error('the file is larger than 5 MB');
      const json = extract(text, meta && meta.name), next = clean(JSON.parse(json)), base = S.data ? null : kept();
      if ((S.data && json === S.raw) || (base && json === base.raw)) {   // the register on screen, or the one this browser accepted last, served again
        S.meta = Object.assign({ readAt: Date.now() }, meta || {}); S.error = ''; S.held = null; if (!S.data) { S.data = next; S.raw = json; } refresh(); return;
      }
      const why = opt && opt.force ? [] : holdBack(next, S.data || (base && base.data));
      if (why.length) {
        adopt(); S.held = { text, meta: meta || {} };
        S.error = 'The new paper register was held back: ' + why.join('; ') + '. ' + (S.data ? 'The last good copy (built ' + fmtTime(S.data.createdMs) + ' UTC) stays on screen.' : 'Nothing is shown from it unless you accept it.');
        refresh(); return;
      }
      S.data = next; S.raw = json; S.meta = Object.assign({ readAt: Date.now() }, meta || {}); S.error = ''; S.held = null; keep(next, json, S.meta);
    } catch (e) {
      S.held = null; adopt();
      S.error = e && e.unverified ? e.message + (S.data ? ' The last verified copy (built ' + fmtTime(S.data.createdMs) + ' UTC) stays on screen.' : ' Nothing from this file is shown.') : 'The paper file could not be used (' + ((e && e.message) || 'error') + ').' + (S.data ? ' The last good copy stays on screen.' : '');
    }
    refresh();
  }
  const refresh = () => { try { if (state.tab === 'paper') renderTab(); } catch (e) { /* display only */ } };
  async function loadRecord(rec, elsewhere) {
    const key = rec.id + '@' + rec.modifiedTime + '#' + (rec.fileSize || '');
    if (key === S.seen || S.loading) return;
    S.loading = true;
    try {
      if (Number(rec.fileSize) > MAX_BYTES) throw new Error('the file is larger than 5 MB');
      const text = await driveText(rec);
      ingest(text, { name: rec.title, modified: rec.modifiedTime, size: rec.fileSize, source: elsewhere ? 'Google Drive (found by name outside the dashboard folder)' : 'Google Drive' });
      if (!S.error) S.seen = key;    // an unreadable revision is tried again on the next refresh (the download is cached, so this is cheap)
    } catch (e) { S.held = null; adopt(); S.error = 'The paper file could not be read (' + ((e && e.message) || 'error') + ').' + (S.data ? (S.meta && S.meta.cached ? ' The register this browser kept (built ' + fmtTime(S.data.createdMs) + ' UTC) is shown instead.' : ' The last good copy stays on screen.') : ''); }
    finally { S.loading = false; refresh(); }
  }
  // the register is not always in the dashboard folder: the newest file of that name anywhere in the Drive is used then (two exact-name searches; nothing else is touched)
  async function findElsewhere() {
    if (S.searching) return; S.searching = true;
    try {
      const found = [];
      const ask = async (t) => { const q = { query: "title = '" + t + "'", pageSize: 10, excludeContentSnippets: true }; try { return await driveCall('search_files', Object.assign({ orderBy: 'modifiedTime desc' }, q)); } catch (e) { return await driveCall('search_files', q); } };   // newest first when the connector can sort, else as it comes
      for (const t of NAMES) { const r = await ask(t); for (const f of (r.files || [])) if (f && NAME.test(f.title || '') && !f.trashed) found.push(f); }
      found.sort((a, b) => String(b.modifiedTime || '').localeCompare(String(a.modifiedTime || '')));
      S.elsewhere = !!found[0]; S.copies = found.length;
      if (found[0]) await loadRecord(found[0], true);
    } catch (e) { S.held = null; adopt(); S.error = 'Google Drive could not be searched for the register (' + ((e && e.message) || 'error') + ').' + (S.data ? (S.meta && S.meta.cached ? ' The register this browser kept (built ' + fmtTime(S.data.createdMs) + ' UTC) is shown instead.' : ' The last good copy stays on screen.') : ''); } finally { S.searching = false; refresh(); }
  }
  // called with the folder listing of every Drive refresh: rec = the newest register file of the dashboard folder, or null when the folder has none
  function onListing(rec, copies) {
    S.listed = rec || null; S.checked = Date.now();
    if (rec) { S.elsewhere = false; S.copies = copies || 0; loadRecord(rec, false); } else { S.copies = 0; refresh(); findElsewhere(); }
  }
  async function fromHandle(h) {
    try {
      const f = await h.getFile(), key = 'h@' + f.lastModified + '#' + f.size; if (key === S.seen) return;
      if (S.meta && S.meta.source === 'the data folder' && Number.isFinite(S.meta.lastModified) && f.lastModified <= S.meta.lastModified) return;   // two copies in the folder tree: the newest wins and keeps winning
      if (f.size > MAX_BYTES) throw new Error('the file is larger than 5 MB');
      const t = await f.text(); ingest(t, { name: f.name, modified: new Date(f.lastModified).toISOString(), lastModified: f.lastModified, size: f.size, source: 'the data folder' }); if (!S.error) S.seen = key;
    }
    catch (e) { S.held = null; S.error = 'The paper file could not be read (' + ((e && e.message) || 'error') + ').'; refresh(); }
  }
  async function fromFile(f) {
    try { if (f.size > MAX_BYTES) throw new Error('the file is larger than 5 MB'); ingest(await f.text(), { name: f.name, modified: new Date(f.lastModified).toISOString(), size: f.size, source: 'a file picked by hand' }); }
    catch (e) { S.held = null; S.error = 'The paper file could not be read (' + ((e && e.message) || 'error') + ').'; refresh(); }
  }
  /* ---------------- display ---------------- */
  const fmtAmt = (v) => (isNum(v) ? money(v) : '–');
  const fmtInt = (v) => (isNum(v) ? v.toLocaleString('en-US') : '–');
  const sgn = (v) => (isNum(v) ? (v < 0 ? 'neg' : v > 0 ? 'pos' : '') : 'muted');
  const BAD = new Set(['GAPS', 'GAP', 'NO FEED', 'ERROR', 'MISSING', 'STALE']), AMBER = new Set(['WAIT', 'NO PAIRS', 'PROVISIONAL', 'NO TRADES']);
  const VIEWS = [['main', 'Register'], ['coverage', 'Feed checks'], ['week', 'Friday review'], ['history', 'Historical results'], ['archive', 'Offline archive'], ['scenarios', 'Portfolio'], ['studies', 'Other studies'], ['guide', 'How it works']];
  const metrics = (r, hist) => { const m = hist ? r.replay : r.forward; return m || { closed: null, open: null, net: null, floating: null, drawdown: null }; };
  const scenRows = () => (S.data.scenarioForward.length ? S.data.scenarioForward : S.data.scenarios);
  function rowsOf(view) {
    const D = S.data, by = new Map([...D.main, ...D.archive].map((r) => [r.id, r]));
    if (view === 'scenarios') return scenRows().map((r) => Object.assign({}, r));
    const hist = view === 'history' || view === 'archive', list = view === 'history' ? D.main.filter((r) => r.replay) : view === 'archive' ? D.archive : D.main;
    return list.map((r) => {
      const v = metrics(r, hist), c = by.get(r.comparison);
      const delta = view === 'history' && isNum(v.net) && c && c.replay && isNum(c.replay.net) && r.window === c.window ? +(v.net - c.replay.net).toFixed(6) : null;
      return Object.assign({}, r, v, { delta });
    });
  }
  function colsOf(view) {
    const c = (key, label, o) => Object.assign({ key, label }, o || {});
    if (view === 'scenarios') { const k = [c('case', 'Policy'), c('cost', 'Costs'), c('id', 'Linked ID'), c('closed', 'Closed trades', { num: 1, int: 1 }), c('open', 'Open', { num: 1, int: 1 }), c('net', 'Profit (net)', { num: 1, amt: 1 }), c('floating', 'Floating P/L', { num: 1, amt: 1 }), c('drawdown', 'Drawdown', { num: 1, amt: 1 })]; if (S.data.scenarioForward.length) k.push(c('skip_status', 'Skip test')); return k.concat([c('skipped', 'Skipped', { num: 1, int: 1 }), c('skipped_net', 'Skipped net', { num: 1, amt: 1 }), c('excluding_worst', 'Excl. worst', { num: 1, amt: 1 }), c('missing_minutes', 'Gap min', { num: 1, int: 1 })]); }
    const hist = view === 'history' || view === 'archive';
    const cols = [c('id', 'Paper ID', { kind: 'id' }), c('title', 'Experiment', { kind: 'title' }), c('account', 'Source account'), c('source', 'Source / strategy', { kind: 'source' }), c('comparison', 'Control / compare with', { kind: 'cmp' }), hist ? c('window', 'Replay window') : c('status', 'Status / last evidence', { kind: 'status' }),
      c('closed', view === 'archive' ? 'Count' : 'Closed trades', { num: 1, int: 1 }), c('open', 'Open', { num: 1, int: 1 }), c('net', 'Profit (net)', { num: 1, amt: 1 }), c('floating', 'Floating P/L', { num: 1, amt: 1 }), c('drawdown', 'Drawdown', { num: 1, amt: 1 })];
    if (view === 'history') cols.push(c('delta', 'Δ net vs control', { num: 1, amt: 1 }));
    cols.push(c('verdict', 'Friday verdict'));
    return cols;
  }
  const hay = (r) => [r.id, r.title, r.comparison, r.source, r.chart, r.account, r.group, r.rule, r.case, r.cost, r.verdict].join(' ').toLowerCase();
  const filtersOf = (view) => (view === 'scenarios' ? [['cost', 'All costs']] : view === 'main' ? [['group', 'All groups'], ['role', 'All roles'], ['status', 'All states'], ['previous', 'Roster history'], ['verdict', 'All verdicts']] : [['group', 'All groups'], ['role', 'All roles'], ['window', 'All windows'], ['verdict', 'All verdicts']]);
  function visibleRows(view) {
    const q = S.q.trim().toLowerCase(), fl = filtersOf(view);
    let rows = rowsOf(view).filter((r) => fl.every(([k]) => !S.f[view + '|' + k] || S.f[view + '|' + k] === r[k]) && (!q || hay(r).includes(q)));
    const st = S.sort[view];
    if (st) rows.sort((a, b) => { const x = a[st.key], y = b[st.key]; const nx = x === null || x === undefined || x === '', ny = y === null || y === undefined || y === ''; if (nx || ny) return nx && ny ? 0 : nx ? 1 : -1; return st.dir * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true })); });
    return rows;
  }
  function fileLine() {
    const m = S.meta || {}, d = S.data, p = [];
    if (d) p.push('Register ' + d.version + (d.scope ? ' · ' + d.scope : ''), 'snapshot built ' + (Number.isFinite(d.createdMs) ? fmtTime(d.createdMs) + ' UTC' : 'at an unreadable time'));
    if (d && REF_ID) p.push('checked against reference ' + REF_ID + ' (' + Object.keys(REF.identities).length + ' IDs)');
    if (m.name) p.push('file ' + m.name + (m.modified ? ' · changed ' + String(m.modified).replace('T', ' ').slice(0, 19) + ' UTC' : '') + ' · from ' + (m.source || '?'));
    if (Number.isFinite(S.checked)) p.push('last Drive check ' + fmtTime(S.checked) + ' UTC');
    return p.join(' · ');
  }
  function saveText(name, text, type) {
    const blob = new Blob([text], { type });
    if (DOWNLOADS) { DOWNLOADS.save({ filename: name, data: blob }).catch((e) => { const code = e && e.code; if (code === 'declined') return; flash('This view cannot save files (' + (code || 'error') + ').'); }); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const quote = (x) => { let s = String(x === null || x === undefined ? '' : x); if (typeof x === 'string' && /^\s*[=+@-]/.test(s)) s = "'" + s; return csvCell(s); };
  function exportCsv(view, rows) {
    const hist = view === 'history' || view === 'archive', D = S.data;
    const fields = view === 'scenarios' ? Object.keys(rows[0] || scenRows()[0] || { case: 1 }) : ['id', 'group', 'role', 'title', 'comparison', 'account', 'source', 'chart', 'status', 'through', 'previous', 'basis', 'window', 'closed', 'open', 'net', 'floating', 'drawdown', 'delta', 'rule', 'evidence', 'friday', 'verdict', 'file'];
    const head = fields.concat(['Register version', 'Snapshot built']);
    const lines = [head.map(quote).join(',')].concat(rows.map((r) => fields.map((f) => (f === 'basis' ? (hist ? (r.replay ? 'Historical' : 'Protocol') : r.basis || 'Forward') : f === 'window' && !hist ? '' : r[f])).concat([D.version, D.created]).map(quote).join(',')));
    saveText('paper_' + view + '.csv', '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8');
  }
  function dialog() {
    let dlg = document.getElementById('pxDlg');
    if (!dlg) { dlg = el('dialog', { id: 'pxDlg', class: 'px-dlg' }); dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }); document.body.appendChild(dlg); }
    return dlg;
  }
  function statusBadge(s) { return el('span', { class: 'badge' + (BAD.has(s) ? ' px-bad' : AMBER.has(s) ? ' stale' : '') }, s); }
  function detail(id) {
    const D = S.data, by = new Map([...D.main, ...D.archive].map((r) => [r.id, r])), r = by.get(id); if (!r) return;
    const dlg = dialog(); dlg.textContent = '';
    const top = el('div', { class: 'px-top' }); top.appendChild(el('span', { class: 'muted' }, r.group + '  /  ' + id));
    const close = el('button', { type: 'button', class: 'btn small' }, 'Close ×'); close.addEventListener('click', () => dlg.close()); top.appendChild(close); dlg.appendChild(top);
    dlg.appendChild(el('h2', null, r.title));
    const line = el('p'); line.appendChild(statusBadge(r.status)); line.appendChild(document.createTextNode('  ' + r.role + ' · ' + r.previous)); dlg.appendChild(line);
    const sec = (h, t) => { dlg.appendChild(el('h3', null, h)); dlg.appendChild(el('p', null, t)); };
    sec('Source', r.chart + ' · ' + (r.account || 'HOME file data') + '\n' + r.source); sec('Comparison', r.rule);
    const links = el('div', { class: 'px-links' });
    for (const k of [r.comparison].concat(r.partners || []).filter(Boolean)) { const t = by.get(k); const b = el('button', { type: 'button', class: 'btn small' }, k + (t ? ' · ' + t.title : '')); b.addEventListener('click', () => detail(k)); links.appendChild(b); }
    dlg.appendChild(links);
    const box = (title, m, fills) => {
      const w = el('div', { class: 'px-well' }); w.appendChild(el('b', null, title)); const p = el('p');
      if (!m) p.textContent = 'No verified score in this snapshot.';
      else { for (const [lab, v] of [['Net', m.net], ['Floating', m.floating], ['Drawdown', m.drawdown]]) { p.appendChild(document.createTextNode(lab + ' ')); p.appendChild(el('b', { class: sgn(v) }, fmtAmt(v))); p.appendChild(document.createTextNode('   ·   ')); } p.appendChild(document.createTextNode(fmtInt(m.closed) + (fills ? ' fills' : ' closed') + '   ·   ' + fmtInt(m.open) + ' open')); }
      w.appendChild(p); dlg.appendChild(w);
    };
    if (r.previous !== 'Archive only') box((note('basketPrefix') && r.id.startsWith(note('basketPrefix')) ? 'Matched baskets · before swap · ' : 'Forward observation · ') + D.currency, r.forward, false);
    if (r.replay) box('Historical · ' + r.window, r.replay, r.group === 'Entry delay');
    if (r.details.length) { const w = el('div', { class: 'px-well' }); for (const [k, v] of r.details) { const p = el('p'); p.appendChild(document.createTextNode(k.replace(/_/g, ' ') + '   ')); p.appendChild(el('b', null, v)); w.appendChild(p); } dlg.appendChild(w); }
    sec('Evidence', [r.basis, r.through].filter(Boolean).join(' · ') + (r.basis || r.through ? '\n' : '') + r.evidence);
    const dv = (x) => (isNum(x) ? x.toLocaleString('en-US') : '–'), dg = r.diagnostic; if (dg) { const w = el('div', { class: 'px-well' }); w.appendChild(el('p', null, 'Seen ' + dv(dg.seen) + ' · Skipped ' + dv(dg.skipped) + ' · In ' + dv(dg.entered) + ' · Out ' + dv(dg.exited) + '\nGaps ' + dv(dg.gap_rows) + ' · Invalid ' + dv(dg.invalid) + ' · Gross exit P/L ' + (isNum(dg.exit_gross) ? money(dg.exit_gross) : '–'))); dlg.appendChild(w); }
    sec('Friday review', r.friday); { const b = el('p'); b.appendChild(el('b', null, 'Friday verdict: ' + r.verdict)); dlg.appendChild(b); }
    dlg.appendChild(el('small', { class: 'muted' }, 'Source file  ' + r.file));
    if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0;
  }
  function idCell(td, r) { const b = el('button', { type: 'button', class: 'px-link' }, r.id); b.addEventListener('click', (e) => { e.stopPropagation(); detail(r.id); }); td.appendChild(b); if (r.role) td.appendChild(el('small', { class: 'muted px-sub' }, r.role)); }
  function drawTable(host, view) {
    host.textContent = ''; const cols = colsOf(view), rows = visibleRows(view), all = rowsOf(view).length;
    const bar = el('div', { class: 'toolbar' }); bar.appendChild(el('span', { class: 'muted' }, rows.length.toLocaleString('en-US') + ' of ' + all.toLocaleString('en-US') + ' rows'));
    const ex = el('button', { type: 'button', class: 'btn small' }, 'Export CSV'); ex.addEventListener('click', () => exportCsv(view, rows)); bar.appendChild(ex);
    const js = el('button', { type: 'button', class: 'btn small', title: 'The register exactly as the page read it' }, 'Download full JSON'); js.addEventListener('click', () => saveText('paper_experiments_' + (S.data.created || '').slice(0, 10) + '.json', S.raw, 'application/json')); bar.appendChild(js);
    host.appendChild(bar);
    const wrap = el('div', { class: 'tablewrap' }), tbl = el('table'), hr = el('tr'), st = S.sort[view];
    for (const c of cols) { const th = el('th', { class: c.num ? 'num' : '' }, c.label); if (st && st.key === c.key) th.appendChild(el('span', { class: 'arrow' }, st.dir === 1 ? ' ▲' : ' ▼')); th.addEventListener('click', () => { const cur = S.sort[view]; S.sort[view] = { key: c.key, dir: cur && cur.key === c.key ? -cur.dir : (c.num ? -1 : 1) }; drawTable(host, view); }); hr.appendChild(th); }
    const thead = el('thead'); thead.appendChild(hr); tbl.appendChild(thead); const tb = el('tbody');
    for (const r of rows) {
      const tr = el('tr', view === 'scenarios' ? {} : { class: 'click' }); if (view !== 'scenarios') tr.addEventListener('click', () => detail(r.id));
      for (const c of cols) {
        const td = el('td', { class: c.num ? 'num' : '' }), v = r[c.key];
        if (c.kind === 'id') idCell(td, r); else if (c.kind === 'title') { td.appendChild(el('b', null, r.title)); td.appendChild(el('small', { class: 'muted px-sub' }, r.group)); td.className = 'px-name'; }
        else if (c.kind === 'source') { td.appendChild(document.createTextNode(r.source)); td.appendChild(el('small', { class: 'muted px-sub' }, r.chart)); td.className = 'px-source'; }
        else if (c.kind === 'cmp') { if (r.comparison) { const b = el('button', { type: 'button', class: 'px-link' }, r.comparison); b.addEventListener('click', (e) => { e.stopPropagation(); detail(r.comparison); }); td.appendChild(b); } else td.appendChild(document.createTextNode(r.partners && r.partners.length ? r.partners.length + ' linked' : r.role === 'External ref.' ? 'Source' : '–')); }
        else if (c.kind === 'status') { td.appendChild(statusBadge(v)); td.appendChild(el('small', { class: 'muted px-sub' }, r.through || 'No timestamp')); }
        else if (c.amt) { td.appendChild(el('span', { class: sgn(v) }, fmtAmt(v))); }
        else if (c.int) td.appendChild(el('span', { class: isNum(v) ? '' : 'muted' }, fmtInt(v)));
        else if (c.key === 'case') td.appendChild(el('b', null, str(v).replace(/_/g, ' ')));
        else td.textContent = v === '' || v === null || v === undefined ? '–' : String(v);
        tr.appendChild(td);
      }
      tb.appendChild(tr);
    }
    if (!rows.length) { const tr = el('tr'), td = el('td', { colspan: String(cols.length), class: 'muted' }, 'No matching entries. Reset the filters to see all rows.'); tr.appendChild(td); tb.appendChild(tr); }
    tbl.appendChild(tb); wrap.appendChild(tbl); host.appendChild(wrap);
    host.appendChild(el('p', { class: 'hint' }, view === 'scenarios' ? 'Omitted trades must lose after costs, including after removing the worst loss. Check both halves separately. Missing minutes limit confidence.' : 'A dash means unavailable. A measured zero is shown as zero. A time under the status belongs to its source and does not certify fills. Shared sources and controls overlap, so totals across rows would double count trades. Amounts are in ' + S.data.currency + '. The filters above the tabs do not apply to this tab.'));
  }
  const counts = () => {
    const D = S.data, st = {}; for (const r of D.main) st[r.status] = (st[r.status] || 0) + 1;
    const scoredRows = D.main.filter((r) => r.forward && isNum(r.forward.net)).length;
    return { main: D.main.length, archive: D.archive.length, scen: scenRows().length, st, scored: D.scored !== null ? D.scored : scoredRows, noScore: D.main.filter((r) => !r.forward).length, withR: D.main.filter((r) => r.replay).length, controls: D.main.filter((r) => r.role === 'Control').length, cov: D.main.filter((r) => D.coverage.includes(r.id)).length };
  };
  // the next scheduled report: the day after the snapshot at 03:05 in the time zone the snapshot carries (the HOME task runs at 02:15)
  function nextReportMs(d) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T[^+\-Z]*([+-]\d{2}:\d{2}|Z)$/.exec(d.created); if (!m) return Number.isFinite(d.createdMs) ? d.createdMs + 36 * 3600000 : NaN;
    return Date.parse(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + 1)).toISOString().slice(0, 10) + 'T03:05:00' + m[4]);
  }
  function notices(host) {
    const D = S.data, note = (cls, t) => host.appendChild(el('div', { class: cls }, t));
    if (S.error) { const w = el('div', { class: 'warn' }, S.error); if (S.held) { w.appendChild(document.createTextNode(' ')); const b = el('button', { type: 'button', class: 'btn small' }, 'Use the new register anyway'); b.addEventListener('click', () => ingest(S.held.text, S.held.meta, { force: true })); w.appendChild(b); } host.appendChild(w); }
    if (D && D.errors.length) note('warn', 'Partial update · ' + D.errors.join(' / '));
    if (D) { const nx = nextReportMs(D); if (Number.isFinite(nx) && Date.now() > nx) note('warn', 'This register is older than the next scheduled report (due ' + fmtTime(nx) + ' UTC). The HOME task runs every morning at 02:15 and HOME must be signed in; or its output has not reached the Drive folder yet. The figures below are not newer than the snapshot time above.'); else if (!Number.isFinite(nx)) note('warn', 'The register has no readable build time, so its age cannot be checked.'); }
    if (D && S.listed === null && S.meta && /^Google Drive$/.test(S.meta.source)) note('warn', 'The register file is no longer in the dashboard folder; the copy read earlier is shown.');
    if (S.meta && /outside the dashboard folder/.test(S.meta.source || '')) note('hint', 'This register was found by name in another Drive folder, not in the dashboard folder (_DASHBOARD). If several copies exist the newest one is used.');
    if (S.copies > 1) note('hint', S.copies + ' files with a register name were found; the newest one is used.');
    if (D && !KNOWN.includes(D.version)) note('hint', 'Register version ' + D.version + ' was not tested with this tab (' + KNOWN.join(', ') + '). Check its figures against the register page.');
  }
  const card = (a, b, c2) => { const c = el('div', { class: 'card' }); c.appendChild(el('div', { class: 'muted' }, a)); c.appendChild(el('h3', null, b)); c.appendChild(el('p', null, c2)); return c; };
  // The explanatory sentences of the owner's R77 register page. They are shown only for R77 registers: a later version may say something else,
  // and then only the generic text and what the file itself says on every row are shown.
  const NOTES = { R77: {
    main: ' R50 counts baskets before swap.',
    archive: ' Entry protocols have no imported scores. Delay studies report filled trades. Sizing and exit studies use sampled drawdown.',
    amounts: ' R70 tracks the current phase. R69 risk spans all available marks, while its net uses complete eligible weeks. R50 excludes swap. Only gross results are available for the four older trial observers.',
    week: 'Review Live1 and the FTMO copier first. ',
    friday: ' The complete CSV and dated review are also written under Friday_Review/Paper.',
    basketPrefix: '261250' } };
  const note = (k) => ((S.data && NOTES[S.data.version]) || {})[k] || '';
  const distinct = (rows, k) => new Set(rows.map((r) => r[k]).filter(Boolean)).size;
  function introOf(view) {
    const D = S.data;
    if (view === 'main') return 'Select an ID for its rule, source, time window and Friday decision. Figures use different observation periods.' + note('main') + ' A dash means no eligible value.';
    if (view === 'history') return 'Compare each variant with its own control in the same window. Replays of different windows are separate. These results do not establish forward performance.';
    if (view === 'archive') return 'These ' + D.archive.length + ' IDs are separate from the ' + D.main.length + ' in the register.' + note('archive');
    if (view === 'scenarios') {
      const rows = scenRows(); if (!rows.length) return 'This register has no portfolio cases.';
      const what = distinct(rows, 'case') + ' policies across ' + distinct(rows, 'cost') + ' cost settings', dl = [...new Set(rows.map((r) => r.delay_seconds).filter(isNum))];
      return D.scenarioForward.length ? 'Forward results' + (D.session ? ' through ' + D.session : '') + '. Compare ' + what + ' with 00_control at the same cost. The dated rehearsal remains available under Friday review.'
        : 'Historical rehearsal. Waiting for forward data: historical cases only. ' + what + '. No new paper IDs.' + (dl.length === 1 ? ' Each uses a ' + dl[0] + '-second delay.' : '') + ' All results are provisional.';
    }
    return '';
  }
  const tilesRow = (list) => { const kp = el('div', { class: 'kpis px-kpis' }); for (const [n, label, sub] of list) { const t = el('div', { class: 'tile' }); t.appendChild(el('div', { class: 'label' }, label)); t.appendChild(el('div', { class: 'value' }, n)); t.appendChild(el('div', { class: 'note' }, sub)); kp.appendChild(t); } return kp; };
  function histTiles(D) {
    const by = new Map(); for (const r of D.main) if (r.replay) { const w = r.window || 'no window given'; by.set(w, (by.get(w) || 0) + 1); }
    const t = [...by.entries()].sort((a, b) => b[1] - a[1]).map(([w, n]) => [String(n), 'IDs replayed', w]);
    if (D.team && (isNum(D.team.net) || isNum(D.team.dd))) t.push([fmtAmt(D.team.net), 'Team net', 'Shared book · ' + fmtInt(D.team.closed) + ' closes'], [fmtAmt(D.team.dd), 'Team drawdown', 'Shared book · annual replay']);
    return t;
  }
  // the feed checks: the rows the register lists in "coverage", the ones with the same group, account, status, evidence and details shown as one card
  function coverageView(body) {
    const D = S.data, ids = new Set(D.coverage), rows = D.main.filter((r) => ids.has(r.id)), groups = new Map();
    for (const r of rows) { const key = [r.group, r.account, r.status, r.evidence, JSON.stringify(r.details)].join('|'); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(r); }
    body.appendChild(el('h2', null, 'Feed checks · ' + rows.length + ' paper IDs'));
    body.appendChild(el('p', { class: 'hint' }, (D.week ? 'Week ending ' + D.week + '. ' : '') + 'Multiple IDs can share a recorder. The subsets below include only paired decisions or periods ending with both sides flat. Ignore partial results when ranking full weeks. Gross results exclude costs.'));
    const g = el('div', { class: 'px-cards' });
    for (const list of groups.values()) {
      const r = list[0], c = el('div', { class: 'card' });
      c.appendChild(el('div', { class: 'muted' }, r.status + ' · ' + list.length + ' ID' + (list.length > 1 ? 's' : '')));
      c.appendChild(el('h3', null, r.group + ' · ' + (r.account || 'HOME file data')));
      c.appendChild(el('p', null, list.length === 1 ? r.title : r.verdict));
      c.appendChild(el('p', null, r.evidence));
      for (const [k, v] of r.details) { const p = el('p'); p.appendChild(el('b', null, k)); p.appendChild(document.createTextNode(' · ' + v)); c.appendChild(p); }
      const idp = el('p'); list.forEach((x, i) => { if (i) idp.appendChild(document.createTextNode(' · ')); const b = el('button', { type: 'button', class: 'px-link' }, x.id); b.addEventListener('click', () => detail(x.id)); idp.appendChild(b); }); c.appendChild(idp);
      g.appendChild(c);
    }
    body.appendChild(g);
  }
  function weekView(body) {
    const D = S.data;
    body.appendChild(el('h2', null, (D.stage || 'Review') + (D.week ? ' · week ending ' + D.week : '')));
    body.appendChild(el('p', { class: 'hint' }, note('week') + 'Friday morning covers completed sessions through Thursday. Saturday checks Friday data. A timestamp belongs to its source and does not certify fills.'));
    if (D.decision) body.appendChild(el('p', null, 'Decision: ' + D.decision));
    const g = el('div', { class: 'px-cards' });
    for (const x of D.checks) g.appendChild(card(x.name, (isNum(x.count) ? x.count : '–') + ' IDs · ' + x.basis, x.states.map(([k, n]) => n + ' ' + k).join(' · ') + '. Latest group evidence ' + (x.latest || 'pending') + '.'));
    body.appendChild(g);
    if (D.conclusions.length) { body.appendChild(el('h2', null, 'Findings and next checks')); const g2 = el('div', { class: 'px-cards' }); for (const c of D.conclusions) g2.appendChild(card('Next check', c.name, c.note)); body.appendChild(g2); }
    if (D.teamForward) body.appendChild(el('p', null, 'Shared HOME team · net ' + fmtAmt(D.teamForward.net) + ' · floating ' + fmtAmt(D.teamForward.float) + ' · drawdown ' + fmtAmt(D.teamForward.dd)));
    body.appendChild(el('h2', null, 'Decision rule'));
    body.appendChild(el('p', null, 'Require higher net after costs and lower equity drawdown on fresh matching observations. Skipped trades must lose after costs in both halves and after excluding the worst loss. Review incomplete periods separately.'));
    if (D.handoff) body.appendChild(el('p', null, D.handoff));
    const bt = el('button', { type: 'button', class: 'btn small' }, 'Export historical portfolio CSV'); bt.addEventListener('click', () => { const rows = D.scenarios, keys = Object.keys(rows[0] || { case: 1 }); saveText('paper_rehearsal.csv', '\uFEFF' + [keys.map(quote).join(',')].concat(rows.map((r) => keys.map((k) => r[k]).map(quote).join(','))).join('\r\n'), 'text/csv;charset=utf-8'); }); body.appendChild(bt);
  }
  function guideView(body) {
    const D = S.data, g = el('div', { class: 'px-cards' });
    const groups = D.checks.length ? ' Groups checked: ' + D.checks.map((x) => x.name + ' (' + (isNum(x.count) ? x.count : '–') + ' IDs)').join('; ') + '.' : '';
    g.appendChild(card('01 · Daily at 02:15', 'One HOME task', 'Every morning at 02:15 HOME time the existing HOME task checks all ' + D.main.length + ' paper IDs and writes all ' + D.main.length + ' results together.' + groups + ' HOME must be signed in. A missed start can run later.'));
    g.appendChild(card('02 · This tab', 'How it reaches the dashboard', 'The task leaves Paper_Experiments.html (or paper_experiments.json) in the dashboard\'s Drive folder. The dashboard looks for a new revision on every refresh (a page left open checks every 15 minutes) and shows the time of the snapshot above. A notice appears when the register is older than the next scheduled report. An unreadable file never replaces the last good one.'));
    g.appendChild(card('03 · Evidence', 'Each ID stays visible', 'WAIT means evidence is pending. NO FEED, STALE and GAPS flag missing or late records. ERROR means the check failed. NO PAIRS means no matching settlement. A zero is displayed only when measured. The IDs count research records, not active traders.'));
    g.appendChild(card('04 · Amounts', 'Compare like with like', 'Use matching dates and costs. Negative drawdown measures a decline from a peak.' + note('amounts') + ' The basis and the evidence of each row say what its figures cover. Amounts are in ' + D.currency + '.'));
    g.appendChild(card('05 · Friday', 'Decision evidence', 'The Friday review covers all groups and reports which checks need evidence.' + note('friday') + ' The ' + D.archive.length + ' offline IDs and earlier replays remain separate. The Portfolio view shows forward cases as soon as they are available.'));
    g.appendChild(card('06 · Sharing', 'Privacy and export', 'The register includes demo and trial account numbers: keep this dashboard private. Download full JSON for the complete register or export the filtered CSV. Join comparison to id and keep forward and replay separate. Never count paper entries as broker trades.'));
    if (REF_ID) g.appendChild(card('07 · Reference', 'Checked against a reviewed list', 'Before anything is shown, the register is compared with the reference list built into this dashboard release (' + REF_ID + '): the ' + Object.keys(REF.identities).length + ' paper IDs with their control, role, group, title, chart, account, source, source file, rule text and partner list, the ' + REF.coverage.length + ' feed-check IDs, the ' + REF.readers.length + ' reader groups, the portfolio cases and the currency. A register that differs is not shown and no click accepts it; the last verified copy stays on screen. The daily report cannot approve its own changes: new experiments or a changed rule need a new dashboard release with a reviewed list. The list does not check broker fills, the figures, or an expert advisor whose registered rule text did not change.'));
    body.appendChild(g);
    if (D.sources.length) { const c = el('div', { class: 'card' }); c.appendChild(el('h3', null, 'Source files of the HOME project')); const ul = el('ul'); for (const [a, b] of D.sources) { const li = el('li'); li.appendChild(el('b', null, a + '  ')); li.appendChild(el('code', null, b)); ul.appendChild(li); } c.appendChild(ul); body.appendChild(c); }
  }
  function render(host) {
    host.appendChild(el('h2', null, 'Paper experiments'));
    const D = S.data;
    host.appendChild(el('div', { class: 'sub' }, D ? fileLine() : 'Paper register of the HOME research project'));
    if (D && (D.stage || D.decision || D.errors.length)) host.appendChild(el('div', { class: 'sub' }, [D.stage ? 'Stage: ' + D.stage : '', D.decision ? 'Decision: ' + D.decision : '', D.week ? 'Week ending ' + D.week : '', D.session ? 'Session target ' + D.session : '', D.checks.length ? D.checks.length + ' checks' : '', D.errors.length + ' errors'].filter(Boolean).join(' · ')));
    notices(host);
    if (!D) {
      const msg = S.error ? '' : S.loading || S.searching ? 'Reading the paper register from Google Drive…' : S.listed === null ? 'No Paper_Experiments.html or paper_experiments.json was found in the dashboard folder or elsewhere in the Drive yet. The HOME task writes it every morning at 02:15; this tab reads it on every refresh (every 15 minutes while the page is open). You can also load the file by hand with Choose files.' + (kept() ? ' This browser still keeps the register built ' + fmtTime(kept().data.createdMs) + ' UTC; it is not shown because Google Drive has no register file.' : '') : S.listed === undefined ? 'The paper register has not been read yet. It is read together with the dashboard data from Google Drive, or from a Paper_Experiments.html / paper_experiments.json that you pick with Choose files or Choose folder.' : '';
      if (msg) host.appendChild(el('p', { class: 'hint' }, msg)); return;
    }
    const k = counts(); if (S.view === 'coverage' && !k.cov) S.view = 'main';
    host.appendChild(tilesRow([[String(k.main), 'IDs checked', k.controls + ' controls'], [String(k.scored), 'With scored closes', 'eligible net'], [String(k.noScore), 'Without a score', 'see the evidence'], [D.session ? D.session.slice(5) : '–', 'Session target', 'previous weekday'], [String(k.withR), 'With historical replay', 'own window per row'], [String(k.archive), 'Offline archive', D.archiveLabel || 'protocols, replays'], [String(k.scen), 'Portfolio cases', D.scenarioForward.length ? 'forward results' : 'historical rehearsal']]));
    { const sb = el('div', { class: 'toolbar' }); sb.appendChild(el('span', { class: 'muted' }, 'Status of the register:')); for (const [s2, n2] of Object.entries(k.st).sort()) { const b = statusBadge(s2); b.appendChild(document.createTextNode(' ' + n2)); sb.appendChild(b); } host.appendChild(sb); }
    const nav = el('div', { class: 'toolbar' });
    for (const [v, label] of VIEWS) { if (v === 'coverage' && !k.cov) continue; const b = el('button', { type: 'button', class: 'btn small' + (S.view === v ? ' on' : '') }, label + (v === 'main' ? ' · ' + k.main : v === 'coverage' ? ' · ' + k.cov : v === 'archive' ? ' · ' + k.archive : v === 'scenarios' ? ' · ' + k.scen : v === 'history' ? ' · ' + k.withR : '')); b.addEventListener('click', () => { S.view = v; renderTab(); }); nav.appendChild(b); }
    host.appendChild(nav);
    const body = el('div'), view = S.view;
    if (view === 'studies') {
      body.appendChild(el('p', { class: 'hint' }, 'Review notes without separate confirmed paper IDs. They do not count toward coverage or show that a test is running.'));
      const g = el('div', { class: 'px-cards' }); for (const [t, w, x] of D.studies) g.appendChild(card(t, w, x)); body.appendChild(g);
    } else if (view === 'guide') guideView(body);
    else if (view === 'week') weekView(body);
    else if (view === 'coverage') coverageView(body);
    else {
      if (view === 'history') { const ht = histTiles(D); if (ht.length) body.appendChild(tilesRow(ht)); }
      const intro = introOf(view); if (intro) body.appendChild(el('p', { class: 'hint' }, intro));
      const fl = filtersOf(view), bar = el('div', { class: 'controls' }), tableHost = el('div');
      const q = el('input', { type: 'search', placeholder: 'Search ID, account or strategy', 'aria-label': 'Search the register' }); q.value = S.q; q.addEventListener('input', () => { S.q = q.value; drawTable(tableHost, view); }); bar.appendChild(q);
      const list = rowsOf(view);
      for (const [key, label] of fl) {
        const sel = el('select', { 'aria-label': label }); sel.appendChild(el('option', { value: '' }, label));
        for (const v of [...new Set(list.map((r) => r[key]).filter(Boolean))].sort()) sel.appendChild(el('option', { value: v }, v));
        sel.value = S.f[view + '|' + key] || ''; sel.addEventListener('change', () => { S.f[view + '|' + key] = sel.value; drawTable(tableHost, view); }); bar.appendChild(sel);
      }
      const rs = el('button', { type: 'button', class: 'btn small' }, 'Reset'); rs.addEventListener('click', () => { S.q = ''; for (const k2 of Object.keys(S.f)) if (k2.startsWith(view + '|')) delete S.f[k2]; delete S.sort[view]; renderTab(); }); bar.appendChild(rs);
      body.appendChild(bar); body.appendChild(tableHost); drawTable(tableHost, view);
    }
    host.appendChild(body);
  }
  return { render, onListing, fromHandle, fromFile, ingest, NAME, state: S };
})();
