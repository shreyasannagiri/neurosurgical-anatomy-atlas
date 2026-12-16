// Worker: PNG byte-stream decoding and mesh building. Mesher is concatenated before this file.
async function decodePNG(buf) {
  var d = new DataView(buf), p = 8, W = 0, H = 0, bd = 0, ct = 0, parts = [];
  while (p < buf.byteLength) {
    var len = d.getUint32(p), t = String.fromCharCode(d.getUint8(p + 4), d.getUint8(p + 5), d.getUint8(p + 6), d.getUint8(p + 7));
    if (t === 'IHDR') { W = d.getUint32(p + 8); H = d.getUint32(p + 12); bd = d.getUint8(p + 16); ct = d.getUint8(p + 17); }
    else if (t === 'IDAT') parts.push(new Uint8Array(buf, p + 8, len));
    else if (t === 'IEND') break;
    p += 12 + len;
  }
  if (bd !== 8 || ct !== 0) throw new Error('Unexpected PNG format');
  var stream = new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'));
  var raw = new Uint8Array(await new Response(stream).arrayBuffer());
  var out = new Uint8Array(W * H), S = W + 1;
  for (var y = 0; y < H; y++) {
    var f = raw[y * S], r = y * S + 1, o = y * W, up = o - W, x;
    if (f === 0) for (x = 0; x < W; x++) out[o + x] = raw[r + x];
    else if (f === 1) for (x = 0; x < W; x++) out[o + x] = raw[r + x] + (x ? out[o + x - 1] : 0);
    else if (f === 2) for (x = 0; x < W; x++) out[o + x] = raw[r + x] + (y ? out[up + x] : 0);
    else if (f === 3) for (x = 0; x < W; x++) out[o + x] = raw[r + x] + (((x ? out[o + x - 1] : 0) + (y ? out[up + x] : 0)) >> 1);
    else for (x = 0; x < W; x++) {
      var a = x ? out[o + x - 1] : 0, b = y ? out[up + x] : 0, c = x && y ? out[up + x - 1] : 0;
      var pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
      out[o + x] = raw[r + x] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
    }
  }
  return out;
}

function occupancy(lab, NX, NY, NZ) {
  var n = NX * NY * NZ, f = new Float32Array(n), t = new Float32Array(n), R = 3, w = 1 / (2 * R + 1), x, y, z;
  for (var i = 0; i < n; i++) f[i] = (lab[i] & 0x7fff) ? 1 : 0;
  function line(src, dst, base, stride, len) {
    var s = 0, k;
    for (k = -R; k <= R; k++) s += src[base + Math.min(Math.max(k, 0), len - 1) * stride];
    for (k = 0; k < len; k++) {
      dst[base + k * stride] = s * w;
      s += src[base + Math.min(k + R + 1, len - 1) * stride] - src[base + Math.max(k - R, 0) * stride];
    }
  }
  for (var pass = 0; pass < 2; pass++) {
    for (z = 0; z < NZ; z++) for (y = 0; y < NY; y++) line(f, t, NX * (y + NY * z), 1, NX);
    for (z = 0; z < NZ; z++) for (x = 0; x < NX; x++) line(t, f, x + NX * NY * z, NX, NY);
    for (y = 0; y < NY; y++) for (x = 0; x < NX; x++) line(f, t, x + NX * y, NX * NY, NZ);
    f.set(t);
  }
  return f;
}

function sampleOcc(occ, NX, NY, NZ, x, y, z) {
  if (x < 0) x = 0; if (y < 0) y = 0; if (z < 0) z = 0;
  if (x > NX - 1.001) x = NX - 1.001; if (y > NY - 1.001) y = NY - 1.001; if (z > NZ - 1.001) z = NZ - 1.001;
  var i = x | 0, j = y | 0, k = z | 0, fx = x - i, fy = y - j, fz = z - k, o = i + NX * (j + NY * k), sx = 1, sy = NX, sz = NX * NY;
  var c00 = occ[o] * (1 - fx) + occ[o + sx] * fx, c10 = occ[o + sy] * (1 - fx) + occ[o + sy + sx] * fx;
  var c01 = occ[o + sz] * (1 - fx) + occ[o + sz + sx] * fx, c11 = occ[o + sz + sy] * (1 - fx) + occ[o + sz + sy + sx] * fx;
  return (c00 * (1 - fy) + c10 * fy) * (1 - fz) + (c01 * (1 - fy) + c11 * fy) * fz;
}

self.onmessage = async function (e) {
  var m = e.data;
  try {
    if (m.cmd === 'decode') {
      var bytes = await decodePNG(m.buf);
      self.postMessage({ cmd: 'decoded', key: m.key, bytes: bytes.buffer }, [bytes.buffer]);
      return;
    }
    if (m.cmd === 'mesh') {
      var raw = await decodePNG(m.buf), NX = m.dims[0], NY = m.dims[1], NZ = m.dims[2];
      var lab = new Uint16Array(raw.buffer, 0, NX * NY * NZ);
      var copy = new Uint16Array(lab);
      self.postMessage({ cmd: 'lab', lab: copy.buffer }, [copy.buffer]);
      var B = Mesher.bboxes(lab, NX, NY, NZ, m.nIds);
      self.postMessage({ cmd: 'stats', bb: B.bb.buffer.slice(0), cnt: B.cnt.buffer.slice(0), HEAD: B.HEAD });
      var occ = occupancy(lab, NX, NY, NZ), O = m.origin;
      for (var q = 0; q < m.plan.length; q++) {
        var P = m.plan[q], id = P.head ? B.HEAD : P.ids[0];
        var box = Array.prototype.slice.call(B.bb, id * 6, id * 6 + 6);
        if (box[1] < 0) continue;
        var mesh = Mesher.build(lab, NX, NY, NZ, P.ids || [], box, { origin: O, head: P.head, step: P.step || 1 });
        if (!mesh) continue;
        var nv = mesh.pos.length / 3, ao = new Uint8Array(nv);
        for (var v = 0; v < nv; v++) {
          if (P.head) { ao[v] = 0; continue; }
          var x = mesh.pos[v * 3] - O[0] + mesh.nrm[v * 3] * 1.6, y = mesh.pos[v * 3 + 1] - O[1] + mesh.nrm[v * 3 + 1] * 1.6, z = mesh.pos[v * 3 + 2] - O[2] + mesh.nrm[v * 3 + 2] * 1.6;
          ao[v] = Math.round(Math.max(0, Math.min(1, sampleOcc(occ, NX, NY, NZ, x, y, z))) * 255);
        }
        self.postMessage({ cmd: 'mesh', key: P.key, pos: mesh.pos.buffer, nrm: mesh.nrm.buffer, ao: ao.buffer, idx: mesh.idx.buffer, done: q + 1, total: m.plan.length },
          [mesh.pos.buffer, mesh.nrm.buffer, ao.buffer, mesh.idx.buffer]);
      }
      self.postMessage({ cmd: 'done' });
    }
  } catch (err) { self.postMessage({ cmd: 'error', msg: String(err && err.message || err) }); }
};
