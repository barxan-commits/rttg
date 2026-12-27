#!/usr/bin/env python3
"""Merge a ROSTER_DATA.json export of schema R71.x ("configuration and open tickets only") into the research roster that is embedded in the dashboard page.

    python3 -I roster_import_r71.py ROSTER_DATA.json page.html out.html [--build "v162-f (2026-12-27)"] [--report report.json]

What it does (additive, nothing is deleted or rewritten):
* entries (account + magic) that are NOT in the page yet are converted to the page's compact record and appended to masters / faders / copiers;
  they carry no structured settings (the export has none): the record says so and is shown like the page's other "settings unknown" entries;
* a follower fader's magic is appended to the "followed by" list of its same-account master (display field only);
* terminal names that the page does not know get a display name; the "updated" note and (with --build) the build label change.
What it does NOT do:
* the source list / followers / status of an entry that is already in the page are NOT changed: a source list is also the historical attribution list of that entry,
  and today's list must not rewrite history. The differences are written to the report for a decision;
* the six entries that the page adds at run time from its "reviewed historical research supplement" are skipped (the page adds them itself);
* 'history', 'paper', 'support', 'physical_chart_inventory' and 'terminals' of the export have no counterpart in the page's roster and are not merged.
The page must be a v162-d or newer build (it reads "_sourceAccount" of an entry: the account of a source on another account).
"""
import json, re, sys, collections

args = [a for a in sys.argv[1:] if not a.startswith('--')]
opt = {}
for i, a in enumerate(sys.argv[1:]):
    if a in ('--build', '--report') and i + 2 <= len(sys.argv[1:]): opt[a] = sys.argv[1:][i + 1]
args = [a for a in args if a not in opt.values()]
exp_path, page_path, out_path = args[:3]
html = open(page_path, encoding='utf-8').read()
M = re.search(r'(<script type="application/json" id="rosterData">)(.*?)(</script>)', html, re.S)
raw = M.group(2); C = json.loads(raw)
E = json.load(open(exp_path, encoding='utf-8-sig'))
meta = E.get('metadata', {})
assert str(meta.get('schema_version', '')).startswith('R71'), 'this tool reads schema R71.x, got %r' % meta.get('schema_version')
dump = lambda o: json.dumps(o, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
roundtrip = dump(C) == raw          # the untouched entries must come back byte for byte

# entries the page adds itself at run time (reviewed historical research supplement)
supp = set()
m = re.search(r'const reviewed = (\{"generation".*?\});\n', html)
if m:
    for e in json.loads(m.group(1)).get('add', []): supp.add((e['a'], str(e['m'])))

have = {k: {(x['a'], str(x['m'])) for x in C[k]} for k in ('masters', 'faders', 'copiers')}
all_have = set().union(*have.values())
acct_t = collections.defaultdict(collections.Counter)
for k in ('masters', 'faders', 'copiers', 'history'):
    for e in C[k]: acct_t[e['a']][e['t']] += 1


def tcode(e):
    c = acct_t.get(e['account'])
    if c:
        pref = [t for t, _ in c.most_common() if not t.startswith('Terminal_') and not t.startswith('Phase4-')]
        return (pref or [c.most_common(1)[0][0]])[0]
    return e['terminal']


gen = str(meta.get('generated_utc', ''))[:10]


def compact(e, role):
    a, m = e['account'], str(e['magic']); lab = e.get('label') or e.get('build') or m
    build = e.get('build') or e.get('expert') or 'UNKNOWN'; mkt = e.get('market') or ''
    sa = e.get('source_account') or ''; src = e.get('source_magics') or ''
    ev = e.get('evidence') or ''; cfg = e.get('configuration_status') or ''; rts = e.get('runtime_status') or 'UNVERIFIED'
    where = 'VPS Journal and synced collector' if e.get('host') == 'VPS' else 'HOME Default profile and Journal'
    d = '%s scan %s (R71.1) · %s%s. Settings are not part of this export.' % (where, gen, mkt or 'market unknown', (' · source %s / %s' % (sa or a, src)) if src else '')
    p = ([[mkt, '']] if mkt else []) + ([[cfg, 'amber']] if cfg and cfg != 'Attached' else [])
    k = [['Account', a], ['EA version', build], ['Configuration', ev], ['Deployment check', rts]] + ([['Source account', sa]] if sa and sa != a else [])
    r = {'t': tcode(e), 'a': a, 'r': role, 'm': m, 'n': lab.replace('_', ' ') if role == 'MASTER' else lab, 'l': lab, 'd': d, 'st': ['Saved settings', 'neutral'], 'nw': 1, 'b': build,
         'src': src if role != 'MASTER' else '', 'fby': e.get('followed_by_faders') or '', 'p': p, 'k': k,
         'rt': [rts, None, None, bool(e.get('runtime_verified')), bool(e.get('settings_current')), cfg, ev], 'mc': ['UNKNOWN', None, None, None]}
    if role != 'MASTER' and sa and sa != a: r['_sourceAccount'] = sa     # a source on another account (read by the page's route code)
    return r


added = collections.Counter(); skipped = []; other_role = []; cross = 0; new_f = []
rows = [(e, 'MASTER') for e in E['masters']] + [(e, 'FADER') for e in E['faders']] + [(e, 'COPIER') for e in E['copiers']] + [(e, e['role']) for e in E['vps'] if e['role'] in ('MASTER', 'FADER', 'COPIER') and e.get('magic')]
for e, role in rows:
    key = (e['account'], str(e['magic'])); ck = role.lower() + 's'
    if key in have[ck]: continue
    if key in all_have: other_role.append('%s|%s %s (page has it under another role)' % (key[0], key[1], role)); continue
    if key in supp: skipped.append('%s|%s %s (added by the page itself)' % (key[0], key[1], role)); continue
    rec = compact(e, role); C[ck].append(rec); have[ck].add(key); all_have.add(key); added[ck] += 1
    if '_sourceAccount' in rec: cross += 1
    if role == 'FADER': new_f.append(rec)

# source lists / followers of entries already in the page: NOT applied, listed for a decision
def lst(s): return sorted(x.strip() for x in str(s or '').split(',') if x.strip())
diff = []
page_f = {(x['a'], str(x['m'])): x for x in C['faders'] if not x.get('nw') or True}
for e in E['faders'] + [v for v in E['vps'] if v['role'] == 'FADER' and v.get('magic')]:
    key = (e['account'], str(e['magic'])); x = page_f.get(key)
    if x is None or x in new_f: continue
    a, b = lst(x.get('src')), lst(e.get('source_magics'))
    if a != b: diff.append({'account': key[0], 'fader': key[1], 'page_sources': len(a), 'export_sources': len(b), 'only_in_export': [v for v in b if v not in a], 'only_in_page': [v for v in a if v not in b]})

# display only: a new follower is listed on its same-account master
mi = {(x['a'], str(x['m'])): x for x in C['masters']}; paired = 0
for f in new_f:
    for sm in lst(f.get('src')):
        mm = mi.get((f['a'], sm))
        if mm is not None and not f.get('_sourceAccount'):
            cur = lst(mm.get('fby'))
            if f['m'] not in cur: mm['fby'] = ','.join(cur + [f['m']]); paired += 1
for t in sorted({e['t'] for k in ('masters', 'faders', 'copiers') for e in C[k]} - set(C['pretty'])):
    C['pretty'][t] = ('Terminal ' + t[1:]) if re.fullmatch(r'T\d+', t) else t
# the leading date of 'updated' is the day of the SETTINGS in the roster (the page prints it as such and parses it): it must stay the old one, because the old entries were not refreshed
C['updated'] = '%s · %s: R71.1 configuration scan added %s (no settings in that export; entries already in the roster and their source lists unchanged)' % (C['updated'], gen, ', '.join('%d %s' % (v, k) for k, v in added.items()) or 'no entries')

out = html[:M.start(2)] + dump(C) + html[M.end(2):]
if '--build' in opt:
    new_out, n = re.subn(r"const DASH_BUILD = '[^']*';", "const DASH_BUILD = '%s';" % opt['--build'].replace("'", ''), out, count=1); assert n == 1; out = new_out
open(out_path, 'w', encoding='utf-8', newline='').write(out)
rep = {'schema': meta.get('schema_version'), 'generated_utc': meta.get('generated_utc'), 'roundtrip_of_untouched_roster_is_byte_identical': roundtrip,
       'added': dict(added), 'added_with_source_on_another_account': cross, 'followers_listed_on_existing_masters': paired,
       'skipped_added_by_the_page_itself': skipped, 'skipped_page_has_it_under_another_role': other_role,
       'existing_faders_with_a_different_source_list_NOT_applied': diff,
       'totals_after': {k: len(C[k]) for k in ('masters', 'faders', 'copiers')}}
if '--report' in opt: json.dump(rep, open(opt['--report'], 'w'), indent=1)
print(json.dumps({k: (v if not isinstance(v, list) else '%d items' % len(v)) for k, v in rep.items()}, indent=1))
