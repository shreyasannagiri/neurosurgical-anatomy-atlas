"""Shared geometry for landmark and approach planning (world = atlas RAS mm, AC at 0)."""
import json, os
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
P = lambda *a: os.path.join(ROOT, *a)

grid = json.load(open(P('data/grid.json')))
O = np.array(grid['origin'], float)
NX, NY, NZ = grid['dims']
atlas = json.load(open(P('dist/data/atlas.json')))
LAB = np.load(P('data/labels_c.npy'))      # (NZ,NY,NX) original SPL values
HEAD = np.load(P('data/headmask.npy')).astype(bool)
V2NAME = {l['v']: l['name'] for l in atlas['labels']}
NAME2V = {l['name']: l['v'] for l in atlas['labels']}


def png_bytes(path, n=None):
    b = np.asarray(Image.open(path)).tobytes()
    return b if n is None else b[:n]


def vol(name):
    return np.frombuffer(png_bytes(P('dist/data', name), NX * NY * NZ), np.uint8).reshape(NZ, NY, NX)


def bp3d():
    j = json.load(open(P('dist/data/bp3d.json')))
    b = png_bytes(P('dist/data/bp3d.png'), j['bytes'])
    out = {}
    lo, sc = np.array(j['lo']), np.array(j['sc'])
    for m in j['meshes']:
        q = np.frombuffer(b, np.uint16, m['nv'] * 3, m['o']).reshape(-1, 3)
        out[m['name']] = (lo + q * sc, m['g'])
    return out


def idx(p):
    i = np.round(np.asarray(p) - O).astype(int)
    return i


def inside(mask, p):
    i = idx(p)
    if (i < 0).any() or i[0] >= NX or i[1] >= NY or i[2] >= NZ:
        return False
    return bool(mask[i[2], i[1], i[0]])


def lab_at(p):
    i = idx(p)
    if (i < 0).any() or i[0] >= NX or i[1] >= NY or i[2] >= NZ:
        return 0
    return int(LAB[i[2], i[1], i[0]])


def skin_along(origin, d, step=0.25, maxd=200):
    """March from origin along d; return the last point inside the head mask."""
    d = np.asarray(d, float); d /= np.linalg.norm(d)
    last = None
    t = 0.0
    while t < maxd:
        p = origin + d * t
        if inside(HEAD, p):
            last = p
        elif last is not None and t - np.linalg.norm(last - origin) > 6:
            break
        t += step
    return last


def voxels(vs):
    m = np.isin(LAB, list(vs))
    k, j, i = np.nonzero(m)
    return np.stack([i + O[0], j + O[1], k + O[2]], 1)


def near(A, B, d):
    t = cKDTree(B)
    dist, _ = t.query(A, distance_upper_bound=d)
    return A[np.isfinite(dist)]


unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)
deg = lambda a, b: float(np.degrees(np.arccos(np.clip(np.dot(unit(a), unit(b)), -1, 1))))
