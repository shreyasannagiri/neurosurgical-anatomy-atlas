"""Fit BodyParts3D (a different body) onto the SPL atlas head with an affine transform.

1. Least-squares affine from centroids of ~40 matching structures.
2. Trimmed affine ICP on brain surface, ventricles, eyes and skin.
Saves data/bp3d_affine.json (4x4, maps BP3D mm -> atlas RAS mm with AC at 0).
"""
import json, os, sys
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(__file__))
from bp3d_common import *

lab = np.load(os.path.join(ROOT, 'data/labels_c.npy'))
head = np.load(os.path.join(ROOT, 'data/headmask.npy'))
grid = json.load(open(os.path.join(ROOT, 'data/grid.json')))
O = np.array(grid['origin'])

def vox2w(zyx):
    return zyx[:, ::-1].astype(np.float64) + O

def spl_centroid(vals):
    p = np.argwhere(np.isin(lab, vals))
    return vox2w(p).mean(0)

FLIP = np.diag([-1.0, -1.0, 1.0])
def bp(name):
    V, F = load_named(name)
    return None if V is None else V @ FLIP.T

thL = list(range(501, 526, 2)); thR = list(range(500, 525, 2))
cb = [7, 46] + list(range(300, 378))
pairs = [
    ('Left putamen', [12]), ('Right putamen', [51]), ('Left caudate nucleus', [11]), ('Right caudate nucleus', [50]),
    ('Left hippocampus', [17]), ('Right hippocampus', [53]), ('Left amygdala', [18]), ('Right amygdala', [54]),
    ('Left lateral ventricle', [4, 5]), ('Right lateral ventricle', [43, 44]), ('Third ventricle', [24]), ('Fourth ventricle', [15]),
    ('Pons', [35]), ('Midbrain', [40]), ('Medulla oblongata', [61]), ('Left thalamus', thL), ('Right thalamus', thR),
    ('Corpus callosum', [3004]), ('Left sclera', [4027]), ('Right sclera', [4028]), ('Cerebellum', cb),
    ('Left insula', [1000]), ('Right insula', [2000]), ('Left precentral gyrus', [1024]), ('Right precentral gyrus', [2024]),
    ('Left postcentral gyrus', [1022]), ('Right postcentral gyrus', [2022]), ('Left superior frontal gyrus', [1028]), ('Right superior frontal gyrus', [2028]),
    ('Left fusiform gyrus', [1007]), ('Right fusiform gyrus', [2007]), ('Left superior parietal lobule', [1029]), ('Right superior parietal lobule', [2029]),
    ('Left supramarginal gyrus', [1031]), ('Right supramarginal gyrus', [2031]), ('Left middle temporal gyrus', [1015]), ('Right middle temporal gyrus', [2015]),
    ('Left inferior temporal gyrus', [1009]), ('Right inferior temporal gyrus', [2009]), ('Optic chiasm', [85]), ('Pineal body', [72]),
]
A, B = [], []
for n, v in pairs:
    P = bp(n)
    if P is None:
        print('missing', n); continue
    A.append(P.mean(0)); B.append(spl_centroid(v))
A, B = np.array(A), np.array(B)

def fit_affine(src, dst, w=None):
    X = np.hstack([src, np.ones((len(src), 1))])
    if w is not None:
        X = X * w[:, None]; dst = dst * w[:, None]
    M, *_ = np.linalg.lstsq(X, dst, rcond=None)
    T = np.eye(4); T[:3, :3] = M[:3].T; T[:3, 3] = M[3]
    return T

def apply(T, P):
    return P @ T[:3, :3].T + T[:3, 3]

T = fit_affine(A, B)
res = np.linalg.norm(apply(T, A) - B, axis=1)
print('centroid fit: mean %.2f mm, max %.2f mm (%s)' % (res.mean(), res.max(), pairs[int(res.argmax())][0]))

# ---- ICP classes ----
brain_vals = [v for v in np.unique(lab) if 0 < v < 4000]
brain = np.isin(lab, brain_vals)
def boundary(mask):
    return vox2w(np.argwhere(mask & ~ndi.binary_erosion(mask)))
gyri_names = [x['name'] for x in IDX if (x['name'].endswith('gyrus') or x['name'].endswith('lobule') or x['name'] in ('Cerebellum', 'Pons', 'Medulla oblongata', 'Left occipital lobe', 'Right occipital lobe', 'Orbital gyrus')) and x['b'][5] > 1440]
gyri_names = sorted(set(gyri_names))
src_brain = np.vstack([bp(n) for n in gyri_names])
vent = np.isin(lab, [4, 5, 43, 44, 24])
src_vent = np.vstack([bp(n) for n in ['Left lateral ventricle', 'Right lateral ventricle', 'Third ventricle']])
eyes = np.isin(lab, [4027, 4028])
src_eye = np.vstack([bp('Left sclera'), bp('Right sclera')])
Vs, Fs = load_named('Skin'); Vs = Vs @ FLIP.T
src_skin = Vs[Vs[:, 2] > 1470]
classes = [
    ('brain', src_brain[::3], cKDTree(boundary(brain)), 1.0),
    ('vent', src_vent[::2], cKDTree(boundary(vent)), 1.5),
    ('eye', src_eye[::6], cKDTree(boundary(eyes)), 1.0),
    ('skin', src_skin[::6], cKDTree(boundary(head)), 0.6),
]
zmin_head = O[2] + np.argwhere(head)[:, 0].min() + 8
for it in range(40):
    S, D, W = [], [], []
    for name, src, tree, w in classes:
        P = apply(T, src)
        if name == 'skin':
            keep = P[:, 2] > zmin_head; src_k = src[keep]; P = P[keep]
        else:
            src_k = src
        d, i = tree.query(P)
        cut = np.percentile(d, 85)
        k = d <= cut
        S.append(src_k[k]); D.append(tree.data[i[k]]); W.append(np.full(k.sum(), w / np.sqrt(k.sum())))
    S, D, W = np.vstack(S), np.vstack(D), np.concatenate(W)
    T = fit_affine(S, D, W)
for name, src, tree, w in classes:
    P = apply(T, src)
    if name == 'skin': P = P[P[:, 2] > zmin_head]
    d, _ = tree.query(P)
    print('%-6s median %.2f mm, 90%% %.2f mm' % (name, np.median(d), np.percentile(d, 90)))
M = T @ np.diag([-1.0, -1.0, 1.0, 1.0])  # include the flip
print('det', np.linalg.det(M[:3, :3]).round(3), 'scales', np.linalg.svd(M[:3, :3])[1].round(3))
json.dump(M.tolist(), open(os.path.join(ROOT, 'data/bp3d_affine.json'), 'w'))
