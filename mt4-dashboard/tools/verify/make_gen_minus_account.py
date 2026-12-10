"""Derive a test generation C from a real generation: the same files minus every file of one account, with a new manifest (generatedUtc + 30 min, listed names and trade count
reduced to match). The files are symlinks to the source generation; only the manifest bytes are new. Used to prove that observed rows EXPIRE when a generation is switched.
usage: python3 -I make_gen_minus_account.py <src_gen_dir> <dst_gen_dir> <account-or-title-part> <new_generatedUtc> <new_manifest_modifiedTime>
An argument like equity_48753031 drops only the files whose title contains it (e.g. one account's equity snapshots: orders without any floating sample)."""
import csv, gzip, json, os, sys
from datetime import datetime, timedelta
src, dst, acct, newutc, newmt = sys.argv[1:6]
os.makedirs(dst + '/files', exist_ok=True)
L = json.load(open(src + '/connector_listing.json'))
man_rec = next(r for r in L['records'] if r['title'] == 'mt4dash_manifest.json')
man = json.loads(open(src + '/files/mt4dash_manifest.json', encoding='utf-8-sig').read())
drop = {r['title'] for r in L['records'] if acct in r['title']}
removed_rows = 0
for t in sorted(drop):
    if t.startswith('trades_') or t.startswith('archive_trades_'):
        with gzip.open(src + '/files/' + t, 'rt', encoding='utf-8-sig') as fh:
            n = sum(1 for r in csv.DictReader(fh) if r['type'].upper() in ('BUY', 'SELL'))
        if t.startswith('trades_'): removed_rows += n
        print('drop', t, 'market rows', n, '(archive)' if t.startswith('archive_') else '')
    else: print('drop', t)
man['files'] = [f for f in man['files'] if f not in drop]
man['trades'] = man['trades'] - removed_rows
dt = datetime.strptime(newutc, '%Y-%m-%dT%H:%M:%SZ')
man['generatedUtc'] = newutc; man['generatedAt'] = (dt + timedelta(hours=1)).strftime('%Y-%m-%d %H:%M:%S')
body = json.dumps(man, indent=4).encode('utf-8')
open(dst + '/files/mt4dash_manifest.json', 'wb').write(body)
for r in L['records']:
    t = r['title']
    if t == 'mt4dash_manifest.json' or t in drop: continue
    p = dst + '/files/' + t
    if os.path.lexists(p): os.remove(p)
    os.symlink(os.path.abspath(src + '/files/' + t), p)
recs = []
for r in L['records']:
    if r['title'] in drop: continue
    if r['title'] == 'mt4dash_manifest.json': r = dict(r, modifiedTime=newmt, fileSize=str(len(body)), sha256_local='')
    recs.append(r)
keep = {r['id'] for r in recs}
json.dump({'folder': L['folder'], 'records': recs, 'order': [i for i in L['order'] if i in keep], 'note': 'derived test generation: %s minus every file of account %s' % (os.path.basename(src.rstrip('/')), acct)}, open(dst + '/connector_listing.json', 'w'), indent=1)
print('manifest trades', man['trades'], '(removed %d market rows of current trades files)' % removed_rows, '· listed files', len(man['files']), '· records', len(recs), '· generatedUtc', newutc)
