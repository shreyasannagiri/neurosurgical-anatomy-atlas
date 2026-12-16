"""Minimal NRRD reader (gzip/raw, 3D) returning data in RAS orientation.

Output array has shape (nz, ny, nx), index x increasing toward patient Right? No:
we use RAS world coords, and the array is laid out so that
world = origin + (ix, iy, iz) * spacing with +x = Right, +y = Anterior, +z = Superior.
"""
import gzip
import numpy as np

DT = {'short': '<i2', 'int16': '<i2', 'ushort': '<u2', 'unsigned short': '<u2', 'float': '<f4',
      'uchar': 'u1', 'unsigned char': 'u1', 'int': '<i4', 'double': '<f8'}


def read(path):
    raw = open(path, 'rb').read()
    end = raw.index(b'\n\n')
    hdr = {}
    for line in raw[:end].decode('latin1').split('\n')[1:]:
        if line.startswith('#') or ':' not in line:
            continue
        k, v = line.split(':', 1)
        hdr[k.strip()] = v.strip()
    body = raw[end + 2:]
    if hdr.get('encoding') == 'gzip':
        body = gzip.decompress(body)
    sizes = [int(s) for s in hdr['sizes'].split()]
    a = np.frombuffer(body, dtype=DT[hdr['type']]).reshape(sizes[::-1])  # (k, j, i)
    dirs = [np.array([float(x) for x in d.strip('()').split(',')]) for d in hdr['space directions'].replace(') (', ')|(').split('|')]
    org = np.array([float(x) for x in hdr['space origin'].strip('()').split(',')])
    assert hdr['space'] == 'left-posterior-superior'
    # LPS -> RAS
    flip = np.array([-1, -1, 1.0])
    dirs = [d * flip for d in dirs]
    org = org * flip
    # find which file axis maps to each RAS axis
    out_axes = []  # for RAS axis r, (file axis, sign, step)
    for r in range(3):
        for fa, d in enumerate(dirs):
            if abs(d[r]) > 1e-6:
                out_axes.append((fa, np.sign(d[r]), abs(d[r])))
    # numpy array axes are (k, j, i) => file axis fa is numpy axis 2-fa
    perm = [2 - out_axes[r][0] for r in (2, 1, 0)]  # numpy (z, y, x)
    a = np.transpose(a, perm)
    origin = org.copy()
    for r in range(3):
        fa, sgn, step = out_axes[r]
        n = sizes[fa]
        if sgn < 0:
            npax = 2 - r  # numpy axis for RAS axis r
            a = np.flip(a, axis=npax)
            origin[r] = org[r] - (n - 1) * step
    spacing = np.array([out_axes[r][2] for r in range(3)])
    return np.ascontiguousarray(a), origin, spacing
