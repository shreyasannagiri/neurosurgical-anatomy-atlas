"""Convert the SPL/NAC atlas into compact files for the browser.

Writes into dist/data/:
  t1.png, t2.png   uint8 intensity volumes as grayscale PNG byte streams
  lab.png          uint16 LE label volume (compact ids; bit 15 = inside head)
  atlas.json       dims, origin (RAS mm, AC at 0), label table
"""
import csv, json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

sys.path.insert(0, os.path.dirname(__file__))
import nrrd

ROOT = os.path.join(os.path.dirname(__file__), '..')
SRC = os.path.join(ROOT, 'data/spl/brain-2017-01')
OUT = os.path.join(ROOT, 'dist/data')
os.makedirs(OUT, exist_ok=True)


from pngbytes import png_bytes


t1, org, _ = nrrd.read(f'{SRC}/volumes/imaging/A1_grayT1-1mm_resample.nrrd')
t2, _, _ = nrrd.read(f'{SRC}/volumes/imaging/A1_grayT2-1mm_resample.nrrd')
lb, _, _ = nrrd.read(f'{SRC}/volumes/labels/hncma-atlas.nrrd')
t1 = t1.astype(np.float32); t2 = t2.astype(np.float32); lb = lb.astype(np.int32)
lb[lb == 1] = 0

# ---- head mask from T1 (scalp surface) ----
thr = np.percentile(t1, 99) * 0.12
m = ndi.gaussian_filter(t1, 1.0) > thr
lab_cc, n = ndi.label(m)
sizes = ndi.sum(m, lab_cc, range(1, n + 1))
m = lab_cc == (1 + int(np.argmax(sizes)))
m = ndi.binary_closing(m, iterations=3)
for z in range(m.shape[0]):
    m[z] = ndi.binary_fill_holes(m[z])
m = ndi.binary_fill_holes(m)
m |= lb > 0
m = ndi.binary_opening(m, iterations=1)

# ---- crop ----
zz, yy, xx = np.nonzero(m)
pad = 2
z0, z1 = max(zz.min() - pad, 0), min(zz.max() + pad + 1, m.shape[0])
y0, y1 = max(yy.min() - pad, 0), min(yy.max() + pad + 1, m.shape[1])
x0, x1 = max(xx.min() - pad, 0), min(xx.max() + pad + 1, m.shape[2])
sl = (slice(z0, z1), slice(y0, y1), slice(x0, x1))
t1, t2, lb, m = t1[sl], t2[sl], lb[sl], m[sl]
NZ, NY, NX = lb.shape
origin = org + np.array([x0, y0, z0], float)  # voxel centre of index 0, RAS

# AC at the origin
ac = np.argwhere(lb == 142).mean(0)[::-1] + origin
origin = origin - ac
print('dims', NX, NY, NZ, 'origin', origin.round(2), 'AC was', ac.round(2))


def norm(a, mask):
    lo, hi = np.percentile(a[mask], [0.5, 99.6])
    return (np.clip((a - lo) / (hi - lo), 0, 1) * 255 + 0.5).astype(np.uint8)


bodymask = m & (t1 > 0)
u1 = norm(t1, bodymask)
u2 = norm(t2, bodymask)

# ---- labels ----
names, colors, radlex = {}, {}, {}
for f in ['brain-atlas-labels-with-metadata.tsv', 'hncma-atlas-lut.tsv']:
    for r in csv.reader(open(f'{SRC}/labelinfo/{f}'), delimiter='\t'):
        if r and r[0].isdigit():
            v = int(r[0])
            names.setdefault(v, r[1])
            colors.setdefault(v, r[2])
            if len(r) > 3 and r[3]:
                radlex.setdefault(v, r[3])
vals = [int(v) for v in np.unique(lb) if v > 0]
remap = np.zeros(lb.max() + 1, np.int32)
table = []
for i, v in enumerate(vals, 1):
    remap[v] = i
    c = colors.get(v, 'rgb(200,200,200)')
    rgb = [int(x) for x in c[c.index('(') + 1:c.index(')')].split(',')[:3]]
    table.append({'id': i, 'v': v, 'name': names.get(v, f'label {v}'), 'rgb': rgb, 'rid': radlex.get(v, '')})
cl = remap[lb].astype(np.uint16) | (m.astype(np.uint16) << 15)

sz = {
    't1': png_bytes(f'{OUT}/t1.png', np.ascontiguousarray(u1)),
    't2': png_bytes(f'{OUT}/t2.png', np.ascontiguousarray(u2)),
    'lab': png_bytes(f'{OUT}/lab.png', np.ascontiguousarray(cl.astype('<u2'))),
}
json.dump({'dims': [NX, NY, NZ], 'origin': [round(float(v), 3) for v in origin], 'spacing': [1, 1, 1],
           'labels': table, 'ac_native': [round(float(v), 3) for v in ac]},
          open(f'{OUT}/atlas.json', 'w'), separators=(',', ':'))
print('labels', len(table), 'sizes', {k: f'{v/1e6:.2f} MB' for k, v in sz.items()})
np.save(os.path.join(ROOT, 'data/headmask.npy'), m)
np.save(os.path.join(ROOT, 'data/labels_c.npy'), lb)
json.dump({'origin': list(map(float, origin)), 'dims': [NX, NY, NZ]}, open(os.path.join(ROOT, 'data/grid.json'), 'w'))
