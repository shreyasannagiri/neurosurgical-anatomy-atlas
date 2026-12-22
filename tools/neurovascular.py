"""Rebuild the neurovascular anatomy on this head.

The BodyParts3D vessels come from another body and landed up to 12 mm off after an affine fit.
Here the main arteries, dural sinuses and cranial nerves are traced on this subject's own T2/T1
(vessels are dark flow voids on T2), identified by the relationships Rhoton describes; the smaller
branches are then carried along with the corrected trunks and lifted out of the brain, and the falx
and tentorium are built from the gap between the segmented brain parts.
Reads data/bp3d_base.*, writes dist/data/bp3d.*   Run: python3 -I tools/neurovascular.py"""
import os, re, sys
for k_ in ('VECLIB_MAXIMUM_THREADS', 'OPENBLAS_NUM_THREADS', 'OMP_NUM_THREADS'): os.environ[k_] = '1'      # four worker processes are used instead
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import *
from pngbytes import png_bytes as write_png
from scipy import ndimage as ndi
from scipy.interpolate import splprep, splev
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from PIL import Image
T1, T2 = vol('t1.png').astype(float), vol('t2.png').astype(float)

# ---------------------------------------------------------------- base meshes
D = json.load(open(P('data/bp3d_base.json'))); raw = png_bytes(P('data/bp3d_base.png'))
M = {}
for m in D['meshes']:
    v = np.frombuffer(raw, '<u2', m['nv'] * 3, m['o']).reshape(-1, 3) * np.array(D['sc']) + np.array(D['lo'])
    f = np.frombuffer(raw, '<u4' if m['u32'] else '<u2', m['nt'] * 3, m['o'] + m['nv'] * 6).reshape(-1, 3).astype(int)
    M[m['name']] = {'v': v, 'f': f, 'g': m['g'], 's': 'bp3d'}

# ---------------------------------------------------------------- distance fields
VENT = (4, 43, 5, 44, 24, 15, 19)
par = np.isin(LAB, [v for v in np.unique(LAB) if 0 < v < 4000 and v not in VENT and V2NAME[v] not in ('left optic nerve', 'right optic nerve')])
sdf = ndi.gaussian_filter(ndi.distance_transform_edt(par) - ndi.distance_transform_edt(~par), 0.6)   # >0 inside brain
GZ, GY, GX = np.gradient(ndi.gaussian_filter(sdf, 0.8))
def samp(a, p, o=1):
    q = np.atleast_2d(p) - O; return ndi.map_coordinates(a, [q[:, 2], q[:, 1], q[:, 0]], order=o, mode='nearest')
def outward(p):
    g = -np.stack([samp(GX, p), samp(GY, p), samp(GZ, p)], 1); return g / (np.linalg.norm(g, axis=1, keepdims=True) + 1e-6)

# ---------------------------------------------------------------- curves and tubes
def spline(w, step=0.8, s=0.0):
    w = np.asarray(w, float); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(w, axis=0), axis=1))]
    tck, _ = splprep(w.T, u=L / L[-1], s=s * len(w), k=min(3, len(w) - 1))
    return np.stack(splev(np.linspace(0, 1, max(8, int(L[-1] / step))), tck), 1)
def smooth(c, sg):
    e = c[[0, -1]].copy(); c = ndi.gaussian_filter1d(c, sg, axis=0, mode='nearest'); c[[0, -1]] = e; return c
def to_void(c, maxshift=1.2, it=3):
    """Centre a traced course on the dark flow void of the T2 image."""
    g = np.array([(x, y, z) for x in np.arange(-3, 3.1) for y in np.arange(-3, 3.1) for z in np.arange(-3, 3.1) if x*x+y*y+z*z <= 9.1])
    c0 = c.copy()
    for _ in range(it):
        q = (c[:, None] + g[None]).reshape(-1, 3)
        w = np.exp(-samp(T2, q) / 22) * (samp(sdf, q) < 0.3) * np.tile(np.exp(-(g**2).sum(1) / 4.5), len(c)); w = w.reshape(len(c), -1) + 1e-9
        d = (w[..., None] * g[None]).sum(1) / w.sum(1)[:, None]
        c = c + smooth(d, 2); e = c - c0; n = np.linalg.norm(e, axis=1, keepdims=True); c = c0 + e * np.minimum(1, maxshift / np.maximum(n, 1e-6))
    return c
def clear(c, r, keep=(0, 0), it=12):
    """Slide a course out of brain tissue so that a tube of radius r lies on, not in, the brain."""
    c = c.copy(); w = np.ones(len(c)); 
    if keep[0]: w[:keep[0]] = np.linspace(0, 1, keep[0])
    if keep[1]: w[-keep[1]:] = np.linspace(1, 0, keep[1])
    for _ in range(it):
        d = np.clip(samp(sdf, c) + r * 0.8, 0, 1.5); c = c + smooth(outward(c) * (d * w)[:, None], 1.2)
    return smooth(c, 1.2)
def tube(c, r, n=10):
    c = np.asarray(c, float); r = np.interp(np.linspace(0, 1, len(c)), np.linspace(0, 1, np.size(r)), np.atleast_1d(r))
    t = np.gradient(c, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
    a = np.cross(t[0], [0, 0, 1.0] if abs(t[0][2]) < .9 else [1.0, 0, 0]); a /= np.linalg.norm(a); V = []
    th = np.arange(n) * 2 * np.pi / n
    for i in range(len(c)):
        a = a - t[i] * a.dot(t[i]); a /= np.linalg.norm(a); b = np.cross(t[i], a)
        V.append(c[i] + r[i] * (np.cos(th)[:, None] * a + np.sin(th)[:, None] * b))
    V = np.vstack(V + [c[:1], c[-1:]]); F = []; k = len(c)
    for i in range(k - 1):
        for j in range(n):
            p, q = i * n + j, i * n + (j + 1) % n; F += [(p, q, p + n), (q, q + n, p + n)]
    for j in range(n): F += [(k * n, (j + 1) % n, j), (k * n + 1, (k - 1) * n + j, (k - 1) * n + (j + 1) % n)]
    return V, np.array(F)
def put(name, g, c, r, s): v, f = tube(c, r); M[name] = {'v': v, 'f': f, 'g': g, 's': s, 'c': np.asarray(c)}
def join(name, g, parts, s):
    V, F, o = [], [], 0
    for c, r in parts: v, f = tube(c, r); V.append(v); F.append(f + o); o += len(v)
    M[name] = {'v': np.vstack(V), 'f': np.vstack(F), 'g': g, 's': s, 'c': np.vstack([c for c, _ in parts])}
mid = lambda y: np.clip(-1.8 - 0.055 * (np.asarray(y, float) + 15), -3.2, 3.0)     # the head is turned slightly
def mir(w): w = np.array(w, float); w[:, 0] = 2 * mid(w[:, 1]) - w[:, 0]; return w

# ---------------------------------------------------------------- arteries traced on the T2 flow voids
OLD = {k: M[k]['v'].copy() for k in M}
basi = spline([(-2, -19, -53), (-2, -17.5, -51), (-2.5, -16.5, -49), (-2.7, -16, -46), (-2.5, -15, -42), (-3, -12.5, -38), (-2.7, -12, -34), (-2.7, -11.5, -31), (-1.5, -9.7, -24), (-.6, -8.6, -21), (-.3, -8.2, -19), (-.5, -7.6, -17), (-.5, -6.8, -14.5)], s=.05)
W = {
 'ICA': {'L': [(-30, -14, -64), (-30, -14, -52), (-29.5, -15, -46), (-27, -11, -42), (-20, -4.5, -41), (-15.5, -1.5, -38), (-14, -1, -34), (-14, 0, -30), (-15, 1.5, -27), (-17, 6, -24), (-17.5, 10.3, -22), (-15.5, 11, -20), (-13, 7, -18), (-12.5, 2.8, -16), (-15, 1.2, -14), (-17, 1.5, -12)],
         'R': [(25, -13, -64), (25, -13, -52), (24, -13.5, -46), (21, -9.5, -42), (13, -3, -41), (8.5, -1.5, -38), (7.5, -1, -34), (8, 0, -30), (9, 1.5, -27), (11.3, 6, -24), (10.7, 11.5, -22), (9.3, 11.3, -20), (7.3, 7, -18), (7.3, 5.5, -16), (9.8, 4, -14), (12.5, 3.2, -12)]},
 'M1': {'L': [(-17, 1.5, -12), (-23, 2.5, -12), (-28.5, 4, -11), (-31, 5, -9.3), (-34, 7, -8), (-38, 9.5, -6)], 'R': [(12.5, 3.2, -12), (16, 5, -10.5), (20, 9, -10), (23, 11.5, -9.6), (28.5, 9.5, -8.5), (33, 7, -7), (37, 5, -5.5)]},
 'A1': {'L': [(-17, 1.5, -12), (-15.5, 2, -10), (-11, 2.6, -8.4), (-5, 5, -7.8), (-3, 8.5, -6.6)], 'R': [(12.5, 3.2, -12), (12.3, 1.6, -8.5), (10, 1, -6.3), (6, 1.6, -6), (2.3, 4.2, -6), (-.6, 8.4, -6)]},
 'A2': {'L': [(-3, 8.5, -6.6), (-3, 11, -3), (-2.8, 12.5, 3), (-3.6, 15, 7.6), (-4, 22, 8.6)], 'R': [(-.6, 8.4, -6), (-.6, 11, -3), (-.2, 12.5, 3), (0, 14.5, 7.6), (.6, 22, 8.4)]},
 'P1': {'L': [(-.5, -6.8, -14.5), (-5, -5.7, -13.2), (-9, -7.5, -12.8)], 'R': [(-.5, -6.8, -14.5), (4.7, -5.6, -13.2), (8.6, -8, -13.4)]},
 'P2': {'L': [(-9, -7.5, -12.8), (-12.2, -14.5, -14.3), (-12.8, -17, -16), (-13.7, -19.5, -17.5), (-15, -24, -18), (-15.4, -28, -17), (-15.4, -30.5, -15.3), (-13, -33.5, -12.5), (-9, -37.5, -12)],
        'R': [(8.6, -8, -13.4), (12, -11, -14), (13, -13, -16.5), (12.8, -14.7, -18), (13.2, -17, -19.4), (14, -23, -20), (13.6, -27, -19), (12.8, -30, -18), (12.2, -32.5, -16), (11, -34, -13), (7.5, -37.5, -12)]},
 'SCA': {'L': [(-.4, -8, -17.8), (-6, -10.5, -20.3), (-11.5, -15, -22), (-14.8, -21, -22.5), (-15.5, -28, -22.5)], 'R': [(-.4, -8, -17.8), (4.5, -10.5, -20.5), (10, -15, -22.2), (13, -21, -23), (13.5, -28, -22.8)]},
 # vertebral arteries read on this head's T2: up through C1, back along the groove on its arch, through the dura beside the cord, then in front of the medulla
 'VA': {'L': [(-24, -10.5, -100), (-30, -16, -92), (-32.2, -18.3, -86), (-33, -17.5, -81), (-32.5, -24, -78.5), (-31, -32, -80.5), (-26, -35.8, -81.2), (-20, -37, -79.5), (-16.6, -37.5, -78), (-13.5, -34.5, -73.5), (-11.9, -31.9, -70), (-9.5, -29.5, -66), (-6, -26, -63.5), (-4.7, -24, -60.5), (-4, -21, -57), (-2, -19, -53)],
        'R': [(16.8, -13, -100), (23, -16.5, -93), (26, -16, -86), (28, -15.5, -82), (30.5, -19, -78), (31, -27, -78.5), (29, -32.5, -80.5), (26, -32.5, -81.7), (20, -33.5, -81), (13.8, -35, -78), (12, -31.5, -73.5), (8.7, -31.5, -70), (6.3, -29.5, -66), (5, -26.5, -62), (3.8, -23.5, -59), (2.8, -20.5, -57), (-2, -19, -53)]}}
VOID = dict(ICA=1.0, M1=1.5, A1=1.0, A2=1.0, P1=.6, P2=1.2, SCA=1.0, VA=1.2)
RAD = dict(ICA=[2.4, 2.4, 2.2, 1.9], M1=[1.5, 1.2], A1=[1.2, 1.0], A2=[1.0, .9], P1=[1.1, 1.1], P2=[1.1, .9], SCA=[.8, .65], VA=[1.7, 1.6])
SEG = {}
for k, d in W.items():
    for s, w in d.items():
        c = spline(w, s=.05); e = c[[0, -1]].copy(); c = to_void(c, VOID[k])
        if k in ('M1', 'A1', 'A2', 'P1', 'P2', 'SCA', 'VA'): c = clear(c, np.mean(RAD[k]) * .8)
        c[0] = e[0] if k != 'VA' else c[0]; c[-1] = e[-1] if k in ('ICA', 'A1', 'P1', 'VA') else c[-1]; SEG[k, s] = smooth(c, 1)
basi = smooth(to_void(basi, .8), 1); SEG['BA', ''] = basi
SD = {'L': ('left', 'Left'), 'R': ('right', 'Right')}
NAME = {'ICA': '{1} internal carotid artery', 'M1': 'Sphenoid part of {0} middle cerebral artery', 'A1': '{1} anterior cerebral artery', 'P1': 'Precommunicating part of {0} posterior cerebral artery', 'P2': 'Postcommunicating part of {0} posterior cerebral artery', 'SCA': '{1} superior cerebellar artery'}
# model centrelines, to know where each replaced trunk used to be
def centreline(v, f, start, n=24):
    e = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); w = np.linalg.norm(v[e[:, 0]] - v[e[:, 1]], axis=1) + 1e-3
    G = coo_matrix((w, (e[:, 0], e[:, 1])), shape=(len(v),) * 2).tocsr(); g = dijkstra(G, directed=False, indices=int(np.argmin(np.linalg.norm(v - start, axis=1))))
    ok = np.isfinite(g); b = np.linspace(0, g[ok].max() + 1e-3, n + 1); C = [v[ok & (g >= b[i]) & (g < b[i + 1])] for i in range(n)]
    return np.array([c.mean(0) for c in C if len(c)])
even = lambda c, n: np.stack([np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(c)), c[:, i]) for i in range(3)], 1)
SRC, DST = [], []
def pair(name, trace, rev=False):
    v, f = M[name]['v'], M[name]['f']; o = OLD[name]
    ext = {'ICA': o[np.argmin(o[:, 2])]}.get('ICA') if 'carotid' in name else None
    st = ext if ext is not None else o[np.argmin(np.linalg.norm(o - START, axis=1))]
    c = centreline(o, f, st); tr = even(trace, 24); c = even(c, 24)
    if np.linalg.norm(c - tr, axis=1).sum() > np.linalg.norm(c[::-1] - tr, axis=1).sum(): c = c[::-1]     # same end first
    # match by nearest progress along the vessel, so unequal end points do not stretch the branch origins
    print('  %-55s start %4.1f  end %4.1f  max %4.1f mm' % (name, np.linalg.norm(c[0] - tr[0]), np.linalg.norm(c[-1] - tr[-1]), np.linalg.norm(c - tr, axis=1).max())); SRC.append(c); DST.append(tr)
basTip = OLD['Basilar artery']; basTip = basTip[np.argmax(basTip[:, 2])]
for s in 'LR':
    lo, up = SD[s]; ica = OLD[f'{up} internal carotid artery']; ter = ica[np.argmax(ica[:, 2])]
    neck = ica[ica[:, 2] < -58]
    # the neck part of the ICA follows the traced skull-base entry
    START = None; full = SEG['ICA', s]; low = ica[np.argmin(ica[:, 2])]; low = np.array([full[0][0], full[0][1] + 1, low[2]])
    full = np.vstack([spline([low, (low + full[0]) / 2 + [0, .5, 0], full[0]])[:-1], full]); SEG['ICAf', s] = smooth(full, 2); pair(f'{up} internal carotid artery', SEG['ICAf', s])
    START = ter; pair(NAME['M1'].format(lo, up), SEG['M1', s]); pair(NAME['A1'].format(lo, up), np.vstack([SEG['A1', s], SEG['A2', s][1:]]))
    START = basTip; pair(NAME['P1'].format(lo, up), SEG['P1', s]); START = OLD[NAME['P1'].format(lo, up)][np.argmax(np.abs(OLD[NAME['P1'].format(lo, up)][:, 0]))]; pair(NAME['P2'].format(lo, up), SEG['P2', s])
    START = np.array([0, 0, -19.]); pair(NAME['SCA'].format(lo, up), SEG['SCA', s])
START = basTip; pair('Basilar artery', basi[::-1])
SRC, DST = np.vstack(SRC), np.vstack(DST); shift = DST - SRC; tsrc = cKDTree(SRC)
def carry(v):
    d, i = tsrc.query(v, k=12); w = np.exp(-(d / 7) ** 2 / 2) + 1e-12; near_ = (w[..., None] * shift[i]).sum(1) / w.sum(1)[:, None]
    return v + near_ * np.exp(-(np.maximum(d[:, 0] - 3, 0) / 16) ** 2)[:, None]
print('trunk correction: median %.1f mm, max %.1f mm' % (np.median(np.linalg.norm(shift, axis=1)), np.linalg.norm(shift, axis=1).max()))

# ---------------------------------------------------------------- structures the model has on one side only
pairs = [(n, n.replace('left', 'right').replace('Left', 'Right')) for n in M if re.search('left', n, re.I)]
A_, B_ = [], []
for l, r in pairs:
    if r in M and len(M[l]['v']) == len(M[r]['v']) and M[l]['g'] == 'artery': A_.append(M[l]['v']); B_.append(M[r]['v'])
h = lambda a: np.c_[a, np.ones(len(a))]
R = np.linalg.lstsq(h(np.array([a.mean(0) for a in A_])), np.array([b.mean(0) for b in B_]), rcond=None)[0]
for _ in range(12):      # the vertex order differs between sides, so refine on nearest points
    q = [(a, b[cKDTree(b).query(h(a) @ R)[1]]) for a, b in zip(A_, B_)]; X, Y = np.vstack([x for x, _ in q]), np.vstack([y for _, y in q]); R = np.linalg.lstsq(h(X), Y, rcond=None)[0]
e = np.linalg.norm(h(X) @ R - Y, axis=1); print('left→right mapping residual, median %.2f mm' % np.median(e))
for n, (l, r) in {'Artery of central sulcus': ('Artery of left central sulcus', 'Artery of right central sulcus'), 'Set of posterior temporal branches of lateral occipital artery': ('Posterior temporal branches of left lateral occipital artery', 'Posterior temporal branches of right lateral occipital artery')}.items():
    m = M.pop(n); M[l] = m; M[r] = {**m, 'v': np.c_[m['v'], np.ones(len(m['v']))] @ R, 'f': m['f'][:, ::-1]}

# ---------------------------------------------------------------- true midline between the hemispheres
names = {v: n for v, n in V2NAME.items()}
isL = np.isin(LAB, [v for v, n in names.items() if (1000 <= v < 3000 or v in (2, 41)) and 'left' in n]); isR = np.isin(LAB, [v for v, n in names.items() if (1000 <= v < 3000 or v in (2, 41)) and 'right' in n])
xs = np.arange(NX) + O[0]; win = np.abs(xs) < 16
def edge(mask, side):
    m = mask & win[None, None]; any_ = m.any(2)
    e = np.where(any_, xs[NX - 1 - np.argmax(m[..., ::-1], 2)] if side == 'L' else xs[np.argmax(m, 2)], np.nan); return e
eL, eR = edge(isL, 'L'), edge(isR, 'R'); gap = eR - eL; ok = (gap > -1) & (gap < 15); xm = np.where(ok, (eL + eR) / 2, np.nan)
def nansmooth(a, sg): w = np.isfinite(a).astype(float); return ndi.gaussian_filter(np.where(w > 0, a, 0), sg) / np.maximum(ndi.gaussian_filter(w, sg), 1e-6)
xmS = nansmooth(xm, 3)
def on_medial(v, side):
    """Vessels of the medial surface run beside the real falx, on their own side of it."""
    xm_ = ndi.map_coordinates(np.nan_to_num(xmS), [v[:, 2] - O[2], v[:, 1] - O[1]], order=1, mode='nearest'); d = side * (v[:, 0] - xm_); w = np.clip((11 - d) / 4, 0, 1) * np.clip((d + 11) / 4, 0, 1)
    t = 1.3 + .6 * np.tanh((d - 1.3) / 3); v = v.copy(); v[:, 0] = xm_ + side * (t * w + d * (1 - w)); return v
MEDIAL = r'pericallosal|callosomarginal|splenial|medial frontobasal|precuneal'

# ---------------------------------------------------------------- carry the branches along, lift surface vessels out of the brain
DEEP = r'(?<!para)central branch|perforating|thalamogeniculate|posterior medial choroidal|branch of (left|right) anterior choroidal|internal capsule|Hypothalamic|pontine|carotid|spinal'
def lift(v, f, r=0.7, it=22):
    n = len(v); e = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); A = coo_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(n, n)).tocsr()
    t = cKDTree(v); nb = t.query_ball_point(v, 2.2); I = np.repeat(np.arange(n), [len(x) for x in nb]); J = np.concatenate([np.array(x, int) for x in nb]); K = coo_matrix((np.ones(len(I)), (I, J)), shape=(n, n)).tocsr(); kd = np.asarray(K.sum(1)).ravel()
    for _ in range(it):
        c = K @ v / kd[:, None]; q = samp(sdf, c); d = np.clip(q + r, 0, 1.2) - np.clip(-2.4 - q, 0, 1.2)     # out of the brain, but not into the skull; whole cross-sections move together
        D_ = outward(c) * d[:, None]; D_ = K @ D_ / kd[:, None]; D_ = K @ D_ / kd[:, None]; v = v + D_
    return v
from scipy.sparse import diags
from scipy.sparse.linalg import splu
def shape_keeper(b, f, lam):
    """Smooth deformation of mesh b towards target points: neighbouring vertices must move together, so tubes keep their shape."""
    e = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]], cKDTree(b).query_pairs(1.2, output_type='ndarray')]); e = np.unique(np.sort(e, 1), axis=0); e = e[e[:, 0] != e[:, 1]]
    w = 1 / np.maximum(np.linalg.norm(b[e[:, 0]] - b[e[:, 1]], axis=1), .4); n = len(b); W = coo_matrix((np.r_[w, w], (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(n, n)).tocsr()
    dg = np.asarray(W.sum(1)).ravel(); m = np.maximum(dg, 1e-3) * lam; lu = splu((diags(dg + m) - W).tocsc()); return lambda t: b + lu.solve((t - b) * m[:, None])
def settle(b, f, deep, side=0):
    k = shape_keeper(b, f, .02); v = k(carry(b))
    if deep: return v
    if side: v = shape_keeper(b, f, .3)(on_medial(v, side))
    for lam in (.03, .03, .04, .05): v = shape_keeper(b, f, lam)(lift(v, f, .9, 9))
    return v
TR = {NAME[k].format(*SD[s]) for k in NAME for s in 'LR'} | {'Basilar artery'}
def job(n):
    b, f = M[n]['v'], M[n]['f']
    return settle(b, f, bool(re.search(DEEP, n, re.I)), (0 if not re.search(MEDIAL, n, re.I) else -1 if re.search('left', n, re.I) else 1))
import multiprocessing as mp
os.environ['OBJC_DISABLE_INITIALIZE_FORK_SAFETY'] = 'YES'; todo = sorted((n for n, m in M.items() if m['g'] == 'artery' and n not in TR), key=lambda n: -len(M[n]['v']))
with mp.get_context('fork').Pool(4) as pool:
    for n, v in zip(todo, pool.map(job, todo, chunksize=1)): M[n]['v'] = v
for s in 'LR':
    lo, up = SD[s]
    put(f'{up} internal carotid artery', 'artery', SEG['ICAf', s], RAD['ICA'], 'mri')
    put(NAME['M1'].format(lo, up), 'artery', SEG['M1', s], RAD['M1'], 'mri')
    put(NAME['A1'].format(lo, up), 'artery', np.vstack([SEG['A1', s], SEG['A2', s][1:]]), RAD['A1'], 'mri')
    put(NAME['P1'].format(lo, up), 'artery', SEG['P1', s], RAD['P1'], 'mri'); put(NAME['P2'].format(lo, up), 'artery', SEG['P2', s], RAD['P2'], 'mri')
    put(NAME['SCA'].format(lo, up), 'artery', SEG['SCA', s], RAD['SCA'], 'mri')
    # vertebral: neck from the model, atlas loop and intracranial part traced
    va = M[f'{up} vertebral artery']; low = OLD[f'{up} vertebral artery']; c = centreline(low, va['f'], low[np.argmin(low[:, 2])]); c = c[c[:, 2] < -106]; g = SEG['VA', s]
    put(f'{up} vertebral artery', 'artery', np.vstack([smooth(spline(np.vstack([c[::2], g[0:1]]), s=.3), 2)[:-1], g]), RAD['VA'], 'mri')
put('Basilar artery', 'artery', basi, [1.7, 1.6], 'mri')
a, b = SEG['A1', 'L'][-1], SEG['A1', 'R'][-1]; put('Anterior communicating artery', 'artery', np.linspace(a, b, 8), .8, 'mri')
def onside(w, s): return np.array(w, float) if s == 'L' else mir(w)
for s in 'LR':
    lo, up = SD[s]; I = SEG['ICA', s]; q = I[np.argmin(np.abs(I[:, 2] + 14.6) + 5 * (I[:, 1] > 6))]
    put(f'{up} posterior communicating artery', 'artery', clear(spline([q, (q + SEG['P1', s][-1]) / 2 + [0, 0, -.8], SEG['P1', s][-1]]), .5, (4, 4)), .6, 'mri')
    ai = clear(spline(onside([(-2.6, -15.4, -43), (-9, -17.5, -43.2), (-15, -23.5, -43.6), (-21.5, -28.3, -42.2), (-26.5, -33, -43.5), (-36, -36.5, -46)], s)), .5, (4, 0)); put(f'{up} anterior inferior cerebellar artery', 'artery', ai, [.7, .4], 'rhoton')
    v0 = SEG['VA', s]; v0 = v0[np.argmin(np.abs(v0[:, 2] + 58.5))]
    pi = spline(np.vstack([v0, onside([(-13.5, -31, -57.5), (-13.3, -37, -57.5), (-9, -42.5, -60), (-7.5, -47, -65), (-6, -46.5, -57), (-5.5, -50, -50.5), (-7, -61, -55), (-13, -74, -59), (-22, -82, -58)], s)])); put(f'{up} posterior inferior cerebellar artery', 'artery', clear(pi, .6, (4, 0), 20), [.9, .5], 'rhoton')
    M.pop('Anterior inferior cerebellar artery', None)

# ---------------------------------------------------------------- cranial nerves
def tail(n, axis=1, k=2.0):       # posterior end of an existing orbital branch
    v = M[n]['v']; return v[v[:, axis] < v[:, axis].min() + k].mean(0)
for s in 'LR':
    lo, up = SD[s]
    III = onside([(-3.6, -14.8, -18), (-6.5, -9.5, -16.7), (-10, -2, -17), (-14, 6, -18.4), (-18.5, 13.5, -19.6)], s); a, b = tail(f'Superior branch of {lo} oculomotor nerve'), tail(f'Inferior branch of {lo} oculomotor nerve'); e = (a + b) / 2
    c = spline(np.vstack([III, e + [0, -2, 0]])); parts = [(clear(c, 1, (5, 8)), [1.1, .9]), (np.linspace(c[-1], a, 8), .6), (np.linspace(c[-1], b, 8), .7)]; join(f'{up} oculomotor nerve', 'nerve', parts, 'mri')
    # trochlear: dorsal midbrain below the inferior colliculus, around the peduncle between PCA and SCA
    old = M[f'{up} trochlear nerve']; cl = centreline(old['v'], old['f'], old['v'][np.argmax(old['v'][:, 1])])[::-1]; cl = cl[cl[:, 1] > 14]
    iv = onside([(-3.5, -43.5, -20.5), (-9, -40, -21), (-14.5, -31, -21), (-16.2, -22, -20.6), (-14.5, -12, -19.6), (-14.5, 0, -20), (-16.5, 8, -19.5)], s)
    put(f'{up} trochlear nerve', 'nerve', clear(spline(np.vstack([iv, cl[::3]]), s=.3), .5, (2, 30)), .45, 'rhoton')
    v1 = tail(f'{up} ophthalmic nerve'); gg = np.array([-19.3, -5, -32.3]) if s == 'L' else np.array([12.6, -6, -32.6])
    root = np.array([(-19.3, -24, -31.3), (-17.6, -18, -31.3), (-16.8, -12.5, -31.6)] if s == 'L' else [(17, -25, -31.5), (15.6, -19.5, -31.8), (13, -13.5, -32)], float)
    sg = -1 if s == 'L' else 1; r0 = clear(spline(np.vstack([root, gg])), 1.6, (3, 0))
    join(f'{up} trigeminal nerve (root and ganglion)', 'nerve', [(r0, [1.6, 1.7, 2.3]), (np.linspace(gg, gg + [sg * 1.5, 3.5, .5], 6), [2.4, 1.6])], 'mri')
    ov = M[f'{up} ophthalmic nerve']; put(f'{up} ophthalmic nerve', 'nerve', clear(spline([gg + [sg * .3, 2.5, 1.5], gg + [sg * .6, 7, 6], np.array([gg[0] + sg * .5, 13, -17.5]), ov['v'][ov['v'][:, 1] > ov['v'][:, 1].max() - 2].mean(0)]), 1, (2, 2)), .9, 'rhoton')
    put(f'{up} maxillary nerve', 'nerve', spline([gg + [sg * .8, 3, 0], gg + [sg * 1.6, 12, 1.5], gg + [sg * 2.5, 22, 1.5], gg + [sg * 4, 32, 1]]), 1.0, 'rhoton')
    put(f'{up} mandibular nerve', 'nerve', spline([gg + [sg * 1.4, 1.5, -1], gg + [sg * 4.5, 3, -7], gg + [sg * 5.5, 4.5, -14], gg + [sg * 6, 5, -22]]), 1.3, 'rhoton')
    lr = voxels([NAME2V[f'{lo} lateral rectus']]); lr = lr[lr[:, 1] < lr[:, 1].min() + 9].mean(0); ic = SEG['ICA', s]; ic = ic[np.argmin(np.abs(ic[:, 2] + 24) + np.abs(ic[:, 1] - 6))]
    vi = np.vstack([onside([(-6, -20.5, -45), (-9, -17, -42), (-11.7, -13.5, -37), (-12.3, -9, -31)], s), ic + [sg * 2.9, -4, -1.2], ic + [sg * 2.9, 3, 1], [(ic[0] + lr[0]) / 2, (ic[1] + lr[1]) / 2 + 2, -17], lr])
    put(f'{up} abducens nerve', 'nerve', clear(spline(vi), .6, (3, 6)), .55, 'mri')
    iac = [(-24, -26, -40.4), (-34, -23.3, -39)] if s == 'L' else [(20.5, -25, -40.4), (31, -22.4, -39)]
    rez = np.array([-15.2, -27.6, -43.6]); rez = rez if s == 'L' else mir(rez[None])[0]
    for nm, dy, dz, r, off in [(f'{up} facial nerve', .9, .8, .6, 1.6), (f'{up} vestibulocochlear nerve', -.6, -.6, .95, 0)]:
        c = spline(np.vstack([rez + [-sg * off, off * .9, 0], np.array(iac) + [0, dy, dz]])); put(nm, 'nerve', clear(c, r, (3, 6)), r, 'mri')
    J = np.array([-25, -26.2, -49.7]) if s == 'L' else np.array([20.2, -26, -49.6])      # jugular foramen
    for nm, z0, y0, r, d in [('glossopharyngeal', -46.3, -30.2, .5, (0, .9, .9)), ('vagus', -48.6, -31, .8, (0, 0, 0))]:
        a0 = onside([(-12.6, y0, z0)], s)[0]; put(f'{up} {nm} nerve', 'nerve', np.vstack([clear(spline([a0, (a0 + J) / 2 + [0, -.5, .4], J + d]), r, (2, 3)), np.linspace(J + d, J + d + [sg * 2.5, 1.5, -9], 8)[1:]]), r, 'mri')
    sp = onside([(-10.5, -36, -78), (-12, -35.5, -68), (-14.3, -33.5, -58), (-19.5, -30, -52)], s); put(f'{up} accessory nerve', 'nerve', np.vstack([clear(spline(np.vstack([sp, J + [0, -.9, -.8]])), .5, (0, 3)), np.linspace(J + [0, -.9, -.8], J + [sg * 4, -1, -11], 8)[1:]]), .5, 'rhoton')
    # CN XII leaves through the hypoglossal canal, read on the T1 between the condyle and the jugular tubercle
    xii = {'R': [(6.4, -27.5, -57.5), (8.5, -28, -60.5), (10.5, -27.5, -62.3), (14.5, -24, -61.4), (18, -19, -60), (22.5, -15, -63.5), (24, -14, -69)], 'L': [(-8.8, -27.5, -57.5), (-10.8, -28, -60), (-12.5, -28, -61.2), (-16, -24.5, -60.2), (-21, -19, -59), (-26, -15, -63), (-28, -14, -69)]}[s]
    put(f'{up} hypoglossal nerve', 'nerve', clear(spline(xii), .6, (2, 0)), .6, 'mri')
    for n in list(M):
        if M[n]['g'] == 'nerve' and M[n]['s'] == 'bp3d' and up.lower() in n.lower() and re.search('frontal nerve|lacrimal|nasociliary', n): M[n]['v'] = shape_keeper(M[n]['v'], M[n]['f'], .04)(lift(M[n]['v'], M[n]['f'], .4, 6))

# ---------------------------------------------------------------- dural sinuses and deep veins
TOR = np.array([5.0, -96, -36.5])
C0 = np.array([-20., 15.]); pts = []
for ph in np.radians(np.arange(22, 216, 3)):
    d = np.array([np.cos(ph), np.sin(ph)]); t = np.arange(20, 130, .5); y = C0[0] + d[0] * t; z = C0[1] + d[1] * t; j = np.round(y - O[1]).astype(int); k = np.round(z - O[2]).astype(int)
    g = (j >= 0) & (j < NY) & (k >= 0) & (k < NZ); o_ = np.zeros(len(t), bool); o_[g] = ok[k[g], j[g]]
    if not o_.any(): continue
    i = np.where(o_)[0].max(); xc = xmS[k[i], j[i]]; rr = []          # the sinus sits between the upper medial edges of the hemispheres
    for dx in (-11, -9, -7, 7, 9, 11):
        q = np.stack([np.full(len(t), xc + dx), y, z], 1); b_ = samp(sdf, q) > 0
        if b_.any(): rr.append(t[np.where(b_)[0].max()])
    R_ = np.median(rr) - .5 if rr else t[i]; pts.append((xc, C0[0] + d[0] * R_, C0[1] + d[1] * R_))
sss = np.array(pts); sss = sss[(sss[:, 2] > -31) | (sss[:, 1] > 0)]; sss = np.vstack([sss, TOR + [1.5, -2, 5], TOR]); sc_ = smooth(spline(sss, 1.5, s=1.5), 3); u_ = np.stack([0 * sc_[:, 0], sc_[:, 1] - C0[0], sc_[:, 2] - C0[1]], 1); u_ /= np.linalg.norm(u_, axis=1, keepdims=True); sc_ = smooth(to_void(sc_ + u_ * 2.5 * np.clip((sc_[:, 1:2] - TOR[1]) / 6, 0, 1), 2.5, 5), 2); put('Superior sagittal sinus', 'vein', sc_, [1.2, 2.4, 3.2, 3.8], 'mri')
# deep veins read on the T2: they lie to the right of the midline of the head behind the pineal
gal = np.array([3, -50, -5.7])
put('Straight sinus', 'vein', spline([(3.2, -57, -2), (3, -62, -5), (3.2, -68, -12), (3.7, -74, -19.6), (4.1, -80, -27.2), (6.6, -88, -33), TOR], s=.05), [1.8, 2.2, 2.6], 'mri'); put('Great cerebral vein (vein of Galen)', 'vein', spline([gal, (3, -52, -4.8), (3, -54.5, -2.8), (3.2, -57, -2)]), 1.9, 'mri')
ICV = {'R': [(2.9, -7.5, 11.5), (2.3, -12, 13.2), (2.3, -20, 12.4), (2.1, -23.6, 11), (3.2, -28, 8.2), (4.5, -33.8, 4), (6.6, -37.8, 0), (5.9, -41.2, -4), (5, -46, -5.8), gal], 'L': [(-2.4, -7.5, 12.5), (0, -13, 15.3), (.3, -20, 14.8), (.6, -27.2, 11), (.7, -31.3, 8), (0, -35.3, 4), (-.8, -38.7, 0), (-.2, -42.2, -4), (1.5, -46, -5.6), gal]}
TS = {'R': [TOR, (14, -96, -36), (26, -92, -36), (38, -85.5, -36), (47, -76, -35.5), (52, -66, -36), (53, -55, -38.5), (52, -48.5, -43), (49.5, -43.5, -49), (44, -40, -55), (35, -37, -59), (27, -31, -57), (22, -27.5, -53)],
      'L': [TOR + [-3, 0, -1], (-6, -97, -39), (-18, -95, -39.5), (-30, -91, -38), (-42, -84.5, -35.5), (-52, -73, -33.5), (-57.5, -60, -34.5), (-58, -50.5, -39), (-55, -45, -45.5), (-50, -41, -51), (-42, -38, -56.5), (-32, -32.5, -57.5), (-27, -28, -53)]}
bot = []
for s in 'LR':
    lo, up = SD[s]; c = spline(TS[s], s=.05); j = np.argmin(np.linalg.norm(c - np.array(TS[s][6 if s == 'R' else 6]), axis=1)); r = [3.8, 3.8, 3.8] if s == 'R' else [2.2, 2.6, 3.0]
    put(f'{up} transverse sinus', 'vein', c[:j + 1], r, 'mri'); put(f'{up} sigmoid sinus', 'vein', c[j - 2:], [r[-1] - .5, *[r[-1]] * 8, r[-1] + .4], 'mri'); bot.append(c[j])
    put(f'{up} superior petrosal sinus', 'vein', spline(np.vstack([c[j], [(-42, -40, -31), (-30, -25, -29.5), (-21, -12, -27)] if s == 'L' else [(38, -38, -31), (26, -25, -29.5), (15, -12, -27)]]), s=.1), 1.0, 'rhoton')
    put(f'{up} internal cerebral vein', 'vein', spline(ICV[s], s=.02), .9, 'mri')
    put(f'{up} basal vein (of Rosenthal)', 'vein', clear(spline(np.vstack([onside([(-13, 0, -9), (-15, -9, -9.5), (-19, -20, -9.5), (-18, -29, -9.5), (-11, -38, -8)], s), ICV[s][-2]])), .9, (0, 4)), .9, 'rhoton')

# ---------------------------------------------------------------- the skull must enclose the brain and the sinuses
wall = np.zeros(LAB.shape, bool)
for n in M:
    if re.search('sagittal|transverse|sigmoid', n) and M[n]['g'] == 'vein':
        c = M[n]['c']; c = c[c[:, 2] > -56]; q = (c[:, None] + np.random.default_rng(0).normal(size=(1, 400, 3)) * [1.4, 1.4, 1.4]).reshape(-1, 3); i_ = np.clip(np.round(q - O).astype(int), 0, [NX - 1, NY - 1, NZ - 1]); wall[i_[:, 2], i_[:, 1], i_[:, 0]] = True
enc = ndi.binary_closing(par | np.isin(LAB, VENT) | ndi.binary_closing(wall, iterations=2), iterations=3); enc[:max(0, int(-66 - O[2]))] = False      # cord and foramen magnum stay open
sd2 = ndi.gaussian_filter(ndi.distance_transform_edt(enc) - ndi.distance_transform_edt(~enc), .7); wide = ndi.gaussian_filter(sd2, 4); WZ, WY, WX = np.gradient(wide)
VAULT = ['Occipital bone', 'Frontal bone'] + [f'{s} {b} bone' for s in ('Left', 'Right') for b in ('parietal', 'temporal')]
bv = np.vstack([M[n]['v'] for n in VAULT]); cut = np.cumsum([0] + [len(M[n]['v']) for n in VAULT]); b0 = bv.copy()
near_v = lambda v: (np.linalg.norm(v[:, :2] - [-2, -32], axis=1) > 19) | (v[:, 2] > -50)       # not the foramen magnum rim or condyles
cl, inv = np.unique(np.round(bv / 2.5).astype(int), axis=0, return_inverse=True); inv = inv.ravel(); cnt = np.bincount(inv)
for _ in range(8):      # displacement on a coarse cloud, both tables of the bone move together
    need = np.clip(samp(sd2, bv) + 1.5, 0, 4) * near_v(bv); need[need < .05] = 0; nc = np.zeros(len(cl)); np.maximum.at(nc, inv, need); pc = np.stack([np.bincount(inv, bv[:, k]) for k in range(3)], 1) / cnt[:, None]
    t_ = cKDTree(pc); d_, i_ = t_.query(pc, k=40); mx = np.where(d_ < 7, nc[i_], 0).max(1); w_ = np.exp(-(d_ / 6) ** 2 / 2); sm = (w_ * mx[i_]).sum(1) / w_.sum(1)
    g_ = -np.stack([samp(WX, pc), samp(WY, pc), samp(WZ, pc)], 1); g_ /= np.linalg.norm(g_, axis=1, keepdims=True) + 1e-6; mv = g_ * sm[:, None] * .8; mv = (w_[..., None] * mv[i_]).sum(1) / w_.sum(1)[:, None]
    d3, i3 = t_.query(bv, k=8); w3 = np.exp(-(d3 / 3) ** 2 / 2) + 1e-9; bv = bv + (w3[..., None] * mv[i3]).sum(1) / w3.sum(1)[:, None]
print('skull: inside the brain before %.1f%%, after %.1f%%; moved median %.1f, 95th centile %.1f mm' % (100 * (samp(sd2, b0) > .5).mean(), 100 * (samp(sd2, bv) > .5).mean(), np.median(np.linalg.norm(bv - b0, axis=1)), np.percentile(np.linalg.norm(bv - b0, axis=1), 95)))
# keep the outer table outside the inner one (at least 2 mm of bone); all bones together so the sutures stay closed
g_ = -np.stack([samp(WX, bv), samp(WY, bv), samp(WZ, bv)], 1); g_ /= np.linalg.norm(g_, axis=1, keepdims=True) + 1e-6; N = np.zeros_like(bv)
for k, n in enumerate(VAULT):
    f = M[n]['f'] + cut[k]; fn = np.cross(b0[f[:, 1]] - b0[f[:, 0]], b0[f[:, 2]] - b0[f[:, 0]])
    for q in range(3): np.add.at(N, f[:, q], fn)
N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9; fc = (N * g_).sum(1); out, inn = fc > .5, fc < -.5; h = -samp(wide, bv); to = np.where(out)[0]
dd, ii_ = cKDTree(bv[inn]).query(bv[to], k=6); ok_ = dd[:, 0] < 8; hh = np.median(h[inn][ii_], axis=1); need = np.clip(hh + 2 - h[to], 0, 5) * near_v(bv[to]) * ok_
to_t = cKDTree(bv[to])
for _ in range(2): d_, i_ = to_t.query(bv[to], k=30); w_ = np.exp(-(d_ / 6) ** 2 / 2); need = np.maximum((w_ * need[i_]).sum(1) / w_.sum(1), .6 * need)
d_, i_ = to_t.query(bv, k=6); w_ = np.exp(-(d_ / 4) ** 2 / 2) + 1e-9; push = (w_ * need[i_]).sum(1) / w_.sum(1) * np.clip((fc + .5) / .8, 0, 1) * (d_[:, 0] < 9)
bv = bv + g_ * push[:, None]; print('skull: outer table raised >0.5 mm over %.0f%% of its surface, max %.1f mm' % (100 * (need > .5).mean(), push.max()))
for k, n in enumerate(VAULT): M[n]['v'] = bv[cut[k]:cut[k + 1]]

# ---------------------------------------------------------------- falx and tentorium from the gap between the segmented brain parts
def sheet(ok, P3, th=0.35):
    """Double-sided mesh from a boolean grid and its 3D points."""
    ii = -np.ones(ok.shape, int); ii[ok] = np.arange(ok.sum()); V = P3[ok]; q = ok[:-1, :-1] & ok[1:, :-1] & ok[:-1, 1:] & ok[1:, 1:]; a, b, c, d = ii[:-1, :-1][q], ii[1:, :-1][q], ii[1:, 1:][q], ii[:-1, 1:][q]
    F = np.vstack([np.c_[a, b, c], np.c_[a, c, d]]); N = np.zeros_like(V); fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    for i in range(3): np.add.at(N, F[:, i], fn)
    N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9; n = len(V); return np.vstack([V + N * th, V - N * th]), np.vstack([F, F[:, ::-1] + n])
def clean(m, it=2):
    m = ndi.binary_opening(ndi.binary_closing(np.pad(m, 6), iterations=it), iterations=it)[6:-6, 6:-6]; l, n = ndi.label(m); return m if n < 2 else l == 1 + np.argmax(ndi.sum(m, l, range(1, n + 1)))
cc = voxels([NAME2V['corpus callosum']]); kk, jj = np.mgrid[0:NZ, 0:NY]; yy, zz = jj + O[1], kk + O[2]
dcc = cKDTree(cc[:, 1:]).query(np.c_[yy.ravel(), zz.ravel()])[0].reshape(yy.shape); need = 5 + 10 * np.clip((yy + 50) / 80, 0, 1)
v4 = clean(ok & (dcc > need) & ~((zz < 12) & (yy > -58) & (yy < 38)) & (zz > -34), 2); st = 2; sub = (slice(None, None, st),) * 2
V, F = sheet(v4[sub], np.stack([nansmooth(xm, 2), yy, zz], -1)[sub]); M['Falx cerebri'] = {'v': V, 'f': F, 'g': 'dura', 's': 'mri'}
cer = isL | isR | np.isin(LAB, [v for v, n in names.items() if 'hippocampus' in n]); cbm = (LAB >= 300) & (LAB < 378) | np.isin(LAB, (7, 46))
zs = np.arange(NZ) + O[2]; top = np.where(cbm.any(0), zs[NZ - 1 - np.argmax(cbm[::-1], 0)], np.nan); up_ = cer & (zs[:, None, None] > np.nan_to_num(top, nan=1e3)[None] - 3); low = np.where(up_.any(0), zs[np.argmax(up_, 0)], np.nan)
g = low - top; ok2 = (g > -3) & (g < 16); zt = np.where(ok2, np.where(g > 6, low - 2, (low + top) / 2), np.nan); jj, ii = np.mgrid[0:NY, 0:NX]
okt = clean(ok2, 2); V, F = sheet(okt[sub], np.stack([ii + O[0], jj + O[1], nansmooth(zt, 1.6)], -1)[sub]); M['Tentorium cerebelli'] = {'v': V, 'f': F, 'g': 'dura', 's': 'mri'}

# ---------------------------------------------------------------- inner ear: the only bright fluid inside the dense petrous bone on T2
from skimage.measure import marching_cubes
UP = 3
# limits read slice by slice: they keep the cochlea, the labyrinth and the CSF of the acoustic canal apart (x = distance from the midline side)
EAR = {'R': {'co': lambda x, y, z: (x > 28) & (x < 37.4) & (y > np.where(z > -43.4, -20.6, -23.2)) & (x < np.where(z > -43.4, 35.4, 37.4)) & (y < -16.3) & (z < -38.5) & (z > -47),
             'la': lambda x, y, z: (x > 34.4) & (x < 44) & (z < -33) & (z > -47.5) & (y < np.where(z > -43.4, -20.8, -23.3)) & (y > -31 - (x - 35.5) * .3) & ~((z > -36.5) & (y > -21.5))},
       'L': {'co': lambda x, y, z: (x > 29.5) & (x < 38.6) & (y > np.where(z > -41.6, -22.6, np.minimum(-22.4, -22.4 - (x - 32) * .4))) & (x < np.where(z > -41.6, 37.2, 38.6)) & (y < -17.5) & (z < -36.4) & (z > -45.5) & ~((z > -38) & (y > -19.2)),
             'la': lambda x, y, z: (x > np.where((z > -37.6) & (y < -26), 35.2, 36.3)) & (x < 45) & (z < -31.6) & (z > -45) & (y < np.where(z > -41.6, -22.4, -26)) & (y > -31.8 - (x - 35.5) * .6) & (y > -34.6) & ~((z > -34.6) & (y > -24)) & ~((z > -41.6) & (y > -22.7) & (x < 37))}}
for s, sg in (('L', -1), ('R', 1)):
    lo, up = SD[s]; c0 = np.array({'L': (-39, -24, -38), 'R': (36, -23.5, -38.5)}[s], float); hw = np.array([12, 14, 12]); a_ = idx(c0 - hw); b_ = idx(c0 + hw) + 1
    sub = ndi.zoom(T2[a_[2]:b_[2], a_[1]:b_[1], a_[0]:b_[0]], UP, order=3); base = O + a_
    kk, jj, ii = np.indices(sub.shape); shp = np.array([b_[0] - a_[0], b_[1] - a_[1], b_[2] - a_[2]]); p = [base[q] + g * (shp[q] - 1) / (shp[q] * UP - 1) for q, g in zip(range(3), (ii, jj, kk))]
    x, y, z = p[0] * sg, p[1], p[2]; P_EAR = EAR[s]
    for part, nm in (('co', 'cochlea'), ('la', 'vestibule and semicircular canals')):
        m = (sub > 72) & P_EAR[part](x, y, z); l, n = ndi.label(m); sz_ = ndi.sum(m, l, range(1, n + 1)); m = np.isin(l, 1 + np.where(sz_ > 70)[0])
        f_ = ndi.gaussian_filter(np.where(ndi.binary_dilation(m, iterations=2), np.clip(sub, 0, 200), 0), .8); v, f, _, _ = marching_cubes(f_, 62); v = v[:, ::-1]; v = base + v * (shp - 1) / (shp * UP - 1); M[f'{up} {nm}'] = {'v': v, 'f': f[:, ::-1], 'g': 'ear', 's': 'mri'}
        print(f'  {up} {nm}: {m.sum() / UP**3:.0f} mm3, centre {v.mean(0).round(1)}')

# ---------------------------------------------------------------- pack
allV = np.vstack([m['v'] for m in M.values()]); lo = allV.min(0) - 1; sc = (allV.max(0) + 1 - lo) / 65535.0; buf, dirx = bytearray(), []
for n, m in M.items():
    big = len(m['v']) > 65535; dirx.append({'name': n, 'g': m['g'], 's': m['s'], 'o': len(buf), 'nv': len(m['v']), 'nt': len(m['f']), 'u32': big})
    buf += np.round((m['v'] - lo) / sc).astype('<u2').tobytes(); buf += m['f'].astype('<u4' if big else '<u2').tobytes()
    if len(buf) % 4: buf += b'\0' * (4 - len(buf) % 4)
write_png(P('dist/data/bp3d.png'), np.frombuffer(bytes(buf), np.uint8))
json.dump({'lo': lo.round(4).tolist(), 'sc': sc.tolist(), 'bytes': len(buf), 'meshes': dirx}, open(P('dist/data/bp3d.json'), 'w'), separators=(',', ':'))
import collections; print(len(dirx), 'meshes', collections.Counter((d['g'], d['s']) for d in dirx))
json.dump({'torcula': TOR.tolist(), 'L_transverse_sigmoid': bot[0].tolist(), 'R_transverse_sigmoid': bot[1].tolist()}, open(P('data/neuro_landmarks.json'), 'w'))
