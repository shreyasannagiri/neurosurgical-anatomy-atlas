"""The remaining operative approaches Rhoton describes, planned on this head (run from plan_approaches.py).
Targets are read on this subject's T1/T2 or taken from structures traced on it. Entries are found by scanning the directions
his landmarks allow and keeping the line that best respects the structures he protects."""
TREE = {}
def tr(name):
    if name not in TREE: TREE[name] = cKDTree(np.vstack([B[n][0] for n in ([name] if isinstance(name, str) else name)]))
    return TREE[name]
def gapto(entry, target, name, a=0, b=0):
    """Closest approach (mm) of the line to a structure, leaving out the first a and last b mm."""
    t, _, _, _, q = sample(entry, target); k = (t >= a) & (t <= t[-1] - b); return float(tr(name).query(q[k])[0].min())
def ray(az, el): az, el = np.radians(az), np.radians(el); return np.array([np.cos(el) * np.sin(az), np.cos(el) * np.cos(az), np.sin(el)])      # az: 0 front, 90 right, 180 back
def labsum(entry, target, pred, skip_end=0):
    t, lab, _, _, _ = sample(entry, target); k = t <= t[-1] - skip_end; return .5 * sum(1 for v in lab[k] if v and pred(v))
is_ = lambda pat: (lambda v: bool(re.search(pat, V2NAME.get(v, ''))))
_cache = {}
def vset(pat): 
    if pat not in _cache: _cache[pat] = np.array([v for v, n in V2NAME.items() if re.search(pat, n)])
    return _cache[pat]
def cross(entry, target, pat, skip_end=0): t, lab, _, _, _ = sample(entry, target); return .5 * np.isin(lab[t <= t[-1] - skip_end], vset(pat)).sum()
CEREBRUM = r'gyrus|lobule|cortex|cuneus|insula|temporal pole|frontal pole|white matter of (left|right) cerebral'; CBLM = r'^(left|right) (I |II|III|IV|V|VI|IX|X)|white matter of (left|right) hemisphere of cerebellum|Dentate|FaGE'; STEM = 'pons|medulla|midbrain|collicul|substantia|red nucleus'
def first_cortex(entry, target):
    t, lab, _, _, q = sample(entry, target); k = np.where((lab >= 1000) & (lab < 3000))[0]; return (V2NAME[lab[k[0]]], q[k[0]], t[k[0]]) if len(k) else ('none', np.asarray(target, float), 0)
def scan(target, azs, els, cost, d0=0):
    best = None; target = np.asarray(target, float)
    for az in azs:
        for el in els:
            d = ray(az, el); e = skin_along(target + d * d0, d, step=.5)
            if e is None: continue
            c = cost(e, d)
            if c is not None and (best is None or c < best[0]): best = (c, e, az, el)
    assert best, 'no admissible line'; return best[1:]
R = lambda a, b, s=2.5: np.arange(a, b + .01, s)
V_ = lambda n: B[n][0]
off_mid = lambda p, y=None: float(p[0] - mid_at(p))
def mid_at(p):      # x of the sagittal sinus / falx at this level: the real midline here is slightly tilted
    v = V_('Superior sagittal sinus'); return float(v[np.argmin(np.linalg.norm(v[:, 1:] - np.asarray(p)[1:], axis=1)), 0])
ALLSIN = ['Superior sagittal sinus', 'Straight sinus', 'Left transverse sinus', 'Right transverse sinus', 'Right sigmoid sinus', 'Left sigmoid sinus']
fomR = np.array(LM['fomR']['p']); lvRv = voxels([43]); postc = voxels(vset('right postcentral gyrus')); prec = voxels(vset('right precentral gyrus'))
COCH, LABY = 'Right cochlea', 'Right vestibule and semicircular canals'; ICAR = 'Right internal carotid artery'
earR = np.array(LM['eamR']['p'])

# ================================================================ ventricles and pineal region
# anterior transcortical: middle frontal gyrus -> frontal horn -> foramen of Monro
def c_(e, d):
    g, p, t = first_cortex(e, fomR)
    if 'middle frontal' not in g: return None
    ah = p[1] - prec[np.abs(prec[:, 0] - p[0]) < 4][:, 1].max(); vent = cross(e, fomR, 'right lateral ventricle')
    if ah < 14 or vent < 6: return None
    return cross(e, fomR, 'caudate|thalam') * 4 - vent * .3 + abs(e[0] - 36) * .1
e, az, el = scan(fomR, R(20, 70, 5), R(30, 70), c_); g, p, t = first_cortex(e, fomR); c = []
fact(c, 'Cortex opened', g, 'middle frontal gyrus', 'middle frontal' in g)
check(c, 'In front of the precentral gyrus (mm)', p[1] - prec[np.abs(prec[:, 0] - p[0]) < 4][:, 1].max(), 10, 60)
dv = next(t_ for t_, v in zip(*sample(e, fomR)[:2]) if v == 43); check(c, 'Cortex to the frontal horn (mm)', dv - t, 20, 50); check(c, 'Path inside the frontal horn before the foramen (mm)', cross(e, fomR, 'right lateral ventricle'), 6, 40)
check(c, 'Off the midline (mm)', off_mid(e), 20, 55)
finish('antcortical', e, fomR, c, ['bregma', 'coronalR', 'hornR', 'fomR'], "Frontal flap over the middle part of the middle frontal gyrus on the nondominant (right) side. The line passes through that gyrus, well in front of the motor strip, into the frontal horn and back to the foramen of Monro. The gyrus was picked from this brain's own labels.", {'ventricleAt': float(dv)})

# anterior frontal (interhemispheric) to the lamina terminalis
lt = np.array([-.9, -.3, -6.5]); v3 = voxels([NAME2V['third ventricle']])
def c_(e, d): 
    if not 4 < e[0] + 1 < 16: return None
    return cross(e, lt, CEREBRUM) + abs(e[2] - 12) * .3
e, az, el = scan(lt, R(2, 10, 1), R(8, 26, 1), c_); c = []; chi_ = voxels([NAME2V['optic chiasm']])
check(c, 'Entry above the nasion (mm; lower edge of the flap sits on the supraorbital ridge)', e[2] - nasion[2], 5, 45); check(c, 'Entry off the midline (mm; flap reaches the edge of the sagittal sinus)', off_mid(e), 2, 20)
check(c, 'Target above the optic chiasm (mm)', lt[2] - chi_[:, 2].max(), 1, 8); check(c, 'Target behind the anterior communicating artery (mm)', V_('Anterior communicating artery')[:, 1].mean() - lt[1], 3, 12)
lmk('lamterm', 'Lamina terminalis', lt, 'front wall of the third ventricle, read on the midsagittal T1'); lmk('acom', 'Anterior communicating artery', V_('Anterior communicating artery').mean(0), 'traced on the T2')
finish('antfrontal', e, lt, c, ['nasion', 'lamterm', 'acom', 'AC'], "Unilateral frontal flap reaching the sagittal sinus, with its lower edge on the supraorbital ridge. The frontal lobe is drawn away from the falx and the line runs down the interhemispheric fissure, past the A2 segments, to the lamina terminalis: the thin front wall of the third ventricle above the chiasm.")

# posterior transcortical: superior parietal lobule -> atrium
at = interior(lvRv, lambda q: (q[:, 1] < -40) & (q[:, 1] > -60))
def c_(e, d):
    g, p, t = first_cortex(e, at)
    if 'superior parietal' not in g: return None
    k = postc[np.abs(postc[:, 0] - p[0]) < 5]; bh = k[:, 1].min() - p[1]
    if bh < 4: return None
    return .6 * max(0, p[0] - 32) + cross(e, at, 'inferior parietal|supramarginal|angular') * 5 + np.linalg.norm(e - at) * .3 + deg(e - at, outward_normal(e)) * .15
e, az, el = scan(at, np.r_[R(100, 175, 5)], R(35, 85, 5), c_); g, p, t = first_cortex(e, at); c = []
fact(c, 'Cortex opened', g, 'superior parietal lobule', 'superior parietal' in g); check(c, 'Behind the postcentral gyrus (mm)', postc[np.abs(postc[:, 0] - p[0]) < 5][:, 1].min() - p[1], 2, 40)
fact(c, 'Target lies in', name_at(at), 'right lateral ventricle (atrium)', lab_at(at) == 43); check(c, 'Inferior parietal lobule crossed (mm; speech and visual pathways lie there)', cross(e, at, 'inferior parietal|supramarginal'), 0, 0); check(c, 'Cortex to the atrium (mm)', np.linalg.norm(at - e) - t, 25, 65)
lmk('atriumR', 'Right atrium', at, 'middle of its CSF'); dv = next(t_ for t_, v in zip(*sample(e, at)[:2]) if v == 43)
finish('postcortical', e, at, c, ['uroland', 'mid75', 'atriumR'], "High parietal flap behind the postcentral gyrus, over the superior parietal lobule. The line passes through that lobule, along its long axis, straight into the atrium. It stays above the optic radiation and away from the inferior parietal lobule.", {'ventricleAt': float(dv)})

# posterior transcallosal: along the falx, through the splenium, to the junction of the internal cerebral veins and the vein of Galen
gj = np.array([3.2, -46, -5.])
def c_(e, d):
    if not 3 < off_mid(e) < 18 or cross(e, gj, 'corpus callosum') < 8: return None
    return cross(e, gj, CEREBRUM) + .02 * abs(el_of(e, gj) - 50)
def el_of(e, t): d = unit(np.asarray(e) - np.asarray(t)); return np.degrees(np.arcsin(d[2]))
e, az, el = scan(gj, R(156, 178, 1), R(45, 72), c_); c = []; pcs = postc[postc[:, 0] < 22]
check(c, 'Behind the postcentral gyrus near the midline (mm)', pcs[:, 1].min() - first_cortex(e, gj)[1][1], 2, 70); check(c, 'Entry off the midline (mm; flap reaches or crosses the sagittal sinus)', off_mid(e), 2, 20)
check(c, 'Splenium crossed (mm)', cross(e, gj, 'corpus callosum'), 4, 20); check(c, 'Target to the vein of Galen junction (mm)', gapto(e + (gj - e) * .99, gj, ('Great cerebral vein (vein of Galen)', 'Right internal cerebral vein')), 0, 4)
lmk('galen', 'Junction of the internal cerebral veins and the vein of Galen', gj, 'traced on the T2, under the splenium')
finish('postcallosal', e, gj, c, ['uroland', 'lambda', 'galen'], "Parieto-occipital flap to or across the sagittal sinus, its front edge behind the postcentral gyrus. The line runs down beside the falx and through the splenium to the junction of the internal cerebral veins with the vein of Galen, which lies just under the splenium.")

# occipital transtentorial
def c_(e, d):
    if clearance(e, pin, ['Superior sagittal sinus', 'Right transverse sinus', 'Left transverse sinus']) < 3 or gapto(e, pin, 'Straight sinus') < 2: return None
    return cross(e, pin, CEREBRUM) * .3 + 6 * cross(e, pin, 'corpus callosum') + 4 * cross(e, pin, CBLM) + .25 * abs(e[0] - 22)
e, az, el = scan(pin, R(150, 178, 2), R(-16, 12, 1), c_); c = []
check(c, 'Cerebellum crossed (mm; the line stays above the tentorium)', cross(e, pin, CBLM), 0, 2); check(c, 'Clear of the sagittal and transverse sinuses (mm)', clearance(e, pin, ['Superior sagittal sinus', 'Right transverse sinus', 'Left transverse sinus']), 3, 45)
check(c, 'Passes beside the straight sinus (mm; the tentorium is cut here)', gapto(e, pin, 'Straight sinus'), 2, 15); check(c, 'Corpus callosum crossed (mm; the line passes under the splenium)', cross(e, pin, 'corpus callosum'), 0, 1); check(c, 'Entry off the midline (mm)', off_mid(e), 5, 40); check(c, 'Occipital lobe on the straight line (mm; it falls away from the falx in this position)', cross(e, pin, CEREBRUM), 0, 65)
lmk('pineal', 'Pineal body', pin, 'middle of the gland on this MRI')
finish('occtent', e, pin, c, ['lambda', 'torcula', 'galen', 'pineal'], "Occipital flap that shows the edges of the sagittal and transverse sinuses and the torcula. The occipital lobe falls away from the falx, the tentorium is cut beside the straight sinus, and the line passes under the splenium to reach the pineal from behind and to one side.")

# ================================================================ frontal, orbital and sellar region
rimz = 1.0; ROOF = lambda e, t: None
sc = np.array([-2., 6.5, -15.5])      # CSF under the chiasm, in front of the stalk
def c_(e, d):
    if e[2] < rimz + 3 or not 8 < e[0] < 36 or gapto(e, sc, 'Superior sagittal sinus') < 4 or cross(e, sc, 'rectus|oblique|levator|eyeball|optic nerve') > 0: return None
    return cross(e, sc, CEREBRUM) + .2 * abs(e[0] - 20)
e, az, el = scan(sc, R(6, 26, 2), R(12, 32, 1), c_); c = []
check(c, 'Entry above the supraorbital rim (mm)', e[2] - rimz, 2, 30); check(c, 'Entry between the sagittal sinus and the keyhole (mm from the midline)', off_mid(e), 8, 45); check(c, 'Orbit entered (mm)', cross(e, sc, 'rectus|oblique|levator|eyeball|optic nerve'), 0, 0)
check(c, 'Target below the centre of the optic chiasm (mm)', chi_[:, 2].mean() - sc[2], 1, 7); check(c, 'Target above the pituitary gland (mm)', sc[2] - voxels([NAME2V['adenohypophysis']])[:, 2].max(), 1, 10); check(c, 'Frontal lobe on the straight line (mm; it is lifted off the orbital roof)', cross(e, sc, CEREBRUM), 0, 60)
lmk('subchi', 'Space below the chiasm', sc, 'CSF between the optic nerves, read on the T2')
finish('subfrontal', e, sc, c, ['nasion', 'keyholeR', 'subchi'], "Small right frontal flap just above the supraorbital rim, from the keyhole to the edge of the sagittal sinus. The frontal lobe is lifted off the orbital roof and the line reaches the CSF between the two optic nerves, under the chiasm and above the pituitary gland.")

on = voxels([NAME2V['right optic nerve']]); onc = lambda y: on[np.abs(on[:, 1] - y) < 1.5].mean(0)
apx = onc(27); so, lps = voxels([NAME2V['right superior oblique']]), voxels([NAME2V['right levator palpebrae superioris']])
def c_(e, d):
    if e[2] < rimz + 1: return None
    q = apx + d * ((45 - apx[1]) / d[1]); 
    return abs((so[np.abs(so[:, 1] - 45) < 3][:, 0].max() + lps[np.abs(lps[:, 1] - 45) < 3][:, 0].min()) / 2 - q[0]) * 2 + cross(e, apx, 'rectus|oblique|levator|eyeball') * 3 + cross(e, apx, CEREBRUM) * 2 + .1 * e[2]
e, az, el = scan(apx, R(-6, 16, 1), R(18, 50, 1), c_, 8); c = []
check(c, 'Entry above the supraorbital rim (mm; the rim is lifted with the flap)', e[2] - rimz, 0, 40); check(c, 'Target to the optic nerve (mm)', cKDTree(on).query(apx)[0], 0, 1); check(c, 'Muscle crossed (mm; the line runs between the superior oblique and the levator)', cross(e, apx, 'rectus|oblique|levator'), 0, 2)
check(c, 'Eyeball crossed (mm)', cross(e, apx, 'eyeball'), 0, 0); check(c, 'Frontal lobe on the straight line (mm; it is lifted)', cross(e, apx, CEREBRUM), 0, 30)
lmk('onapex', 'Right optic nerve near the orbital apex', apx, 'nerve seen on the T1')
finish('orbitofrontal', e, apx, c, ['nasion', 'keyholeR', 'onapex'], "Frontal flap that takes the upper orbital rim and part of the orbital roof with it. The line drawn is the medial route: between the superior oblique and the levator, straight down to the optic nerve near the apex.")

cl = np.array([10.5, 11.3, -19.8]); FZR = np.array(LM['fzR']['p'])
def c_(e, d):
    if not (e[2] < FZR[2] + 8 and e[2] > FZR[2] - 14 and e[1] < FZR[1] - 6): return None
    return cross(e, cl, 'eyeball|rectus|oblique|optic nerve') * 4 + cross(e, cl, CEREBRUM) + .1 * np.linalg.norm(e - (FZR + [0, -14, -3]))
e, az, el = scan(cl, R(50, 80), R(0, 25), c_); c = []
check(c, 'Entry behind the frontozygomatic point (mm)', FZR[1] - e[1], 5, 35); check(c, 'Target to the clinoid segment of the carotid (mm)', tr(ICAR).query(cl)[0], 0, 4); check(c, 'Orbit contents crossed (mm)', cross(e, cl, 'eyeball|rectus|oblique|optic nerve'), 0, 0)
check(c, 'Brain on the straight line (mm; removing the rim and zygoma reduces this)', cross(e, cl, CEREBRUM), 0, 45); check(c, 'Working distance (mm)', np.linalg.norm(cl - e), 40, 75)
lmk('icaclin', 'Clinoid segment of the right carotid', cl, 'beside the anterior clinoid, read on the T1')
finish('orbitozygomatic', e, cl, c, ['keyholeR', 'fzR', 'rpterR', 'icaclin'], "Frontotemporal flap plus the upper and outer orbital rim and the zygomatic arch. With the rim gone the line can start lower and further forward than in a pterional approach, and runs along the sphenoid ridge to the anterior clinoid process and the carotid beside it.")

ba = V_('Basilar artery'); bt = ba[ba[:, 2] > ba[:, 2].max() - 1.5].mean(0) - [0, 0, 1.2]; ptR_ = np.array(LM['rpterR']['p'])
def c_(e, d):
    if not (e[1] < FZR[1] - 14 and e[1] > ptR_[1] - 24 and e[2] < ptR_[2] + 6): return None
    return cross(e, bt, CEREBRUM) + 6 * max(0, 3 - gapto(e, bt, ICAR)) + .1 * np.linalg.norm(e - ptR_)
e, az, el = scan(bt, R(50, 82), R(-6, 20), c_, 14); c = []; t3 = tr('Right oculomotor nerve')
check(c, 'Entry to the pterion (mm)', np.linalg.norm(e - ptR_), 0, 30); check(c, 'Passes the right carotid (mm)', gapto(e, bt, ICAR), 1.5, 14); check(c, 'Passes the oculomotor nerve (mm)', gapto(e, bt, 'Right oculomotor nerve', 0, 4), 0, 10)
check(c, 'Target to the basilar artery (mm)', tr('Basilar artery').query(bt)[0], 0, 3); check(c, 'Basilar tip below the mamillary bodies (mm; Rhoton 0–14)', voxels(vset('mammillary body'))[:, 2].mean() - ba[:, 2].max(), 0, 14); check(c, 'Temporal lobe on the straight line (mm; pushed back)', cross(e, bt, CEREBRUM), 0, 55)
lmk('bastip', 'Basilar apex', bt, 'traced on the T2 in the interpeduncular cistern')
finish('transcavernous', e, bt, c, ['keyholeR', 'rpterR', 'icaclin', 'bastip'], "Orbitozygomatic or pterional opening with the temporal tip moved back. The line passes between the carotid and the oculomotor nerve to the basilar apex. Removing the anterior and posterior clinoid processes and opening the roof of the cavernous sinus gives room for a low-lying apex.")

lr = voxels([NAME2V['right lateral rectus']]); lo_ = np.array([25., 33., -19.]); globe = voxels([NAME2V['right eyeball']])
def c_(e, d):
    if d[1] <= 0: return None
    return cross(e, lo_, 'eyeball') * 9 + cross(e, lo_, 'temporalis') * .3 + abs(e[2] - (globe[:, 2].mean())) * .3 + .2 * abs(e[1] - (FZR[1] - 8))
e, az, el = scan(lo_, R(55, 85), R(-10, 20), c_, 6); c = []
check(c, 'Entry relative to the frontozygomatic point (mm behind it)', FZR[1] - e[1], -5, 25); check(c, 'Eyeball crossed (mm)', cross(e, lo_, 'eyeball'), 0, 0); check(c, 'Target lateral to the optic nerve (mm)', lo_[0] - onc(33)[0], 2, 9); check(c, 'Brain crossed (mm)', cross(e, lo_, CEREBRUM), 0, 0); check(c, 'Working distance (mm)', np.linalg.norm(lo_ - e), 20, 50)
lmk('latapex', 'Lateral part of the orbital apex', lo_, 'fat between the optic nerve and the lateral rectus')
finish('lateralorbit', e, lo_, c, ['fzR', 'pupilR', 'latapex'], "The outer orbital rim and lateral wall are removed. The line runs from just behind the rim into the fat between the lateral rectus and the optic nerve, without crossing the eyeball or the brain.")

oc_ = onc(18); mr = voxels([NAME2V['right medial rectus']])
def c_(e, d): return cross(e, oc_, 'eyeball|rectus|oblique|levator') * 3 + .3 * np.linalg.norm(e - np.array(LM['canthusR']['p']))
e, az, el = scan(oc_, R(-6, 12, 1), R(-8, 16, 1), c_, 8); c = []
check(c, 'Entry to the medial canthus (mm)', np.linalg.norm(e - np.array(LM['canthusR']['p'])), 0, 14); check(c, 'Eyeball or muscle crossed (mm)', cross(e, oc_, 'eyeball|rectus|oblique|levator'), 0, 1); check(c, 'Target to the optic nerve in its canal (mm)', cKDTree(on).query(oc_)[0], 0, 1.5); check(c, 'Brain crossed (mm)', cross(e, oc_, CEREBRUM), 0, 0); check(c, 'Working distance (mm)', np.linalg.norm(oc_ - e), 40, 65)
lmk('optcanal', 'Right optic canal', oc_, 'nerve between the sphenoid sinus and the anterior clinoid')
finish('medialorbit', e, oc_, c, ['canthusR', 'nasion', 'optcanal'], "Incision between the inner corner of the eye and the nose. The line runs back along the medial wall of the orbit, outside the orbital contents and through the edge of the ethmoid air cells, to the inner side of the optic canal.")

mo = np.array([23., 40., -23.5]); 
d_ = unit(np.array([17., 71., -51.]) - mo); e = skin_along(mo + d_ * 6, d_)      # through the canine fossa, read on the T1
c = []; t, lab, ti, hd, q = sample(e, mo)
check(c, 'Passes through the air of the maxillary sinus (mm)', .5 * (ti == 2).sum(), 10, 45); check(c, 'Eyeball crossed (mm)', cross(e, mo, 'eyeball'), 0, 0); check(c, 'Target below the optic nerve (mm)', onc(40)[2] - mo[2], 2, 9); check(c, 'Entry below the orbit (mm under the pupil)', LM['pupilR']['p'][2] - e[2], 25, 60)
lmk('orbfloor', 'Lower part of the right orbit', mo, 'fat above the inferior rectus')
finish('transmaxorbit', e, mo, c, ['pupilR', 'nostrilR', 'orbfloor'], "Incision under the upper lip. The front wall of the maxillary sinus is opened and the line runs up through the air of the sinus and its roof, which is the floor of the orbit, into the fat below the optic nerve.")

# ================================================================ temporal routes
def c_(e, d):
    if not (e[1] > earR[1] + 6 and e[1] < earR[1] + 34 and e[2] > earR[2] - 2): return None
    return cross(e, bt, CEREBRUM) + .5 * gapto(e, bt, 'Tentorium cerebelli') * 0 + .15 * abs(e[1] - (earR[1] + 16))
e, az, el = scan(bt, R(72, 100), R(-24, 0, 2), c_, 14); c = []
check(c, 'Entry in front of the ear canal (mm)', e[1] - earR[1], 5, 35); check(c, 'Entry above the ear canal (mm; bone is removed to the floor of the middle fossa)', e[2] - earR[2], -2, 25); check(c, 'Line rises toward the target (°)', -el, 2, 25)
check(c, 'Temporal lobe on the straight line (mm; it is lifted off the floor)', cross(e, bt, CEREBRUM), 0, 55); check(c, 'Brainstem crossed (mm)', cross(e, bt, STEM), 0, 0); check(c, 'Target to the basilar artery (mm)', tr('Basilar artery').query(bt)[0], 0, 3)
finish('subtemporal', e, bt, c, ['eamR', 'rpterR', 'bastip'], "Temporal flap above the zygoma and in front of the ear, with bone removed down to the floor of the middle fossa. The front of the temporal lobe is lifted, ahead of the vein of Labbé, and the line runs along the floor and over the tentorial edge to the basilar apex.")

thR = voxels([44]); tipy = thR[:, 1].max(); tht = csf(thR, lambda q: (q[:, 1] > tipy - 6) & (q[:, 0] > 27)); tpole = voxels(vset('right (temporal pole|superior temporal|middle temporal|inferior temporal)'))[:, 1].max()
def c_(e, d):
    g, p, t = first_cortex(e, tht)
    if not re.search('middle temporal|inferior temporal', g) or tpole - p[1] > 40: return None
    return np.linalg.norm(e - tht) * .3 + deg(e - tht, outward_normal(e)) * .1 + (3 if 'inferior' in g else 0)
e, az, el = scan(tht, R(55, 105), R(-30, 10), c_); g, p, t = first_cortex(e, tht); c = []
fact(c, 'Cortex opened', g, 'lower middle or upper inferior temporal gyrus', bool(re.search('middle temporal|inferior temporal', g))); check(c, 'Behind the temporal pole (mm; stay within 40 to spare the optic radiation)', tpole - p[1], 15, 40); fact(c, 'Target lies in', name_at(tht), 'tip of the right temporal horn', lab_at(tht) == 44); check(c, 'Cortex to the temporal horn (mm)', np.linalg.norm(tht - e) - t, 15, 45)
lmk('thtipR', 'Tip of the right temporal horn', tht, 'its CSF on this MRI')
finish('anttemporal', e, tht, c, ['rpterR', 'eamR', 'thtipR'], "Frontotemporal flap carried back over the front half of the temporal lobe. A short cut in the lower middle or upper inferior temporal gyrus, or removal of the temporal tip, leads into the front of the temporal horn. The amygdala lies in front of and slightly above the horn tip.")

thm = csf(thR, lambda q: (q[:, 1] < tipy - 13) & (q[:, 1] > tipy - 24) & (q[:, 0] > 29))
def c_(e, d):
    g, p, t = first_cortex(e, thm)
    if not re.search('inferior temporal|fusiform', g): return None
    return np.linalg.norm(e - thm) * .2 + (0 if 'fusiform' in g else 1) + .1 * abs(e[1] - earR[1])
e, az, el = scan(thm, R(75, 110), R(-50, -5), c_); g, p, t = first_cortex(e, thm); c = []
fact(c, 'Cortex opened', g, 'inferior temporal or occipitotemporal (fusiform) gyrus', bool(re.search('inferior temporal|fusiform', g))); fact(c, 'Target lies in', name_at(thm), 'middle of the right temporal horn', lab_at(thm) == 44); check(c, 'Entry relative to the ear canal, front–back (mm)', e[1] - earR[1], -20, 20)
p2 = tr('Postcommunicating part of right posterior cerebral artery').query(thm)[0]; check(c, 'From the horn to the posterior cerebral artery across the choroidal fissure (mm)', p2, 5, 25); check(c, 'Enters from below (° upward)', -el, 5, 50)
lmk('thmidR', 'Middle of the right temporal horn', thm, 'beside the choroidal fissure')
finish('subtempchoroidal', e, thm, c, ['eamR', 'asterionR', 'thmidR'], "Temporal flap centred above the ear, with bone removed to the floor of the middle fossa. The cut is made on the underside of the temporal lobe and the line rises into the middle of the temporal horn. Opening the choroidal fissure there leads into the ambient cistern, with the posterior cerebral artery and the basal vein.")

# ================================================================ midline skull base
gl = np.array(PLAN['endonasal']['target']); lin2 = lambda e, t, y: np.asarray(t) + (np.asarray(e) - t) * ((y - t[1]) / (e[1] - t[1]))
def nasal(aid, e, t, how, show, extra=(), ylo=-34, yhi=-14):
    c = list(extra); check(c, 'Height at the face of the sphenoid sinus (mm; open from -30 to -14 on this MRI)', lin2(e, t, 32)[2], ylo, yhi); check(c, 'Off the midline at the middle of the nose (mm)', abs(lin2(e, t, 60)[0] + 2.5), 0, 7); check(c, 'Brain crossed (mm)', cross(e, t, CEREBRUM + '|' + STEM), 0, 0)
    finish(aid, np.array(e), np.array(t), c, show, how)
subl = np.array([-2.5, 79., -58.]); colu = np.array([-.5, 91., -48.]); lmk('sublab', 'Fold under the upper lip', subl, 'read on the midsagittal T1'); lmk('columella', 'Beside the columella', colu, 'read on the coronal T1')
x_ = []; fact(x_, 'Target lies in', name_at(gl), 'pituitary gland', 'hypophysis' in name_at(gl))
nasal('sublabial', subl, gl, "Incision in the fold under the upper lip, then along the floor of the nose and under the lining of the septum to the face of the sphenoid. The line starts lower than the nostril routes, so it climbs a little more steeply to the sella.", ['sublab', 'sphsinus', 'nasion'], x_, -40, -14)
nasal('transseptal', colu, gl, "Short incision beside the columella, then under the lining of the septum straight back to the face of the sphenoid. The line stays in the plane of the septum all the way to the sella.", ['columella', 'sphsinus', 'nasion'], x_)
cu = np.array([-2.2, -6.6, -29.]); lmk('uppclivus', 'Upper third of the clivus', cu, 'bone behind the sphenoid sinus on the T1'); x_ = []
dors, bz = -16., basion[2]; check(x_, 'Position along the clivus (% of the way from the dorsum sellae to the basion)', 100 * (dors - cu[2]) / (dors - bz), 0, 34); check(x_, 'Behind the back wall of the gland (mm)', voxels([NAME2V['adenohypophysis']])[:, 1].min() - cu[1], 0, 12); check(x_, 'In front of the basilar artery (mm)', tr('Basilar artery').query(cu)[0], 1.5, 12)
nasal('transsphenclivus', nost, cu, "The same route along the septum as for the pituitary. After the sellar floor is taken away, drilling continues down the clivus to the bottom of the sphenoid sinus. The target is the upper third of the clivus, with the basilar artery just behind it.", ['nostrilR', 'sphsinus', 'uppclivus', 'basion'], x_, -38, -14)

mouth = np.array([-3., 88., -82.]); lc = np.array([-2., -13., -60.]); lmk('lowclivus', 'Lower clivus', lc, 'bone just above the front rim of the foramen magnum, on the T1'); lmk('mouth', 'Mouth opening', mouth, 'between the lips'); c = []
check(c, 'Above the front rim of the foramen magnum (mm)', lc[2] - bz, 0, 10); check(c, 'Off the midline (mm)', abs(lc[0] - basion[0]), 0, 3); check(c, 'Passes below the hard palate by (mm)', -57 - lin2(mouth, lc, 35)[2], 2, 25); check(c, 'Between the carotids: nearest one (mm)', min(gapto(mouth, lc, f'{s} internal carotid artery') for s in ('Left', 'Right')), 12, 40)
check(c, 'Passes above the front arch of C1 by (mm)', lin2(mouth, lc, -6)[2] + 66, 0, 12); check(c, 'Brain crossed (mm)', cross(mouth, lc, STEM + '|' + CEREBRUM), 0, 0)
finish('transoral', mouth, lc, c, ['mouth', 'lowclivus', 'basion', 'opisthion'], "Straight through the open mouth. The soft palate is held up or split, and the back wall of the throat is opened in the midline. The line reaches the lowest part of the clivus, just above the front arch of C1. The tongue, which fills the mouth on this scan, is held down.")
mc = np.array([-2., -8.7, -45.]); mxe = skin_along(np.array([14., 70., -52.]), unit(np.array([14., 70., -52.]) - mc)); lmk('midclivus', 'Middle third of the clivus', mc, 'read on the midsagittal T1'); c = []
check(c, 'Position along the clivus (% of the way from the dorsum sellae to the basion)', 100 * (dors - mc[2]) / (dors - bz), 33, 70); t, lab, ti, hd, q = sample(mxe, mc); check(c, 'Passes through the air of the maxillary sinus and nose (mm)', .5 * (ti == 2).sum(), 8, 70); k_ = q[(q[:, 1] > 35) & (q[:, 1] < 66)]; check(c, 'Lowest point over the hard palate (mm above it)', k_[:, 2].min() + 57, 2, 20)
check(c, 'Nearest carotid (mm)', min(gapto(mxe, mc, f'{s} internal carotid artery') for s in ('Left', 'Right')), 6, 40); check(c, 'Brain crossed (mm)', cross(mxe, mc, STEM + '|' + CEREBRUM), 0, 0)
finish('transmaxclivus', mxe, mc, c, ['nostrilR', 'midclivus', 'basion'], "The medial maxillotomy version, on the right. Through a cut under the lip, the inner part of the front wall of the maxillary sinus and the edge of the nasal opening are removed. The line crosses the sinus and the nasal cavity just above the hard palate and reaches the middle of the clivus.")
cv = np.array([.5, -5., -66.]); lmk('cvjfront', 'Front of the clivus–C1 junction', cv, 'read on the T1'); air = np.zeros(LAB.shape, bool); air[tis == 2] = True; airt = cKDTree(air_v.astype(float)[(np.abs(air_v[:, 0] + 2) < 16) & (air_v[:, 1] > -8) & (air_v[:, 1] < 40) & (air_v[:, 2] < -50)])
def c_(e, d):
    t, lab, ti, hd, q = sample(e, cv); k = t < t[-1] - 12; ga, gi = airt.query(q[k])[0].min(), tr(ICAR).query(q[k])[0].min()
    if gi < 5 or ga < 2 or np.isin(lab, vset('tongue|eyeball')).any(): return None
    return .2 * np.linalg.norm(e - cv) - .6 * min(gi, 10) - .4 * min(ga, 8)
e, az, el = scan(cv, R(10, 80, 5), R(-75, -30, 5), c_, 20); c = []; t, lab, ti, hd, q = sample(e, cv); k = t < t[-1] - 12
check(c, 'Medial to the internal carotid (mm clear)', tr(ICAR).query(q[k])[0].min(), 4, 30); check(c, 'Clear of the airway (mm; the throat lining stays closed)', airt.query(q[k])[0].min(), 2, 40); check(c, 'Rises from the neck (°)', -el, 25, 80); check(c, 'Brain crossed (mm)', cross(e, cv, STEM), 0, 0)
finish('transcervical', e, cv, c, ['cvjfront', 'basion'], "Incision under the jaw. The line climbs from the neck between the carotid sheath on the outside and the throat on the inside, in front of the neck muscles, to the lower clivus and the front of C1. It avoids opening the throat but is deep and not in the midline.")

def c_(e, d):
    if e[2] < nasion[2] + 8: return None
    q = lin2(e, cu2, 28)
    return cross(e, cu2, CEREBRUM) + 3 * max(0, q[2] + 13)
cu2 = np.array([-2.2, -6.8, -33.]); e, az, el = scan(cu2, [0, -1, 1], R(18, 40, 1), c_); c = []
check(c, 'Entry above the nasion (mm; flap sits just above the orbital rims)', e[2] - nasion[2], 8, 45); check(c, 'Off the midline (mm)', abs(e[0] + 2), 0, 6); check(c, 'Frontal lobes on the straight line (mm; lifted with their dura)', cross(e, cu2, CEREBRUM), 0, 45); check(c, 'Passes the floor of the front fossa within (mm of the planum)', abs(lin2(e, cu2, 28)[2] + 13), 0, 9)
check(c, 'Pituitary gland to the line (mm)', cKDTree(voxels([NAME2V['adenohypophysis']])).query(sample(e, cu2)[4])[0].min(), 0, 12); lmk('clivusTB', 'Clivus behind the sphenoid sinus', cu2, 'read on the midsagittal T1')
finish('transbasal', e, cu2, c, ['nasion', 'clivusTB', 'basion'], "Bifrontal flap just above the orbital rims. The dura is lifted off the floor of the front fossa, and the line passes through the ethmoid and sphenoid sinuses to the clivus. The clivus just below the sella is partly hidden, because the dura of the sella bulges into the way.")
ef = np.array([-3., 0, 0]); lc2 = np.array([-2., -9.5, -50.]); e = skin_along(np.array([-3., 60, 0.]), unit(np.array([-3., 86, 3.]) - lc2) * [1, 1, 1]); e = skin_along(lc2 + unit(np.array([-3., 86., 4.]) - lc2) * 40, unit(np.array([-3., 86., 4.]) - lc2)); c = []
check(c, 'Entry relative to the nasion (mm above; the orbital bar is removed)', e[2] - nasion[2], -2, 15); check(c, 'Brain crossed (mm; the line runs under the frontal lobes)', cross(e, lc2, CEREBRUM), 0, 6); check(c, 'Position along the clivus (% of the way from the dorsum sellae to the basion)', 100 * (dors - lc2[2]) / (dors - bz), 60, 100); check(c, 'In front of the basilar artery (mm)', tr('Basilar artery').query(lc2)[0], 1.5, 14)
lmk('clivusEF', 'Lower half of the clivus', lc2, 'read on the midsagittal T1')
finish('extfrontal', e, lc2, c, ['nasion', 'clivusEF', 'basion'], "Bifrontal flap plus a second piece of bone that takes both upper orbital rims, the frontal sinus and the roof of the ethmoid. With this bar gone, the line runs under the frontal lobes instead of through their level and reaches lower down the clivus than the transbasal approach.")

# ================================================================ temporal bone
iac = np.array([28.5, -22.8, -39.5]); imf = np.array([25., -23.3, -40.])
def c_(e, d):
    if not (abs(e[1] - earR[1]) < 16 and earR[2] + 4 < e[2] < earR[2] + 48): return None
    return 9 * max(0, 3 - gapto(e, imf, COCH)) + 9 * max(0, 3 - gapto(e, imf, LABY)) + cross(e, imf, CEREBRUM) * .15
e, az, el = scan(imf, R(55, 100), R(8, 50), c_, 6); c = []
check(c, 'Entry above the ear canal (mm)', e[2] - earR[2], 3, 50); check(c, 'Entry relative to the ear canal, front–back (mm)', e[1] - earR[1], -16, 16); check(c, 'Target to the facial nerve in the canal (mm)', tr('Right facial nerve').query(imf)[0], 0, 2.5); check(c, 'Clear of the cochlea (mm)', gapto(e, imf, COCH), 1, 12); check(c, 'Clear of the semicircular canals (mm)', gapto(e, imf, LABY), 1, 12)
check(c, 'Temporal lobe on the straight line (mm; lifted with its dura)', cross(e, imf, CEREBRUM), 0, 50); lmk('iacR', 'Right internal acoustic canal', iac, 'bright canal on the T2, with VII and VIII inside'); lmk('cochR', 'Right cochlea', V_(COCH).mean(0), 'traced on the T2'); lmk('labR', 'Right semicircular canals', V_(LABY).mean(0), 'traced on the T2')
finish('middlefossa', e, imf, c, ['eamR', 'iacR', 'cochR', 'labR'], "Temporal flap above the ear and zygoma. The temporal dura is lifted off the floor of the middle fossa, and the line comes down on the roof of the internal acoustic canal between the cochlea in front and the superior semicircular canal behind. All three were traced on this T2.")

kw = np.array([14.5, -16.5, -37.]); lmk('petapexR', 'Right petrous apex', kw, 'bone behind the carotid, below the trigeminal nerve')
def c_(e, d):
    if not (e[1] > earR[1] - 4 and e[2] > earR[2] + 2): return None
    return 8 * max(0, 3 - gapto(e, kw, COCH)) + 8 * max(0, 3 - gapto(e, kw, LABY)) + 6 * max(0, 2.5 - gapto(e, kw, ICAR)) + cross(e, kw, CEREBRUM) * .2 + .05 * abs(e[1] - earR[1] - 12)
e, az, el = scan(kw, R(48, 90), R(4, 36), c_, 8); c = []
check(c, 'Entry in front of the ear canal (mm)', e[1] - earR[1], -4, 35); check(c, 'Clear of the cochlea (mm)', gapto(e, kw, COCH), 1.5, 15); check(c, 'Clear of the semicircular canals (mm)', gapto(e, kw, LABY), 1.5, 20); check(c, 'Behind the petrous carotid (mm clear)', gapto(e, kw, ICAR), 1.5, 20); check(c, 'Below the trigeminal nerve (mm)', V_('Right trigeminal nerve (root and ganglion)')[np.abs(V_('Right trigeminal nerve (root and ganglion)')[:, 1] - kw[1]) < 2][:, 2].mean() - kw[2], 1, 9)
check(c, 'In front of the internal acoustic canal (mm)', cKDTree(V_('Right facial nerve')).query(kw)[0], 3, 16); check(c, 'Temporal lobe on the straight line (mm; lifted with its dura)', cross(e, kw, CEREBRUM), 0, 45)
finish('antpetrosal', e, kw, c, ['eamR', 'petapexR', 'cochR', 'iacR'], "Temporal flap down to the floor of the middle fossa. The dura is lifted toward the petrous ridge and the petrous apex is drilled away. The drilling stays behind the petrous carotid, in front of and medial to the cochlea and acoustic canal, and under the trigeminal nerve. This opens the front of the brainstem and the upper basilar artery.")

SIGR = 'Right sigmoid sinus'
def mast(t, must=None, avoid=(), azs=R(100, 145), els=R(-14, 14), end=0):
    def c_(e, d):
        if min(gapto(e, t, SIGR, 0, end), gapto(e, t, 'Right transverse sinus')) < (3 if not end else 1.5) or e[1] > earR[1] - 22: return None      # behind the auricle
        v = cross(e, t, CBLM) * .5 + cross(e, t, STEM) * 9 + cross(e, t, CEREBRUM) * 5
        for m in (must or []): v += 6 * max(0, gapto(e, t, m) - .8)
        for a, g in avoid: v += 8 * max(0, g - gapto(e, t, a))
        return v + .05 * abs(e[2] - t[2])
    return scan(t, azs, els, c_, 5)
def mastchecks(e, t):
    c = []; check(c, 'Behind the ear canal (mm)', earR[1] - e[1], 20, 55); check(c, 'In front of the sigmoid sinus (mm clear)', gapto(e, t, SIGR), 2, 25); check(c, 'Cerebellum on the straight line (mm)', cross(e, t, CBLM), 0, 15); check(c, 'Brainstem crossed (mm)', cross(e, t, STEM), 0, 0); return c
ps = np.array([22.5, -28.2, -35.5]); lmk('latponsR', 'Cistern beside the pons', ps, 'CSF between the trigeminal nerve and the VII/VIII nerves')
e, az, el = mast(ps, None, [(LABY, 2.0), (COCH, 2)]); c = mastchecks(e, ps); check(c, 'Clear of the semicircular canals (mm; they are preserved)', gapto(e, ps, LABY), 1, 15); check(c, 'Target to the trigeminal nerve (mm)', tr('Right trigeminal nerve (root and ganglion)').query(ps)[0], 0, 8)
finish('presigmoid', e, ps, c, ['eamR', 'tsjR', 'labR', 'latponsR'], "Flap centred on the mastoid, above and below the transverse sinus. The mastoid is drilled and the dura opened in front of the sigmoid sinus. The line passes between the sigmoid sinus and the semicircular canals to the cistern beside the pons. The tentorium is cut to join the spaces above and below it.")
e, az, el = mast(iac, [LABY], [], R(92, 130), R(-10, 12)); c = mastchecks(e, iac); check(c, 'Passes through the semicircular canals (mm from them; they are removed)', gapto(e, iac, LABY), 0, 1.5); check(c, 'Target to the facial nerve in the canal (mm)', tr('Right facial nerve').query(iac)[0], 0, 2.5)
check(c, 'Above the jugular bulb (mm)', iac[2] + 53, 5, 25)
finish('translabyrinthine', e, iac, c, ['eamR', 'tsjR', 'labR', 'iacR'], "Incision behind the ear and drilling of the mastoid. The line passes in front of the sigmoid sinus and straight through the semicircular canals and vestibule, which are removed, to the full length of the internal acoustic canal. Hearing on that side is lost.")
tc = np.array([11., -15.2, -43.]); lmk('petclivR', 'Side of the clivus', tc, 'edge of the petrous bone beside the pons')
e, az, el = mast(tc, [COCH], [(ICAR, 2)], R(92, 125), R(-10, 12)); c = mastchecks(e, tc); check(c, 'Passes through the cochlea (mm from it; it is removed)', gapto(e, tc, COCH), 0, 2); check(c, 'Behind the petrous carotid (mm clear)', gapto(e, tc, ICAR), 1.5, 15); check(c, 'Target to the abducens nerve (mm)', tr('Right abducens nerve').query(tc)[0], 0, 9)
finish('transcochlear', e, tc, c, ['eamR', 'labR', 'cochR', 'petclivR'], "The translabyrinthine opening carried further forward. The facial nerve is moved back and the cochlea and the inner petrous bone are drilled away, up to the ascending petrous carotid. The line reaches the side of the clivus, the front of the pons, the basilar artery and the start of the AICA.")
pc_ = np.array([26.8, -13.7, -48.]); 
def c_(e, d):
    if not (e[1] > earR[1] + 6 and e[1] < earR[1] + 34 and e[2] < earR[2] + 10): return None
    return cross(e, pc_, CEREBRUM) * 3 + cross(e, pc_, 'masseter|pterygoid') * .3 + .1 * abs(e[1] - earR[1] - 14)
e, az, el = scan(pc_, R(45, 88), R(-14, 14), c_, 6); c = []; cond_ = np.array(LM['eamR']['cond'])
check(c, 'Entry in front of the ear canal (mm)', e[1] - earR[1], 5, 35); check(c, 'Passes the jaw joint within (mm; it is moved down or removed)', np.linalg.norm(sample(e, pc_)[4] - cond_, axis=1).min(), 0, 14); check(c, 'Brain crossed (mm; the line runs under the middle fossa)', cross(e, pc_, CEREBRUM), 0, 2); check(c, 'Target to the petrous carotid (mm)', tr(ICAR).query(pc_)[0], 0, 3.2); check(c, 'Clear of the cochlea (mm)', gapto(e, pc_, COCH), 2, 20)
lmk('petICAR', 'Right petrous carotid (ascending part)', pc_, 'seen on the T1 and T2')
finish('preauricular', e, pc_, c, ['eamR', 'petICAR', 'cochR'], "Incision in front of the ear. The zygomatic arch and temporalis are turned down and the jaw joint is moved or removed. The line runs under the middle fossa to the ascending petrous carotid. Once the artery is moved forward, the petrous apex and clivus can be reached behind it, down to the hypoglossal canal.")
jb = np.array([24., -24., -57.]); lmk('jugbulbR', 'Right jugular bulb', jb, 'read on the T1 and T2')
e, az, el = mast(jb, None, [(LABY, 4)], R(92, 130), R(-20, 10), 14); c = [x for x in mastchecks(e, jb) if 'sigmoid' not in x['label']]; check(c, 'Below the semicircular canals (mm)', V_(LABY)[:, 2].min() - jb[2], 4, 20); check(c, 'Clear of the semicircular canals (mm)', gapto(e, jb, LABY), 3, 25); check(c, 'Target to CN IX–XI in the jugular foramen (mm)', tr(('Right glossopharyngeal nerve', 'Right vagus nerve', 'Right accessory nerve')).query(jb)[0], 0, 4)
finish('postauricular', e, jb, c, ['eamR', 'tsjR', 'labR', 'jugbulbR'], "C-shaped or question-mark incision behind the ear, carried into the neck. The mastoid is drilled below the labyrinth, and the line passes under the semicircular canals to the jugular bulb. The facial nerve, the styloid process and the rectus capitis lateralis cover the outer side of the foramen and have to be dealt with.")

# suprameatal extension of the retrosigmoid approach (left, as the retrosigmoid entry)
mk = np.array([-17., -17.3, -30.3]); lmk('meckelL', "Left Meckel's cave (opening)", mk, 'trigeminal nerve crossing the petrous ridge on the T2')
EARL = ('Left cochlea', 'Left vestibule and semicircular canals')
def behind_sinus(e, t, name, b=0):
    """How far (mm) the sinus lies in front of the line where the two come closest; negative means the line runs in front of the sinus."""
    L = np.linalg.norm(t - e); q = e + np.outer(np.arange(0, L - b, .5), (t - e) / L); dd, i = tr(name).query(q); k = int(dd.argmin()); return float((V_(name)[i[k]] - q[k])[1])
def c_(e, d):
    if clearance(e, mk, LS) < 2.5 or behind_sinus(e, mk, LS[1]) < 1 or gapto(e, mk, EARL) < 2: return None
    return cross(e, mk, CBLM) + 9 * cross(e, mk, STEM) + 5 * cross(e, mk, CEREBRUM) + .1 * np.linalg.norm(e - np.array(PLAN['retrosigmoid']['entry']))
e, az, el = scan(mk, R(205, 250), R(-35, 5), c_, 8); c = []; n5 = 'Left trigeminal nerve (root and ganglion)'
check(c, 'Clear of the transverse and sigmoid sinuses (mm)', clearance(e, mk, LS), 2.5, 20); check(c, 'Runs behind the sigmoid sinus: sinus lies this far in front of the line (mm)', behind_sinus(e, mk, LS[1]), 1, 25); check(c, 'Clear of the cochlea and semicircular canals (mm)', gapto(e, mk, EARL), 2, 25); check(c, 'Target to the trigeminal nerve (mm)', tr(n5).query(mk)[0], 0, 3); iacL = V_('Left facial nerve'); iacL = iacL[np.abs(iacL[:, 0] + 24) < 1.5].mean(0); check(c, 'Passes above the internal acoustic canal (mm; the bone here is the suprameatal tubercle)', (e + (mk - e) * ((iacL[0] - e[0]) / (mk[0] - e[0])))[2] - iacL[2], 1, 14)
check(c, 'Cerebellum on the straight line (mm; relaxed by draining CSF)', cross(e, mk, CBLM), 0, 45); check(c, 'Cerebrum or brainstem crossed (mm)', cross(e, mk, CEREBRUM + '|' + STEM), 0, 0)
finish('suprameatal', e, mk, c, ['asterionL', 'tsjL', 'cpaL', 'meckelL'], "The left retrosigmoid opening with one more step. The bony bump above the internal acoustic canal (the suprameatal tubercle) is drilled away. The line passes over the canal to the opening of Meckel's cave, where the trigeminal nerve crosses the petrous ridge.")

# ================================================================ far-lateral group: occipital condyle read on the T1 as an ellipsoid
CND, CAX = np.array([17., -24., -69.]), np.array([8.5, 10.3, 5.6]); lmk('condyleR', 'Right occipital condyle', CND, 'read on the T1; 21 mm long, as Rhoton gives on average'); lmk('hypocanR', 'Right hypoglossal canal', np.array([14.5, -24., -61.4]), 'read on the T1, just above the condyle')
def cond_mm(e, t, back=1.):
    """mm of condyle on the line, and how far forward along the condyle it gets (fraction from its back edge)."""
    q = sample(e, t)[4]; k = (((q - CND) / CAX) ** 2).sum(1) < 1; return .5 * k.sum(), float((q[k][:, 1].max() - (CND[1] - CAX[1])) / (2 * CAX[1])) if k.any() else 0.
VAR = 'Right vertebral artery'
def farlat(t, want, azs, els, frac=None, extra=lambda e, d: 0):
    def c_(e, d):
        m, f = cond_mm(e, t)
        if clearance(e, t, ['Right sigmoid sinus', 'Right transverse sinus']) < 3: return None
        v = 3 * max(0, want[0] - m) + 3 * max(0, m - want[1]) + cross(e, t, CBLM) + 9 * cross(e, t, STEM) + .1 * np.linalg.norm(e - t)
        if frac: v += 60 * max(0, f - frac)
        return v + extra(e, d)
    return scan(t, azs, els, c_, 6)
def flchecks(e, t):
    c = []; m, f = cond_mm(e, t); check(c, 'Clear of the sigmoid sinus (mm)', gapto(e, t, SIGR), 3, 40); check(c, 'Brainstem or cord crossed (mm)', cross(e, t, STEM), 0, 0); check(c, 'Cerebellum on the straight line (mm)', cross(e, t, CBLM), 0, 12); return c, m, f
FLS = ['opisthion', 'asterionR', 'condyleR']
fl = np.array([8.2, -27.2, -66.]); lmk('antlatFM', 'Front and side of the foramen magnum', fl, 'CSF beside the medulla, at the vertebral artery')
e, az, el = farlat(fl, (0, 0), R(130, 172), R(-40, 0)); c, m, f = flchecks(e, fl); check(c, 'Condyle removed (mm; the basic approach stops at its back edge)', m, 0, 1); check(c, 'Target to the vertebral artery (mm)', tr(VAR).query(fl)[0], 0, 5); check(c, 'Target above the foramen magnum rim, front (mm)', fl[2] - bz, -8, 6)
finish('farlateral', e, fl, c, FLS + ['antlatFM'], "Bone is removed low on the side of the occiput and at least half of the back arch of C1 is taken, up to but not into the condyle. The line passes just behind the condyle and beside the cord to the front and side of the foramen magnum, where the vertebral artery enters. That artery is found first, on top of the C1 arch.")
tc2 = np.array([1.2, -22.5, -61.]); lmk('premed', 'Front of the medulla', tc2, 'CSF between the two vertebral arteries, behind the lower clivus')
e, az, el = farlat(tc2, (2, 8), R(112, 150), R(-40, 0), .36); c, m, f = flchecks(e, tc2); check(c, 'Condyle drilled on the line (mm)', m, 1, 10); check(c, 'Drilling reaches this far forward in the condyle (%; the back third is safe)', 100 * f, 0, 36); check(c, 'Below the hypoglossal canal where it crosses the condyle (mm clear)', tr('Right hypoglossal nerve').query(sample(e, tc2)[4][sample(e, tc2)[0] < np.linalg.norm(e - tc2) - 14])[0].min(), 1.5, 25); check(c, 'Target in front of the medulla (mm)', voxels([NAME2V['medulla oblongata']])[np.abs(voxels([NAME2V['medulla oblongata']])[:, 2] - tc2[2]) < 1.5][:, 1].max() - tc2[1], -8, 0)
finish('transcondylar', e, tc2, c, FLS + ['hypocanR', 'premed'], "The far-lateral opening with the back third of the occipital condyle drilled away, below the hypoglossal canal. This flattens the angle, so the line passes in front of the medulla to the lower clivus without pulling on the brainstem.")
jt = np.array([13.2, -22.8, -55.5]); lmk('jugtubR', 'Right jugular tubercle', jt, 'read on the T1, above the hypoglossal canal')
e, az, el = farlat(jt, (0, 0), R(118, 165), R(-35, 5), None, lambda e, d: 6 * max(0, 2 - gapto(e, jt, 'Right hypoglossal nerve', 0, 6))); c, m, f = flchecks(e, jt); check(c, 'Condyle on the line (mm; the line passes above it)', m, 0, 1); check(c, 'Target above the hypoglossal canal (mm)', jt[2] + 61.4, 2, 9); check(c, 'Target to CN IX–XI, which cross the tubercle (mm)', tr(('Right glossopharyngeal nerve', 'Right vagus nerve', 'Right accessory nerve')).query(jt)[0], 1, 12)
finish('supracondylar', e, jt, c, FLS + ['hypocanR', 'jugtubR'], "The far-lateral opening directed above the condyle. The bone over the hypoglossal canal and the jugular tubercle is drilled from outside the dura. This clears the view of the front of the medulla, the vertebral artery and a PICA that starts near the midline.")
pj = np.array([23.8, -30.2, -58.5]); lmk('jfpostR', 'Back of the right jugular foramen', pj, 'behind the jugular bulb on the T1')
e, az, el = farlat(pj, (0, 0), R(125, 172), R(-40, 0), None, lambda e, d: cross(e, pj, CBLM) * 2) if False else scan(pj, R(115, 172), R(-35, 5), lambda e, d: None if gapto(e, pj, SIGR, 0, 8) < 3 or behind_sinus(e, pj, SIGR, 8) < 0 else 3 * cond_mm(e, pj)[0] + 3 * cross(e, pj, CBLM) + .1 * np.linalg.norm(e - pj), 5); c = []; m, f = cond_mm(e, pj)
check(c, 'Condyle on the line (mm; the line passes to its outer side)', m, 0, 1); check(c, 'Clear of the sigmoid sinus until the last 8 mm (mm)', gapto(e, pj, SIGR, 0, 8), 3, 40); check(c, 'Lateral to the middle of the condyle (mm)', pj[0] - CND[0], 3, 14); check(c, 'Cerebellum crossed (mm; the route stays outside the dura)', cross(e, pj, CBLM), 0, 3); check(c, 'Target to the jugular bulb (mm)', np.linalg.norm(pj - jb), 2, 9)
finish('paracondylar', e, pj, c, FLS + ['jugbulbR', 'jfpostR'], "The far-lateral opening directed to the outer side of the condyle. The jugular process of the occipital bone is drilled to reach the back of the jugular foramen and the bulb, without touching the condyle. The rectus capitis lateralis muscle marks the bone to remove.")
