"""Builds the roster the independent release checker should expect AFTER the automatic roster: the research roster (roster_src.json) plus what the dated evidence says was added or changed.
The expected set comes from the evidence files (stage_backlog.mjs -> expected_overlay.json), never from the page, so the page's result is checked against an independent statement.
usage: python3 -I overlay_roster_src.py <roster_src.json> <expected_overlay.json> <out.json>"""
import json, sys
src, exp, out = sys.argv[1:4]
R = json.load(open(src, encoding='utf-8')); E = json.load(open(exp, encoding='utf-8'))
only_faders = set(R.keys()) == {'faders'}   # roster_src.json of the checker lists faders only
if not only_faders:
    for k in ('faders', 'masters', 'copiers'): R.setdefault(k, [])
have = {(e['a'], str(e['m'])): e for k in ('faders', 'masters', 'copiers') for e in R.get(k, [])}
added = 0; changed = 0
for x in E['adds']:
    key = (x['account'], x['magic'])
    if key in have: continue
    e = {'t': '', 'a': x['account'], 'm': x['magic'], 'b': x['expert'], 'src': ','.join(x['src']), 'fby': ''}
    if x['role'] == 'fader': e['r'] = 'FADER'; R['faders'].append(e); added += 1
    elif not only_faders:
        if x['role'] == 'master': e['r'] = 'MASTER'; R['masters'].append(e)
        else: e['r'] = 'COPIER'; R['copiers'].append(e)
        added += 1
for x in E['changes']:
    if x['role'] == 'fader' and x['sourceDiff']:
        e = have.get((x['account'], x['magic']))
        if e is not None: e['src'] = ','.join(x['src']); changed += 1
json.dump(R, open(out, 'w', encoding='utf-8'))
print('entries added', added, '· source lists replaced', changed)
