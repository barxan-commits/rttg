"""Simulate the publication window of the NEXT build in a folder that keeps the CURRENT generation intact:
the current generation's files + current manifest, plus the next generation's changed trades files under generation-specific names (not listed in the current manifest).
usage: python3 -I make_gen_publication_window.py <current_gen_dir> <next_gen_dir> <dst_dir> <naming: suffix|prefix|subfolder-free tag> <tag>
The page must keep reading the current generation (complete, count check passes) and must not treat the unlisted generation-specific files as part of it, or as a reason to refuse."""
import json, os, sys
cur, nxt, dst, naming, tag = sys.argv[1:6]
os.makedirs(dst + '/files', exist_ok=True)
Lc = json.load(open(cur + '/connector_listing.json')); Ln = json.load(open(nxt + '/connector_listing.json'))
cur_by = {r['title']: r for r in Lc['records']}; nxt_by = {r['title']: r for r in Ln['records']}
recs = [dict(r) for r in Lc['records']]; order = list(Lc['order'])
for t, r in cur_by.items():
    p = dst + '/files/' + t
    if os.path.lexists(p): os.remove(p)
    os.symlink(os.path.abspath(cur + '/files/' + t), p)
changed = [t for t, r in nxt_by.items() if t.startswith('trades_') and t in cur_by and (r['modifiedTime'], r['fileSize']) != (cur_by[t]['modifiedTime'], cur_by[t]['fileSize'])]
added = []
for t in changed:
    base = t[:-len('.csv.gz')]
    name = {'suffix': base + '.' + tag + '.csv.gz', 'prefix': tag + '_' + t}[naming]
    r = dict(nxt_by[t]); r['title'] = name; r['id'] = 'new_' + tag + '_' + r['id']; recs.append(r); order.append(r['id'])
    p = dst + '/files/' + name
    if os.path.lexists(p): os.remove(p)
    os.symlink(os.path.abspath(nxt + '/files/' + t), p); added.append(name)
json.dump({'folder': Lc['folder'], 'records': recs, 'order': order, 'note': 'publication window: %s intact + %d next-generation files as %s' % (os.path.basename(cur.rstrip('/')), len(added), naming)}, open(dst + '/connector_listing.json', 'w'), indent=1)
print('current generation files', len(cur_by), '· next-generation files added under new names', len(added), added[:3])
