// Renders one picture per approach from the atlas's own 3D model (run inside the app's page; see tools/approach_pictures.py).
// Main view: into the opening, with brain cleared from the corridor and vessels, nerves and the target left in place,
// or a cut along the path where the corridor runs through the face, neck or a burr hole. Inset: where the opening sits on the head.
// Labels are read back from the rendered pixels, so a name always points at the structure it names.
window.AP = (() => {
  const { S, G, KB, gl, cv } = NA, W = 720, H = 480;
  const add = (a, b) => a.map((v, i) => v + b[i]), sub = (a, b) => a.map((v, i) => v - b[i]), mul = (a, k) => a.map(v => v * k), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(...a), norm = a => mul(a, 1 / (len(a) || 1)), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const CUT = new Set(['kocher', 'frazier', 'stn', 'gpi', 'vim', 'endonasal', 'sublabial', 'transseptal', 'transsphenclivus', 'transoral', 'transmaxclivus', 'transcervical', 'transbasal', 'extfrontal', 'antfrontal', 'transcallosal', 'postcallosal', 'transmaxorbit', 'medialorbit', 'sci', 'occtent']);
  // per-approach tweaks: tilt (degrees across and up from the working line), w = field width in mm, cut = force a cut or an open view
  const OPT = { retrosigmoid: { tilt: [13, 4] }, suprameatal: { tilt: [13, 4] }, transcondylar: { tilt: [7, -6] }, supracondylar: { tilt: [-8, -8] }, paracondylar: { tilt: [6, 6] }, transcervical: { cut: false }, transmaxorbit: { cut: false }, medialorbit: { cut: false } };
  const TARGET = KB.TARGET;
  const SHORT = [[/^postcommunicating.*posterior cerebral.*/i, 'P2'], [/^precommunicating.*posterior cerebral.*/i, 'P1'], [/^insular part.*/i, 'MCA (M2)'], [/^sphenoid part.*/i, 'MCA (M1)'], [/^posterior inferior cerebellar artery/i, 'PICA'], [/^anterior inferior cerebellar artery/i, 'AICA'], [/^superior cerebellar artery/i, 'SCA'], [/^anterior cerebral artery/i, 'ACA'], [/^posterior communicating artery/i, 'PCom'], [/^anterior communicating artery/i, 'ACom'], [/^internal carotid artery/i, 'Internal carotid'], [/^(inferior|superior) branch of oculomotor.*/i, 'Oculomotor nerve'], [/^vestibule and.*/i, 'Semicircular canals'], [/^great cerebral vein/i, 'Vein of Galen'], [/^adenohypophysis/i, 'Pituitary gland'], [/^pineal body/i, 'Pineal gland'], [/temporal horn/i, 'Temporal horn'], [/^lateral posterior thal.*/i, 'Lateral posterior nucleus']];
  const KEEP = new Set(['artery', 'vein', 'nerve', 'ear', 'eye']);
  const size = (w, h) => { cv.width = w; cv.height = h; G.W = w; G.H = h; };
  const aim = (d, t, width) => { G.cam.yaw = Math.atan2(d[0], d[1]); G.cam.pitch = Math.max(-1.5, Math.min(1.5, Math.asin(Math.max(-1, Math.min(1, d[2]))))); G.cam.t = t; G.cam.dist = width / 2 / (NA.tanFov() * (G.W / G.H)); };
  const proj = p => { const v = NA.camVecs(), d = sub(p, v.eye), z = dot(d, v.fwd), t = NA.tanFov(); return [W / 2 + dot(d, v.right) / z / t * H / 2, H / 2 - dot(d, v.up) / z / t * H / 2]; };
  function names(a, cut) {
    size(W, H); const any = NA.pickPass(), pw = G.pickW, ph = G.pickH, buf = new Uint8Array(pw * ph * 4);
    gl.readPixels(0, 0, pw, ph, gl.RGBA, gl.UNSIGNED_BYTE, buf); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null);
    const N = 6, gw = W / N, gh = H / N, grid = new Array(gw * gh).fill(null), v = NA.camVecs(), tn = NA.tanFov();
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const x = (i + 0.5) / gw, y = (j + 0.5) / gh, o = 4 * (Math.min(pw - 1, x * pw | 0) + pw * Math.min(ph - 1, (1 - y) * ph | 0)), id = buf[o] + (buf[o + 1] << 8), cap = buf[o + 2] >= 128; let s = id ? any[id - 1] : null;
      if (cut && !cap) { const ray = { o: v.eye, d: norm(add(v.fwd, add(mul(v.right, (2 * x - 1) * W / H * tn), mul(v.up, (1 - 2 * y) * tn)))) }, h = NA.capHit(ray); if (h && s !== h.s) { const q = s && NA.hitMesh(s, ray); if (!q || len(sub(q, ray.o)) > h.t - 0.3) s = h.s; } }
      grid[i + gw * j] = s;
    }
    // distance of each cell to the edge of its own structure
    const R = new Map();
    for (let j = 1; j < gh - 1; j++) for (let i = 1; i < gw - 1; i++) { const s = grid[i + gw * j]; if (!s) continue; let d = 1; for (; d < 9; d++) { let ok = true; for (const [p, q] of [[d, 0], [-d, 0], [0, d], [0, -d]]) { const I = i + p, J = j + q; if (I < 0 || J < 0 || I >= gw || J >= gh || grid[I + gw * J] !== s) { ok = false; break; } } if (!ok) break; }
      const c = Math.hypot((i + .5) * N - W / 2, ((j + .5) * N - H / 2) * 1.2), e = R.get(s) || { s, n: 0, best: -1e9 }; e.n++; const q = d * 3 - c / 22; if (q > e.best && (i + .5) * N > 215 && (i + .5) * N < W - 215 && !((i + .5) * N > W - 190 && (j + .5) * N > H - 170)) { e.best = q; e.x = (i + .5) * N; e.y = (j + .5) * N; e.c = c; } R.set(s, e); }
    const tgt = a.pic, risk = KB.APPROACHES.find(x => x.id === a.id).risk.map(r => r.toLowerCase()), base = { nerve: 34, artery: 30, vein: 26, ear: 34, eye: 20, brainstem: 26, vent: 24, basal: 20, thal: 24, limbic: 26, hypo: 26, tracts: 22, dura: 6, cereb: 12, bone: 9, cortex: 8, wm: 2, skin: -90, muscle: -20 };
    const L = [...R.values()].filter(e => e.x != null && e.n >= 5 && !NA.minor(e.s) && !/^optic radiation|unsegmented/i.test(e.s.name) && (/orbit/.test(a.id) || !/ciliary|lacrimal nerve|trochlear nerve$|supra-orbital|ethmoidal|frontal nerve/i.test(e.s.name) || e.s.name === 'Trochlear nerve')).map(e => ({ ...e, q: (base[e.s.sys] ?? 10) + (e.s === tgt ? 100 : 0) + (risk.some(r => e.s.full.toLowerCase().includes(r)) ? 26 : 0) + Math.min(12, Math.sqrt(e.n)) - e.c / 16 })).sort((x, y) => y.q - x.q);
    const q = proj(a.target), out = [{ n: TARGET[a.id], x: q[0], y: q[1], tgt: true }], seen = new Set([TARGET[a.id]]); for (const e of L) { const n = short(e.s.name); if (seen.has(n) || out.some(o => Math.hypot(o.x - e.x, o.y - e.y) < 26)) continue; seen.add(n); out.push({ ...e, n }); if (out.length === 7) break; }
    return out;
  }
  const short = n => { for (const [r, t] of SHORT) if (r.test(n)) return t; n = n.replace(/\s*\(.*?\)/g, '').replace(/ —.*/, '').replace(/^(left|right) /i, ''); return n[0].toUpperCase() + n.slice(1); };
  function put(ctx, L) {
    ctx.font = '600 19px system-ui, sans-serif'; ctx.textBaseline = 'middle'; const pad = 12, rows = { l: [], r: [] };
    L.sort((a, b) => a.x - b.x); L.forEach((e, i) => rows[(i < L.length / 2) ? 'l' : 'r'].push(e));
    for (const k of ['l', 'r']) { const A = rows[k].sort((a, b) => a.y - b.y), lo = 24, hi = k === 'r' ? H - 196 : H - 24, gap = 34; let y = lo; A.forEach((e, i) => { e.ly = Math.max(y, Math.min(e.y, hi - (A.length - 1 - i) * gap)); y = e.ly + gap; });
      for (const e of A) { let t = e.n; while (ctx.measureText(t).width > 250) t = t.replace(/\s?\S+$/, '') + '…'; const w = ctx.measureText(t).width, x = k === 'l' ? pad : W - pad - w, ex = k === 'l' ? x + w + 6 : x - 6;
        ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(0,0,0,.6)'; const ln = () => { ctx.beginPath(); ctx.moveTo(ex, e.ly); ctx.lineTo(e.x, e.y); ctx.stroke(); }; ln(); ctx.lineWidth = 1.6; ctx.strokeStyle = '#fff'; ln();
        const col = e.tgt ? '#40ebc8' : '#fff'; if (e.tgt) { ctx.lineWidth = 2.5; ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(e.x, e.y, 9, 0, 7); ctx.stroke(); } ctx.fillStyle = col; ctx.beginPath(); ctx.arc(e.x, e.y, 3.4, 0, 7); ctx.fill();
        ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(8,10,14,.85)'; ctx.strokeText(t, x, e.ly); ctx.fillText(t, x, e.ly); } }
  }
  function render(id, o = {}) {
    o = { ...(OPT[id] || {}), ...o }; const cut = o.cut ?? CUT.has(id);
    S.keyhole = true; S.slice = 'off'; NA.openApproach(id); cancelAnimationFrame(0); const a = S.appr; S.sel = S.hover = null; S.showLm = false;
    const cross0 = S.cross; S.cross = [0, 0, 900]; // park the crosshair out of shot
    a.pic = NA.structAt(a.target); const side = norm(cross(a.d, [0, 0, 1])), up = norm(cross(side, a.d)), r = NA.openR(a);
    G.key = { p: a.entry, d: a.din, r, len: a.L + 3, kind: a.kind, olen: 90, rin: 0.01, keep: () => true };
    const out = document.createElement('canvas'); out.width = W; out.height = H; const ctx = out.getContext('2d');
    const bg = ctx.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, 460); bg.addColorStop(0, '#2b3340'); bg.addColorStop(1, '#0c0f14'); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    size(W * 2, H * 2);
    const [tx, ty] = o.tilt || (cut ? [0, 0] : [7, 7]), rad = Math.PI / 180;
    if (cut) { S.slice = 'path'; S.pathOff = 0; S.relief = o.relief ?? 6; let n = a.cutN; if (dot(n, a.entry) < 0) n = mul(n, -1); if (o.flip) n = mul(n, -1); const d = norm(add(n, add(mul(a.d, 0.22), [0, 0, 0.18]))); aim(d, o.at || add(mul(a.entry, 0.45), mul(a.target, 0.55)), o.w || Math.max(150, a.L * 1.9)); S.depth = 0; }
    else { const d = norm(add(a.d, add(mul(side, Math.tan(tx * rad) * (a.entry[0] < 0 ? -1 : 1)), mul(up, Math.tan(ty * rad))))); aim(d, add(mul(a.entry, 0.4), mul(a.target, 0.6)), o.w || Math.max(66, r * 2.7)); S.depth = 2; }
    if (!cut) NA.clearCorridor(a, r, o.stop); else { S.ov.clear(); for (const s of S.structs) if (s.sys === 'dura') S.ov.set(s.key, 0); }
    for (const n of o.hide || []) for (const s of S.structs) if (s.full.toLowerCase().includes(n)) S.ov.set(s.key, 0);
    const tube = G.tube; if (!cut && a.kind !== 'burr') G.tube = null;
    NA.draw(); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(cv, 0, 0, W, H);
    const th = document.createElement('canvas'); th.width = 480; th.height = 320; const tc = th.getContext('2d'); tc.imageSmoothingQuality = 'high'; tc.scale(480 / W, 480 / W); tc.drawImage(out, 0, 0);
    const L = names(a, cut), tg = L.find(e => e.tgt); tc.lineWidth = 5; tc.strokeStyle = 'rgba(0,0,0,.55)'; tc.beginPath(); tc.arc(tg.x, tg.y, 21, 0, 7); tc.stroke(); tc.lineWidth = 4.5; tc.strokeStyle = '#40ebc8'; tc.beginPath(); tc.arc(tg.x, tg.y, 17, 0, 7); tc.stroke();
    put(ctx, L); G.tube = tube;
    // inset: the opening on the whole head
    S.slice = 'off'; S.keyhole = false; G.tube = null; S.iso = new Set(['head']); const I = 320; size(I, I);
    const dn = norm(add(a.d, add(mul([0, 0, 1], 0.15), mul(side, 0.4 * (dot(side, [0, 1, 0]) < 0 ? -1 : 1))))); if (dn[2] < -0.4) dn[2] = -0.4; aim(norm(dn), [0, -10, -22], 290); NA.draw();
    const vv = NA.camVecs(), e = sub(a.entry, vv.eye), ez = dot(e, vv.fwd), et = NA.tanFov(), ip = [76 + dot(e, vv.right) / ez / et * 76, 76 - dot(e, vv.up) / ez / et * 76], ir = Math.max(6, r / ez / et * 76);
    const inset = (c, z) => { const hid = tg.x > W - z - 40 && tg.y > H - z - 40, x = hid && c === tc ? 10 : W - z - 10, y = H - z - 10, k = z / 152; c.save(); c.beginPath(); c.roundRect(x, y, z, z, 14); c.fillStyle = 'rgba(14,18,24,.92)'; c.fill(); c.clip(); c.drawImage(cv, x, y, z, z); c.beginPath(); c.arc(x + ip[0] * k, y + ip[1] * k, ir * k, 0, 7); c.fillStyle = 'rgba(64,235,200,.35)'; c.fill(); c.lineWidth = 3 * k; c.strokeStyle = '#40ebc8'; c.stroke(); c.restore(); c.lineWidth = 1.5; c.strokeStyle = 'rgba(255,255,255,.28)'; c.beginPath(); c.roundRect(x, y, z, z, 14); c.stroke(); };
    inset(ctx, 152); inset(tc, 210); S.iso = null; S.keyhole = true; G.tube = tube;
    S.cross = cross0; return { out, th, labels: L.map(e => e.n) };
  }
  async function run(ids, url, o) { // posts <id>-full.webp (labelled) and <id>.webp (card)
    const log = {}, post = async (c, name, q) => { const b = await new Promise(r => c.toBlob(r, 'image/webp', q)); await fetch(url + name + '.webp', { method: 'POST', body: new Blob([b], { type: 'text/plain' }) }); };
    for (const id of ids) { const { out, th, labels } = render(id, o && o[id]); log[id] = labels.join(' | '); await post(out, id + '-full', 0.84); await post(th, id, 0.8); }
    return log;
  }
  return { render, run, OPT, CUT, ids: KB.APPROACHES.map(a => a.id) };
})();
