"""Measure skull/brain landmarks on the atlas head, plan each approach from its textbook
definition, check it, and write dist/data/plan.json + dist/data/tis.png (tissue classes).
Run: python3 -I tools/plan_approaches.py"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import *
from scipy import ndimage
from pngbytes import png_bytes as write_png

B = bp3d()
T1, T2 = vol('t1.png'), vol('t2.png')
BONES = [n for n, (v, g) in B.items() if g == 'bone']
ART = np.vstack([v for n, (v, g) in B.items() if g == 'artery'])
ART_NAME = np.concatenate([[n] * len(v) for n, (v, g) in B.items() if g == 'artery'])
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


def segments(entry, target, step=0.5):
    L = np.linalg.norm(target - entry); d = (target - entry) / L
    segs = []
    for t in np.arange(0, L + 1e-6, step):
        q = entry + d * t; n = name_at(q)
        if segs and segs[-1][0] == n:
            segs[-1][2] = t
        else:
            segs.append([n, t, t, lab_at(q)])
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
nas_b = c[np.argmax(c[:, 1])]
nasion = lm('nasion', 'Nasion (soft tissue)', skin(nas_b, [0, 1, 0]), 'frontonasal suture, fitted skull')
cs_all = near(fr, np.vstack(list(par.values())), 2.5)
cm = cs_all[np.abs(cs_all[:, 0]) < 4]
bregma_b = cm[np.argmax(cm[:, 2])]
bregma = lm('bregma', 'Bregma (on scalp)', skin(bregma_b), 'coronal meets sagittal suture')
c = near(occ, np.vstack(list(par.values())), 2.5); cm = c[np.abs(c[:, 0]) < 5]
lm('lambda', 'Lambda (on scalp)', skin(cm[np.argmax(cm[:, 2])]), 'lambdoid meets sagittal suture')
m = occ[np.abs(occ[:, 0]) < 3]
inion_b = m[np.argmin(m[:, 1])]
inion = lm('inion', 'Inion (on scalp)', skin(inion_b, [0, -1, 0]), 'external occipital protuberance; ±1 cm (fitted skull)')
cb = voxels([v for v in V2NAME if 300 <= v <= 367]); post = cb[cb[:, 1] < cb[:, 1].min() + 12]
torc_z = post[:, 2].max() + 3
torcula = lm('torcula', 'Torcula (estimated)', [0, cb[:, 1].min() - 6, torc_z], 'just above the top of the cerebellum at the back')
m = occ[(np.abs(occ[:, 0]) < 2.5) & (occ[:, 2] < inion_b[2] - 15)]
m = m[np.argsort(m[:, 1])]; gaps = np.diff(m[:, 1]); g = np.argmax(gaps)
opis = lm('opisthion', 'Opisthion', m[g], 'posterior rim of foramen magnum')
lm('basion', 'Basion', m[g + 1], 'anterior rim of foramen magnum')
for s, sg in [('Left', -1), ('Right', 1)]:
    S = s[0]
    a = near(near(par[s], tem[s], 4), occ, 4)
    lm('asterion' + S, f'Asterion, {s.lower()}', skin(a.mean(0)), 'parietal–temporal–occipital junction ≈ transverse–sigmoid junction')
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
for x in np.arange(-1.5, 2.6, 1):
    for y in np.arange(top[1] - 3, top[1] + 4, 1):
        for z in np.arange(top[2], top[2] + 6, 1):
            i = idx([x, y, z]); v = T1[i[2], i[1], i[0]]
            if v > best: best, PC = v, np.array([x, y, z])
lm('AC', 'Anterior commissure', AC, 'atlas label')
lm('PC', 'Posterior commissure', PC, f'brightest T1 voxel just above the aqueduct opening (T1 {best})')
acpc = np.linalg.norm(AC - PC); MCP = (AC + PC) / 2
say(f'  AC–PC length {acpc:.1f} mm (normal 23–28)')
ey = unit(AC - PC); ez = unit(np.array([0, 0, 1]) - ey * ey[2]); ex = np.cross(ey, ez)
acpc_pt = lambda x, y, z: MCP + ex * x + ey * y + ez * z
lm('MCP', 'Mid-commissural point', MCP)
for s, vl in [('L', 4), ('R', 43)]:
    lv = voxels([vl]); v3 = voxels([24])
    c3 = v3.mean(0)
    cand = near(lv, v3, 2.6); cand = cand[(cand[:, 2] > c3[2] - 2) & (cand[:, 1] > c3[1])]
    c2 = near(v3, lv, 2.6); c2 = c2[(c2[:, 2] > c3[2] - 2) & (c2[:, 1] > c3[1])]
    fom = (cand.mean(0) + c2.mean(0)) / 2
    lm('fom' + S, f'Foramen of Monro, {"left" if s == "L" else "right"}', fom, 'lateral ↔ third ventricle junction')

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
check(ck, 'From midline (mm; mid-pupillary line here)', kocher[0] - LM['nasion']['p'][0], 25, 35)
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
tgt = fom
dtraj = unit(tgt - kocher)
check(ck, 'Planned line: angle to the skull surface normal (°)', 180 - deg(dtraj, outward_normal(kocher)), 0, 20)
sg = segments(kocher, tgt)
dv = next((a for n, a, b, v in sg if IS_VENT(v)), None)
check(ck, 'Planned line: depth to the ventricle (mm)', dv or 0, 35, 60)
check(ck, 'Planned line: depth to the foramen of Monro (mm)', np.linalg.norm(tgt - kocher), 55, 75)
fact(ck, 'Classic freehand aim (canthus + ear canal) on this head',
     ('enters the ventricle' if inv else f'misses the ventricle by {miss:.0f} mm laterally') + f'; at 7 cm the tip is in {name_at(tip_c)}',
     'lands in the frontal horn only if the ventricles are enlarged', bool(inv))
lmk('kocherR', "Kocher's point, right", kocher, '1 cm in front of the coronal suture, mid-pupillary line')
lmk('coronalR', 'Coronal suture (mid-pupillary line)', skin(cs), '')
finish('kocher', kocher, tgt, ck, ['nasion', 'bregma', 'coronalR', 'kocherR', 'canthusR', 'eamR', 'fomR'],
       "Burr hole 1 cm in front of the coronal suture in the mid-pupillary line (about 11 cm behind the nasion, 3 cm off midline). The catheter is passed perpendicular to the skull, aimed at the ipsilateral medial canthus in the coronal plane and the external auditory meatus in the sagittal plane, until CSF returns; the tip is left in the frontal horn near the foramen of Monro, no deeper than about 7 cm.",
       {'ventricleAt': dv, 'alt': {'tip': r1(tip_c), 'name': 'Classic freehand aim', 'note': f'Aimed at the medial canthus and ear canal. These ventricles are normal-sized, so it passes about {miss:.0f} mm lateral to the frontal horn; it reaches the frontal horn when the ventricles are dilated, which is when EVDs are usually placed.'}})

# --- Frazier (right): 6–7 cm above the inion, 3–4 cm off midline, toward the frontal horn
lvR = voxels([43]); fh = lvR[lvR[:, 1] > LM['fomR']['p'][1] + 4]; fh_c = fh.mean(0)
best = None
for up in (55, 60, 65, 70):
    m_ = along(inion, -1, up)
    for off in (30, 35, 40, 45):
        e = lateral(m_, +1, off)
        sg = segments(e, fh_c)
        dv = next((a for n, a, b, v in sg if IS_VENT(v)), None)
        if dv is None: continue
        out_after = sum(b - a for n, a, b, v in sg if a > dv and not IS_VENT(v) and 'caudate' not in n)   # caudate = ventricle wall
        angc = deg(fh_c - e, canth - e)
        sc_ = dv + 0.5 * out_after + 6 * max(0, angc - 10)
        if best is None or sc_ < best[0]: best = (sc_, up, off, e, dv, out_after, angc)
_, up, off, frz, dv, out_after, angc = best
cf = []
check(cf, 'Scalp arc above the inion (mm)', up, 55, 70)
check(cf, 'From midline (mm)', frz[0], 28, 45)
check(cf, 'Deviation from the line to the ipsilateral medial canthus (°)', angc, 0, 12)
fact(cf, 'Depth at which the ventricle is entered', f'{dv:.0f} mm', 'measured')
check(cf, 'Catheter length to the frontal horn (mm)', np.linalg.norm(fh_c - frz), 90, 125)
lmk('frazierR', "Frazier's point, right", frz, f'{up} mm above the inion, {off} mm off midline')
finish('frazier', frz, fh_c, cf, ['inion', 'lambda', 'frazierR', 'canthusR'],
       f"Burr hole {up/10:g} cm above the inion and about {off/10:g} cm right of midline. The catheter is aimed at the ipsilateral medial canthus, enters the atrium, and runs forward along the body so the tip sits in the frontal horn.",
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
check(ct, 'Entry in front of bregma (mm)', tc[1] - bregma[1], 5, 25)
check(ct, 'Entry from midline (mm)', tc[0], -2, 15)
fact(ct, 'Crosses the corpus callosum', 'yes', 'yes')
check(ct, 'Cortex/white matter on the straight line (mm; hemisphere is retracted off the falx)', cross_, 0, 20)
finish('transcallosal', tc, tgt, ct, ['bregma', 'nasion', 'fomR'],
       "Craniotomy two-thirds in front of and one-third behind the coronal suture, reaching the midline. The right hemisphere is retracted off the falx; the route runs down the interhemispheric fissure, past the pericallosal arteries, through a 2 cm callosotomy into the right lateral ventricle and the foramen of Monro.")

# --- Pterional (right) to the carotid terminus
ica = B['Right internal carotid artery'][0]; ica_t = ica[np.argmax(ica[:, 2])]
ptR = np.array(LM['pterionR']['p'])
cp = []
chi = voxels([NAME2V['optic chiasm']]).mean(0)
check(cp, 'Carotid terminus to optic chiasm (mm)', np.linalg.norm(ica_t - chi), 8, 22)
check(cp, 'Working distance, pterion to carotid terminus (mm)', np.linalg.norm(ica_t - ptR), 45, 80)
sph = B['Sphenoid bone'][0]; st_ = cKDTree(sph)
L = np.linalg.norm(ica_t - ptR); dd_ = (ica_t - ptR) / L
ridge = np.median([st_.query(ptR + dd_ * t)[0] for t in np.linspace(0.25 * L, 0.75 * L, 15)])
check(cp, 'Median distance of the line from the sphenoid wing (mm)', ridge, 0, 12)
sg = segments(ptR, ica_t)
check(cp, 'Brain on the straight line (mm; the Sylvian fissure is split in real life)', mm(sg, IS_GYRUS_WM), 0, 40)
lmk('icaR', 'Right carotid terminus', ica_t, 'top of the fitted ICA')
finish('pterional', ptR, ica_t, cp, ['pterionR', 'canthusR', 'icaR'],
       "Frontotemporal craniotomy centred on the pterion; the sphenoid wing is drilled flat and the Sylvian fissure split, so the line of sight runs along the wing to the carotid terminus, optic nerve and chiasm.")

# --- Retrosigmoid (left): keyhole behind/below the asterion, to the CN VII/VIII complex
astL = np.array(LM['asterionL']['p'])
pons = voxels([35]); pl = pons[pons[:, 0] < np.percentile(pons[:, 0], 8)]
cpa = np.array([pl[:, 0].min() - 9, pl[:, 1].mean(), np.percentile(pons[:, 2], 25)])
best = None
for back in (0, 4, 8, 12):
    for down in (6, 10, 14, 18, 22):
        e = skin(astL + np.array([4, -back, -down]) - unit(astL - C0) * 8)
        if e is None: continue
        cb_ = mm(segments(e, cpa), IS_CB)
        if best is None or cb_ < best[0]: best = (cb_, back, down, e)
cb_, back, down, rs = best
cr = []
check(cr, 'Keyhole below the asterion (mm)', astL[2] - rs[2], 5, 25)
check(cr, 'Keyhole behind the asterion (mm; sigmoid sinus lies in front)', astL[1] - rs[1], -2, 15)
check(cr, 'Working distance (mm)', np.linalg.norm(cpa - rs), 45, 75)
check(cr, 'CPA target level vs. external auditory meatus (mm)', cpa[2] - LM['eamL']['p'][2], -10, 10)
check(cr, 'Cerebellum on the straight line (mm; relaxed by CSF release in real life)', cb_, 0, 25)
lmk('cpaL', 'Left cerebellopontine angle', cpa, 'CN VII/VIII entry zone')
finish('retrosigmoid', rs, cpa, cr, ['asterionL', 'eamL', 'cpaL'],
       "Keyhole just behind the sigmoid sinus and below the transverse sinus, i.e. inferomedial to the asterion. After cisternal CSF release the cerebellum falls back and the route runs along the posterior petrous surface to the CN VII/VIII complex at the internal auditory canal.")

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
check(cv_, 'Upward angle (°)', abs(elev), 40, 75)
finish('suboccipital', ent, tgt, cv_, ['inion', 'opisthion', 'torcula'],
       f"Midline incision from the inion to C2; suboccipital craniotomy down to and including the foramen magnum rim. The line of sight rises about {abs(elev):.0f}°: through the cisterna magna, between the tonsils, and through the tela choroidea and inferior medullary velum into the fourth ventricle, sparing the vermis.")

# --- Endonasal transsphenoidal
tgt = voxels([NAME2V['adenohypophysis']]).mean(0)
tip = None
for z in np.arange(nasion[2] - 60, nasion[2] - 10, 0.5):
    q = skin_along(np.array([nasion[0], 40, z]), [0, 1, 0])
    if q is not None and (tip is None or q[1] > tip[1]): tip = q
air_v = np.argwhere(HEAD & (LAB == 0) & (T1 < 30) & (T2 < 35))[:, ::-1] + O
box = air_v[(air_v[:, 1] > tgt[1] + 1) & (air_v[:, 1] < tgt[1] + 30) & (air_v[:, 2] < tgt[2] + 4) & (air_v[:, 2] > tgt[2] - 20) & (np.abs(air_v[:, 0] - tgt[0]) < 16)]
m_ = np.zeros(LAB.shape, bool); ii = idx(box); m_[ii[:, 2], ii[:, 1], ii[:, 0]] = True
lab_cc, n_cc = ndimage.label(m_)
sizes = ndimage.sum(m_, lab_cc, range(1, n_cc + 1)); big = np.argmax(sizes) + 1
sinus = (np.argwhere(lab_cc == big)[:, ::-1] + O).mean(0)
dd_ = unit(sinus - tgt)
nost = skin_along(tgt + dd_ * 5, dd_)
sg = segments(nost, tgt)
OK_BONE = {'Sphenoid bone', 'Vomer', 'Ethmoid'}
badb = sum(b - a + 0.5 for n, a, b, v in sg if n in BONES and n not in OK_BONE)
brain_ = sum(b - a + 0.5 for n, a, b, v in sg if v and a < np.linalg.norm(tgt - nost) - 6)
lmk('sphsinus', 'Sphenoid sinus', sinus, f'{int(sizes.max())} mm³ of air in front of the sella')
ce = []
check(ce, 'Exit below the nasal tip (mm; nostril level)', tip[2] - nost[2], 5, 30)
check(ce, 'Exit behind the nasal tip (mm)', tip[1] - nost[1], 0, 25)
check(ce, 'Exit from facial midline (mm)', abs(nost[0] - nasion[0]), 0, 12)
check(ce, 'Hard palate, maxilla or turbinate bone crossed (mm; turbinate lateralised in real life)', badb, 0, 10)
check(ce, 'Brain, orbit or muscle crossed before the sella (mm)', brain_, 0, 0)
check(ce, 'Nostril to sella (mm)', np.linalg.norm(tgt - nost), 70, 110)
lmk('nostrilR', 'Nostril (where the corridor exits)', nost, '')
finish('endonasal', nost, tgt, ce, ['nasion', 'nostrilR', 'sphsinus'],
       "Through the right nostril between the septum and the middle turbinate, through the sphenoid ostium and sinus (posterior septectomy, sphenoid rostrum removed) and the sellar floor to the pituitary.")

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
            sc_ = 50 * ven + 3 * csf + 20 * len(art) + (0 if 20 <= lat <= 45 else 30) + (0 if -5 <= off_cs <= 25 else 15) + 0.2 * abs(sag - 62)
            if best is None or sc_ < best[0]: best = (sc_, sag, cor, e, ven, csf, lat, off_cs)
    return best[1:]

def acpc_of(p):
    q = p - MCP; return np.array([np.dot(q, ex), np.dot(q, ey), np.dot(q, ez)])

def dbs(aid, side, tgt, std, label, how, extra_checks=(), corr=(0, 30)):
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

# STN: atlas label is mislocated, so indirect coordinates, checked against the red nucleus
stn = acpc_pt(-12, -2, -4)
rnL = voxels([NAME2V['left red nucleus']])
rn_lat = rnL[np.abs(rnL[:, 2] - stn[2]) < 2.5]
rn_lat = rn_lat[:, 0].min() if len(rn_lat) else rnL[:, 0].min()
ex_ = []
check(ex_, 'Target lateral to the red nucleus border (mm)', rn_lat - stn[0], 2, 7)
stn_lab = voxels([NAME2V['left subthalamic nucleus']]).mean(0)
fact(ex_, "Atlas's own STN label vs. this target", f'{np.linalg.norm(stn_lab - stn):.1f} mm medial/off', 'label not used')
dbs('stn', -1, stn, None, 'standard 12 / −2 / −4',
    "Indirect STN target 12 mm lateral, 2 mm behind and 4 mm below the mid-commissural point (the atlas's own STN label is mislocated). Entry {sag:.0f}° to the AC–PC line and {cor:.0f}° off vertical, chosen to miss the ventricle, sulci and vessels.", ex_)

# GPi: direct target = posteroventral-lateral GPi on this brain
gpi = voxels([NAME2V['right globus pallidus pars interna']])
sel = gpi[(gpi[:, 1] < np.median(gpi[:, 1])) & (gpi[:, 2] < np.median(gpi[:, 2])) & (gpi[:, 0] > np.median(gpi[:, 0]))]
gtgt = sel.mean(0)
dbs('gpi', +1, gtgt, acpc_pt(20, 2.5, -4.5), 'direct: posteroventral-lateral GPi; standard 20 / +2.5 / −4.5',
    "Direct target in the posteroventral-lateral GPi of this brain (the standard 20 / +2.5 / −4.5 coordinate is shown for comparison). Entry {sag:.0f}° to the AC–PC line and {cor:.0f}° off vertical; the lead passes through the putamen and GPe.", corr=(-10, 25))

# Vim: posterior-inferior part of the ventral lateral nucleus
vl = voxels([NAME2V['left ventral lateral thalamic nucleus']])
sel = vl[(vl[:, 1] < np.percentile(vl[:, 1], 35)) & (vl[:, 2] < np.percentile(vl[:, 2], 40))]
vtgt = sel.mean(0)
dbs('vim', -1, vtgt, acpc_pt(-14, -acpc / 4, 0), 'direct: ventral-posterior VL; standard 14 lat, PC + 25% AC–PC, AC–PC plane',
    "Direct target in the posterior, ventral part of the ventral lateral nucleus (Vim) of this brain; the standard coordinate (14 mm lateral, a quarter of the AC–PC length in front of the PC) is shown for comparison. Entry {sag:.0f}° to the AC–PC line and {cor:.0f}° off vertical.")

# --- Selective amygdalohippocampectomy (right), transcortical through the middle temporal gyrus
tp = voxels([NAME2V['right temporal pole']]); ytip = tp[:, 1].max()
mtg = voxels([NAME2V['right middle temporal gyrus']])
band = mtg[np.abs(mtg[:, 1] - (ytip - 32)) < 2]
mtg_pt = band[np.argmax(band[:, 0])]
ent = skin(mtg_pt, [1, 0, 0.1])
th = voxels([44]); tgt = th[th[:, 1] > np.percentile(th[:, 1], 70)].mean(0)
ca = []
check(ca, 'Corticotomy behind the temporal tip (mm)', ytip - mtg_pt[1], 25, 35)
sg = segments(ent, tgt)
gy = [n for n, a, b, v in sg if 1000 <= v < 3000 and b - a >= 1]
fact(ca, 'First gyrus crossed', gy[0] if gy else '—', 'middle temporal gyrus', bool(gy) and 'middle temporal' in gy[0])
check(ca, 'Depth to the temporal horn (mm)', np.linalg.norm(tgt - ent), 35, 60)
finish('sah', ent, tgt, ca, ['pterionR', 'eamR'],
       "Small temporal craniotomy; corticotomy in the middle temporal gyrus about 3 cm behind the temporal tip, straight medially into the temporal horn; the amygdala and hippocampal head are then removed from inside the ventricle.")

# --- Supracerebellar infratentorial to the pineal: the highest line that stays below the occipital lobe
pin = voxels([NAME2V['pineal body']]).mean(0)
rows = []
for elev in np.arange(-60, 5, 1.0):
    dd_ = np.array([0, -np.cos(np.radians(elev)), np.sin(np.radians(elev))])
    e = skin_along(pin, dd_)
    if e is None: continue
    sg = segments(e, pin)
    rows.append((elev, e, mm(sg, IS_CEREBRUM), mm(sg, IS_CB)))
ok_rows = [r for r in rows if r[2] <= 1]
elev, e, cer, cbl = max(ok_rows, key=lambda r: r[0])
cs_ = []
check(cs_, 'Occipital lobe crossed (mm; must stay below the tentorium)', cer, 0, 1)
check(cs_, 'Culmen/vermis on the straight line (mm; falls away by gravity in the sitting position)', cbl, 0, 30)
check(cs_, 'Entry below the estimated torcula (mm)', torc_z - e[2], 3, 45)
finish('sci', e, pin, cs_, ['inion', 'torcula'],
       f"Sitting position; midline suboccipital craniotomy just below the torcula. The line runs about {abs(elev):.0f}° downward from the pineal, hugging the underside of the tentorium above the culmen; bridging precentral cerebellar veins are divided.")

json.dump({'tissue': TIS, 'landmarks': list(LM.values()), 'acpc': {'AC': r1(AC), 'PC': r1(PC), 'MCP': r1(MCP), 'length': round(acpc, 1)}, 'approaches': PLAN},
          open(P('dist/data/plan.json'), 'w'), ensure_ascii=False)
open(P('data/approach_report.txt'), 'w').write('\n'.join(REPORT))
print('\n'.join(REPORT))
