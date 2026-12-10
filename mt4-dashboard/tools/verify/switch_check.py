"""Generation switch, checking half.

usage: python3 -I switch_check.py <out_dir with switch_surfaces.json + switch_last.xlsx> <roster_json> <ledger_step1.json> <ledger_step2.json> [ledger_step3.json ...]
One ledger per generation, in the order the page read them. For every step the route sets of Feed, Roster cards and the page's observed entries must be exactly the
ledger's; a route that has orders in the previous generation and none now must be gone from every listing (observed rows expire); a Compare selection made on the first
generation must neither throw nor show numbers for a route that no longer exists; the workbook of the last generation lists the same routes as its cards.
Exit code 1 on any failure.
"""
import json, sys
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from read_xlsx import read

out_dir, roster_file = sys.argv[1], sys.argv[2]
ledgers = [json.load(open(f))['routes'] for f in sys.argv[3:]]
S = json.load(open(out_dir + '/switch_surfaces.json'))
roster = json.load(open(roster_file, encoding='utf-8'))
rf = {}
for e in roster['faders']: rf.setdefault((e['a'], str(e['m'])), set()).update(x.strip() for x in str(e.get('src') or '').split(',') if x.strip())
def valid_idle(k):
    p = k.split('|')
    if len(p) == 2: return (p[0], p[1]) in rf and not rf[(p[0], p[1])]
    return len(p) == 4 and (p[0], p[1]) in rf and p[3] in rf[(p[0], p[1])]
bad = []; checks = 0
def ok(cond, msg):
    global checks
    checks += 1
    if not cond: bad.append(msg)
steps = S['steps']
ok(len(steps) == len(ledgers), 'steps %d vs ledgers %d' % (len(steps), len(ledgers)))
prev = None
for i, (st, L) in enumerate(zip(steps, ledgers)):
    EXP = {k for k, r in L.items() if r['n'] > 0}; feed = set(st['feed']['keys']); cards = {c['key']: c for c in st['cards']}
    tag = 'step %d [%s]' % (i + 1, st['provenance']['generation'])
    ok(st.get('refreshCompleted', True), '%s: the refresh did not complete' % tag)
    ok(st['complete'] is True, '%s: the page does not show the generation as complete' % tag)
    ok(not st['feed']['dup'] and st['feed']['total'] == len(feed), '%s: Feed lists %d rows, %d distinct, %d duplicate' % (tag, st['feed']['total'], len(feed), st['feed']['dup']))
    ok(feed == EXP, '%s: Feed routes differ from the ledger: missing %d (%s), unexpected %d (%s)' % (tag, len(EXP - feed), sorted(EXP - feed)[:2], len(feed - EXP), sorted(feed - EXP)[:2]))
    ok(len(st['cards']) == len(cards), '%s: %d cards for %d distinct routes (duplicate cards)' % (tag, len(st['cards']), len(cards)))
    ok(EXP <= set(cards), '%s: %d route(s) with orders have no card (%s)' % (tag, len(EXP - set(cards)), sorted(EXP - set(cards))[:2]))
    stray = [k for k in cards if k not in EXP and (not valid_idle(k) or cards[k]['populated'] or cards[k]['name'].startswith('Observed copy'))]
    ok(not stray, '%s: %d card(s) are neither a ledger route nor a configured idle route (%s)' % (tag, len(stray), stray[:3]))
    obs_exp = {'%s|%s' % (k.split('|')[0], k.split('|')[1]) for k in EXP if (k.split('|')[0], k.split('|')[1]) not in rf}
    obs_got = set(st['observed'])
    ok(obs_got == obs_exp, '%s: observed entries differ from the ledger: only page %s, only ledger %s' % (tag, sorted(obs_got - obs_exp)[:3], sorted(obs_exp - obs_got)[:3]))
    named = {k for k, c in cards.items() if c['name'].startswith('Observed copy')}
    ok({'%s|%s' % (k.split('|')[0], k.split('|')[1]) for k in named} == obs_exp, '%s: cards named "Observed copy" are not the observed faders of the ledger' % tag)
    if prev is not None:
        gone = {k for k, r in ledgers[i - 1].items() if r['n'] > 0} - EXP
        left = [k for k in gone if k in feed or k in cards or ('%s|%s' % (k.split('|')[0], k.split('|')[1])) in obs_got]
        ok(not left, '%s: %d route(s) of the previous generation that have no orders now are still listed: %s' % (tag, len(left), left[:3]))
        st['_gone'] = sorted(gone)
        print('  %s: %d route(s) left since the previous generation, %d new; listed afterwards: %d' % (tag, len(gone), len(EXP - {k for k, r in ledgers[i - 1].items() if r['n'] > 0}), len(left)))
    cp = st.get('comparePanel')
    if cp is not None and S.get('pair'):
        pair = S['pair']; exists = [k in EXP for k in pair]
        ok('error' not in cp, '%s: the Compare panel threw for the selection made before the switch: %s' % (tag, str(cp.get('error'))[:160]))
        if not all(exists): ok(cp.get('rows', 0) == 0, '%s: the Compare panel still shows %s table rows for a selection naming a route that no longer exists' % (tag, cp.get('rows')))
        print('  %s: Compare selection %s -> routes exist %s · panel rows %s · text %r' % (tag, [k.replace('|', '/') for k in pair], exists, cp.get('rows'), (cp.get('text') or cp.get('error') or '')[:110]))
    print('%s: feed %d · cards %d (%d with orders) · observed faders %d · ledger routes %d' % (tag, len(feed), len(cards), len(EXP & set(cards)), len(obs_got), len(EXP)))
    prev = st
# workbook of the last generation
wb = read(out_dir + '/switch_last.xlsx'); name = [k for k in wb if k.startswith('Roster')][0]; rows = wb[name]; H = {h: i for i, h in enumerate(rows[0])}
xk = [r[H['Route key']] for r in rows[1:]]; last = steps[-1]
ok(len(xk) == len(set(xk)), 'workbook of the last generation: duplicate route rows')
ok(set(xk) == {c['key'] for c in last['cards']}, 'workbook of the last generation lists different routes than its cards (only workbook %d, only cards %d)' % (len(set(xk) - {c['key'] for c in last['cards']}), len({c['key'] for c in last['cards']} - set(xk))))
gone_last = set(last.get('_gone', []))
ok(not (gone_last & set(xk)), 'workbook of the last generation still lists %d route(s) that left the data' % len(gone_last & set(xk)))
ok(not S['errors'], 'page errors: %s' % S['errors'][:2])
ok(not S['connectorErrors'], 'connector errors: %s' % S['connectorErrors'][:2])
print('\n%d checks, %d failures' % (checks, len(bad)))
for b in bad: print('FAIL', b[:300])
sys.exit(1 if bad else 0)
