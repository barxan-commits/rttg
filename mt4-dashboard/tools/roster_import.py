#!/usr/bin/env python3
"""Merge a ROSTER_DATA.json export (schema 314.x) into the roster embedded in index.html.

    python3 roster_import.py ROSTER_DATA.json [index.html] [--check]

* Entries already in the page keep their compact record; only the live fields (source / followers,
  runtime status) are refreshed from the export.
* Entries that are not in the page yet are converted to the compact format and added (flagged NEW TEST).
* --check only compares the converter with the entries already in the page (how many fields it would
  reproduce exactly) and writes nothing.
"""
import json, re, sys, collections

args = [a for a in sys.argv[1:] if not a.startswith('--')]
CHECK = '--check' in sys.argv
exp_path = args[0]
html_path = args[1] if len(args) > 1 else 'index.html'
html = open(html_path, encoding='utf-8').read()
M = re.search(r'(<script type="application/json" id="rosterData">)(.*?)(</script>)', html, re.S)
C = json.loads(M.group(2))
E = json.load(open(exp_path, encoding='utf-8-sig'))

# terminal code per account as the page already uses it (so a renamed local terminal does not split a terminal in two)
acct_t = collections.defaultdict(collections.Counter)
for k in ('masters', 'faders', 'copiers', 'history'):
    for e in C[k]:
        acct_t[e['a']][e['t']] += 1


def tcode(e):
    c = acct_t.get(e['account'])
    if c:
        pref = [t for t, _ in c.most_common() if not t.startswith('Terminal_') and not t.startswith('Phase4-')]
        return (pref or [c.most_common(1)[0][0]])[0]
    return e['terminal']


def num(v):
    return int(v) if float(v) == int(float(v)) else v


def fnum(v):
    try:
        return float(v)
    except Exception:
        return 0.0


def status_text(cfg, rs, table):
    return table.get((cfg, rs), ['Saved settings', 'neutral'])


def common_k(e):
    return [['Account', e['account']], ['EA version', e.get('build', '')], ['Configuration', e.get('evidence', '')], ['Deployment check', e.get('deployment_check', '')]]


def rt_of(e, old=None):
    base = [e.get('runtime_status', 'UNVERIFIED'), None, None, bool(e.get('runtime_verified')), bool(e.get('settings_current')), e.get('configuration_status', ''), e.get('evidence', '')]
    if old and old.get('rt') and old['rt'][0] == base[0]:
        base[1], base[2] = old['rt'][1], old['rt'][2]
    return base


def cap_arr(c):
    c = c or {}
    return [c.get('status', 'UNKNOWN'), c.get('enabled'), c.get('amount'), c.get('configured_amount')]


def fader_n(e):
    g = e.get('fader_guards', {})
    scope = {'BASE_AND_ADD': 'All trades', 'ADD_ONLY': 'ADD only'}.get(e.get('copy_scope'), str(e.get('copy_scope', 'All trades')).replace('_', ' ').capitalize())
    cap = g.get('source_group_loss_cap_amount') if g.get('source_group_loss_cap_enabled') else (g.get('floating_loss_cap') or None)
    return scope + ' · ' + (('$%s loss cap' % num(cap)) if cap else 'no money cap')


def fader_d(e):
    g = e.get('fader_guards', {}); cp = e.get('copies', {})
    a = 'Follows source closes.' if g.get('source_close_sync') else 'Does not follow source closes.'
    b = ('Separate stop ceiling: %s pips.' % num(g['independent_stop_ceiling_pips'])) if g.get('independent_stop_ceiling_pips') else 'No separate pip stop ceiling.'
    c = 'Extra orders enabled.' if cp.get('extra_copy_mode') else 'No extra orders.'
    return ' '.join([a, b, c])


def fader_p(e):
    sz = e.get('sizing', {}); cp = e.get('copies', {})
    size = ('Size: %s× source' % num(sz.get('lot_multiplier', 1.0))) if not sz.get('fixed_lot') else 'Size: fixed %s lots' % sz['fixed_lot']
    sym = 'Symbols: All' if e.get('symbols') == 'ALL_SOURCE_SYMBOLS' else 'Symbols: ' + str(e.get('symbols'))
    p = [[size, ''], [sym, '']]
    if e.get('fader_guards', {}).get('daily_loss_guard_enabled'): p.append(['Daily guard on', 'amber'])
    if cp.get('extra_copy_mode'): p.append(['Extra copies', 'amber'])
    return p


def fader_k(e):
    g = e.get('fader_guards', {}); s = e.get('s', {}); cp = e.get('copies', {})
    sel = 'All BASE and ADD trades' if e.get('copy_scope') == 'BASE_AND_ADD' else ('Comment contains ' + g['comment_filter'] if g.get('comment_filter') else str(e.get('copy_scope', '')).replace('_', ' '))
    prot = 'May copy missing TP using fallback' if e.get('allow_missing_master_tp') else 'Both source SL and TP required'
    dg = 'On' if g.get('daily_loss_guard_enabled') else 'Off'
    ex = 'Off' if not cp.get('extra_copy_mode') else 'On; share undefined'
    return common_k(e) + [['Trade selection', sel], ['Close handling', 'Follow source close' if g.get('source_close_sync') else 'Does not follow source close'],
        ['Wait on close', '%d seconds maximum' % fnum(g.get('close_spread_wait_seconds', 0))], ['Source protection', prot], ['Daily guard', dg], ['Extra copies', ex],
        ['Entry age', ('%d–%d seconds' % (fnum(g.get('entry_min_age_seconds', 0)), fnum(g.get('entry_max_age_seconds', 0)))) if fnum(g.get('entry_max_age_seconds', 0)) else 'no maximum age'],
        ['Rollover', '%s–%s broker time' % (s.get('InpRolloverStart', ''), s.get('InpRolloverEnd', ''))]]


def tf(v):
    return str(v).strip().lower() == 'true'


def from_inputs(e):
    """Entries the export auto-added from live chart inputs carry only the raw EA inputs ('s'): rebuild the structured fields from them."""
    if 'fader_guards' in e: return e
    i = e.get('s', {}) or {}; e = dict(e)
    g = {'source_group_loss_cap_enabled': tf(i.get('InpUseMasterGroupLossCap')), 'source_group_loss_cap_amount': fnum(i.get('InpMasterGroupLossUSD')) if tf(i.get('InpUseMasterGroupLossCap')) else None,
         'floating_loss_cap': fnum(i.get('InpFaderMaxFloatingLossUSD')), 'daily_loss_guard_enabled': tf(i.get('InpUseDailyLossGuard')),
         'daily_loss_limit': fnum(i.get('InpDailyLossLimit')) if tf(i.get('InpUseDailyLossGuard')) else None, 'independent_stop_ceiling_pips': fnum(i.get('InpFaderDisasterSLPips')),
         'symmetric_stop_multiplier': fnum(i.get('InpFaderSLMultiplier')), 'source_close_sync': tf(i.get('InpSyncCloseWithMaster')), 'close_spread_wait_seconds': fnum(i.get('InpSpreadWaitMaxSeconds')),
         'entry_min_age_seconds': fnum(i.get('InpMinMasterAgeSeconds')), 'entry_max_age_seconds': fnum(i.get('InpMaxMasterAgeSeconds')), 'comment_filter': i.get('InpMatchComment', ''),
         'exposure_limits_enabled': tf(i.get('InpUseExposureLimits'))}
    e['fader_guards'] = g
    e['sizing'] = {'lot_multiplier': fnum(i.get('InpLotMultiplier', 1.0)), 'fixed_lot': fnum(i.get('InpFixedLot'))}
    e['copies'] = {'extra_copy_mode': int(fnum(i.get('InpAddCopy'))), 'prewindow_repeat': tf(i.get('InpPreWindowAddon'))}
    e['symbols'] = i.get('InpSymbols') or 'ALL_SOURCE_SYMBOLS'
    e['copy_scope'] = 'ADD_ONLY' if 'HCADD' in str(i.get('InpMatchComment', '')) else 'BASE_AND_ADD'
    e['allow_missing_master_tp'] = tf(i.get('InpAllowMissingMasterTP'))
    e['source_master_profit_cap'] = {'status': 'UNKNOWN', 'enabled': None, 'amount': None}
    e['full_copy_1x_control'] = False
    return e


def derive_fader(e, st_table):
    e = from_inputs(e)
    g = e.get('fader_guards', {}); cp = e.get('copies', {}); sz = e.get('sizing', {})
    return {'t': tcode(e), 'a': e['account'], 'r': 'FADER', 'm': e['magic'], 'n': fader_n(e), 'l': e.get('label', ''), 'd': fader_d(e),
            'st': status_text(e.get('configuration_status'), e.get('runtime_status'), st_table), 'nw': 1, 'b': e.get('build', ''), 'src': e.get('source_magics', ''),
            'fby': e.get('followed_by_faders', ''), 'p': fader_p(e), 'k': fader_k(e), 'rt': rt_of(e), 'sc': cap_arr(e.get('source_master_profit_cap')),
            'em': cp.get('extra_copy_mode', 0), 'pw': 1 if cp.get('prewindow_repeat') else 0, 'cs': e.get('copy_scope', ''), 'fc': 1 if e.get('full_copy_1x_control') else 0,
            'fg': [g.get('source_group_loss_cap_enabled', False), g.get('source_group_loss_cap_amount'), g.get('floating_loss_cap', 0.0), g.get('daily_loss_guard_enabled', False),
                   g.get('daily_loss_limit'), g.get('independent_stop_ceiling_pips', 0.0), fnum(e.get('s', {}).get('InpFaderSLMultiplier', 0)), g.get('entry_max_age_seconds', 0.0), g.get('comment_filter', '')],
            'sz': [sz.get('lot_multiplier', 1.0), sz.get('fixed_lot', 0.0)]}


def derive_master(e, st_table, role='MASTER'):
    lab = e.get('label', '') or e.get('build', '')
    nice = lab.replace('_', ' ')
    sy = e.get('physical_chart_symbol', ''); s = e.get('s', {}) or {}
    n = nice + (' · ' + sy if sy and 'LosingTrader' in lab else '')
    brief = (e.get('brief_explanation', lab) or lab)
    d = (n + ' · saved chart inputs, role inferred from the EA type') if brief.startswith('Auto-added') else brief.split(';')[0]
    p = []
    if 'InpBaseLots' in s:
        p = [['Symbol: ' + str(s.get('InpExpectedSymbolPrefix', sy)), ''], ['Base lots: ' + str(s['InpBaseLots']), '']]
        if s.get('InpAddLotMultiplier'): p.append(['Add ×' + str(s['InpAddLotMultiplier']), ''])
    return {'t': tcode(e), 'a': e['account'], 'r': role, 'm': e['magic'], 'n': n, 'l': lab, 'd': d,
            'st': status_text(e.get('configuration_status'), e.get('runtime_status'), st_table), 'nw': 1, 'b': e.get('build', ''), 'src': e.get('source_magics', ''),
            'fby': e.get('followed_by_faders', ''), 'p': p, 'k': common_k(e), 'rt': rt_of(e), 'mc': cap_arr(e.get('master_profit_cap'))}


# (configuration_status, runtime_status) -> status chip text, learnt from the entries the page already has
ref = {}
for role_key, ck in (('masters', 'masters'), ('faders', 'faders'), ('copiers', 'copiers')):
    cidx = {(x['a'], x['m']): x for x in C[ck]}
    for e in E[role_key]:
        c = cidx.get((e['account'], e['magic']))
        if c and 'trade data' not in c['st'][0]: ref.setdefault((e.get('configuration_status'), e.get('runtime_status')), c['st'])

if CHECK:
    ok = bad = 0; fields = collections.Counter()
    for e in E['faders']:
        if 'fader_guards' not in e: continue
        d = from_inputs({k: v for k, v in e.items() if k not in ('fader_guards', 'sizing', 'copies', 'symbols', 'copy_scope', 'allow_missing_master_tp')})
        for k in ('floating_loss_cap', 'daily_loss_guard_enabled', 'independent_stop_ceiling_pips', 'source_close_sync', 'close_spread_wait_seconds', 'entry_max_age_seconds', 'entry_min_age_seconds', 'comment_filter'):
            (ok if d['fader_guards'][k] == e['fader_guards'][k] else bad).__class__  # noqa
            if d['fader_guards'][k] != e['fader_guards'][k]: fields[k] += 1
        if d['allow_missing_master_tp'] != e['allow_missing_master_tp']: fields['allow_missing_master_tp'] += 1
    print('from_inputs vs structured export fields, mismatches:', dict(fields) or 'none')
    for role_key, ck, fn in (('faders', 'faders', derive_fader), ('masters', 'masters', derive_master)):
        cidx = {(x['a'], x['m']): x for x in C[ck]}; tot = collections.Counter(); bad = collections.Counter(); n = 0
        for e in E[role_key]:
            c = cidx.get((e['account'], e['magic']))
            if not c or (c.get('nw') and 'trade data' in c.get('d', '')): continue
            d = fn(e, ref); n += 1
            for f in ('n', 'd', 'p', 'k', 'st', 'sc', 'mc', 'em', 'pw', 'cs', 'fc', 'fg', 'sz', 'l', 'b', 'src', 'fby'):
                if f in c and f in d:
                    tot[f] += 1
                    if c[f] != d[f]: bad[f] += 1
        print(ck, 'compared', n, 'entries; fields that differ:', {f: '%d/%d' % (bad[f], tot[f]) for f in tot if bad[f]})
    sys.exit(0)

added = collections.Counter(); updated = 0
for role_key, ck, role in (('masters', 'masters', 'MASTER'), ('faders', 'faders', 'FADER'), ('copiers', 'copiers', 'COPIER')):
    cidx = {(x['a'], x['m']): x for x in C[ck]}
    for e in E[role_key]:
        key = (e['account'], e['magic']); c = cidx.get(key)
        new = derive_fader(e, ref) if role == 'FADER' else derive_master(e, ref, role)
        if c is None:
            C[ck].append(new); added[ck] += 1; continue
        stub = bool(c.get('nw')) and 'trade data' in c.get('d', '')   # a placeholder made from trade files: replace it
        if stub:
            C[ck][C[ck].index(c)] = new; added[ck + ' (replaced placeholder)'] += 1; continue
        ch = False
        for f, v in (('src', e.get('source_magics', '')), ('fby', e.get('followed_by_faders', ''))):
            if c.get(f) != v: c[f] = v; ch = True
        if c.get('rt') and (c['rt'][0] != e.get('runtime_status') or c['rt'][3] != bool(e.get('runtime_verified'))):
            c['rt'] = rt_of(e, c); c['st'] = status_text(e.get('configuration_status'), e.get('runtime_status'), ref); ch = True
        updated += ch

# pair masters with their faders from the faders' own source list (the export leaves followed_by_faders empty for auto-added masters)
mi = {(x['a'], x['m']): x for x in C['masters']}
for f in C['faders']:
    for sm in [x.strip() for x in (f.get('src') or '').split(',') if x.strip()]:
        m = mi.get((f['a'], sm))
        if m is not None:
            cur = [x.strip() for x in (m.get('fby') or '').split(',') if x.strip()]
            if f['m'] not in cur: m['fby'] = ','.join(cur + [f['m']])
for t in sorted({e['t'] for k in ('masters', 'faders', 'copiers') for e in C[k]} - set(C['pretty'])):
    C['pretty'][t] = t
C['updated'] = '%s: export merged into the roster (%s)' % (E['metadata'].get('generated_utc', '')[:10], ', '.join('+%d %s' % (v, k) for k, v in added.items()) or 'no new entries')
js = json.dumps(C, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
open(html_path, 'w', encoding='utf-8').write(html[:M.start(2)] + js + html[M.end(2):])
print('added:', dict(added), '| refreshed:', updated, '| totals:', {k: len(C[k]) for k in ('masters', 'faders', 'copiers')})
