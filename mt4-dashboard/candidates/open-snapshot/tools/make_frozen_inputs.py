#!/usr/bin/env python3
"""Builds a FROZEN input tree for the old-vs-staged builder differential from one published generation (read only).

  usage: python3 -I make_frozen_inputs.py <generation files dir> <out root> [trade-account,...]

The tree is a stand-in for the terminal folders of the build PC: <root>/<Terminal>/MQL4/Files/Reports/<Terminal>_<account>[_QuantV205]_open_now.csv and, for the closed-trade comparison, the published
trades_<account>_<month>.csv.gz of the chosen accounts decompressed to <Terminal>_<account>_DetailedStatementLive.csv. Nothing is invented: every open row is a row of the published open_now.csv.gz
(the old builder's own output), every trade row a published trade. The only synthetic lines are the flat snapshots the HANDOFF describes (a valid dated report with zero rows) and the #END trailers.

Scenarios (documented in expected.json, which is computed here from the inputs by an independent rule: per account the snapshot with the latest written time, a legacy file by last_seen of its rows):
  normal   every account with one legacy file: both builders must publish the same rows
  flat     T9 48740502 (405 rows, last seen 2026.08.26 14:12:51) and T2 48733632 (16 rows, 2026.09.28 14:56:30) get a later valid V205 report with zero rows
  evidence 48743741 (1 row) and 48738775 (261 rows): their only files are copies outside Reports / GPT_REPORTS
  election three accounts get an older modern snapshot (fewer rows, earlier written time) next to the current one; their file names sort the other way round
"""
import csv, gzip, io, json, os, sys, shutil, collections

gen, root = sys.argv[1], sys.argv[2]
trade_accounts = sys.argv[3].split(',') if len(sys.argv) > 3 else ['48761260', '48753031', '48761286', '7013972', '48740502', '48733632']
if os.path.exists(root): shutil.rmtree(root)
os.makedirs(root)

with gzip.open(os.path.join(gen, 'open_now.csv.gz'), 'rt', encoding='utf-8-sig', newline='') as fh:
    rd = csv.reader(fh); head = next(rd); rows = list(rd)
ia, il, it = head.index('account'), head.index('last_seen'), head.index('terminal_label')
by = collections.defaultdict(list)
for r in rows: by[r[ia]].append(r)
term = {a: (v[0][it] or 'Terminal') for a, v in by.items()}

def write_snapshot(path, rs, trailer=None):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8', newline='') as f:
        w = csv.writer(f, lineterminator='\r\n'); w.writerow(head)
        for r in rs: w.writerow(r)
        if trailer: f.write(trailer + '\r\n')

def reports(a): return os.path.join(root, term[a], 'MQL4', 'Files', 'Reports')
def evidence(a): return os.path.join(root, 'EA_test_evidence', term[a])
exp = {'scenarios': {}, 'accounts': {}}
FLAT = {'48740502': '2026.09.11 23:54:59', '48733632': '2026.10.18 15:29:50'}
EVID = {'48743741', '48738775'}
ELECT = ['48761260', '48753031', '48761286']
for a, rs in sorted(by.items()):
    seen = max(r[il] for r in rs)
    name = '%s_%s_open_now.csv' % (term[a], a)
    if a in EVID:
        write_snapshot(os.path.join(evidence(a), name), rs)
        exp['accounts'][a] = {'scenario': 'evidence', 'old': len(rs), 'staged': None, 'why': 'only copies outside Reports/GPT_REPORTS: no authoritative report, status unknown'}
        continue
    write_snapshot(os.path.join(reports(a), name), rs)
    if a in FLAT:
        write_snapshot(os.path.join(reports(a), '%s_%s_QuantV205_open_now.csv' % (term[a], a)), [], '#END,rows,0,run,%s_%s,written,%s' % ('1789000001', a, FLAT[a]))
        exp['accounts'][a] = {'scenario': 'flat', 'old': len(rs), 'staged': 0, 'flat_written': FLAT[a], 'last_seen': seen}
    elif a in ELECT:
        # an OLDER modern snapshot (fewer rows) whose file name sorts AFTER the current one; the current one carries a later written time
        newest = sorted(r[il] for r in rs)[-1]
        older = rs[: max(1, len(rs) // 2)]
        write_snapshot(os.path.join(reports(a), '%s_%s_QuantV205_open_now.csv' % (term[a], a)), rs, '#END,rows,%d,run,%s_%s,written,%s' % (len(rs), '1789000002', a, newest))
        write_snapshot(os.path.join(reports(a), 'Z_%s_%s_QuantV204_open_now.csv' % (term[a], a)), older, '#END,rows,%d,run,%s_%s,written,%s' % (len(older), '1789000003', a, '2026.01.02 03:04:05'))
        exp['accounts'][a] = {'scenario': 'election', 'old': len(rs), 'staged': len(rs), 'written': newest}
    else:
        exp['accounts'][a] = {'scenario': 'normal', 'old': len(rs), 'staged': len(rs)}
exp['expected_staged_open_rows'] = sum(v['staged'] or 0 for v in exp['accounts'].values())
exp['expected_old_open_rows'] = sum(v['old'] for v in exp['accounts'].values())

# closed trades: published files of the chosen accounts become collector statement files
n = 0
for fn in sorted(os.listdir(gen)):
    if not fn.startswith('trades_'): continue
    a = fn.split('_')[1]
    if a not in trade_accounts: continue
    d = os.path.join(root, term.get(a, 'Terminal_x'), 'MQL4', 'Files', 'Reports'); os.makedirs(d, exist_ok=True)
    with gzip.open(os.path.join(gen, fn), 'rb') as src, open(os.path.join(d, '%s_%s_%s_DetailedStatementLive.csv' % (term.get(a, 'T'), a, fn[len('trades_%s_' % a):].replace('.csv.gz', ''))), 'wb') as out:
        out.write(src.read()); n += 1
exp['trade_files'] = n
json.dump(exp, open(os.path.join(root, 'expected.json'), 'w'), indent=1)
print('open accounts', len(by), 'expected staged rows', exp['expected_staged_open_rows'], 'old rows', exp['expected_old_open_rows'], 'trade files', n)
