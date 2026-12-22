"""Measure skull/brain landmarks on the atlas head, plan each approach from its textbook
definition, check it, and write dist/data/plan.json + dist/data/tis.png (tissue classes).
Run: python3 -I tools/plan_approaches.py"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import *
from scipy import ndimage
import re
from pngbytes import png_bytes as write_png

B = bp3d()
T1, T2 = vol('t1.png'), vol('t2.png')
BONES = [n for n, (v, g) in B.items() if g == 'bone']
ART = np.vstack([v for n, (v, g) in B.items() if g in ('artery', 'vein')])      # arteries, sinuses and deep veins
ART_NAME = np.concatenate([[n] * len(v) for n, (v, g) in B.items() if g in ('artery', 'vein')])
SIN = {n: cKDTree(v) for n, (v, g) in B.items() if g == 'vein'}
NEURO = json.load(open(P('data/neuro_landmarks.json')))
def clearance(entry, target, names, skip=0):
    """Closest approach of the straight line to the wall of the named sinuses (mm)."""
    L = np.linalg.norm(target - entry); q = entry + np.outer(np.arange(skip, L, .5), (target - entry) / L)
    return min(SIN[n].query(q)[0].min() for n in names)
art_tree = cKDTree(ART)
REPORT = []
say = lambda *a: REPORT.append(' '.join(str(x) for x in a))
r1 = lambda p: [round(float(x), 1) for x in p]

# ---------------------------------------------------------------- tissue classes
TIS = ['', 'Scalp & soft tissue', 'Air (sinus, nasal cavity or ear canal)', 'CSF', 'Dura, meninges & unlabelled tissue'] + BONES
zz, yy, xx = np.nonzero(HEAD & (LAB == 0))
pts = np.stack([xx + O[0], yy + O[1], zz + O[2]], 1)
bv = np.vstack([B[n][0] for n in BONES]); bi = np.concatenate([[i] * len(B[n][0]) for i, n in enumerate(BONES)])
brain = (LAB > 0) & (LAB < 4000)
dist_brain = ndimage.distance_transform_edt(~brain)
depth_out = ndimage.distance_transform_edt(HEAD)
d, k = cKDTree(bv).query(pts, distance_upper_bound=6.5)
t1u, t2u = T1[zz, yy, xx], T2[zz, yy, xx]
void = (t1u < 30) & (t2u < 35)
isb = np.isfinite(d) & (dist_brain[zz, yy, xx] > 1.0) & (t2u < 150) & ((void & (d <= 2.5)) | (~void & (d <= 4.5) & (t2u < 75) & (t1u < 120)))
tis = np.zeros(LAB.shape, np.uint8)
un = HEAD & (LAB == 0)
tis[un] = 1
tis[un & (T1 < 30) & (T2 < 35) & (depth_out > 4)] = 2
intra = un & (dist_brain <= 6)
tis[intra & (T2 >= 140)] = 3
tis[intra & (T2 < 140)] = 4
tis[zz[isb], yy[isb], xx[isb]] = 5 + bi[k[isb]]
write_png(P('dist/data/tis.png'), tis.tobytes())


def tis_at(p):
    i = idx(p)
    if (i < 0).any() or i[0] >= NX or i[1] >= NY or i[2] >= NZ:
        return 0
    return int(tis[i[2], i[1], i[0]])


def name_at(p):
    v = lab_at(p)
    if v:
        return V2NAME[v]
    t = tis_at(p)
    return TIS[t] if t else ('unlabelled' if inside(HEAD, p) else 'outside')


def sample(entry, target, step=0.5):
    """Atlas value and tissue class at every step of a straight line."""
    entry, target = np.asarray(entry, float), np.asarray(target, float); L = np.linalg.norm(target - entry); t = np.arange(0, L + 1e-6, step); q = entry + np.outer(t, (target - entry) / L)
    i = np.round(q - O).astype(int); g = ((i >= 0) & (i < [NX, NY, NZ])).all(1); i = np.where(g[:, None], i, 0)
    return t, np.where(g, LAB[i[:, 2], i[:, 1], i[:, 0]], 0).astype(int), np.where(g, tis[i[:, 2], i[:, 1], i[:, 0]], 0).astype(int), g & HEAD[i[:, 2], i[:, 1], i[:, 0]], q


def segments(entry, target, step=0.5):
    t, lab, ti, hd, _ = sample(entry, target, step); key = np.where(lab > 0, lab, np.where(ti > 0, -ti, np.where(hd, -900, -901))); segs = []
    for a in np.r_[0, 1 + np.where(np.diff(key))[0]]:
        k = key[a]; segs.append([V2NAME[k] if k > 0 else TIS[-k] if k > -900 else 'unlabelled' if k == -900 else 'outside', t[a], t[a], max(k, 0)])
    ends = np.r_[np.where(np.diff(key))[0], len(key) - 1]
    for g, e in zip(segs, ends): g[2] = t[e]
    return segs


def mm(segs, pred):
    """mm of path whose atlas value satisfies pred(v)."""
    return sum(b - a + 0.5 for n, a, b, v in segs if pred(v))

IS_CB = lambda v: 300 <= v <= 377
IS_CEREBRUM = lambda v: 1000 <= v < 3000 or v in (2, 41)
IS_VENT = lambda v: v in (4, 43, 5, 44, 24, 15)
IS_GYRUS_WM = lambda v: 1000 <= v < 3000 or v in (2, 41)


def first_depth(entry, target, pred, step=0.5):
    L = np.linalg.norm(target - entry); d = (target - entry) / L
    for t in np.arange(0, L + 1e-6, step):
        if pred(entry + d * t):
            return t
    return None


def arteries_near(entry, target, r=4):
    L = np.linalg.norm(target - entry); d = (target - entry) / L
    out = {}
    for t in np.arange(0, L, 0.5):
        for j in art_tree.query_ball_point(entry + d * t, r):
            dd = np.linalg.norm(ART[j] - entry - d * t)
            n = ART_NAME[j]
            if n not in out or dd < out[n][0]:
                out[n] = (dd, t)
    return sorted(((v[0], v[1], n) for n, v in out.items()))


def outward_normal(p):
    """Head-surface normal at a skin point, from the smoothed head mask."""
    i = idx(p); s = 6
    sub = HEAD[max(i[2]-s, 0):i[2]+s+1, max(i[1]-s, 0):i[1]+s+1, max(i[0]-s, 0):i[0]+s+1].astype(float)
    sub = ndimage.gaussian_filter(sub, 2.5)
    c = np.array(sub.shape) // 2
    gz, gy, gx = np.gradient(sub)
    g = np.array([gx[tuple(c)], gy[tuple(c)], gz[tuple(c)]])
    return -unit(g)


# ---------------------------------------------------------------- landmarks
LM = {}
def lm(key, name, p, note=''):
    LM[key] = {'key': key, 'name': name, 'p': r1(p), 'note': note}
    say(f'  {name:42s} {r1(p)}  {note}')
    return np.asarray(p, float)

C0 = np.array([0., -20., 0.])
def skin(p, d=None):
    d = unit(p - C0) if d is None else unit(d)
    return skin_along(np.asarray(p, float) - d * 3, d)

say('LANDMARKS (atlas mm; AC = origin; +x right, +y anterior, +z up)')
fr = B['Frontal bone'][0]; occ = B['Occipital bone'][0]
par = {s: B[f'{s} parietal bone'][0] for s in ['Left', 'Right']}; tem = {s: B[f'{s} temporal bone'][0] for s in ['Left', 'Right']}
nasal = np.vstack([B['Left nasal bone'][0], B['Right nasal bone'][0]])
c = near(fr, nasal, 2.5); c = c[np.abs(c[:, 0] + 2) < 6]
nas_b = np.array([np.median(c[:, 0]), *c[np.argmax(c[:, 1])][1:]])
nasion = lm('nasion', 'Nasion (soft tissue)', skin(nas_b, [0, 1, 0]), 'frontonasal suture, fitted skull')
cs_all = near(fr, np.vstack(list(par.values())), 2.5)
cm = cs_all[np.abs(cs_all[:, 0]) < 4]
bregma_b = cm[np.argmax(cm[:, 2])]
bregma = lm('bregma', 'Bregma (on scalp)', skin(bregma_b), 'coronal meets sagittal suture')
c = near(occ, np.vstack(list(par.values())), 2.5); cm = c[np.abs(c[:, 0]) < 5]
lm('lambda', 'Lambda (on scalp)', skin(cm[np.argmax(cm[:, 2])]), 'lambdoid meets sagittal suture')
TORC = np.array(NEURO['torcula']); torc_z = TORC[2]; torc_low = torc_z - 4.5       # traced on the MRI (wall ~4.5 mm below centre)
torcula = lm('torcula', 'Torcula (confluence of sinuses)', TORC, 'traced on this MRI')
# Rhoton pp. 1316, 1413: the inion lies about 1 cm below the lower margin of the confluence
m = occ[(np.abs(occ[:, 0]) < 3) & (np.abs(occ[:, 2] - (torc_low - 10)) < 3)]
inion_b = m[np.argmin(m[:, 1])]
inion = lm('inion', 'Inion (on scalp)', skin(inion_b, [0, -1, 0]), '1 cm below the lower edge of the torcula')
# foramen magnum read on the midsagittal T1 (the fitted skull was 10 mm too high at the front rim)
opis = lm('opisthion', 'Opisthion', np.array([-3., -55.5, -73.]), 'posterior rim of the foramen magnum, read on the T1')
basion = lm('basion', 'Basion', np.array([-2., -16.5, -63.]), 'lower tip of the clivus, read on the T1')
for s, sg in [('Left', -1), ('Right', 1)]:
    S = s[0]
    a = near(near(par[s], tem[s], 4), occ, 4)
    lm('asterion' + S, f'Asterion, {s.lower()}', skin(a.mean(0)), 'fitted sutures; overlies the lower half of the transverse–sigmoid junction')
    lm('tsj' + S, f'Transverse–sigmoid junction, {s.lower()}', NEURO[f'{S}_transverse_sigmoid'], 'traced on this MRI')
    zy = B[f'{s} zygomatic bone'][0]; q = near(fr[fr[:, 0] * sg > 35], zy, 3.0); fz = q.mean(0)
    lm('fz' + S, f'Frontozygomatic point, {s.lower()}', skin(fz, [sg * 1.0, .45, 0]), 'lateral orbital rim; front end of the Sylvian line')
    sph = B['Sphenoid bone'][0]; sph = sph[sph[:, 0] * sg > 25]
    p_ = near(sph, par[s], 4)
    if len(p_) < 3:
        p_ = near(near(fr, tem[s], 4), sph, 6)
    lm('pterion' + S, f'Pterion, {s.lower()}', skin(p_.mean(0)), 'frontal–parietal–temporal–sphenoid H')
    e = voxels([NAME2V[f'{s.lower()} eyeball']])
    pup = np.array([e[:, 0].mean(), e[:, 1].max(), e[:, 2].mean()])
    lm('pupil' + S, f'Pupil, {s.lower()}', pup, 'front of the eyeball')
    lm('canthus' + S, f'Medial canthus, {s.lower()}', pup + np.array([-sg * 16, -8, 0]), '16 mm medial to the pupil (this subject’s eyeball)')
    mand = B['Mandible'][0]; sd = mand[mand[:, 0] * sg > 20]; cond = sd[np.argmax(sd[:, 2])]
    box = (pts[:, 0] * sg > 40) & (np.abs(pts[:, 1] - cond[1] + 12) < 14) & (np.abs(pts[:, 2] - cond[2] - 4) < 14)
    q = pts[box]; ii = idx(q); q = q[T1[ii[:, 2], ii[:, 1], ii[:, 0]] < 22]
    eam = q.mean(0) if len(q) > 5 else cond + [0, -12, 3]
    lm('eam' + S, f'External auditory meatus, {s.lower()}', eam, f'air in the ear canal ({len(q)} voxels)')
    LM['eam' + S]['cond'] = r1(cond)

# brain landmarks
AC = voxels([142]).mean(0)
aq = voxels([NAME2V['cerebral aqueduct']]); top = aq[np.argsort(-(aq[:, 2] + 0.4 * aq[:, 1]))[:8]].mean(0)
best, PC = -1, None
v3x = voxels([NAME2V['third ventricle']]); v3x = v3x[np.abs(v3x[:, 1] + 27) < 2][:, 0].mean()      # the midline here is the back of the third ventricle
for x in (v3x - .4, v3x, v3x + .4):
    for y in np.arange(top[1] - 3, top[1] + 4, 1):
        for z in np.arange(top[2], top[2] + 2.1, 1):
            i = idx([x, y, z]); v = T1[i[2], i[1], i[0]]
            if v > best: best, PC = v, np.array([x, y, z])
lm('AC', 'Anterior commissure', AC, 'atlas label')
lm('PC', 'Posterior commissure', PC, f'brightest T1 voxel just above the aqueduct opening (T1 {best})')
acpc = np.linalg.norm(AC - PC); MCP = (AC + PC) / 2
say(f'  AC–PC length {acpc:.1f} mm (normal 23–28)')
ey = unit(AC - PC); ez = unit(np.array([0, 0, 1]) - ey * ey[2]); ex = np.cross(ey, ez)
def interior(m_pts, sel):
    """The point deepest inside a structure (in its CSF, not on its wall), among the voxels allowed by sel."""
    m = np.zeros(LAB.shape, bool); i = idx(m_pts); m[i[:, 2], i[:, 1], i[:, 0]] = True; e = ndimage.gaussian_filter(ndimage.distance_transform_edt(m), .6)[i[:, 2], i[:, 1], i[:, 0]]; e = np.where(sel(m_pts), e, -1); return m_pts[np.argmax(e)]
def csf(m_pts, sel):
    """Brightest T2 point (real CSF, not a collapsed or mislabelled part) inside a ventricle label."""
    q = m_pts[sel(m_pts)]; i = idx(q); return q[np.argmax(ndimage.gaussian_filter(T2.astype(float), .6)[i[:, 2], i[:, 1], i[:, 0]])]
acpc_pt = lambda x, y, z: MCP + ex * x + ey * y + ez * z
lm('MCP', 'Mid-commissural point', MCP)
# Foramen of Monro read on the T2: lateral-ventricle CSF joins the third ventricle just behind the AC and fornix columns
for S, p_ in [('L', (-3.4, -5.5, 10.3)), ('R', (2.9, -5.5, 10.3))]:
    lm('fom' + S, f'Foramen of Monro, {"left" if S == "L" else "right"}', p_, 'read on the T2; Rhoton: 1–3.5 mm behind the anterior commissure')

# scalp arcs (radius smoothed along the arc so the voxel staircase does not inflate lengths)
from scipy.ndimage import gaussian_filter1d
def _arc(c, dirs):
    r, keep = [], []
    for d in dirs:
        q = skin_along(c + d * 40, d)
        if q is None: continue
        r.append(np.linalg.norm(q - c)); keep.append(d)
    r = gaussian_filter1d(np.array(r), 6, mode='nearest'); keep = np.array(keep)
    pts_ = c + keep * r[:, None]
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts_, axis=0), axis=1))])
    return L, pts_

def arc_points(start, direction):
    c = C0 + np.array([start[0], 0, 0])
    phi0 = np.arctan2(start[2] - c[2], start[1] - c[1])
    dirs = [np.array([0, np.cos(f), np.sin(f)]) for f in phi0 + direction * np.radians(0.25) * np.arange(960)]
    L, q = _arc(c, dirs)
    return list(zip(L, q))

def along(start, direction, dist):
    for L, q in arc_points(start, direction):
        if L >= dist: return q
    raise RuntimeError('arc too short')

def lateral(p_mid, side, dist):
    r = unit(p_mid - C0); axis = unit(np.cross(r, [1, 0, 0]))
    dirs = [r * np.cos(a) + np.cross(axis, r) * np.sin(a) for a in side * np.radians(0.2) * np.arange(700)]
    L, q = _arc(C0, dirs)
    i = np.searchsorted(L, dist); return q[min(i, len(q) - 1)]

arc = arc_points(nasion, +1)
total = next((L for L, q in arc if q[1] < inion[1] + 2 and q[2] < inion[2] + 2), None)
say(f'  Nasion → inion scalp arc ≈ {total:.0f} mm (adult 330–380)' if total else '  (nasion–inion arc not closed)')
nas_breg = next(L for L, q in arc if q[1] <= bregma[1])
say(f'  Nasion → bregma scalp arc ≈ {nas_breg:.0f} mm (adult ~120–135)')

# Rhoton's scalp lines (pp. 78, 235–239)
if total:
    m50, m75 = along(nasion, +1, .5 * total), along(nasion, +1, .75 * total); upR = along(nasion, +1, .5 * total + 20)
    lm('mid50', '50% point (nasion–inion line)', m50, 'halfway from nasion to inion'); lm('mid75', '75% point (nasion–inion line)', m75, 'back end of the Sylvian line')
    lm('uroland', 'Upper rolandic point', upR, '2 cm behind the 50% point')
    # a taped line follows the shortest path over the scalp: relax a curve on a radial map of the head surface
    CH = np.array([0, -20., 15.]); th_ = np.radians(np.arange(-90, 91)); ph_ = np.radians(np.arange(-180, 181)); RR = np.arange(30, 150, .5)
    PH, TH = np.meshgrid(ph_, th_); U = np.stack([np.cos(TH) * np.cos(PH), np.cos(TH) * np.sin(PH), np.sin(TH)], -1)
    RM = np.zeros(PH.shape); done = np.zeros(PH.shape, bool); hs = ndimage.gaussian_filter(HEAD.astype(np.float32), 1)
    for r in RR[::-1]:
        q = CH + U * r - O; v = ndimage.map_coordinates(hs, [q[..., 2], q[..., 1], q[..., 0]], order=1, cval=0) > .5; RM[v & ~done] = r; done |= v
    RM = ndimage.gaussian_filter(RM, 1.5)
    def on_scalp(q):
        d = q - CH; d /= np.linalg.norm(d, axis=1, keepdims=True); t, f = np.degrees(np.arcsin(d[:, 2])) + 90, np.degrees(np.arctan2(d[:, 1], d[:, 0])) + 180
        return CH + d * ndimage.map_coordinates(RM, [t, f], order=1, mode='nearest')[:, None]
    def scalp_line(a, b, n=41):
        t = np.linspace(0, 1, n)[:, None]; q = on_scalp(a * (1 - t) + b * t + np.array([np.sign(a[0]) * 1.0, 0, 0]) * 30 * np.sin(np.pi * t))
        for _ in range(2500): q[1:-1] = (q[:-2] + q[2:]) / 2; q[1:-1] = on_scalp(q[1:-1])
        q = np.stack([np.interp(np.linspace(0, 1, 400), np.linspace(0, 1, n), q[:, k]) for k in range(3)], 1); return np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))], q
    tl = {s: voxels([v for v, n in V2NAME.items() if 1000 <= v < 3000 and 'tempor' in n and s in n]) for s in ('left', 'right')}; fl = {s: voxels([v for v, n in V2NAME.items() if 1000 <= v < 3000 and s in n and re.search('frontal|central|supramarg|orbital', n)]) for s in ('left', 'right')}
    pre = {s: voxels([v for v, n in V2NAME.items() if 'precentral' in n and s in n]) for s in ('left', 'right')}; post_ = {s: voxels([v for v, n in V2NAME.items() if 'postcentral' in n and s in n]) for s in ('left', 'right')}
    SYL, ROL, UPR = [], [], []
    for s, sg in [('left', -1), ('right', 1)]:
        S = s[0].upper(); FZ = np.array(LM['fz' + S]['p']); L_, q_ = scalp_line(FZ, m75); pt = q_[np.searchsorted(L_, 30)]
        lm('rpter' + S, f'Pterion by Rhoton’s rule, {s}', pt, '3 cm behind the frontozygomatic point on the Sylvian line'); say(f"     to the fitted sutural pterion {np.linalg.norm(pt - np.array(LM['pterion' + S]['p'])):.0f} mm")
        lm('keyhole' + S, f'Keyhole, {s}', skin(FZ + [0, -4, 7]), 'just above and behind the frontozygomatic point; frontal dura above, periorbita below')
        dz = []
        for y in range(12, -32, -6):      # real fissure at the lateral surface: between the temporal and frontoparietal labels
            u, w = [k[np.abs(k[:, 1] - y) < 1.5] for k in (tl[s], fl[s])]; u = u[u[:, 0] * sg > (u[:, 0] * sg).max() - 12]; w = w[w[:, 0] * sg > (w[:, 0] * sg).max() - 12]; dz.append(q_[np.argmin(np.abs(q_[:, 1] - y)), 2] - (u[:, 2].max() + w[:, 2].min()) / 2)
        SYL.append(np.median(dz)); say(f"     Sylvian line sits {np.median(dz):+.0f} mm (range {min(dz):+.0f} to {max(dz):+.0f}) from the real Sylvian fissure on this MRI")
        zyg = np.vstack([B[f'{s.capitalize()} zygomatic bone'][0], tem[s.capitalize()]]); zyg = zyg[zyg[:, 0] * sg > np.percentile(zyg[:, 0] * sg, 90)]; mz = skin(np.array([sg * 35, (LM['eam' + S]['p'][1] + FZ[1]) / 2, LM['eam' + S]['p'][2] + 4]), [sg, 0, 0])
        L2, q2 = scalp_line(mz, upR); t_ = cKDTree(q_); dd2, j2 = t_.query(q2); k2 = np.argmin(dd2); lr = q2[k2]; lm('lroland' + S, f'Lower rolandic point, {s}', lr, 'mid-zygoma–upper rolandic line crosses the Sylvian line'); say(f"     {L_[j2[k2]] - 30:.0f} mm behind the pterion (Rhoton: about 25)")
        cen = near(pre[s], post_[s], 1.8); hi = cen[cen[:, 2] > np.percentile(cen[:, 2], 97)].mean(0); lo_ = cen[cen[:, 2] < np.percentile(cen[:, 2], 6)].mean(0)
        hs_, ls_ = on_scalp(np.array([hi, lo_])); ROL.append(abs(ls_[1] - lr[1])); UPR.append(hs_[1] - upR[1]); say(f"     central sulcus on this brain, projected to the scalp: top {r1(hs_)} vs upper rolandic point {r1(upR)}; bottom {r1(ls_)} vs lower rolandic point {r1(lr)}")

def coronal_at(x):
    c = cs_all[np.abs(cs_all[:, 0] - x) < 3]
    rr = np.linalg.norm(c - C0, axis=1); c = c[rr >= np.percentile(rr, 60)]
    return c.mean(0)

def coronal_offset(p_bone_or_skin):
    """Signed distance (mm) anterior(+) of the coronal suture on the same side, measured on the bone."""
    return float(p_bone_or_skin[1] - coronal_at(p_bone_or_skin[0])[1])

def ang_plane(v, w, drop):
    v = np.array(v, float); w = np.array(w, float); v[drop] = 0; w[drop] = 0
    return deg(v, w)

def acpc_angles(entry, target):
    d = unit(entry - target); dl = np.array([np.dot(d, ex), np.dot(d, ey), np.dot(d, ez)])
    sag = np.degrees(np.arctan2(dl[2], dl[1]))                 # elevation from AC–PC line, anterior = 0°
    cor = np.degrees(np.arctan2(abs(dl[0]), dl[2]))            # tilt from vertical toward lateral
    return sag, cor, dl

# ---------------------------------------------------------------- approaches
PLAN = {}
def check(lst, label, value, lo, hi, unit_=''):
    ok = lo <= value <= hi
    lst.append({'label': label, 'value': round(float(value), 1), 'expect': f'{lo:g} to {hi:g}{unit_}', 'ok': bool(ok)})
    return ok

def fact(lst, label, value, expect, ok=True):
    lst.append({'label': label, 'value': value, 'expect': expect, 'ok': bool(ok)})

def finish(aid, entry, target, checks, show, how, extra=None):
    segs = segments(entry, target)
    near_a = arteries_near(entry, target)
    PLAN[aid] = {'entry': r1(entry), 'target': r1(target), 'checks': checks, 'show': show, 'how': how}
    if extra: PLAN[aid].update(extra)
    say(f'\n== {aid}: {how}')
    say(f'   entry {r1(entry)} → target {r1(target)}  length {np.linalg.norm(target-entry):.1f} mm')
    for c_ in checks:
        say(f"   [{'ok' if c_['ok'] else 'XX'}] {c_['label']}: {c_['value']} (expect {c_['expect']})")
    say('   path: ' + ' > '.join(f'{n} @{a:.0f}' for n, a, b, v in segs if b - a >= 1 or v))
    say('   arteries ≤4 mm: ' + '; '.join(f'{n} {d:.1f} mm @{t:.0f}' for d, t, n in near_a[:5]))
    return segs

def lmk(key, name, p, note=''):
    LM[key] = {'key': key, 'name': name, 'p': r1(p), 'note': note}

# --- Kocher (right): 1 cm in front of the coronal suture in the mid-pupillary line
xp = LM['pupilR']['p'][0]
cs = coronal_at(xp)
kocher = skin(np.array([xp, cs[1] + 10, cs[2]]))
tgt = np.array(LM['fomR']['p'])
ck = []
kb = kocher - outward_normal(kocher) * 7
check(ck, 'In front of the coronal suture, on the bone (mm)', coronal_offset(kb), 5, 15)
ss_ = B['Superior sagittal sinus'][0]; ss_ = ss_[np.abs(ss_[:, 1] - kocher[1]) < 6][:, 0].mean()
check(ck, 'From the midline, taken at the sagittal sinus (mm; mid-pupillary line here)', kocher[0] - ss_, 25, 35)
mid_arc = next(L for L, q in arc if q[1] <= kocher[1])
check(ck, 'Scalp arc from nasion to this level (mm; classic “11 cm”)', mid_arc, 100, 125)
canth = np.array(LM['canthusR']['p']); eam = np.array(LM['eamR']['p'])
cv = canth - kocher; ev = eam - kocher
aim = unit(np.array([cv[0] / -cv[2], ev[1] / -ev[2], -1.0]))
fom = np.array(LM['fomR']['p'])
inv = [t for t in np.arange(0, 90, 0.5) if IS_VENT(lab_at(kocher + aim * t))]
if inv:
    dv_aim = inv[0]; tdepth = max(t for t in inv if t <= 72) if any(t <= 72 for t in inv) else inv[0]
    tip_c = kocher + aim * tdepth
else:
    dv_aim, tip_c = None, kocher + aim * 70
lvt = cKDTree(voxels([43]))
miss = min(lvt.query(kocher + aim * t)[0] for t in np.arange(0, 80, 0.5))
tip_c = kocher + aim * 70
fh_all = voxels([43]); tgt = interior(fh_all, lambda q: (q[:, 1] > fom[1] + 4) & (q[:, 1] < fom[1] + 11))      # CSF of the frontal horn, in front of the foramen
dtraj = unit(tgt - kocher)
check(ck, 'Planned line: angle to the skull surface normal (°)', 180 - deg(dtraj, outward_normal(kocher)), 0, 20)
sg = segments(kocher, tgt)
dv = next((a for n, a, b, v in sg if IS_VENT(v)), None)
check(ck, 'Planned line: depth to the ventricle (mm)', dv or 0, 35, 60)
fact(ck, 'Catheter tip lies in', name_at(tgt), 'right lateral ventricle (frontal horn)', lab_at(tgt) == 43)
check(ck, 'Tip in front of the foramen of Monro (mm)', tgt[1] - fom[1], 3, 15)
check(ck, 'Catheter length from the scalp (mm; no deeper than about 70)', np.linalg.norm(tgt - kocher), 45, 72)
lmk('hornR', 'Right frontal horn (catheter tip)', tgt, 'middle of the CSF, in front of the foramen of Monro')
fact(ck, 'Classic freehand aim (canthus + ear canal) on this head',
     ('enters the ventricle' if inv else f'misses the ventricle by {miss:.0f} mm laterally') + f'; at 7 cm the tip is in {name_at(tip_c)}',
     'lands in the frontal horn only if the ventricles are enlarged', bool(inv))
check(ck, 'Clear of the superior sagittal sinus (mm)', clearance(kocher, tgt, ['Superior sagittal sinus']), 15, 60)
lmk('kocherR', "Kocher's point, right", kocher, '1 cm in front of the coronal suture, mid-pupillary line')
lmk('coronalR', 'Coronal suture (mid-pupillary line)', skin(cs), '')
finish('kocher', kocher, tgt, ck, ['nasion', 'bregma', 'coronalR', 'kocherR', 'canthusR', 'eamR', 'hornR', 'fomR'],
       "Burr hole 1 cm in front of the coronal suture in the mid-pupillary line (about 11 cm behind the nasion, 3 cm off midline). The catheter is passed perpendicular to the skull, aimed at the ipsilateral medial canthus in the coronal plane and the external auditory meatus in the sagittal plane, until CSF returns. The tip is left in the frontal horn, just in front of the foramen of Monro and no deeper than about 7 cm. The planned line runs to the middle of the frontal horn CSF on this MRI.",
       {'ventricleAt': dv, 'alt': {'tip': r1(tip_c), 'name': 'Classic freehand aim', 'note': f'Aimed at the medial canthus and ear canal. These ventricles are normal-sized, so it passes about {miss:.0f} mm lateral to the frontal horn; it reaches the frontal horn when the ventricles are dilated, which is when EVDs are usually placed.'}})

# --- Frazier (right): 6–7 cm above the inion, 3–4 cm off midline, toward the frontal horn
lvR = voxels([43]); fh_c = interior(lvR, lambda q: (q[:, 1] > LM['fomR']['p'][1] + 6) & (q[:, 1] < LM['fomR']['p'][1] + 16)); FORE = along(nasion, +1, 40)      # mid-forehead
best = None
for up in (60, 65, 70):
    m_ = along(inion, -1, up)
    for off in (30, 35, 40):
        e = lateral(m_, +1, off)
        sg = segments(e, fh_c)
        dv = next((a for n, a, b, v in sg if IS_VENT(v)), None)
        if dv is None: continue
        out_after = sum(b - a for n, a, b, v in sg if a > dv and not IS_VENT(v) and 'caudate' not in n)   # caudate = ventricle wall
        angc = deg(fh_c - e, FORE - e)
        sc_ = dv + 0.5 * out_after + 6 * max(0, angc - 10)
        if best is None or sc_ < best[0]: best = (sc_, up, off, e, dv, out_after, angc)
_, up, off, frz, dv, out_after, angc = best
cf = []
check(cf, 'Scalp arc above the inion (mm)', up, 55, 70)
check(cf, 'From midline (mm)', frz[0], 28, 45)
check(cf, 'Deviation from the line to the mid-forehead, 4 cm above the nasion (°)', angc, 0, 12)
fact(cf, 'Depth at which the ventricle is entered', f'{dv:.0f} mm', 'measured')
fact(cf, 'Catheter tip lies in', name_at(fh_c), 'right lateral ventricle (frontal horn)', lab_at(fh_c) == 43)
check(cf, 'Catheter length to the frontal horn (mm)', np.linalg.norm(fh_c - frz), 90, 125)
lmk('forehead', 'Mid-forehead aim point', FORE, '4 cm above the nasion')
lmk('frazierR', "Frazier's point, right", frz, f'{up} mm above the inion, {off} mm off midline')
finish('frazier', frz, fh_c, cf, ['inion', 'lambda', 'frazierR', 'forehead'],
       f"Burr hole {up/10:g} cm above the inion and about {off/10:g} cm right of midline. The catheter is aimed at the middle of the forehead, roughly parallel to the skull base, enters the atrium, and runs forward along the body so the tip sits in the frontal horn.",
       {'ventricleAt': dv})

# --- Transcallosal (right): craniotomy 2/3 in front of the coronal suture; down the falx to the FoM
tgt = np.array(LM['fomR']['p'])
best = None
for dy in (5, 10, 15, 20):
    for x in np.arange(-1, 9, 1.0):
        e = skin(np.array([x, bregma[1] + dy, bregma[2] - 10]), [x * 0.01, 0.05, 1])
        if e is None: continue
        sg = segments(e, tgt)
        if not any(n == 'corpus callosum' for n, a, b, v in sg): continue
        cross_ = sum(b - a + 0.5 for n, a, b, v in sg if IS_GYRUS_WM(v))
        if best is None or cross_ < best[0]: best = (cross_, dy, x, e)
cross_, dy, x, tc = best
ct = []
check(ct, 'Line enters in front of the coronal suture (mm; flap is ⅔ in front, ⅓ behind)', tc[1] - bregma[1], 5, 25)
check(ct, 'Entry from midline (mm)', tc[0], -2, 15)
fact(ct, 'Crosses the corpus callosum', 'yes', 'yes')
check(ct, 'Cortex/white matter on the straight line (mm; hemisphere is retracted off the falx)', cross_, 0, 20)
finish('transcallosal', tc, tgt, ct, ['bregma', 'nasion', 'fomR'],
       "Craniotomy two-thirds in front of and one-third behind the coronal suture, reaching the midline. The right hemisphere is retracted off the falx; the route runs down the interhemispheric fissure, past the pericallosal arteries, through a 2 cm callosotomy into the right lateral ventricle and the foramen of Monro.")

# --- Pterional (right) to the carotid terminus
ica = B['Right internal carotid artery'][0]; ica_t = ica[np.argmax(ica[:, 2])]
ptR = np.array(LM['rpterR']['p'])
cp = []
chi = voxels([NAME2V['optic chiasm']]).mean(0)
check(cp, 'Carotid bifurcation to optic chiasm (mm; lies lateral to it)', np.linalg.norm(ica_t - chi), 8, 22)
check(cp, 'Working distance, pterion to carotid terminus (mm)', np.linalg.norm(ica_t - ptR), 45, 80)
sph = B['Sphenoid bone'][0]; st_ = cKDTree(sph)
L = np.linalg.norm(ica_t - ptR); dd_ = (ica_t - ptR) / L
ridge = np.median([st_.query(ptR + dd_ * t)[0] for t in np.linspace(0.25 * L, 0.75 * L, 15)])
check(cp, 'Median distance of the line from the sphenoid wing (mm)', ridge, 0, 12)
sg = segments(ptR, ica_t)
check(cp, 'Brain on the straight line (mm; the Sylvian fissure is split in real life)', mm(sg, IS_GYRUS_WM), 0, 40)
lmk('icaR', 'Right carotid terminus', ica_t, 'traced on this MRI')
finish('pterional', ptR, ica_t, cp, ['rpterR', 'keyholeR', 'fzR', 'icaR'],
       "Frontotemporal flap centred at or just below the pterion, starting with a burr hole at the keyhole. The sphenoid ridge is removed and the orbital roof thinned so the line of sight runs low along the wing; the Sylvian fissure is opened to reach the carotid bifurcation, optic nerve and chiasm.")

# --- Retrosigmoid (left): keyhole behind/below the asterion, to the CN VII/VIII complex
astL = np.array(LM['asterionL']['p'])
n7 = B['Left vestibulocochlear nerve'][0]; cpa = n7[np.argsort(-n7[:, 0])[:60]].mean(0) * .5 + n7[np.argsort(n7[:, 0])[:60]].mean(0) * .5     # mid-cisternal VII/VIII
LS = ['Left transverse sinus', 'Left sigmoid sinus']; best = None
for back in np.arange(0, 26, 3):
    for down in np.arange(6, 27, 3):
        e = skin(np.array(LM['tsjL']['p']) + [0, -back, -down], unit(np.array([-1, -.55, -.1])))
        if e is None: continue
        cl_ = clearance(e, cpa, LS); cb_ = mm(segments(e, cpa), IS_CB)
        if cl_ < 3: continue
        if best is None or cb_ + .15 * cl_ < best[0]: best = (cb_ + .15 * cl_, back, down, e, cb_, cl_)
_, back, down, rs, cb_, cl_ = best; tsj = np.array(LM['tsjL']['p'])
cr = []
check(cr, 'Burr hole below the transverse–sigmoid junction (mm)', tsj[2] - rs[2], 5, 30)
check(cr, 'Burr hole below the asterion (mm)', astL[2] - rs[2], 3, 30)
check(cr, 'Line clears the transverse and sigmoid sinus walls by (mm)', cl_, 3, 15)
check(cr, 'Working distance (mm)', np.linalg.norm(cpa - rs), 45, 75)
check(cr, 'CPA target level vs. external auditory meatus (mm)', cpa[2] - LM['eamL']['p'][2], -10, 10)
check(cr, 'Cerebellum on the straight line (mm; relaxed by CSF release in real life)', cb_, 0, 25)
lmk('cpaL', 'Left CN VII/VIII in the cerebellopontine angle', cpa, 'nerves traced on the T2')
finish('retrosigmoid', rs, cpa, cr, ['asterionL', 'tsjL', 'cpaL'],
       "Burr hole below the asterion, so it opens just under the transverse sinus and behind the sigmoid sinus; the bone edge is then taken to the margins of both sinuses. The cisterna magna is opened early to relax the cerebellum, and the route follows the back of the petrous bone to the VII/VIII nerves at the internal acoustic meatus.")

# --- Midline suboccipital, telovelar
v4 = voxels([15]); tgt = v4.mean(0)
mid_x = tgt[0]
best = None
for elev in np.arange(-75, -10, 1.0):
    dd_ = np.array([0, -np.cos(np.radians(elev)), np.sin(np.radians(elev))])
    e = skin_along(tgt, dd_)
    if e is None: continue
    sg = segments(e, tgt)
    sc_ = mm(sg, IS_CB) + 3 * sum(b - a + 0.5 for n, a, b, v in sg if 'medulla' in n or 'pons' in n) + 0.2 * abs(elev + 50)
    if best is None or sc_ < best[0]: best = (sc_, elev, e, mm(sg, IS_CB))
_, elev, ent, cbl = best
dd_ = unit(tgt - ent); Ltot = np.linalg.norm(tgt - ent)
closest = min(np.linalg.norm(ent + dd_ * t - opis) for t in np.arange(0, Ltot, 0.5))
cv_ = []
check(cv_, 'Cerebellum crossed (mm; vermis spared)', cbl, 0, 4)
check(cv_, 'Line passes the opisthion within (mm; through the foramen magnum opening)', closest, 0, 20)
check(cv_, 'Clear of the torcula (mm)', clearance(ent, tgt, ['Superior sagittal sinus', 'Straight sinus', 'Left transverse sinus', 'Right transverse sinus']), 15, 90)
check(cv_, 'Upward angle (°)', abs(elev), 40, 75)
finish('suboccipital', ent, tgt, cv_, ['inion', 'opisthion', 'torcula'],
       f"Midline suboccipital craniectomy below the transverse sinuses, down to the foramen magnum. The line of sight rises about {abs(elev):.0f}°: through the cisterna magna, up the cerebellomedullary fissure between tonsil and medulla, and through the tela choroidea. Opening the tela alone usually gives enough room; the inferior medullary velum is added for the roof above it. The vermis is not split.")

# --- Endonasal transsphenoidal
tgt = voxels([NAME2V['adenohypophysis']]).mean(0)
nost = np.array([2., 92., -46.])      # right nostril, read on the coronal T1 (the scan ends just in front of it)
air_v = np.argwhere(HEAD & (LAB == 0) & (T1 < 30) & (T2 < 35))[:, ::-1] + O
box = air_v[(air_v[:, 1] > tgt[1] + 1) & (air_v[:, 1] < tgt[1] + 30) & (air_v[:, 2] < tgt[2] + 4) & (air_v[:, 2] > tgt[2] - 20) & (np.abs(air_v[:, 0] - tgt[0]) < 16)]
m_ = np.zeros(LAB.shape, bool); ii = idx(box); m_[ii[:, 2], ii[:, 1], ii[:, 0]] = True
lab_cc, n_cc = ndimage.label(m_)
sizes = ndimage.sum(m_, lab_cc, range(1, n_cc + 1)); big = np.argmax(sizes) + 1
sinus = (np.argwhere(lab_cc == big)[:, ::-1] + O).mean(0)
sg = segments(nost, tgt)
OK_BONE = {'Sphenoid bone', 'Vomer', 'Ethmoid'}
badb = sum(b - a + 0.5 for n, a, b, v in sg if n in BONES and n not in OK_BONE)
brain_ = sum(b - a + 0.5 for n, a, b, v in sg if v and a < np.linalg.norm(tgt - nost) - 6)
lmk('sphsinus', 'Sphenoid sinus', sinus, f'{int(sizes.max())} mm³ of air in front of the sella')
ce = []
qs = nost + np.outer(np.arange(0, np.linalg.norm(tgt - nost), .5), unit(tgt - nost)); lin = lambda y: qs[np.argmin(np.abs(qs[:, 1] - y))]
fact(ce, 'Starts in', 'right nostril', 'nostril, read on the T1')
check(ce, 'Line meets the face of the sphenoid sinus at height (mm; its opening spans -30 to -14 on this MRI)', lin(32)[2], -32, -14)
check(ce, 'Line stays beside the septum (mm from the midline at the middle of the nose)', abs(lin(60)[0] + 2.5), 0, 6)
check(ce, 'Line runs above the hard palate by (mm)', min(q[2] for q in qs if 35 < q[1] < 75) + 52, 4, 30)
check(ce, 'Brain, orbit or muscle crossed before the sella (mm)', brain_, 0, 0)
fact(ce, 'Nostril to mid-gland', f'{np.linalg.norm(tgt - nost):.0f} mm', 'Rhoton: 110–120 mm to the sella on average; this scan ends before the tip of the nose, so the outer part is missing')
ic_ = np.vstack([B[f'{s} internal carotid artery'][0] for s in ('Left', 'Right')]); ic_ = ic_[(np.abs(ic_[:, 2] - tgt[2]) < 4)]
check(ce, 'Room between the two cavernous carotids at the sella (mm)', ic_[ic_[:, 0] > tgt[0]][:, 0].min() - ic_[ic_[:, 0] < tgt[0]][:, 0].max(), 8, 30)
lmk('nostrilR', 'Right nostril', nost, 'read on the T1')
finish('endonasal', nost, tgt, ce, ['nasion', 'nostrilR', 'sphsinus'],
       "Through one nostril between the septum and the conchae to the face of the sphenoid. The sinus is opened below its ostia, using the junction of the septum with the sphenoid face as the midline guide; the septa inside the sinus are removed and the thin sellar wall opened.")

# --- DBS
def dbs_entry(tgt, side, corr=(0, 30)):
    best = None
    for sag in np.arange(50, 80.1, 2.5):
        for cor in np.arange(corr[0], corr[1] + 0.1, 2.5):
            dl = np.array([side * np.sin(np.radians(cor)), np.cos(np.radians(cor)) * np.cos(np.radians(sag)), np.cos(np.radians(cor)) * np.sin(np.radians(sag))])
            e = skin_along(tgt, ex * dl[0] + ey * dl[1] + ez * dl[2])
            if e is None: continue
            sg = segments(e, tgt)
            ven = mm(sg, IS_VENT)
            csf = sum(b - a + 0.5 for n, a, b, v in sg if n == 'CSF' and a > 15)
            art = [x for x in arteries_near(e, tgt, 3) if x[1] > 12]
            lat = abs(e[0]); off_cs = coronal_offset(e - outward_normal(e) * 7)
            sc_ = 50 * ven + 3 * csf + 20 * len(art) + (0 if 20 <= lat <= 45 else 30) + (0 if -5 <= off_cs <= 22 else 60) + 0.2 * abs(sag - 62)
            if best is None or sc_ < best[0]: best = (sc_, sag, cor, e, ven, csf, lat, off_cs)
    return best[1:]

def acpc_of(p):
    q = p - MCP; return np.array([np.dot(q, ex), np.dot(q, ey), np.dot(q, ez)])

def dbs(aid, side, tgt, std, label, how, extra_checks=(), corr=(0, 30)):
    if os.environ.get('NODBS'): return      # quick runs while editing other plans
    sag, cor, e, ven, csf, lat, off_cs = dbs_entry(tgt, side, corr)
    c_ = list(extra_checks)
    a = acpc_of(tgt)
    fact(c_, 'Target relative to the mid-commissural point (lat / AP / vert, mm)', f'{abs(a[0]):.1f} / {a[1]:+.1f} / {a[2]:+.1f}', label)
    if std is not None:
        fact(c_, 'Direct target vs. standard indirect coordinate', f'{np.linalg.norm(tgt - std):.1f} mm apart', 'measured (anatomy varies; direct targeting is preferred)')
    check(c_, 'Sagittal angle to the AC–PC line (°)', sag, 50, 80)
    check(c_, 'Coronal angle from vertical (°)', cor, -10, 30)
    check(c_, 'Entry from midline (mm)', lat, 20, 45)
    check(c_, 'Entry vs. coronal suture (mm, + = in front)', off_cs, -10, 25)
    check(c_, 'Ventricle crossed (mm)', ven, 0, 0)
    check(c_, 'Sulcal CSF crossed (mm)', csf, 0, 6)
    finish(aid, e, tgt, c_, ['AC', 'PC', 'bregma'], how.format(sag=sag, cor=cor), {'atTarget': name_at(tgt)})

# STN: direct target in the nucleus itself, re-traced on the T2 (tools/retrace_nuclei.py)
sn_ = voxels([NAME2V['left subthalamic nucleus']]); sel = sn_[(sn_[:, 1] < -14) & (sn_[:, 1] > -18) & (sn_[:, 2] > -7)]; sel = sel[sel[:, 0] < np.median(sel[:, 0]) + .6]; stn = sel.mean(0)
rnL = voxels([NAME2V['left red nucleus']]); ex_ = []
fact(ex_, 'Target lies in', name_at(stn), 'left subthalamic nucleus', 'subthalamic' in name_at(stn))
check(ex_, 'Target lateral to the edge of the red nucleus (mm)', rnL[np.abs(rnL[:, 2] - stn[2]) < 2][:, 0].min() - stn[0], 1.5, 6)
check(ex_, 'Target level with the front of the red nucleus (mm behind its front edge)', rnL[:, 1].max() - stn[1], -3, 3)
dbs('stn', -1, stn, acpc_pt(-12, -2, -4), 'direct: dorsolateral STN on the T2; standard 12 / −2 / −4',
    "Direct target in the dorsolateral (motor) part of the subthalamic nucleus, which shows as a dark band on this T2 just lateral to the front of the red nucleus. The standard coordinate (12 / −2 / −4) is given for comparison: this nucleus lies slightly closer to the midline. Entry {sag:.0f}° to the AC–PC line and {cor:.0f}° off vertical, chosen to miss the ventricle, sulci and vessels.", ex_)

# GPi: direct target = posteroventral-lateral GPi on this brain
gpi = voxels([NAME2V['right globus pallidus pars interna']])
otR = cKDTree(voxels([NAME2V['right optic tract']])); T2s = ndimage.gaussian_filter(T2.astype(float), .6); ig = idx(gpi); dk = T2s[ig[:, 2], ig[:, 1], ig[:, 0]]
sel = gpi[(np.abs(gpi[:, 1] - (MCP[1] + 2.5)) < 1.6) & (gpi[:, 2] < -2) & (gpi[:, 2] > -4.5) & (gpi[:, 0] > 17.5) & (dk < 80)]      # posteroventral-lateral, inside the dark pallidum seen on the T2
gtgt = sel.mean(0); eg = []
fact(eg, 'Target lies in', name_at(gtgt), 'right globus pallidus pars interna', 'interna' in name_at(gtgt)); check(eg, 'Above the optic tract (mm)', otR.query(gtgt)[0], 1.5, 6)
dbs('gpi', +1, gtgt, acpc_pt(20, 2.5, -4.5), 'direct: posteroventral-lateral GPi; standard 20 / +2.5 / −4.5',
    "Direct target in the posteroventral-lateral GPi of this brain (the standard 20 / +2.5 / −4.5 coordinate is shown for comparison). Entry {sag:.0f}° to the AC–PC line and {cor:.0f}° off vertical.", eg, corr=(-10, 25))

# Vim: posterior-inferior part of the ventral lateral nucleus
vl = voxels([NAME2V['left ventral lateral thalamic nucleus']])
v3w = voxels([NAME2V['third ventricle']]); v3w = v3w[np.abs(v3w[:, 1] - acpc_pt(0, -acpc / 4, 0)[1]) < 2][:, 0].min() - .5
vstd = acpc_pt(-14, -acpc / 4, 0); vtgt = vl[np.argmin(np.linalg.norm(vl - np.array([v3w - 11.5, vstd[1], vstd[2] + 1]), axis=1))].astype(float); ev = []
fact(ev, 'Target lies in', name_at(vtgt), 'left ventral lateral thalamic nucleus', 'ventral lateral' in name_at(vtgt)); check(ev, 'From the third-ventricle wall (mm; about 11)', v3w - vtgt[0], 9.5, 13)
dbs('vim', -1, vtgt, acpc_pt(-14, -acpc / 4, 0), 'about 11 mm from the third-ventricle wall; standard 14 lat, PC + 25% AC–PC, AC–PC plane',
    "Target in the back, lower part of the ventral lateral nucleus (Vim), about 11 mm lateral to the wall of the third ventricle, a quarter of the AC–PC length in front of the PC and at the AC–PC plane. Vim cannot be seen on this MRI, so it is placed from these measured landmarks. Entry {sag:.0f}° to the AC–PC line and {cor:.0f}° off vertical.", ev)

# --- Selective amygdalohippocampectomy (right), transcortical through the middle temporal gyrus
tp = voxels([NAME2V['right temporal pole']]); ytip = tp[:, 1].max()
mtg = voxels([NAME2V['right middle temporal gyrus']])
band = mtg[np.abs(mtg[:, 1] - (ytip - 32)) < 2]
mtg_pt = band[np.argmax(band[:, 0])]
ent = skin(mtg_pt, [1, 0, 0.1])
th = voxels([44]); tgt = csf(th, lambda q: (q[:, 0] > 29) & (q[:, 1] < th[:, 1].max() - 3) & (q[:, 1] > th[:, 1].max() - 12))
ca = []
ht = th[th[:, 1] > th[:, 1].max() - 2].mean(0)
fact(ca, 'Tip of the temporal horn behind the temporal pole on this brain', f'{ytip - ht[1]:.0f} mm', 'Rhoton: about 25–30 mm (this right horn sits further back)')
check(ca, 'Corticotomy behind the temporal tip (mm)', ytip - mtg_pt[1], 25, 35)
sg = segments(ent, tgt)
gy = [n for n, a, b, v in sg if 1000 <= v < 3000 and b - a >= 1]
fact(ca, 'First gyrus crossed', gy[0] if gy else '—', 'middle temporal gyrus', bool(gy) and 'middle temporal' in gy[0])
check(ca, 'Depth to the temporal horn (mm)', np.linalg.norm(tgt - ent), 35, 60)
finish('sah', ent, tgt, ca, ['pterionR', 'eamR'],
       "Small temporal craniotomy; corticotomy in the middle temporal gyrus about 3 cm behind the temporal pole (Rhoton puts the tip of the temporal horn 2.5–3 cm behind the pole), straight medially into the temporal horn; the amygdala and hippocampal head are then removed from inside the ventricle.")

# --- Supracerebellar infratentorial to the pineal: the highest line that stays below the occipital lobe
pin = voxels([NAME2V['pineal body']]).mean(0)
rows = []
V4 = ['Straight sinus', 'Superior sagittal sinus', 'Left transverse sinus', 'Right transverse sinus']
for elev in np.arange(-60, 5, 1.0):
    dd_ = np.array([0, -np.cos(np.radians(elev)), np.sin(np.radians(elev))])
    e = skin_along(pin, dd_)
    if e is None: continue
    sg = segments(e, pin)
    rows.append((elev, e, mm(sg, IS_CEREBRUM), mm(sg, IS_CB), clearance(e, pin, V4)))
ok_rows = [r for r in rows if r[2] <= 1 and r[4] >= 2]
elev, e, cer, cbl, vcl = max(ok_rows, key=lambda r: r[0])
cs_ = []
check(cs_, 'Occipital lobe crossed (mm; must stay below the tentorium)', cer, 0, 1)
check(cs_, 'Culmen/vermis on the straight line (mm; falls away by gravity in the sitting position)', cbl, 0, 30)
check(cs_, 'Line passes below the torcula and straight sinus with clearance (mm)', vcl, 2, 30)
fact(cs_, 'Upper edge of the bone opening', 'above the lower edge of the torcula', 'sinus margins exposed so they can be tilted up')
finish('sci', e, pin, cs_, ['inion', 'torcula'],
       f"Suboccipital craniectomy whose upper edge is above the lower margin of the torcula and both transverse sinuses. The line climbs about {abs(elev):.0f}° from the neck side, under the straight sinus and tentorium and over the apex of the vermis, to the pineal. It suits midline tumours that lie below the vein of Galen.")

exec(compile(open(P('tools/plan_rhoton.py')).read(), 'plan_rhoton.py', 'exec'))      # the other approaches in Rhoton's book

# ---------------------------------------------------------------- this head against Rhoton's measurements
QA = []
def qa(label, v, lo, hi, rh, page, unit_=' mm'): QA.append({'label': label, 'value': f'{v:.0f}{unit_}' if abs(v) >= 10 else f'{v:.1f}{unit_}', 'rhoton': rh, 'page': page, 'ok': bool(lo <= v <= hi)})
gap = lambda a, b: float(cKDTree(a).query(b)[0].min()); Vv = lambda n: B[n][0]; lab_ = lambda *n: voxels([NAME2V[x] for x in n])
qa('Sylvian line above the real fissure (worst side)', max(SYL, key=abs), -10, 10, 'line overlies the fissure', '235')
qa('Lower rolandic point to the foot of the central sulcus, front–back (worst side)', max(ROL), 0, 10, 'same place', '239')
qa('Upper rolandic point behind the top of the central sulcus (worst side)', max(UPR), -10, 10, 'same place', '239')
for S, s in (('L', 'left'), ('R', 'right')):
    tq = voxels([v for v, n in V2NAME.items() if 1000 <= v < 3000 and 'tempor' in n and s in n]); hq = lab_(f'temporal horn of {s} lateral ventricle') if f'temporal horn of {s} lateral ventricle' in NAME2V else voxels([5 if S == 'L' else 44])
    qa(f'Temporal pole to tip of the temporal horn, {s}', tq[:, 1].max() - hq[:, 1].max(), 23, 32, '25–30 mm', '200, 625')
qa('Optic chiasm to anterior commissure', gap(lab_('optic chiasm'), voxels([142])), 8, 12, '8–12 mm', '618')
ba = Vv('Basilar artery'); tip_ = ba[ba[:, 2] > ba[:, 2].max() - 2].mean(0); qa('Basilar tip to mamillary bodies', gap(lab_('left mammillary body', 'right mammillary body'), tip_[None]), 0, 14, '0–14 mm, average 8', '372')
def clen(n): v = Vv(n)[:-2].reshape(-1, 10, 3).mean(1); return v
for s in ('left', 'right'):
    a1 = clen(f'{s.title()} anterior cerebral artery'); k_ = np.argmin(np.linalg.norm(a1 - Vv('Anterior communicating artery').mean(0), axis=1)); qa(f'A1 length, {s}', np.linalg.norm(np.diff(a1[:k_ + 1], axis=0), axis=1).sum(), 7.2, 18, '7–18 mm, average 13', '313')
    p1 = clen(f'Precommunicating part of {s} posterior cerebral artery'); qa(f'P1 length, {s}', np.linalg.norm(np.diff(p1, axis=0), axis=1).sum(), 3, 14, '3–14 mm', '372')
    sc3 = clen(f'{s.title()} superior cerebellar artery'); qa(f'SCA origin below P1, {s}', p1[0, 2] - sc3[0, 2], 0, 7, '0–7 mm, average 2.5', '372')
    qa(f'SCA to trigeminal root, {s}', max(0, gap(Vv(f'{s.title()} superior cerebellar artery'), Vv(f'{s.title()} trigeminal nerve (root and ganglion)'))), 0, 6, 'average 3 mm', '1054')
say('\nTHIS HEAD vs RHOTON'); [say(f"   [{'ok' if c['ok'] else 'XX'}] {c['label']}: {c['value']} (Rhoton {c['rhoton']}, p. {c['page']})") for c in QA]

json.dump({'qa': QA, 'tissue': TIS, 'landmarks': list(LM.values()), 'acpc': {'AC': r1(AC), 'PC': r1(PC), 'MCP': r1(MCP), 'length': round(acpc, 1)}, 'approaches': PLAN},
          open(P('dist/data/plan.json'), 'w'), ensure_ascii=False)
open(P('data/approach_report.txt'), 'w').write('\n'.join(REPORT))
print('\n'.join(REPORT))
