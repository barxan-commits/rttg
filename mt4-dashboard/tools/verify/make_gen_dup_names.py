"""Derive a generation in which ONE manifest file name resolves to two different Drive ids.
usage: python3 -I make_gen_dup_names.py <src_gen> <dst_gen> <title> <identical|different>
identical : the second record has the same bytes under another Drive id
different : the second record is the same file with its last data row removed (other content)"""
import gzip, json, os, shutil, sys
src, dst, title, mode = sys.argv[1:5]
os.makedirs(dst + '/files', exist_ok=True); os.makedirs(dst + '/files_extra', exist_ok=True)
L = json.load(open(src + '/connector_listing.json'))
for r in L['records']:
    p = dst + '/files/' + r['title']
    if os.path.lexists(p): os.remove(p)
    os.symlink(os.path.abspath(src + '/files/' + r['title']), p)
orig = next(r for r in L['records'] if r['title'] == title)
dup = dict(orig); dup['id'] = 'DUP_' + orig['id']; dup['modifiedTime'] = '2026-12-10T13:50:00.000Z'
if mode == 'identical':
    dup['localPath'] = 'files/' + title
else:
    raw = gzip.decompress(open(src + '/files/' + title, 'rb').read()).decode('utf-8-sig').rstrip('\r\n').split('\n')
    body = '\n'.join(raw[:-1]) + '\n'
    out = gzip.compress(body.encode('utf-8')); open(dst + '/files_extra/' + title, 'wb').write(out)
    dup['localPath'] = 'files_extra/' + title; dup['fileSize'] = str(len(out))
recs = L['records'] + [dup]; order = L['order'] + [dup['id']]
json.dump({'folder': L['folder'], 'records': recs, 'order': order, 'note': 'one file name with two Drive ids (%s)' % mode}, open(dst + '/connector_listing.json', 'w'), indent=1)
print('duplicate of', title, 'as', dup['id'], mode)
