"""Re-trace the subthalamic and red nuclei on this subject's T2 (both are dark from iron).
The labels that come with the atlas sit up to 4-5 mm away from the nuclei visible on its own MRI.
Edits data/labels_c.npy and dist/data/lab.png in place; running it twice gives the same result.
Run: python3 -I tools/retrace_nuclei.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import *
from pngbytes import png_bytes as write_png
from scipy import ndimage as ndi
T2 = ndi.gaussian_filter(vol('t2.png').astype(float), .6)
kk, jj, ii = np.indices(LAB.shape); X, Y, Z = ii + O[0], jj + O[1], kk + O[2]
L = LAB.copy(); N = NAME2V
STN = {s: N[f'{s} subthalamic nucleus'] for s in ('left', 'right')}; RN = {s: N[f'{s} red nucleus'] for s in ('left', 'right')}; SN = {s: N[f'{s} substantia nigra'] for s in ('left', 'right')}
old = np.isin(L, list(STN.values()) + list(RN.values()))
i = ndi.distance_transform_edt(old | (L == 0), return_distances=False, return_indices=True); L[old] = L[tuple(i)][old]     # give the old voxels back to their surroundings
biggest = lambda m: (lambda l, n: m if n < 2 else l == 1 + np.argmax(ndi.sum(m, l, range(1, n + 1))))(*ndi.label(m))
for s, sg, cx in (('left', -1, -4.3), ('right', 1, 4.7)):
    x = X * sg; ell = ((X - cx) / 3.9) ** 2 + ((Y + 21.4) / 4.8) ** 2 + ((Z + 8.3) / 4.6) ** 2 < 1
    rn = biggest(ndi.binary_opening(ell & (T2 < 66))); rn = ndi.binary_fill_holes(ndi.binary_closing(rn) & ell)
    # a lens lateral and in front of the red nucleus, sloping up, out and back; the nigra begins below it
    ax = 8.6 + .33 * (-13.5 - Y) + .55 * (Z + 6); thick = np.abs(x - ax)
    stn = (thick < 1.75) & (Y < -9.6) & (Y > -19.4) & (Z > -7.9 - .25 * (x - 8.6)) & (Z < -3.4) & (T2 < 70) & ~rn & (L != 4) & (L != 43) & (L != 24)
    stn = biggest(ndi.binary_closing(stn)) & ~rn
    L[rn] = RN[s]; L[stn] = STN[s]
    c = lambda m: np.array([X[m].mean(), Y[m].mean(), Z[m].mean()]).round(1).tolist()
    print(f'{s}: STN {stn.sum()} mm3 centre {c(stn)}; red nucleus {rn.sum()} mm3 centre {c(rn)}; T2 in STN {T2[stn].mean():.0f}, just outside {T2[ndi.binary_dilation(stn, iterations=3) & ~ndi.binary_dilation(stn) & ~rn].mean():.0f}')
np.save(P('data/labels_c.npy'), L)
v2id = np.zeros(int(L.max()) + 1, np.uint16)
for l in atlas['labels']: v2id[l['v']] = l['id']
write_png(P('dist/data/lab.png'), np.ascontiguousarray((v2id[L] | (HEAD.astype(np.uint16) << 15)).astype('<u2')))
