// Surface-nets mesher: turns one labelled structure of the atlas into a smooth mesh.
// Works in a Web Worker or in Node. No dependencies.
var Mesher = (function () {
  // lab: Uint16Array (id | headBit<<15), dims [NX,NY,NZ]
  function bboxes(lab, NX, NY, NZ, nIds) {
    var bb = new Int32Array((nIds + 2) * 6), cnt = new Int32Array(nIds + 2);
    for (var i = 0; i < bb.length; i += 6) { bb[i] = bb[i + 2] = bb[i + 4] = 1e9; bb[i + 1] = bb[i + 3] = bb[i + 5] = -1; }
    var HEAD = nIds + 1, o = 0;
    for (var z = 0; z < NZ; z++) for (var y = 0; y < NY; y++) for (var x = 0; x < NX; x++, o++) {
      var v = lab[o], id = v & 0x7fff;
      if (id) upd(id, x, y, z);
      if (v & 0x8000) upd(HEAD, x, y, z);
    }
    function upd(id, x, y, z) {
      var b = id * 6; cnt[id]++;
      if (x < bb[b]) bb[b] = x; if (x > bb[b + 1]) bb[b + 1] = x;
      if (y < bb[b + 2]) bb[b + 2] = y; if (y > bb[b + 3]) bb[b + 3] = y;
      if (z < bb[b + 4]) bb[b + 4] = z; if (z > bb[b + 5]) bb[b + 5] = z;
    }
    return { bb: bb, cnt: cnt, HEAD: HEAD };
  }

  // ids: array of ids to union (or HEAD for the head mask). step: 1 or 2 (downsample for big shells)
  function build(lab, NX, NY, NZ, ids, box, opt) {
    opt = opt || {};
    var head = !!opt.head, step = opt.step || 1;
    var pad = 3 * step;
    var x0 = Math.max(box[0] - pad, 0), x1 = Math.min(box[1] + pad, NX - 1);
    var y0 = Math.max(box[2] - pad, 0), y1 = Math.min(box[3] + pad, NY - 1);
    var z0 = Math.max(box[4] - pad, 0), z1 = Math.min(box[5] + pad, NZ - 1);
    var sx = Math.floor((x1 - x0) / step) + 1, sy = Math.floor((y1 - y0) / step) + 1, sz = Math.floor((z1 - z0) / step) + 1;
    var n = sx * sy * sz, f = new Float32Array(n), t = new Float32Array(n);
    var want = new Uint8Array(32768);
    if (!head) for (var q = 0; q < ids.length; q++) want[ids[q]] = 1;
    var count = 0;
    for (var k = 0; k < sz; k++) for (var j = 0; j < sy; j++) for (var i = 0; i < sx; i++) {
      var X = x0 + i * step, Y = y0 + j * step, Z = z0 + k * step;
      var hit = 0;
      if (step === 1) {
        var v = lab[X + NX * (Y + NY * Z)];
        hit = head ? (v >> 15) : want[v & 0x7fff];
      } else { // fraction of the step^3 block inside
        var s = 0, c = 0;
        for (var dz = 0; dz < step; dz++) for (var dy = 0; dy < step; dy++) for (var dx = 0; dx < step; dx++) {
          var XX = X + dx, YY = Y + dy, ZZ = Z + dz; if (XX >= NX || YY >= NY || ZZ >= NZ) continue;
          var w = lab[XX + NX * (YY + NY * ZZ)]; s += head ? (w >> 15) : want[w & 0x7fff]; c++;
        }
        hit = c ? s / c : 0;
      }
      f[i + sx * (j + sy * k)] = hit; count += hit > 0 ? 1 : 0;
    }
    if (!count) return null;
    // blur
    var K = count < 400 ? [0.25, 0.5, 0.25] : [0.0625, 0.25, 0.375, 0.25, 0.0625];
    if (opt.sharp) K = [0.25, 0.5, 0.25];
    blur(f, t, sx, sy, sz, K);
    var mx = 0; for (var a = 0; a < n; a++) if (f[a] > mx) mx = f[a];
    var iso = Math.min(opt.iso || 0.5, mx * 0.55);
    // surface nets
    var vidx = new Int32Array(n).fill(-1);
    var P = [], N = [], I = [];
    var cx = [0, 1, 0, 1, 0, 1, 0, 1], cy = [0, 0, 1, 1, 0, 0, 1, 1], cz = [0, 0, 0, 0, 1, 1, 1, 1];
    var E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    var val = new Float32Array(8);
    var ox = opt.origin[0], oy = opt.origin[1], oz = opt.origin[2];
    for (k = 0; k < sz - 1; k++) for (j = 0; j < sy - 1; j++) for (i = 0; i < sx - 1; i++) {
      var mask = 0;
      for (var c8 = 0; c8 < 8; c8++) { var vv = f[(i + cx[c8]) + sx * ((j + cy[c8]) + sy * (k + cz[c8]))]; val[c8] = vv; if (vv > iso) mask |= 1 << c8; }
      if (mask === 0 || mask === 255) continue;
      var px = 0, py = 0, pz = 0, ne = 0;
      for (var e = 0; e < 12; e++) {
        var A = E[e][0], B = E[e][1];
        if (((mask >> A) & 1) === ((mask >> B) & 1)) continue;
        var tt = (iso - val[A]) / (val[B] - val[A]);
        px += cx[A] + (cx[B] - cx[A]) * tt; py += cy[A] + (cy[B] - cy[A]) * tt; pz += cz[A] + (cz[B] - cz[A]) * tt; ne++;
      }
      px /= ne; py /= ne; pz /= ne;
      var gi = i + sx * (j + sy * k);
      vidx[gi] = P.length / 3;
      var wx = (x0 + (i + px) * step), wy = (y0 + (j + py) * step), wz = (z0 + (k + pz) * step);
      P.push(ox + wx, oy + wy, oz + wz);
      // gradient normal (trilinear derivative of the cell)
      var gx = (val[1] - val[0]) * (1 - py) * (1 - pz) + (val[3] - val[2]) * py * (1 - pz) + (val[5] - val[4]) * (1 - py) * pz + (val[7] - val[6]) * py * pz;
      var gy = (val[2] - val[0]) * (1 - px) * (1 - pz) + (val[3] - val[1]) * px * (1 - pz) + (val[6] - val[4]) * (1 - px) * pz + (val[7] - val[5]) * px * pz;
      var gz = (val[4] - val[0]) * (1 - px) * (1 - py) + (val[5] - val[1]) * px * (1 - py) + (val[6] - val[2]) * (1 - px) * py + (val[7] - val[3]) * px * py;
      var gl = Math.hypot(gx, gy, gz) || 1;
      N.push(-gx / gl, -gy / gl, -gz / gl);
    }
    // faces: for each grid edge with a sign change, connect the 4 cells around it
    for (k = 1; k < sz - 1; k++) for (j = 1; j < sy - 1; j++) for (i = 1; i < sx - 1; i++) {
      var g = i + sx * (j + sy * k), inside = f[g] > iso;
      // +x edge
      if (i < sx - 1 && (f[g + 1] > iso) !== inside) quad(g, g - sx, g - sx - sx * sy, g - sx * sy, inside);
      if (j < sy - 1 && (f[g + sx] > iso) !== inside) quad(g, g - sx * sy, g - 1 - sx * sy, g - 1, inside);
      if (k < sz - 1 && (f[g + sx * sy] > iso) !== inside) quad(g, g - 1, g - 1 - sx, g - sx, inside);
    }
    function quad(a, b, c, d, flip) {
      a = vidx[a]; b = vidx[b]; c = vidx[c]; d = vidx[d];
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      if (flip) I.push(a, b, c, a, c, d); else I.push(a, d, c, a, c, b);
    }
    // light Taubin smoothing on the mesh (keeps volume)
    var pos = new Float32Array(P), nrm = new Float32Array(N), idx = new Uint32Array(I);
    if (opt.smooth !== 0) taubin(pos, idx, opt.smooth || 2);
    return { pos: pos, nrm: nrm, idx: idx, count: count };
  }

  function blur(f, t, sx, sy, sz, K) {
    var r = (K.length - 1) / 2, i, j, k, q, s, ii;
    for (k = 0; k < sz; k++) for (j = 0; j < sy; j++) { var b = sx * (j + sy * k); for (i = 0; i < sx; i++) { s = 0; for (q = -r; q <= r; q++) { ii = i + q; if (ii < 0) ii = 0; else if (ii >= sx) ii = sx - 1; s += f[b + ii] * K[q + r]; } t[b + i] = s; } }
    for (k = 0; k < sz; k++) for (i = 0; i < sx; i++) for (j = 0; j < sy; j++) { s = 0; for (q = -r; q <= r; q++) { ii = j + q; if (ii < 0) ii = 0; else if (ii >= sy) ii = sy - 1; s += t[i + sx * (ii + sy * k)] * K[q + r]; } f[i + sx * (j + sy * k)] = s; }
    for (j = 0; j < sy; j++) for (i = 0; i < sx; i++) for (k = 0; k < sz; k++) { s = 0; for (q = -r; q <= r; q++) { ii = k + q; if (ii < 0) ii = 0; else if (ii >= sz) ii = sz - 1; s += f[i + sx * (j + sy * ii)] * K[q + r]; } t[i + sx * (j + sy * k)] = s; }
    f.set(t);
  }

  function taubin(pos, idx, iters) {
    var nv = pos.length / 3, sum = new Float32Array(pos.length), deg = new Uint16Array(nv);
    // edge list from triangles
    for (var it = 0; it < iters * 2; it++) {
      var lam = it % 2 ? -0.53 : 0.5;
      sum.fill(0); deg.fill(0);
      for (var t = 0; t < idx.length; t += 3) {
        for (var e = 0; e < 3; e++) {
          var a = idx[t + e], b = idx[t + (e + 1) % 3];
          sum[a * 3] += pos[b * 3]; sum[a * 3 + 1] += pos[b * 3 + 1]; sum[a * 3 + 2] += pos[b * 3 + 2]; deg[a]++;
          sum[b * 3] += pos[a * 3]; sum[b * 3 + 1] += pos[a * 3 + 1]; sum[b * 3 + 2] += pos[a * 3 + 2]; deg[b]++;
        }
      }
      for (var v = 0; v < nv; v++) {
        var d = deg[v]; if (!d) continue;
        for (var c = 0; c < 3; c++) { var o = v * 3 + c; pos[o] += lam * (sum[o] / d - pos[o]); }
      }
    }
  }

  return { bboxes: bboxes, build: build };
})();
if (typeof module !== 'undefined') module.exports = Mesher;
