"""Select head structures from BodyParts3D, fit them to the atlas head, simplify and pack.

Writes data/bp3d_base.png + .json; tools/neurovascular.py turns these into dist/data/bp3d.*
Per mesh: uint16 x3 quantised positions, then uint16 (or uint32 when large) triangle indices.
"""
import json, os, re, sys
import numpy as np
from scipy import ndimage as ndi
sys.path.insert(0, os.path.dirname(__file__))
from bp3d_common import *
from pngbytes import png_bytes

M = np.array(json.load(open(os.path.join(ROOT, 'data/bp3d_affine.json'))))
lab = np.load(os.path.join(ROOT, 'data/labels_c.npy'))
grid = json.load(open(os.path.join(ROOT, 'data/grid.json')))
O = np.array(grid['origin'])
brain = np.isin(lab, [v for v in np.unique(lab) if 0 < v < 4000])
brain = ndi.binary_closing(brain, iterations=2)
sd = ndi.distance_transform_edt(brain) - ndi.distance_transform_edt(~brain)  # >0 inside
gz, gy, gx = np.gradient(ndi.gaussian_filter(sd, 1.5))


def sample(vol, P):
    i = P - O
    return ndi.map_coordinates(vol, [i[:, 2], i[:, 1], i[:, 0]], order=1, mode='nearest')


def group_of(n):
    l = n.lower()
    if 'tooth' in l: return 'teeth'
    if 'tentorium' in l: return 'dura'
    if re.search(r'arter', l): return 'artery'
    if re.search(r'nerve|ganglion', l) and 'optic' not in l: return 'nerve'
    if re.search(r'\bbone\b|^ethmoid$|^vomer$|maxilla|^mandible$|concha|^atlas$|^axis$|vertebra', l): return 'bone'
    if re.search(r'\blens\b|cornea|\biris\b|lacrimal gland', l): return 'eye'
    return None


names = sorted({x['name'] for x in IDX if x['b'][5] > 1440 and x['b'][2] > 1395})
sel = [(n, group_of(n)) for n in names if group_of(n)]
# merge teeth into upper / lower
merged = {}
for n, g in sel:
    key = n
    if g == 'teeth':
        key = 'Upper teeth' if ' upper ' in (' ' + n.lower() + ' ') else 'Lower teeth'
    merged.setdefault(key, (g, []))[1].append(n)


def weld_and_simplify(V, F, cell):
    q = np.floor(V / cell).astype(np.int64)
    key = (q[:, 0] * 73856093) ^ (q[:, 1] * 19349663) ^ (q[:, 2] * 83492791)
    uk, inv = np.unique(key, return_inverse=True)
    NV = np.zeros((len(uk), 3)); cnt = np.zeros(len(uk))
    np.add.at(NV, inv, V); np.add.at(cnt, inv, 1); NV /= cnt[:, None]
    F2 = inv[F]
    ok = (F2[:, 0] != F2[:, 1]) & (F2[:, 1] != F2[:, 2]) & (F2[:, 0] != F2[:, 2])
    F2 = F2[ok]
    s = np.sort(F2, axis=1)
    _, first = np.unique(s, axis=0, return_index=True)
    F2 = F2[np.sort(first)]
    used = np.unique(F2); remap = -np.ones(len(NV), np.int64); remap[used] = np.arange(len(used))
    return NV[used], remap[F2]


def laplace_smooth_field(D, F, iters=6):
    nv = len(D)
    for _ in range(iters):
        S = np.zeros_like(D); c = np.zeros(nv)
        for a, b in ((0, 1), (1, 2), (2, 0)):
            np.add.at(S, F[:, a], D[F[:, b]]); np.add.at(S, F[:, b], D[F[:, a]])
            np.add.at(c, F[:, a], 1); np.add.at(c, F[:, b], 1)
        D = 0.5 * D + 0.5 * S / np.maximum(c, 1)[:, None]
    return D


meshes = []
for name, (g, parts) in merged.items():
    Vs, Fs, off = [], [], 0
    for p in parts:
        V, F = load_named(p); Vs.append(V); Fs.append(F + off); off += len(V)
    V, F = np.vstack(Vs), np.vstack(Fs)
    V = V @ M[:3, :3].T + M[:3, 3]
    cell = 0.35 if g in ('artery', 'nerve') else 0.7
    V, F = weld_and_simplify(V, F, 0.05)  # weld duplicates first
    if len(F) > 9000:
        V, F = weld_and_simplify(V, F, cell)
    if g in ('bone', 'teeth'):
        d = sample(sd, V)  # push bone out of the brain
        push = np.clip(d + 1.2, 0, None)
        n = -np.stack([sample(gx, V), sample(gy, V), sample(gz, V)], 1)
        n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
        D = n * push[:, None]
        D = laplace_smooth_field(D, F, 8)
        V = V + D
    meshes.append((name, g, V.astype(np.float32), F.astype(np.int64)))

allV = np.vstack([m[2] for m in meshes])
lo = allV.min(0) - 1; hi = allV.max(0) + 1; sc = (hi - lo) / 65535.0
buf, dirx = bytearray(), []
for name, g, V, F in meshes:
    q = np.round((V - lo) / sc).astype('<u2')
    big = len(V) > 65535
    I = F.astype('<u4' if big else '<u2')
    dirx.append({'name': name, 'g': g, 'o': len(buf), 'nv': int(len(V)), 'nt': int(len(F)), 'u32': big})
    buf += q.tobytes(); buf += I.tobytes()
    if len(buf) % 4: buf += b'\0' * (4 - len(buf) % 4)
size = png_bytes(os.path.join(ROOT, 'data/bp3d_base.png'), np.frombuffer(bytes(buf), np.uint8))
json.dump({'lo': lo.round(4).tolist(), 'sc': sc.tolist(), 'bytes': len(buf), 'meshes': dirx}, open(os.path.join(ROOT, 'data/bp3d_base.json'), 'w'), separators=(',', ':'))
tot = sum(m['nt'] for m in dirx)
print(len(dirx), 'meshes,', tot, 'triangles,', f'{len(buf)/1e6:.2f} MB raw -> {size/1e6:.2f} MB png')
from collections import Counter
print(Counter(m['g'] for m in dirx))
