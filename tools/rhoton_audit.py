"""Measure the atlas and the fitted BodyParts3D models against relationships described in
Rhoton's Cranial Anatomy and Surgical Approaches. Run: python3 -I tools/rhoton_audit.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import *
from scipy.spatial import cKDTree
from scipy import ndimage as ndi
B = bp3d(); V = lambda n: B[n][0]
ids = lambda *s: [v for n, v in NAME2V.items() if any(x == n for x in s)]
def lab(*s):
    r = ids(*s); assert r, s; return voxels(r)
def line(k, v, e): print(f'{k:74s} {v:>22s}   Rhoton: {e}')
mn = lambda a, b: cKDTree(a).query(b)[0].min()
# --- brain relationships
ac = lab('anterior commissure'); ch = lab('optic chiasm'); mb = np.vstack([lab('left mammillary body'), lab('right mammillary body')])
line('AC posterior edge y / anterior edge y', f'{ac[:,1].min():.0f} / {ac[:,1].max():.0f}', 'foramen of Monro 1.0-3.5 mm behind the posterior edge')
line('Top of chiasm to anterior edge of AC (mm)', f'{mn(ch, ac):.1f}', '8-12')
for s in ('left', 'right'):
    tp = lab(f'{s} temporal pole', f'{s} superior temporal gyrus', f'{s} middle temporal gyrus', f'{s} inferior temporal gyrus'); th = lab(f'temporal horn of {s} lateral ventricle')
    line(f'{s} temporal pole to tip of temporal horn (mm)', f'{tp[:,1].max()-th[:,1].max():.0f}', '25-30')
    h = lab(f'{s} hippocampus'); line(f'{s} hippocampus length along y (mm)', f'{np.ptp(h[:,1]):.0f}', 'about 50 along its curve')
# --- arteries inside the brain
par = np.isin(LAB, [v for v in np.unique(LAB) if 0 < v < 4000 and v not in (4, 43, 5, 44, 24, 15, 19)])
sd = ndi.distance_transform_edt(par)
def depth(P):
    i = np.clip(np.round(P - O).astype(int), 0, [NX-1, NY-1, NZ-1]); return sd[i[:, 2], i[:, 1], i[:, 0]]
out_ = ndi.distance_transform_edt(~(par))
def ndi_out(P): i = np.clip(np.round(P - O).astype(int), 0, [NX-1, NY-1, NZ-1]); return out_[i[:, 2], i[:, 1], i[:, 0]]
print('\nVessels and nerves: % of surface >2 mm inside brain tissue (surface vessels should be ~0)')
for g in ('artery', 'nerve'):
    for n, (v, k) in B.items():
        if k == g:
            d = depth(v); 
            if (d > 2).mean() > .12: print(f'   {n:75s} {100*(d>2).mean():4.0f}%  max {d.max():.0f} mm')
far = [(n, (ndi_out(v) > 5).mean()) for n, (v, k) in B.items() if k == 'artery' and not any(x in n for x in ('carotid', 'phthalmic', 'ertebral'))]
print('Surface arteries with >15% of their course >5 mm away from the brain:', [(n, round(100*f)) for n, f in far if f > .15])
bas = V('Basilar artery'); top = bas[bas[:, 2] > bas[:, 2].max()-2].mean(0); bot = bas[bas[:, 2] < bas[:, 2].min()+2].mean(0)
pons = lab('unsegmented region of pons'); mid = lab('unsegmented region of midbrain'); med = lab('medulla oblongata')
print()
line('Basilar bifurcation position', str(top.round(0)), 'interpeduncular cistern')
line('Basilar bifurcation to mamillary bodies (mm)', f'{mn(mb, top[None]):.1f}', '0-14, average 8.1')
line('Pons z range; vertebrobasilar junction z', f'{pons[:,2].min():.0f}..{pons[:,2].max():.0f}; {bot[2]:.0f}', 'junction at pontomedullary level')
line('Basilar to ventral pons, median gap (mm)', f'{np.median(cKDTree(pons).query(bas)[0]):.1f}', 'runs on the ventral pons')
for s in ('left', 'right'):
    P1 = V(f'Precommunicating part of {s} posterior cerebral artery'); S = V(f'{s.title()} superior cerebellar artery')
    line(f'{s} P1 span; SCA origin below P1 origin (mm)', f'{np.ptp(P1[:,0]):.0f}; {P1[np.abs(P1[:,0])<2][:,2].mean()-S[np.abs(S[:,0])<2][:,2].mean():.1f}', 'P1 3-14; SCA 0-7')
    A1 = V(f'{s.title()} anterior cerebral artery'); I = V(f'{s.title()} internal carotid artery'); it = I[I[:,2] > I[:,2].max()-2].mean(0)
    line(f'{s} ICA bifurcation', str(it.round(0)), 'lateral to the chiasm, below the ant. perforated substance')
    line(f'  {s} ICA bifurcation to chiasm / A1 span (mm)', f'{mn(ch, it[None]):.1f} / {np.ptp(A1[:,0]):.0f}', 'A1 7.2-18')
    M1 = V(f'Sphenoid part of {s} middle cerebral artery'); lim = lab(f'limen of {s} insula'); line(f'  {s} M1 to limen insulae (mm)', f'{mn(lim, M1):.1f}', 'M1 ends at/near the limen')
    P2 = V(f'Postcommunicating part of {s} posterior cerebral artery'); line(f'  {s} P2 to midbrain median (mm)', f'{np.median(cKDTree(mid).query(P2)[0]):.1f}', 'wraps the midbrain in the crural/ambient cisterns')
pc = V('Left pericallosal artery'); cc = lab('corpus callosum'); line('Pericallosal to corpus callosum median (mm)', f'{np.median(cKDTree(cc).query(pc)[0]):.1f}', 'on the callosum')
print('optic chiasm', ch.mean(0).round(1), 'pituitary', lab('adenohypophysis').mean(0).round(1), 'mamillary', mb.mean(0).round(1))
# --- skull keypoints
FZ = {}
for s, sg in (('Left', -1), ('Right', 1)):
    F, Z = V('Frontal bone'), V(f'{s} zygomatic bone'); d, i = cKDTree(Z).query(F); m = (d < 3) & (F[:, 0]*sg > 0); c = F[m]; FZ[s] = c.mean(0) if len(c) else None
    print(s, 'frontozygomatic suture', None if FZ[s] is None else FZ[s].round(1), len(c))
oc = np.vstack([lab(f'{s} {n}') for s in ('left', 'right') for n in ('lateral occipital gyrus', 'lingual gyrus', 'cuneus', 'visual cortex')])
cb = voxels([v for v in np.unique(LAB) if 300 <= v < 378]); om = oc[np.abs(oc[:, 0]) < 14]; cm = cb[np.abs(cb[:, 0]) < 14]
back = om[om[:, 1] < om[:, 1].min()+12]; print('occipital pole near midline lowest z', back[:, 2].min(), ' cerebellum posterior-superior z at y<-85:', cm[cm[:, 1] < -85][:, 2].max() if (cm[:, 1] < -85).any() else None, 'cb y min', cm[:,1].min())
