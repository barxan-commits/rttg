"""Makes, or compares, the reference list of the paper experiments that a dashboard release carries.

usage:
  python3 -I make_reference.py <register: Paper_Experiments.html | paper_experiments.json> <out reference.json> [--previous <reference of the release before>] [--approval LABEL] [--crlf]
  python3 -I make_reference.py --diff <earlier reference.json> <later reference.json>

The reference is a deliberate, reviewed object (see README.md). Make it from a register the owner has looked at, read the report of what differs from the reference of the release before,
and only then hand the file to apply.py. It is never made by the dashboard, by the daily HOME task, or from the register that is being checked in the dashboard.
It holds, per paper ID, the fields that say what the experiment IS (control, role, group, title, account, source, chart, source file, rule text, partner list), the feed-check IDs,
the reader groups, the portfolio cases and the currency. Results, statuses and times are not part of it: they change every day.
The file is written the way the reviewed ones were: two-space indentation, text as UTF-8, IDs and lists sorted, Unix line ends (the first reviewed file had Windows line ends: --crlf writes those).
"""
import sys, re, json, hashlib

BLOCK = re.compile(r'<script[^>]*\bid=["\']paper-data["\'][^>]*>([\s\S]*?)</script>', re.I)
FIELDS = ['comparison', 'role', 'group', 'title', 'account', 'source', 'chart', 'file']   # the order of the reviewed file
LABELS = {'comparison': 'control / comparison', 'role': 'role', 'group': 'group', 'title': 'title', 'account': 'account', 'source': 'source', 'chart': 'chart', 'file': 'source file', 'rule': 'rule text', 'partners': 'partner list'}


def load(path):
    text = open(path, encoding='utf-8').read()
    if path.lower().endswith(('.html', '.htm')):
        m = BLOCK.search(text)
        if not m:
            sys.exit('%s has no paper-data block' % path)
        text = m.group(1)
    return json.loads(text)


def txt(v):
    return '' if v is None else str(v)


def derive(reg, approval):
    main = reg.get('main')
    if not isinstance(main, list) or not main:
        sys.exit('the register has no experiments')
    rows, seen = [], set()
    for r in main:
        i = txt(r.get('id')).strip()
        if not i:
            sys.exit('a row has no paper ID')
        if i in seen:
            sys.exit('paper ID %s appears twice' % i)
        seen.add(i)
        rows.append((i, r))
    for i, r in rows:
        c = txt(r.get('comparison')).strip()
        if c and (c == i or c not in seen):
            sys.exit('%s compares with %s, which is not another ID of the register' % (i, c))
    identities = {}
    for i, r in sorted(rows, key=lambda x: x[0]):
        item = {k: txt(r.get(k)) for k in FIELDS}
        item['partners'] = sorted(txt(p).strip() for p in (r.get('partners') or []))
        item['rule'] = txt(r.get('rule'))
        item['rule_sha256'] = hashlib.sha256(item['rule'].encode('utf-8')).hexdigest()
        identities[i] = item
    coverage = sorted(txt(c).strip() for c in (reg.get('coverage') or []))
    for c in coverage:
        if c not in seen:
            sys.exit('the feed checks name %s, which is not in the register' % c)
    readers = sorted(([txt(c.get('name')), c.get('count')] for c in (reg.get('checks') or [])), key=lambda t: (t[0], -1 if t[1] is None else t[1]))
    scen = sorted(([txt(s.get('case')), txt(s.get('cost')), txt(s.get('id')), s.get('delay_seconds')] for s in (reg.get('scenarios') or [])), key=lambda t: (t[0], t[1], t[2], -1 if t[3] is None else t[3]))
    for s in scen:
        if s[2] and s[2] not in seen:
            sys.exit('the portfolio case %s names %s, which is not in the register' % (s[0], s[2]))
    return {'schema': 1, 'approval': approval, 'currency': txt(reg.get('currency')), 'identities': identities, 'coverage': coverage, 'readers': readers, 'scenarios': scen}


def render(ref, crlf=False):
    text = json.dumps(ref, ensure_ascii=False, indent=2) + '\n'
    return (text.replace('\n', '\r\n') if crlf else text).encode('utf-8')


def around(a, b):
    p = q = 0
    m = min(len(a), len(b))
    while p < m and a[p] == b[p]:
        p += 1
    while q < m - p and a[-1 - q] == b[-1 - q]:
        q += 1
    cut = lambda t: ('…' if p > 24 else '') + t[max(0, p - 24):p] + '[' + t[p:len(t) - q] + ']' + t[len(t) - q:len(t) - q + 24] + ('…' if q > 24 else '')
    return cut(a), cut(b)


def diff(old, new):
    """what a release with the later reference changes: lines of text, empty when nothing differs"""
    out = []
    oi, ni = old['identities'], new['identities']
    gone, add = sorted(set(oi) - set(ni)), sorted(set(ni) - set(oi))
    if gone:
        out.append('%d experiment(s) leave the reference: %s' % (len(gone), ', '.join(gone)))
    if add:
        out.append('%d experiment(s) join the reference: %s' % (len(add), ', '.join(add)))
        for i in add:
            a = ni[i]
            out.append('    %s · %s · %s · %s · compares with %s · %s' % (i, a['role'], a['group'], a['title'], a['comparison'] or 'none', a['chart']))
            out.append('        rule: %s' % a['rule'])
    for i in sorted(set(oi) & set(ni)):
        for k in FIELDS + ['rule', 'partners']:
            if oi[i][k] != ni[i][k]:
                if k == 'rule':
                    x, y = around(oi[i][k], ni[i][k])
                    out.append('%s: %s changed: “%s” → “%s”' % (i, LABELS[k], x, y))
                else:
                    f = lambda v: ', '.join(v) or 'none' if isinstance(v, list) else (v or 'none')
                    out.append('%s: %s %s → %s' % (i, LABELS[k], f(oi[i][k]), f(ni[i][k])))
    for key, label in (('coverage', 'feed-check IDs'), ('readers', 'reader groups'), ('scenarios', 'portfolio cases')):
        o, n = [json.dumps(x) for x in old[key]], [json.dumps(x) for x in new[key]]
        lost, added = [x for x in o if x not in n], [x for x in n if x not in o]
        if lost or added or len(o) != len(n):
            out.append('%s: %d leave (%s), %d join (%s)' % (label, len(lost), ', '.join(lost[:5]) + (' …' if len(lost) > 5 else ''), len(added), ', '.join(added[:5]) + (' …' if len(added) > 5 else '')))
    if old['currency'] != new['currency']:
        out.append('currency %s → %s' % (old['currency'], new['currency']))
    return out


def main(argv):
    if len(argv) == 3 and argv[0] == '--diff':
        lines = diff(json.load(open(argv[1], encoding='utf-8')), json.load(open(argv[2], encoding='utf-8')))
        print('\n'.join(lines) if lines else 'no difference')
        return
    approval, previous, args, crlf = 'CANDIDATE_ONLY', None, [], False
    it = iter(argv)
    for a in it:
        if a == '--previous':
            previous = next(it)
        elif a == '--approval':
            approval = next(it)
        elif a == '--crlf':
            crlf = True
        else:
            args.append(a)
    if len(args) != 2:
        sys.exit(__doc__)
    ref = derive(load(args[0]), approval)
    data = render(ref, crlf)
    open(args[1], 'wb').write(data)
    print('written %s · %d bytes · SHA-256 %s' % (args[1], len(data), hashlib.sha256(data).hexdigest()))
    print('%d experiments, %d feed-check IDs, %d reader groups, %d portfolio cases, currency %s, approval label %s' % (len(ref['identities']), len(ref['coverage']), len(ref['readers']), len(ref['scenarios']), ref['currency'], ref['approval']))
    if previous:
        lines = diff(json.load(open(previous, encoding='utf-8')), ref)
        print('against the reference of the release before:' if lines else 'identical in content to the reference of the release before')
        print('\n'.join('  ' + l for l in lines))


if __name__ == '__main__':
    main(sys.argv[1:])
