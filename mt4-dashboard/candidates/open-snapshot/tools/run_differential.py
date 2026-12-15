#!/usr/bin/env python3
"""Old builder vs staged builder on IDENTICAL FROZEN INPUTS, in separate directories (private staging; nothing outside <work> is written, the generation is read only).

  usage: python3 -I run_differential.py <old Build-DashboardData.ps1> <staged Build-DashboardData.ps1> <generation files dir> <work dir> <pwsh>

Inputs are built by make_frozen_inputs.py from one published generation (open rows and trades are the generation's own rows; the only synthetic lines are the valid dated flat reports of the HANDOFF and
the #END trailers). Each builder (its C# compiled unchanged by Run-Builder.ps1) runs in its own process and writes to its own output directory. Checks:
  D1  the two builder scripts differ only in the three hunks of Open-snapshot.patch (the closed-trade code is byte-identical)
  D2  closed trades: the published trade files of the two builders are byte-identical, and carry exactly the account + ticket + net of the generation's published files
  D3  open positions on the normal tree: the OLD builder reproduces the published open_now.csv.gz of the generation (it is the builder that wrote it); the STAGED builder differs on exactly the
      accounts of the HANDOFF (flat T9 / T2: later valid zero-row reports; evidence-only accounts: no authoritative report) and nowhere else
  D4  the staged selection equals an independent rule (latest written time per account, legacy by last_seen), output is identical when the input order is reversed, and the log names every selection
  D5  invalid inputs: the staged builder stops BEFORE writing anything and the previously published files stay byte-identical (rollback); the old builder's behaviour is reported for contrast
"""
import csv, gzip, hashlib, io, json, os, shutil, subprocess, sys, collections, difflib, re

old_b, new_b, gen, work, pwsh = sys.argv[1:6]
HERE = os.path.dirname(os.path.abspath(__file__))
if os.path.exists(work): shutil.rmtree(work)
os.makedirs(work)
sha = lambda p: hashlib.sha256(open(p, 'rb').read()).hexdigest()
res = []; fails = 0
def chk(name, ok, detail=''):
    global fails
    res.append(('PASS' if ok else 'FAIL', name, detail)); print(('PASS ' if ok else 'FAIL ') + name + ((' · ' + detail) if detail and not ok else ''))
    if not ok: fails += 1

# ---------- frozen inputs
base = os.path.join(work, 'frozen')
subprocess.run([sys.executable, '-I', os.path.join(HERE, 'make_frozen_inputs.py'), gen, base], check=True, stdout=subprocess.DEVNULL)
EXP = json.load(open(os.path.join(base, 'expected.json')))

def run(builder, tree, name, reverse=False, prepopulate=None, notrades=False):
    out = os.path.join(work, name, 'out'); os.makedirs(out)
    if prepopulate:
        for f in prepopulate: shutil.copy(f, out)
    cmd = [pwsh, '-NoProfile', '-File', os.path.join(HERE, 'Run-Builder.ps1'), '-Builder', builder, '-Root', tree, '-Out', out, '-Name', name]
    if reverse: cmd.append('-Reverse')
    if notrades: cmd.append('-NoTrades')
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=1500)
    if r.returncode and not os.path.exists(os.path.join(work, name, name + '.run.json')): print(r.stdout, r.stderr); raise SystemExit('runner failed: ' + name)
    j = json.load(open(os.path.join(work, name, name + '.run.json'), encoding='utf-8-sig')); j['out'] = out; return j

def open_rows(out):
    p = os.path.join(out, 'open_now.csv.gz')
    if not os.path.exists(p): return None
    with gzip.open(p, 'rt', encoding='utf-8-sig', newline='') as fh:
        rd = csv.reader(fh); h = next(rd); return h, list(rd)
def tickets(out):
    o = open_rows(out); by = collections.defaultdict(set)
    if o:
        h, rows = o; ia, it = h.index('account'), h.index('ticket')
        for r in rows: by[r[ia]].add(r[it])
    return by

# ---------- D1 source diff
a = open(old_b, encoding='utf-8').read().splitlines(); b = open(new_b, encoding='utf-8').read().splitlines()
ud = list(difflib.unified_diff(a, b, 'old', 'staged', n=3, lineterm=''))
hunk_heads = [l for l in ud if l.startswith('@@')]
chk('D1 the two builder scripts differ in exactly three hunks (the three hunks of Open-snapshot.patch)', len(hunk_heads) == 3, '%d hunks: %s' % (len(hunk_heads), ' '.join(h.split(' @@')[0] for h in hunk_heads)))
sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
changed_old = sorted({i + 1 for t in sm.get_opcodes() if t[0] != 'equal' for i in range(t[1], max(t[2], t[1] + 1))})
bt0 = next(i for i, l in enumerate(a) if 'public static List<string> BuildTrades(' in l) + 1; bt1 = next(i for i, l in enumerate(a) if '// ---------------- open positions' in l) + 1
chk('D1 no changed line lies in the closed-trade code (BuildTrades and everything before the open-position section, lines %d-%d of the old script)' % (bt0, bt1 - 1), not any(bt0 <= n < bt1 for n in changed_old), 'changed old lines: %s' % changed_old[:20])
bs = next(i for i, l in enumerate(a) if 'public static List<string> BuildTrades(' in l)
nbs = next(i for i, l in enumerate(b) if 'public static List<string> BuildTrades(' in l)
chk('D1 the text of BuildTrades itself (up to the open-position section) is byte-identical', '\n'.join(a[bs:next(i for i, l in enumerate(a) if '// ---------------- open positions' in l)]) == '\n'.join(b[nbs:next(i for i, l in enumerate(b) if '// ---------------- open positions' in l)]))

# ---------- the previous generation's published state (for the rollback checks)
prev = [os.path.join(gen, 'open_now.csv.gz')]
old = run(old_b, base, 'old')
new = run(new_b, base, 'staged')
newr = run(new_b, base, 'staged_reversed', reverse=True)
chk('runs completed without a stop (old, staged, staged reversed)', not old['error'] and not new['error'] and not newr['error'], '%r %r %r' % (old['error'], new['error'], newr['error']))

# ---------- D2 closed trades
oh = {f['name']: f['sha256'] for f in old['published'] if f['name'].startswith('trades_')}; nh = {f['name']: f['sha256'] for f in new['published'] if f['name'].startswith('trades_')}
chk('D2 closed trade files: same names, byte-identical content (old vs staged)', oh == nh and len(oh) > 0, '%d old files, %d staged files, %d differ' % (len(oh), len(nh), sum(1 for k in oh if nh.get(k) != oh[k])))
chk('D2 closed trades counted the same', old['total'] == new['total'], '%s vs %s' % (old['total'], new['total']))
def idnet(path):
    s = set()
    with gzip.open(path, 'rt', encoding='utf-8-sig', newline='') as fh:
        for r in csv.DictReader(fh):
            if r['type'].upper() in ('BUY', 'SELL'): s.add((r['account'], r['ticket'], r['net_profit'], r['close_time']))
    return s
bad = 0; nfiles = 0; rows_n = 0
for name in oh:
    pub = os.path.join(gen, name)
    if not os.path.exists(pub): continue
    nfiles += 1; A = idnet(os.path.join(old['out'], name)); B = idnet(pub); rows_n += len(A)
    if A != B: bad += 1
chk('D2 closed identities and net equal the published generation, file by file', nfiles > 0 and bad == 0, '%d files compared, %d differ, %d trades' % (nfiles, bad, rows_n))

# ---------- D3 open positions, normal tree
pub_t = collections.defaultdict(set)
with gzip.open(os.path.join(gen, 'open_now.csv.gz'), 'rt', encoding='utf-8-sig', newline='') as fh:
    rd = csv.reader(fh); h = next(rd); ia, it = h.index('account'), h.index('ticket')
    for r in rd: pub_t[r[ia]].add(r[it])
to, tn = tickets(old['out']), tickets(new['out'])
chk('D3 old builder on the frozen tree reproduces the published open_now.csv.gz ticket for ticket', dict(to) == dict(pub_t), '%d accounts / %d rows vs published %d / %d' % (len(to), sum(map(len, to.values())), len(pub_t), sum(map(len, pub_t.values()))))
diff_acc = sorted(set(pub_t) | set(tn))
changed = {a: (len(pub_t.get(a, ())), len(tn.get(a, ()))) for a in diff_acc if pub_t.get(a, set()) != tn.get(a, set())}
want = {'48740502': (405, 0), '48733632': (16, 0), '48743741': (1, 0), '48738775': (261, 0)}
chk('D3 staged differs from the old builder on exactly the four accounts of the HANDOFF', changed == want, 'got %r' % changed)
chk('D3 421 stale rows cleared by later flat reports + 262 rows on evidence-only accounts = 683 fewer rows', sum(map(len, pub_t.values())) - sum(map(len, tn.values())) == 683, '%d' % (sum(map(len, pub_t.values())) - sum(map(len, tn.values()))))
chk('D3 every other account keeps exactly its ticket set (51 accounts)', all(pub_t[a] == tn.get(a, set()) for a in pub_t if a not in want) and len([a for a in pub_t if a not in want]) == 51)
chk('D3 the expected total of the independent rule equals the staged output', sum(map(len, tn.values())) == EXP['expected_staged_open_rows'], '%d vs %d' % (sum(map(len, tn.values())), EXP['expected_staged_open_rows']))

# ---------- D4 independent rule, order independence, logs
exp_by = {a: v['staged'] for a, v in EXP['accounts'].items() if v['staged'] is not None}
got_by = {a: len(s) for a, s in tn.items()}
# a flat account is published with zero rows: it has no ticket, so it is absent from the ticket map by construction
chk('D4 the staged output equals the independent per-account rule (row counts)', {a: n for a, n in exp_by.items() if n} == got_by, 'rule %d accounts, staged %d accounts' % (len([1 for n in exp_by.values() if n]), len(got_by)))
same_rev = [f['sha256'] for f in new['published'] if f['name'] == 'open_now.csv.gz'] == [f['sha256'] for f in newr['published'] if f['name'] == 'open_now.csv.gz']
chk('D4 reversing the input order gives a byte-identical open_now.csv.gz', same_rev)
logs = new.get('log') or []
sel = [l for l in logs if l.startswith('open selected')]
chk('D4 the log names the selected file, account, written time and row count of every account (53 selections)', len(sel) == 53, '%d lines' % len(sel))
chk('D4 the T9 and T2 flat reports are logged with their written times', any('account=48740502 rows=0 written=2026.09.11 23:54:59' in l for l in sel) and any('account=48733632 rows=0 written=2026.10.18 15:29:50' in l for l in sel))
skip = [l for l in logs if l.startswith('SKIP open evidence outside')]
chk('D4 the two evidence-only copies are excluded and logged', len(skip) == 2, '%d lines' % len(skip))

# ---------- D5 invalid inputs: stop before any output, previous files untouched (rollback), contrast with the old builder
def variant(name, mutate):
    d = os.path.join(work, 'tree_' + name); shutil.copytree(base, d); mutate(d); return d
def files_like(d, pat): return sorted(os.path.join(dp, f) for dp, _, fs in os.walk(d) for f in fs if re.search(pat, f))
def edit(path, fn): s = open(path, encoding='utf-8', newline='').read(); open(path, 'w', encoding='utf-8', newline='').write(fn(s))
elect = [a for a, v in EXP['accounts'].items() if v['scenario'] == 'election'][0]; normal = [a for a, v in EXP['accounts'].items() if v['scenario'] == 'normal'][0]; flat = '48740502'
def v_count(d): edit(files_like(d, r'Z_.*%s_QuantV204_open_now\.csv$' % elect)[0], lambda s: re.sub(r'#END,rows,(\d+)', lambda m: '#END,rows,%d' % (int(m.group(1)) + 1), s))
def v_acct(d): edit(files_like(d, r'%s_QuantV205_open_now\.csv$' % flat)[0], lambda s: s.replace('_' + flat + ',', '_48999999,'))
def v_dup(d):
    p = files_like(d, r'_%s_QuantV205_open_now\.csv$' % elect)[0]; edit(p, lambda s: (lambda L: '\r\n'.join(L[:2] + [L[1]] + L[2:]))(s.rstrip('\r\n').split('\r\n')).replace('#END,rows,%d' % (len(s.rstrip('\r\n').split('\r\n')) - 2), '#END,rows,%d' % (len(s.rstrip('\r\n').split('\r\n')) - 1)) + '\r\n')
def v_after(d): edit(files_like(d, r'_%s_QuantV205_open_now\.csv$' % elect)[0], lambda s: s + s.split('\r\n')[1] + '\r\n')
def v_conflict(d):
    src = files_like(d, r'_%s_open_now\.csv$' % normal)[0]; rows = open(src, encoding='utf-8', newline='').read().split('\r\n')
    hdr, data = rows[0], [r for r in rows[1:] if r]; t = max(r.split(',')[18] for r in data if len(r.split(',')) > 18)
    for k, sub in enumerate((data[: len(data) // 2 or 1], data[len(data) // 2:] or data)):
        p = os.path.join(os.path.dirname(src), 'C%d_%s_QuantV205_open_now.csv' % (k, normal)); open(p, 'w', encoding='utf-8', newline='').write(hdr + '\r\n' + '\r\n'.join(sub) + '\r\n#END,rows,%d,run,17890%d_%s,written,%s\r\n' % (len(sub), k, normal, '2027.01.01 00:00:00'))
def v_truncated(d): p = files_like(d, r'_%s_QuantV205_open_now\.csv$' % elect)[0]; s = open(p, 'rb').read(); open(p, 'wb').write(s[: len(s) // 2])
def v_name(d): open(os.path.join(os.path.dirname(files_like(d, r'_%s_open_now\.csv$' % normal)[0]), 'weird_open_now.csv'), 'w').write('account,ticket\r\n')
def v_none(d):
    for p in files_like(d, r'_open_now\.csv$'): os.remove(p)
def v_evid_only(d):
    for p in files_like(d, r'_open_now\.csv$'):
        if os.sep + 'Reports' + os.sep in p: os.remove(p)
def v_undated_empty(d): src = files_like(d, r'_%s_open_now\.csv$' % normal)[0]; open(os.path.join(os.path.dirname(src), 'E_%s_open_now.csv' % normal), 'w', encoding='utf-8', newline='').write(open(src, encoding='utf-8', newline='').read().split('\r\n')[0] + '\r\n')
cases = [('bad_trailer_count', v_count, True), ('trailer_names_other_account', v_acct, True), ('duplicate_ticket', v_dup, True), ('data_after_END', v_after, True), ('same_time_different_rows', v_conflict, True),
         ('truncated_modern_file', v_truncated, True), ('unrecognized_name_in_Reports', v_name, True), ('no_open_files', v_none, True), ('evidence_folders_only', v_evid_only, True), ('undated_empty_legacy_file', v_undated_empty, False)]
rows_d5 = []
prev_files = [os.path.join(new['out'], 'open_now.csv.gz')] + [os.path.join(new['out'], n) for n in nh]      # "previously published": the last good output of the staged run
before = {os.path.basename(p): sha(p) for p in prev_files}
for name, fn, must_stop in cases:
    tree = variant(name, fn)
    s = run(new_b, tree, 'staged_' + name, prepopulate=prev_files); o = run(old_b, tree, 'old_' + name, prepopulate=prev_files)
    after = {f['name']: f['sha256'] for f in s['published']}
    if must_stop:
        chk('D5 %s: the staged builder stops' % name, bool(s['error']), 'no stop, log: %s' % (s.get('log') or [])[:2])
        chk('D5 %s: nothing was written, the previous files are byte-identical (rollback)' % name, all(after.get(k) == v for k, v in before.items()) and len(after) == len(before), 'before %d files, after %d' % (len(before), len(after)))
    else:
        chk('D5 %s: the staged builder does not stop and the open selection is unchanged' % name, not s['error'] and tickets(s['out']) == tickets(new['out']), s['error'])
    rows_d5.append((name, ('STOPPED: ' + s['error'][:110]) if s['error'] else 'published', ('stopped: ' + o['error'][:80]) if o['error'] else 'published %d open rows' % sum(map(len, tickets(o['out']).values()))))

# ---------- report
md = ['# Old vs staged builder on identical frozen inputs', '', 'Old builder SHA-256 `%s`, staged `%s`, generation `%s`.' % (sha(old_b), sha(new_b), os.path.basename(os.path.dirname(gen.rstrip('/')))), '',
      '| check | result |', '|---|---|'] + ['| %s | %s |' % (n, r) for r, n, d in res] + ['', '## Invalid inputs: staged vs old', '', '| case | staged builder | old builder |', '|---|---|---|'] + ['| %s | %s | %s |' % c for c in rows_d5]
open(os.path.join(work, 'DIFFERENTIAL.md'), 'w').write('\n'.join(md) + '\n'); json.dump({'results': res, 'd5': rows_d5, 'expected': EXP['expected_staged_open_rows']}, open(os.path.join(work, 'differential.json'), 'w'), indent=1)
print('RESULT: %s (%d checks)' % ('PASS' if not fails else 'FAIL ' + str(fails), len(res))); sys.exit(1 if fails else 0)
