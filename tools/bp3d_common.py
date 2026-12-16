import json, os, re
import numpy as np
ROOT = os.path.join(os.path.dirname(__file__), '..')
D = os.path.join(ROOT, 'data/bp3d/isa_BP3D_4.0_obj_99')
IDX = json.load(open(os.path.join(ROOT, 'data/bp3d_index.json')))

def load_obj(fname):
    V, F = [], []
    for line in open(os.path.join(D, fname), encoding='latin1'):
        if line.startswith('v '):
            V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('f '):
            F.append([int(p.split('/')[0]) - 1 for p in line.split()[1:4]])
    return np.array(V, np.float64), np.array(F, np.int64)

def by_name(name):
    return [x for x in IDX if x['name'].lower() == name.lower()]

def load_named(name):
    Vs, Fs, off = [], [], 0
    for x in by_name(name):
        V, F = load_obj(x['f']); Vs.append(V); Fs.append(F + off); off += len(V)
    if not Vs: return None, None
    return np.vstack(Vs), np.vstack(Fs)
