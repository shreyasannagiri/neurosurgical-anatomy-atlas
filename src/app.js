{
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]), norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const SYSI = {}; KB.SYS.forEach((s, i) => SYSI[s[0]] = i);
const MAN = window.__MANIFEST || {};
let toastT; function toast(m) { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => t.style.display = 'none', 3200); }

// ---------------- device ----------------
// Same media queries as the stylesheet: a phone or portrait tablet, a phone on its side, any touch screen.
const mqPort = matchMedia('(max-width:900px) and (min-height:501px),(max-width:499px)'), mqLand = matchMedia('(max-height:500px) and (min-width:500px)'), mqTouch = matchMedia('(pointer:coarse)');
const isPort = () => mqPort.matches, isSmall = () => mqPort.matches || mqLand.matches;
const LITE = isSmall() || mqTouch.matches, TAP = LITE ? 'Tap' : 'Click';

// ---------------- state ----------------
const S = {
  structs: [], byKey: new Map(), byLab: [], sel: null, hover: null, cross: [0, 0, 0], cut: [0, 0, 0], depth: 3, ghostPeel: true,
  colour: 'natural', iso: null, ov: new Map(), undo: [], tool: 'select', tab: 'anatomy', open: new Set(), query: '',
  contrast: 't1', labA: 0.3, view: 'split', sheet: 'peek', slice: 'off', sliceMri: false, relief: 12, pathOff: 0, appr: null, apprDepth: 0, keyhole: true,
  quiz: { mode: 'name', pool: 'cortex', cur: null, answered: false, score: 0, n: 0, streak: 0, best: 0 }
};
try { const q = JSON.parse(localStorage.getItem('neuroatlas') || '{}'); if (q.best) S.quiz.best = q.best; } catch (e) { }
const saveQ = () => { try { localStorage.setItem('neuroatlas', JSON.stringify({ best: S.quiz.best })); } catch (e) { } };

// ---------------- loading ----------------
const lbar = $('#lbar'), lmsg = $('#lmsg');
const prog = { got: {}, total: (MAN.total || 1) - (LITE ? MAN.t2 || 0 : 0), meshes: 0, meshTotal: 1 };
function showProg(msg) {
  const b = Object.values(prog.got).reduce((a, c) => a + c, 0);
  const f = 0.75 * Math.min(1, b / prog.total) + 0.25 * (prog.meshes / prog.meshTotal);
  lbar.style.width = (f * 100).toFixed(1) + '%';
  if (msg) lmsg.textContent = msg;
}
async function fetchBuf(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  if (!r.body) { const b = await r.arrayBuffer(); prog.got[url] = b.byteLength; showProg(); return b; }
  const rd = r.body.getReader(), chunks = []; let n = 0;
  for (; ;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); n += value.length; prog.got[url] = n; showProg(`Loading data · ${(Object.values(prog.got).reduce((a, c) => a + c, 0) / 1e6).toFixed(1)} of ${(prog.total / 1e6).toFixed(1)} MB`); }
  const out = new Uint8Array(n); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } return out.buffer;
}
const workerSrc = $('#src-mesher').textContent + '\n' + $('#src-worker').textContent;
const wurl = URL.createObjectURL(new Blob([workerSrc], { type: 'text/javascript' }));
function newWorker() { return new Worker(wurl); }
function decodeIn(w, buf, key) {
  return new Promise((res, rej) => {
    const h = e => { if (e.data.cmd === 'decoded' && e.data.key === key) { w.removeEventListener('message', h); res(new Uint8Array(e.data.bytes)); } else if (e.data.cmd === 'error') rej(new Error(e.data.msg)); };
    w.addEventListener('message', h); w.postMessage({ cmd: 'decode', buf, key }, [buf]);
  });
}

// ---------------- WebGL ----------------
const cv = $('#gl');
const gl = cv.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: false, stencil: true });
if (!gl) { $('#lmsg').textContent = 'This view needs WebGL2, which this browser does not provide.'; throw new Error('no webgl2'); }
function sh(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
function prog_(vs, fs) { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.bindAttribLocation(p, 0, 'aP'); gl.bindAttribLocation(p, 1, 'aN'); gl.bindAttribLocation(p, 2, 'aO'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); } return { p, u }; }
const VS = `#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in float aO;
uniform mat4 uVP, uM; uniform int uMv; uniform vec4 uBH; uniform vec3 uBF, uBN; uniform float uBT, uBS, uBK;
out vec3 vP; out vec3 vN; out float vO; out vec3 vW;
void main(){ vP=aP; vO=aO; vec3 w=aP, n=aN;
  if(uMv==1){ // a soft flap rolled back over its hinge: uBH hinge and roll radius, uBF into the flap, uBN outward, uBT how far
    vec3 d=aP-uBH.xyz; float s=max(dot(d,uBF),0.0), k0=dot(d,uBN); vec3 x=d-dot(d,uBF)*uBF-k0*uBN; float k=k0*uBK;
    float th=min(s/uBH.w,uBT), e=(s-uBH.w*th)*uBS; vec3 f=uBF*cos(th)+uBN*sin(th), m=uBN*cos(th)-uBF*sin(th);
    w=uBH.xyz+x+uBF*uBH.w*sin(th)+uBN*uBH.w*(1.0-cos(th))+f*e+m*k; float a=dot(aN,uBF), b=dot(aN,uBN); n=aN-a*uBF-b*uBN+a*f+b*m; }
  else if(uMv==2){ w=(uM*vec4(aP,1.0)).xyz; n=mat3(uM)*aN; }
  vN=n; vW=w; gl_Position=uVP*vec4(w,1.0); }`;
const CUT = `
uniform vec4 uClip; uniform int uClipOn; uniform vec4 uKey; uniform vec3 uKeyDir; uniform float uKeyLen; uniform int uKeyOn;
uniform vec3 uKeyB; uniform int uKeyU, uInv; uniform vec3 uSaw; uniform vec4 uHole[4];
bool cut(vec3 p){
  if(uClipOn==1 && dot(vec4(p,1.0),uClip)>0.0) return true;
  if(uKeyOn==1){ vec3 d=p-uKey.xyz; float t=dot(d,uKeyDir); vec3 q=d-t*uKeyDir; float y=dot(q,uKeyB), x=dot(q,cross(uKeyDir,uKeyB));
    float r=uKeyU==1&&y>0.0 ? max(abs(x),y) : length(q); bool on=t>-80.0&&t<uKeyLen;
    if((on&&r<uKey.w)!=(uInv==1)) return true;
    if(uSaw.x>0.0&&on&&abs(r-uSaw.x)<0.7&&!(uKeyU==1&&y>uSaw.x-1.5)){ float g=atan(y,x); g+=g<uSaw.z?6.2831853:0.0; if(g<uSaw.y) return true; }
    for(int i=0;i<4;i++) if(uHole[i].w>0.0&&t>-80.0&&t<uHole[i].z&&distance(vec2(x,y),uHole[i].xy)<uHole[i].w) return true; }
  return false; }`;
const FS = `#version 300 es
precision highp float;
in vec3 vP; in vec3 vN; in float vO; in vec3 vW;
uniform vec3 uEye, uCol, uL1, uL2, uBack; uniform float uAlpha, uSel, uAOk, uSpec, uShin, uEmis, uRing;
${CUT}
out vec4 o;
void main(){
  if(cut(vP)) discard;
  vec3 N=normalize(vN); vec3 V=normalize(uEye-vW); bool back=!gl_FrontFacing; if(back) N=-N;
  float occ=vO; float ao=mix(1.0, clamp(1.38-occ*1.15,0.30,1.0), uAOk);
  float d1=max(dot(N,uL1),0.0), d2=max(dot(N,uL2),0.0);
  float hemi=0.5+0.5*N.z;
  vec3 amb=mix(vec3(0.17,0.16,0.18),vec3(0.36,0.37,0.42),hemi);
  vec3 H=normalize(uL1+V); float sp=pow(max(dot(N,H),0.0),uShin)*uSpec;
  float fr=pow(1.0-max(dot(N,V),0.0),3.0);
  vec3 c=uCol*(amb*ao + vec3(1.0,0.96,0.92)*d1*(0.30+0.70*ao)*0.95 + vec3(0.55,0.65,0.85)*d2*0.30) + vec3(sp)*ao + fr*0.10*uCol;
  if(back) c=uBack.x>0.0 ? uBack*(amb*0.9+vec3(1.0,0.96,0.92)*d1*0.8+vec3(0.55,0.65,0.85)*d2*0.25) : uKeyOn==1 ? uCol*vec3(0.70,0.57,0.47)*(0.75+0.25*d1) : uCol*vec3(0.42,0.36,0.36);
  c=mix(c, vec3(1.0,0.82,0.28), uSel*0.42) + uSel*fr*vec3(1.0,0.75,0.2)*0.6 + uCol*uEmis;
  if(uClipOn==1){ float dd=max(0.0,-dot(vec4(vP,1.0),uClip)); c*=mix(1.0,0.30,smoothstep(4.0,105.0,dd)); }
  if(uKeyOn==1&&uRing>0.0){ vec3 d=vP-uKey.xyz; float t=dot(d,uKeyDir); vec3 q=d-t*uKeyDir; float y=dot(q,uKeyB), r=uKeyU==1&&y>0.0?max(abs(dot(q,cross(uKeyDir,uKeyB))),y):length(q); if(t>-60.0&&t<45.0&&abs(r-uRing)<0.75) c=mix(c,vec3(0.10,0.86,0.72),0.9); }
  float a=uAlpha; if(a<0.99) a=min(1.0,uAlpha*(0.55+0.75*fr));
  o=vec4(c,a);
}`;
const FS_PICK = `#version 300 es
precision highp float;
in vec3 vP; in vec3 vN; in float vO; uniform vec3 uId;
${CUT}
out vec4 o; void main(){ if(cut(vP)) discard; o=vec4(uId,1.0); }`;
const FS_XRAY = `#version 300 es
precision highp float;
in vec3 vP; in vec3 vN; in float vO; uniform vec3 uEye; uniform vec3 uCol;
${CUT}
out vec4 o; void main(){ if(cut(vP)) discard; vec3 N=normalize(vN); vec3 V=normalize(uEye-vP); float fr=pow(1.0-abs(dot(N,V)),1.6); o=vec4(uCol,0.10+0.55*fr); }`;
const VS_SL = `#version 300 es
layout(location=0) in vec3 aP; uniform mat4 uVP; out vec3 vP; void main(){ vP=aP; gl_Position=uVP*vec4(aP,1.0); }`;
// The cut face: every solid structure is filled where the plane passes through it. Fluid, air and hidden structures stay open.
// Label edges are smoothed by a weighted vote of the 8 nearest voxels.
const FS_CAP = `#version 300 es
precision highp float; precision highp sampler3D; precision highp usampler3D;
in vec3 vP; uniform usampler3D uL; uniform sampler3D uT; uniform sampler2D uPal; uniform vec3 uO; uniform vec3 uD; uniform vec2 uWL; uniform int uMri; uniform float uSoft; uniform int uFlat; uniform vec3 uFill;
${CUT}
out vec4 o;
void main(){
  if(cut(vP)) discard;
  vec3 g=vP-uO; vec3 tc=(g+0.5)/uD;
  float v=clamp((texture(uT,tc).r-uWL.x)/uWL.y+0.5,0.0,1.0);
  if(uFlat==1){ o=vec4(uFill,1.0); return; }
  if(any(lessThan(g,vec3(0.0)))||any(greaterThan(g,uD-1.0))) discard;
  ivec3 b=ivec3(floor(g)); vec3 f=g-vec3(b); ivec3 mx=ivec3(uD)-1;
  uint id[8]; float w[8];
  for(int i=0;i<8;i++){ ivec3 q=ivec3(i&1,(i>>1)&1,(i>>2)&1); vec3 r=mix(1.0-f,f,vec3(q)); id[i]=texelFetch(uL,min(b+q,mx),0).r; w[i]=r.x*r.y*r.z; }
  float best=0.0; uint bi=0u;
  for(int i=0;i<8;i++){ float t=0.0; for(int j=0;j<8;j++) if(id[j]==id[i]) t+=w[j]; if(t>best){ best=t; bi=id[i]; } }
  vec4 pc=texelFetch(uPal,ivec2(int(bi),0),0);
  if(pc.a<0.1) discard;
  vec3 c=pc.rgb;
  if(bi==uint(uSoft)) c=mix(vec3(0.55,0.25,0.21),vec3(0.95,0.82,0.55),smoothstep(0.25,0.75,v)); // muscle to fat, from the T1
  c*=0.80+0.34*v; c*=mix(0.62,1.0,smoothstep(0.46,0.66,best));
  if(uMri==1) c=mix(vec3(v),c,0.10);
  if(pc.a<0.9) c=mix(c,vec3(1.0,0.80,0.26),0.5);
  o=vec4(c,1.0); }`;
const VS_LN = `#version 300 es
layout(location=0) in vec3 aP; uniform mat4 uVP; void main(){ gl_Position=uVP*vec4(aP,1.0); }`;
const FS_LN = `#version 300 es
precision highp float; uniform vec4 uC; out vec4 o; void main(){ o=uC; }`;
const P = prog_(VS, FS), PP = prog_(VS, FS_PICK), PX = prog_(VS, FS_XRAY), PS = prog_(VS_SL, FS_CAP), PL = prog_(VS_LN, FS_LN);
gl.enable(gl.DEPTH_TEST);

const G = { cam: { b: [0.512, 0.836, 0.199], u: [-0.104, -0.17, 0.98], ref: [0, 0, 1], dist: 440, t: [0, -14, -14] }, sh: 0, need: true, vp: null, eye: [0, 0, 0], W: 1, H: 1, pickFB: null, pickTex: null, pickDB: null, pickW: 0, pickH: 0, volTex: null, lineBuf: gl.createBuffer(), quadBuf: gl.createBuffer(), tube: null };
function perspective(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2), nf = 1 / (n - f); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * nf, -1, 0, 0, 2 * f * n * nf, 0]; }
function lookAt(e, c, up) { const z = norm(sub(e, c)), x = norm(cross(up, z)), y = cross(z, x); return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]; }
function mmul(a, b) { const o = new Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; }
// The camera is a free orientation: b points from the target to the eye, u is up on screen. ref is the axis the model spins about when dragged sideways; it is
// the top of the head to start with, the ceiling when the head is on the table, and it tilts with the view when the view is rolled, so every angle can be reached.
function rotV(v, k, a) { const c = Math.cos(a), s = Math.sin(a); return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c))); }
function perp(h, b) { let u = sub(h, mul(b, dot(h, b))); if (len(u) < 0.02) { const o = Math.abs(b[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]; u = sub(o, mul(b, dot(o, b))); } return norm(u); }
const dirYP = (y, p) => [Math.sin(y) * Math.cos(p), Math.cos(y) * Math.cos(p), Math.sin(p)];
function camVecs() {
  const c = G.cam, eye = add(c.t, mul(c.b, c.dist)), fwd = mul(c.b, -1), right = norm(cross(fwd, c.u)), up = cross(right, fwd);
  return { eye, fwd, right, up };
}
function lookFrom(b, up) { const c = G.cam; c.b = norm(b); c.u = perp(up || c.ref, c.b); if (up) c.ref = up; }
function orbit(from, dx, dy) { // turn from a remembered orientation by dx, dy radians
  const right = norm(cross(from.u, from.b)), sg = dot(from.u, from.ref) < -1e-3 ? -1 : 1;
  const b = rotV(from.b, right, -dy), u = rotV(from.u, right, -dy); G.cam.b = norm(rotV(b, from.ref, dx * sg)); G.cam.u = perp(rotV(u, from.ref, dx * sg), G.cam.b);
}
function roll(a, from = G.cam) { G.cam.u = perp(rotV(from.u, G.cam.b, a), G.cam.b); G.cam.ref = norm(rotV(from.ref, G.cam.b, a)); }
function tanFov() { return Math.tan(15 * Math.PI / 180) * Math.max(1, 1.08 / (G.W / G.H)); }
const panK = dist => 2 * tanFov() * dist / (cv.clientHeight || 1); // mm per screen pixel at the target
function resize() {
  const r = cv.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2) * (G.touching && G.slow ? 0.6 : 1);
  if (r.width < 2 || r.height < 2) return;
  const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; G.need = true; fitPose(); }
  G.W = W; G.H = H;
}
function mkMesh(pos, nrm, ao, idx) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const b = (data, loc, n, type, normd) => { const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, type, normd, 0, 0); };
  b(pos, 0, 3, gl.FLOAT, false); b(nrm, 1, 3, gl.FLOAT, false); b(ao, 2, 1, gl.UNSIGNED_BYTE, true);
  const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, n: idx.length, type: idx instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, pos, idx };
}
function vertexNormals(pos, idx) {
  const n = new Float32Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    for (const o of [a, b, c]) { n[o] += fx; n[o + 1] += fy; n[o + 2] += fz; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}

// ---------------- structures ----------------
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; }
function addStruct(o) {
  const sysRow = KB.SYS[SYSI[o.sys]];
  if (o.layer == null) o.layer = sysRow[2];
  let base = (o.sys === 'cortex' && o.lobe) ? KB.LOBE_TINT[o.lobe] : sysRow[3];
  if (/eyeball/i.test(o.name)) base = [238, 234, 226];
  if (/lens|cornea/i.test(o.name)) base = [205, 225, 235];
  if (/iris/i.test(o.name)) base = [110, 140, 120];
  if (o.sys === 'cereb' && /white matter/i.test(o.name)) base = [240, 230, 212];
  if (o.sys === 'cereb' && /nucle/i.test(o.name)) base = [184, 140, 128];
  if (/teeth/i.test(o.name)) base = [244, 238, 222];
  const j = (hash(o.name) - 0.5) * (o.sys === 'cortex' || o.sys === 'cereb' ? 0.16 : 0.08);
  o.nat = base.map(c => clamp(c / 255 * (1 + j), 0, 1));
  o.atl = o.rgb ? o.rgb.map(c => c / 255) : o.nat;
  o.full = o.name + (o.side ? (o.side === 'L' ? ', left' : ', right') : '');
  o.info = KB.info(o.name, o.sys);
  o.spec = { cortex: [0.22, 36], cereb: [0.2, 36], brainstem: [0.2, 30], artery: [0.45, 60], nerve: [0.3, 40], bone: [0.10, 14], skin: [0.12, 18], muscle: [0.22, 30], eye: [0.5, 70], vent: [0.4, 50] }[o.sys] || [0.18, 30];
  o.aok = o.src === 'spl' ? 1 : 0;
  S.structs.push(o); S.byKey.set(o.key, o);
  return o;
}

// ---------------- visibility ----------------
function mode(s) { // 0 hidden, 1 ghost, 2 solid
  if (S.iso) return S.iso.has(s.key) ? 2 : (S.ov.get(s.key) === 1 ? 1 : 0);
  const o = S.ov.get(s.key); if (o != null) return o;
  if (s.layer >= S.depth) return s.defGhost ? 1 : 2;
  if (S.ghostPeel && s.layer === S.depth - 1) return 1;
  return 0;
}
function pushUndo() { S.undo.push({ ov: new Map(S.ov), iso: S.iso ? new Set(S.iso) : null, depth: S.depth }); if (S.undo.length > 60) S.undo.shift(); }
function undo() { const u = S.undo.pop(); if (!u) { toast('Nothing to undo'); return; } S.ov = u.ov; S.iso = u.iso; S.depth = u.depth; $('#depth').value = S.depth; afterVis(); }
function setOv(keys, m) { pushUndo(); for (const k of keys) S.ov.set(k, m); afterVis(); }
function isolate(keys) { pushUndo(); S.iso = new Set(keys); afterVis(); toast(LITE ? 'Isolated. Tap undo or the + button to bring the rest back.' : 'Isolated. Use “Show everything” or Ctrl Z to bring the rest back.'); }
function showAll() { pushUndo(); S.ov.clear(); S.iso = null; afterVis(); }
function afterVis() { renderTicks(); layerBtns(); G.need = true; schedule(); if (S.tab === 'anatomy') renderTree(); }

// ---------------- rendering ----------------
let raf = 0; function schedule() { if (!raf) raf = requestAnimationFrame(frame); }
function frame() {
  raf = 0;
  // if this device cannot keep up while a finger is moving, draw fewer pixels until it lifts
  if (G.touching && !G.slow) { const now = performance.now(), dt = now - (G.lastF || 0); G.lastF = now; if (dt < 400) { G.ema = (G.ema || 16) * 0.8 + dt * 0.2; if (++G.nF > 12 && G.ema > 45) G.slow = true; } }
  resize(); if (G.need) { G.need = false; draw(); compass(); } placePin(); placeLandmarks(); }
function placeLandmarks() {
  const box = $('#lms'); const a = S.appr;
  if (!a || !S.showLm || S.tab !== 'approach') { box.innerHTML = ''; return; }
  const keys = [...(a.show || [])];
  const en = { p: a.entry, name: 'Entry', cls: 'en' }, tg = { p: a.target, name: 'Target', cls: 'tg' }, items = [];
  for (const l of keys.map(k => S.LM[k]).filter(Boolean)) {
    if (len(sub(l.p, a.entry)) < 6) en.name = 'Entry: ' + l.name;
    else if (len(sub(l.p, a.target)) < 6) tg.name = 'Target: ' + l.name;
    else if (!items.some(o => len(sub(o.p, l.p)) < 4)) items.push({ p: l.p, name: l.name, cls: '' });
  }
  items.push(en, tg);
  if (S.showAlt && a.alt) items.push({ p: a.alt.tip, name: 'Classic aim at 7 cm', cls: 'alt' });
  const placed = [];
  box.innerHTML = items.map(it => ({ it, q: project(it.p) })).filter(o => o.q).sort((a, b) => a.q[1] - b.q[1]).map(({ it, q }) => {
    const w = 7 * it.name.length + 14; let ly = q[1];
    for (let k = 0; k < 8 && placed.some(r => Math.abs(r[1] - ly) < 15 && q[0] < r[0] + r[2] && q[0] + w > r[0]); k++) ly += 15;
    placed.push([q[0], ly, w]);
    const over = q[0] + w - box.clientWidth + 4, flip = over > 0 && q[0] - w > 4, sx = over > 0 && !flip ? -Math.min(over, q[0]) : 0;
    return `<div class="lmk ${it.cls} ${flip ? 'flip' : ''}" style="left:${q[0]}px;top:${q[1]}px"><i></i><span style="transform:translate(${sx}px,${ly - q[1]}px)">${esc(it.name)}</span></div>`;
  }).join('');
}
function lights(v) {
  const l1 = norm(add(add(mul(v.right, -0.45), mul(v.up, 0.65)), mul(v.fwd, -0.62)));
  const l2 = norm(add(add(mul(v.right, 0.8), mul(v.up, -0.2)), mul(v.fwd, -0.4)));
  return [l1, l2];
}
function cutUniforms(u, s) {
  const isOuter = s.layer <= 2;
  const c = clipOf(s); gl.uniform4fv(u.uClip, c || [0, 0, 0, 0]); gl.uniform1i(u.uClipOn, c ? 1 : 0);
  keyUniforms(u, isOuter, s);
}
// Radius of the opening for one structure. In the dissection view the brain is opened wide and vessels, nerves and the target are left in place.
function keyR(k, outer, s) { if (outer) return k.r; if (k.solid) return 0; if (k.rin) return s && k.keep(s) ? 0 : k.rin; return k.kind === 'burr' ? 0 : k.r * 0.38; }
function keyUniforms(u, isOuter, s) {
  const k = G.key; if (G.op && OPN) { if (s) return opKey(u, s); opEdge(u, [0, 0, 1], null); return gl.uniform1i(u.uKeyOn, 0); } opEdge(u, [0, 0, 1], null);
  if (k && S.keyhole) {
    const r = keyR(k, isOuter, s);
    gl.uniform4f(u.uKey, k.p[0], k.p[1], k.p[2], r); gl.uniform3fv(u.uKeyDir, k.d); gl.uniform1f(u.uKeyLen, isOuter ? k.olen || 90 : k.len); gl.uniform1i(u.uKeyOn, r > 0 ? 1 : 0);
  } else gl.uniform1i(u.uKeyOn, 0);
}
// ---------------- scrolling through the 3D model ----------------
const AXI = { sag: 0, cor: 1, ax: 2 };
// structures that can stand up out of the cut instead of being trimmed flush with it
const RAISED = new Set(['artery', 'vein', 'nerve', 'ear', 'basal', 'thal', 'limbic', 'hypo']);
const FLUID = s => s.sys === 'vent' && !(S.iso && S.iso.has(s.key)) && S.sel !== s && !(S.tab === 'quiz' && S.quiz.cur === s);
function cutPlane() { // unit normal n and offset d of the plane n·p = d
  if (S.slice === 'off') return null;
  if (S.slice === 'path') { const a = S.appr; if (!a) return null; const n = a.cutN; return { n, d: dot(n, a.target) + S.pathOff }; }
  const n = [0, 0, 0]; n[AXI[S.slice]] = 1; return { n, d: S.cut[AXI[S.slice]] };
}
function sliceClip(v) { // the half that faces the viewer is taken away
  const c = cutPlane(); if (!c) return null;
  const g = dot(v.eye, c.n) - c.d >= 0 ? 1 : -1; G.cutSide = g;
  return [c.n[0] * g, c.n[1] * g, c.n[2] * g, -g * c.d];
}
const raised = s => S.relief > 0 && RAISED.has(s.sys);
function clipOf(s) { const c = G.clip; return c && raised(s) ? [c[0], c[1], c[2], c[3] - S.relief] : c; }
const SOFT = 1501; // palette slots from 1500 hold the tissue classes
function capTextures() {
  if (!G.labTex) {
    const N = S.lab.length, V = new Uint16Array(N); for (let i = 0; i < N; i++) { const id = S.lab[i] & 0x7fff, t = S.tis[i]; V[i] = id || (t ? 1500 + t : 0); }
    G.labTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, G.labTex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R16UI, S.dims[0], S.dims[1], S.dims[2], 0, gl.RED_INTEGER, gl.UNSIGNED_SHORT, V);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, p, gl.NEAREST);
    G.palTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, G.palTex); for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
  }
}
const hot = s => S.sel === s || (S.tab === 'quiz' && S.quiz.cur === s && S.quiz.mode === 'name');
function palette(want) {
  const P = new Uint8Array(2048 * 4);
  for (const s of S.structs) if (s.lab && mode(s) === 2 && !FLUID(s) && want(s)) { const c = S.colour === 'atlas' ? s.atl : s.nat; P.set([c[0] * 255, c[1] * 255, c[2] * 255, hot(s) ? 180 : 255], s.lab * 4); }
  const sk = S.byKey.get('head'); if (sk && mode(sk) === 2 && want(sk)) P.set([200, 150, 120, 255], SOFT * 4);
  return P;
}
function planeQuad(c) { // a large square lying in the clip plane
  const n = [c[0], c[1], c[2]], o = mul(n, -c[3]), m = [S.O[0] + S.dims[0] / 2, S.O[1] + S.dims[1] / 2, S.O[2] + S.dims[2] / 2], ctr = add(m, mul(n, dot(sub(o, m), n)));
  const a = norm(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0])), b = cross(n, a), R = 220, q = [];
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) q.push(...add(ctr, add(mul(a, i * R), mul(b, j * R))));
  return new Float32Array(q);
}
function capQuad(c, outer) { // binds the cap program for one plane
  const u = PS.u; gl.useProgram(PS.p); gl.uniformMatrix4fv(u.uVP, false, G.vp); gl.uniform4f(u.uClip, 0, 0, 0, 0); gl.uniform1i(u.uClipOn, 0); keyUniforms(u, outer);
  gl.uniform3fv(u.uO, S.O); gl.uniform3fv(u.uD, S.dims); gl.uniform2f(u.uWL, MV.wl[0] / 255, MV.wl[1] / 255); gl.uniform1i(u.uMri, S.sliceMri ? 1 : 0); gl.uniform1f(u.uSoft, SOFT);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, G.labTex); gl.uniform1i(u.uL, 1);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, G.palTex); gl.uniform1i(u.uPal, 2);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, G.volTex); gl.uniform1i(u.uT, 0);
  gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, G.quadBuf); gl.bufferData(gl.ARRAY_BUFFER, planeQuad(c), gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2); gl.vertexAttrib3f(1, 0, 0, 1); gl.vertexAttrib1f(2, 0);
}
function drawCaps() {
  capTextures(); const base = G.clip, up = [base[0], base[1], base[2], base[3] - S.relief];
  gl.disable(gl.CULL_FACE); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -1);
  const face = (c, outer, want) => { const P = palette(want); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, G.palTex || null); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 2048, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, P); capQuad(c, outer); gl.uniform1i(PS.u.uFlat, 0); gl.drawArrays(gl.TRIANGLES, 0, 6); };
  face(base, true, s => s.layer <= 2); face(base, false, s => s.layer > 2);
  if (S.relief > 0) face(up, false, raised);
  stencilCaps(false, (s0, u) => { const col = S.colour === 'atlas' ? s0.atl : s0.nat; gl.uniform3fv(u.uFill, hot(s0) ? [1, 0.8, 0.3] : s0.sys === 'bone' ? [col[0] * 0.98, col[1] * 0.9, col[2] * 0.78] : mul(col, 0.82)); });
  gl.disable(gl.POLYGON_OFFSET_FILL);
}
// Structures that exist only as surfaces (skull, vessels, nerves…): count the walls behind the plane; an odd one out means the plane is inside the solid.
// Drawn in groups for the picture, one by one for the click map.
function stencilCaps(each, fill) {
  gl.disable(gl.CULL_FACE); gl.enable(gl.STENCIL_TEST); gl.stencilMask(0xff);
  const groups = new Map();
  for (const s of S.structs) { if (s.lab || !s.mesh || s.key === 'head' || s.sys === 'dura' || mode(s) !== 2) continue; const c = clipOf(s), b = s.bb; let lo = c[3], hi = c[3]; for (let i = 0; i < 3; i++) { lo += Math.min(c[i] * b[i], c[i] * b[i + 3]); hi += Math.max(c[i] * b[i], c[i] * b[i + 3]); } if (lo > 0 || hi < 0) continue; const k = each || s.sys === 'eye' ? s.key : s.sys + (hot(s) ? '*' : ''); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
  for (const L of groups.values()) {
    const s0 = L[0], c = clipOf(s0), u = PP.u;
    gl.useProgram(PP.p); gl.uniformMatrix4fv(u.uVP, false, G.vp); gl.uniform4fv(u.uClip, c); gl.uniform1i(u.uClipOn, 1); gl.uniform1i(u.uKeyOn, 0);
    gl.colorMask(false, false, false, false); gl.depthMask(false); gl.disable(gl.DEPTH_TEST); gl.stencilFunc(gl.ALWAYS, 0, 0xff);
    gl.stencilOpSeparate(gl.FRONT, gl.KEEP, gl.KEEP, gl.DECR_WRAP); gl.stencilOpSeparate(gl.BACK, gl.KEEP, gl.KEEP, gl.INCR_WRAP);
    for (const s of L) { gl.bindVertexArray(s.mesh.vao); gl.drawElements(gl.TRIANGLES, s.mesh.n, s.mesh.type, 0); }
    gl.colorMask(true, true, true, true); gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.stencilFunc(gl.NOTEQUAL, 0, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    capQuad(c, s0.layer <= 2); gl.uniform1i(PS.u.uFlat, 1); fill(s0, PS.u); gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.clear(gl.STENCIL_BUFFER_BIT);
  }
  gl.disable(gl.STENCIL_TEST);
}
function capHit(ray) { // what the cut face shows under the pointer
  if (!G.clip) return null; let best = null;
  for (const top of S.relief > 0 ? [true, false] : [false]) {
    const c = G.clip, off = c[3] - (top ? S.relief : 0), den = dot(ray.d, c); if (Math.abs(den) < 1e-6) continue;
    const t = -(dot(ray.o, c) + off) / den; if (t <= 0) continue; const p = add(ray.o, mul(ray.d, t)), s = structAt(p);
    if (!s) { const sk = S.byKey.get('head'); if (!top && tisAt(p) === 1 && !(labAt(p) & 0x7fff) && sk && mode(sk) === 2 && !inKey(p, sk) && (!best || t < best.t)) best = { s: null, p, t }; continue; } // muscle and fat fill the cut but have no name
    if (mode(s) !== 2 || FLUID(s) || inKey(p, s) || top !== raised(s)) continue;
    if (!best || t < best.t) best = { s, p, t };
  }
  return best;
}
function inKey(p, s) { const k = G.key; if (!k || !S.keyhole) return false; const outer = s.layer <= 2, r = keyR(k, outer, s), d = sub(p, k.p), t = dot(d, k.d); return r > 0 && t > -80 && t < (outer ? k.olen || 90 : k.len) && len(sub(d, mul(k.d, t))) < r; }
function moveCut(mm) { // + goes deeper, away from the viewer
  const c = cutPlane(); if (!c) return; const k = -(G.cutSide || 1) * mm;
  if (S.slice === 'path') { S.pathOff = clamp(S.pathOff + k, -70, 70); G.need = true; schedule(); syncCut(); }
  else { const p = S.cross.slice(); p[AXI[S.slice]] = S.cut[AXI[S.slice]] + k; setCross(p); }
}
function draw() {
  const v = camVecs(); G.eye = v.eye;
  const asp = G.W / G.H, proj = perspective(2 * Math.atan(tanFov()), asp, 10, 3000); proj[9] = -G.sh; const view = lookAt(v.eye, G.cam.t, v.up);
  G.vp = mmul(proj, view); G.view = view; G.proj = proj;
  G.clip = sliceClip(v);
  gl.viewport(0, 0, G.W, G.H); gl.clearColor(0, 0, 0, 0); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
  const [l1, l2] = lights(v);
  gl.useProgram(P.p); const u = P.u;
  gl.uniformMatrix4fv(u.uVP, false, G.vp); gl.uniform3fv(u.uEye, v.eye); gl.uniform3fv(u.uL1, l1); gl.uniform3fv(u.uL2, l2);
  gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.CULL_FACE);
  const ghosts = [];
  for (const s of S.structs) {
    if (!s.mesh) continue; const m = mode(s); if (!m || (G.clip && FLUID(s)) || (G.op && OPN && opHides(s))) continue;
    if (m === 1) { ghosts.push(s); continue; }
    drawS(s, u, 1);
  }
  // the cut face
  if (G.clip && G.volTex && S.lab && S.tis) drawCaps();
  if (S.pose && G.body) { if (S.op == null || S.appr.entry[2] > -108) drawProp(u, G.body, [0.27, 0.47, 0.56]); drawProp(u, G.table, [0.30, 0.33, 0.38]); }
  if (S.op != null && G.op) drawOpening(u);
  // trajectory
  if (G.passTube) drawTube(u, G.passTube, [0.25, 0.92, 0.78]);
  if (G.tube && S.op == null) drawTube(u, G.tube, [0.25, 0.92, 0.78]);
  if (G.tube2) drawTube(u, G.tube2, [1.0, 0.66, 0.2]);
  // ghosts back-to-front
  if (ghosts.length) {
    gl.useProgram(P.p);
    ghosts.sort((a, b) => len(sub(b.c, v.eye)) - len(sub(a.c, v.eye)));
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    for (const s of ghosts) drawS(s, u, s.ghostA || (s.sys === 'bone' ? 0.42 : 0.32));
    gl.disable(gl.CULL_FACE); gl.depthMask(true);
  }
  // x-ray of the selection / quiz target
  const xr = S.quiz.cur && S.tab === 'quiz' && S.quiz.mode === 'name' ? S.quiz.cur : S.sel;
  if (xr && xr.mesh) {
    gl.useProgram(PX.p); gl.uniformMatrix4fv(PX.u.uVP, false, G.vp); gl.uniform3fv(PX.u.uEye, v.eye); gl.uniform3f(PX.u.uCol, 1, 0.83, 0.3);
    cutUniforms(PX.u, xr);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE); gl.depthMask(false); gl.depthFunc(gl.GREATER);
    gl.bindVertexArray(xr.mesh.vao); gl.drawElements(gl.TRIANGLES, xr.mesh.n, xr.mesh.type, 0);
    gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND);
  }
  drawCrossMarker();
  gl.bindVertexArray(null);
}
function drawS(s, u, alpha) {
  const col = S.colour === 'atlas' ? s.atl : s.nat;
  gl.uniform3fv(u.uCol, col); gl.uniform1f(u.uAlpha, alpha);
  const hl = (S.sel === s ? 1 : 0) || (S.tab === 'quiz' && S.quiz.cur === s && S.quiz.mode === 'name' ? 1 : 0);
  gl.uniform1f(u.uSel, hl ? 1 : (S.hover === s ? 0.35 : 0));
  gl.uniform1f(u.uAOk, G.clip && raised(s) ? s.aok * 0.35 : G.key && G.key.olen && S.keyhole ? s.aok * 0.5 : s.aok); gl.uniform1f(u.uSpec, s.spec[0]); gl.uniform1f(u.uShin, s.spec[1]); gl.uniform1f(u.uEmis, 0);
  cutUniforms(u, s);
  gl.bindVertexArray(s.mesh.vao); gl.drawElements(gl.TRIANGLES, s.mesh.n, s.mesh.type, 0);
}
function drawCrossMarker() {
  const c = S.cross, L = 7, pts = [c[0] - L, c[1], c[2], c[0] + L, c[1], c[2], c[0], c[1] - L, c[2], c[0], c[1] + L, c[2], c[0], c[1], c[2] - L, c[0], c[1], c[2] + L];
  gl.useProgram(PL.p); gl.uniformMatrix4fv(PL.u.uVP, false, G.vp);
  gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, G.lineBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  const cols = [[0.37, 0.70, 1, 0.95], [0.37, 0.70, 1, 0.95], [1, 0.42, 0.33, 0.95]];
  gl.uniform4fv(PL.u.uC, [0.95, 0.76, 0.31, 0.95]); gl.drawArrays(gl.LINES, 0, 2);
  gl.uniform4fv(PL.u.uC, cols[0]); gl.drawArrays(gl.LINES, 2, 2);
  gl.uniform4fv(PL.u.uC, cols[2]); gl.drawArrays(gl.LINES, 4, 2);
  gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
}
function buildTube(a, b, r) {
  const d = norm(sub(b, a)), t1 = norm(cross(d, Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), t2 = cross(d, t1), N = 14, pos = [], nrm = [], idx = [];
  for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++) { const an = i / N * Math.PI * 2, n = add(mul(t1, Math.cos(an)), mul(t2, Math.sin(an))); const p = add(k ? b : a, mul(n, r)); pos.push(...p); nrm.push(...n); }
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; idx.push(i, j, N + i, j, N + j, N + i); }
  // tip sphere
  const base = pos.length / 3, R = r * 2.2, ST = 10;
  for (let y = 0; y <= ST; y++) for (let x = 0; x <= ST; x++) { const th = y / ST * Math.PI, ph = x / ST * Math.PI * 2, n = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)]; pos.push(...add(b, mul(n, R))); nrm.push(...n); }
  for (let y = 0; y < ST; y++) for (let x = 0; x < ST; x++) { const i = base + y * (ST + 1) + x; idx.push(i, i + ST + 1, i + 1, i + 1, i + ST + 1, i + ST + 2); }
  const P = new Float32Array(pos), Nn = new Float32Array(nrm), A = new Uint8Array(P.length / 3), I = new Uint16Array(idx);
  return mkMesh(P, Nn, A, I);
}
function drawProp(u, T, col) { // the patient's covered body and the table
  gl.useProgram(P.p); gl.uniform3fv(u.uCol, col); gl.uniform1f(u.uAlpha, 1); gl.uniform1f(u.uSel, 0); gl.uniform1f(u.uAOk, 0); gl.uniform1f(u.uSpec, 0.08); gl.uniform1f(u.uShin, 12); gl.uniform1f(u.uEmis, 0);
  gl.uniform1i(u.uClipOn, 0); gl.uniform1i(u.uKeyOn, 0); gl.bindVertexArray(T.vao); gl.drawElements(gl.TRIANGLES, T.n, T.type, 0);
}
function drawTube(u, T, col) {
  gl.useProgram(P.p); gl.uniform3fv(u.uCol, col); gl.uniform1f(u.uAlpha, 1); gl.uniform1f(u.uSel, 0); gl.uniform1f(u.uAOk, 0); gl.uniform1f(u.uSpec, 0.5); gl.uniform1f(u.uShin, 40); gl.uniform1f(u.uEmis, 0.35);
  gl.uniform1i(u.uClipOn, 0); gl.uniform1i(u.uKeyOn, 0);
  gl.bindVertexArray(T.vao); gl.drawElements(gl.TRIANGLES, T.n, T.type, 0);
  // see-through pass
  gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE); gl.depthFunc(gl.GREATER); gl.depthMask(false);
  gl.uniform1f(u.uAlpha, 0.5); gl.drawElements(gl.TRIANGLES, T.n, T.type, 0);
  gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND);
}

// ---------------- picking ----------------
function ensurePick() {
  const W = Math.max(1, G.W >> 1), H = Math.max(1, G.H >> 1);
  if (G.pickFB && G.pickW === W && G.pickH === H) return;
  if (!G.pickFB) { G.pickFB = gl.createFramebuffer(); G.pickTex = gl.createTexture(); G.pickDB = gl.createRenderbuffer(); }
  gl.bindTexture(gl.TEXTURE_2D, G.pickTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.bindRenderbuffer(gl.RENDERBUFFER, G.pickDB); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, W, H);
  gl.bindFramebuffer(gl.FRAMEBUFFER, G.pickFB); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, G.pickTex, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, G.pickDB); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  G.pickW = W; G.pickH = H;
}
function pick(px, py, touch) {
  G.pickPt = null; const s = pickMesh(px, py, touch); if (!G.clip) return s;
  const ray = rayAt(px, py); if (s && G.pickCap) { const c = clipOf(s), t = -(dot(ray.o, c) + c[3]) / dot(ray.d, c); if (t > 0) G.pickPt = add(ray.o, mul(ray.d, t)); return s; }
  const h = capHit(ray); if (!h) return s;
  const q = s && s !== h.s ? hitMesh(s, ray) : null; if (s && s !== h.s && (q ? len(sub(q, ray.o)) < h.t - 0.3 : h.s || touch)) return s;
  G.pickPt = h.p; return h.s;
}
function pickPass() { // draws every structure in its own flat colour; leaves that buffer bound
  ensurePick();
  gl.bindFramebuffer(gl.FRAMEBUFFER, G.pickFB); gl.viewport(0, 0, G.pickW, G.pickH);
  gl.clearColor(0, 0, 0, 0); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
  gl.useProgram(PP.p); gl.uniformMatrix4fv(PP.u.uVP, false, G.vp);
  const list = S.structs.filter(s => s.mesh && mode(s) === 2 && !(G.clip && FLUID(s)));
  const any = list.length ? list : S.structs.filter(s => s.mesh && mode(s) === 1);
  any.forEach((s, i) => { const id = i + 1; gl.uniform3f(PP.u.uId, (id & 255) / 255, ((id >> 8) & 255) / 255, ((id >> 16) & 255) / 255); cutUniforms(PP.u, s); gl.bindVertexArray(s.mesh.vao); gl.drawElements(gl.TRIANGLES, s.mesh.n, s.mesh.type, 0); });
  if (G.clip && list.length && G.labTex) { const at = new Map(any.map((s, i) => [s, i + 1])); stencilCaps(true, (s, u) => { const id = at.get(s); gl.uniform3f(u.uFill, (id & 255) / 255, ((id >> 8) & 255) / 255, 128 / 255); }); } // blue 128 marks a filled cut face
  return any;
}
function pickMesh(px, py, touch) { // css px; a touch also catches thin vessels and nerves right beside the finger
  if (!G.vp) return null;
  const any = pickPass(), r = cv.getBoundingClientRect();
  const k = G.pickW / r.width, x = clamp(Math.floor(px * k), 0, G.pickW - 1), y = clamp(Math.floor((1 - py / r.height) * G.pickH), 0, G.pickH - 1);
  const R = touch ? Math.round(14 * k) : 0, n = 2 * R + 1, out = new Uint8Array(4 * n * n);
  gl.readPixels(x - R, y - R, n, n, gl.RGBA, gl.UNSIGNED_BYTE, out);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null);
  gl.viewport(0, 0, G.W, G.H);
  const at = i => { const id = out[i] + (out[i + 1] << 8); return id ? any[id - 1] || null : null; };
  G.pickCap = out[4 * (R * n + R) + 2] >= 128;
  const mid = at(4 * (R * n + R)), thin = s => s.sys === 'artery' || s.sys === 'nerve' || s.sys === 'vein';
  const goal = S.tab === 'quiz' && S.quiz.mode === 'find' && S.quiz.cur, near = s => goal ? thin(s) === thin(goal) : thin(s); // in the quiz, favour the kind of structure asked for
  if (!touch || (mid && near(mid))) return mid;
  let best = null, bd = 1e9; const lim = (mid ? 6 : 14) * k;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const d = Math.hypot(i - R, j - R); if (d > lim || d >= bd) continue; const s = at(4 * (j * n + i)); if (s && (!mid || near(s))) { best = s; bd = d; } }
  return best || mid;
}
function rayAt(px, py) {
  const r = cv.getBoundingClientRect(), v = camVecs(), tn = tanFov(), asp = r.width / r.height;
  const u = (px / r.width) * 2 - 1, w = 1 - (py / r.height) * 2 - G.sh; // sh: the picture sits this much higher when a panel covers the bottom
  return { o: v.eye, d: norm(add(v.fwd, add(mul(v.right, u * asp * tn), mul(v.up, w * tn)))) };
}
function hitMesh(s, ray) {
  const p = s.mesh.pos, I = s.mesh.idx, C = clipOf(s); let best = Infinity;
  const [ox, oy, oz] = ray.o, [dx, dy, dz] = ray.d;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const e1x = p[b] - p[a], e1y = p[b + 1] - p[a + 1], e1z = p[b + 2] - p[a + 2], e2x = p[c] - p[a], e2y = p[c + 1] - p[a + 1], e2z = p[c + 2] - p[a + 2];
    const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x, det = e1x * hx + e1y * hy + e1z * hz;
    if (Math.abs(det) < 1e-9) continue; const f = 1 / det, sx = ox - p[a], sy = oy - p[a + 1], sz = oz - p[a + 2];
    const uu = f * (sx * hx + sy * hy + sz * hz); if (uu < 0 || uu > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, vv = f * (dx * qx + dy * qy + dz * qz); if (vv < 0 || uu + vv > 1) continue;
    const tt = f * (e2x * qx + e2y * qy + e2z * qz); if (tt > 1 && tt < best) {
      const hp = [ox + dx * tt, oy + dy * tt, oz + dz * tt];
      if (C && hp[0] * C[0] + hp[1] * C[1] + hp[2] * C[2] + C[3] > 0) continue;
      best = tt;
    }
  }
  return best < Infinity ? add(ray.o, mul(ray.d, best)) : null;
}
function nearestPoint(s, ray) { // tap landed beside a thin structure: use its closest vertex to the line of sight
  const p = s.mesh.pos; let b = 1e9, bi = -1;
  for (let i = 0; i < p.length; i += 3) { const q = [p[i] - ray.o[0], p[i + 1] - ray.o[1], p[i + 2] - ray.o[2]], t = dot(q, ray.d), d = len(sub(q, mul(ray.d, t))) + t * 0.002; if (d < b) { b = d; bi = i; } }
  return bi < 0 ? null : [p[bi], p[bi + 1], p[bi + 2]];
}
function anchorOf(s) {
  if (s.anchor) return s.anchor;
  const v = camVecs(), p = s.mesh ? s.mesh.pos : null; if (!p) return s.c;
  let best = -Infinity, bi = 0; const c = s.c;
  for (let i = 0; i < p.length; i += 9) { const q = [p[i] - c[0], p[i + 1] - c[1], p[i + 2] - c[2]]; const sc = -dot(q, v.fwd) - 0.6 * len(sub(q, mul(v.fwd, dot(q, v.fwd)))); if (sc > best) { best = sc; bi = i; } }
  return [p[bi], p[bi + 1], p[bi + 2]];
}
function project(p) {
  const m = G.vp; if (!m) return null; const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
  if (w <= 0) return null; const r = cv.getBoundingClientRect(); return [(x / w * 0.5 + 0.5) * r.width, (1 - (y / w * 0.5 + 0.5)) * r.height];
}
function placePin() {
  const pin = $('#pin'), s = S.tab === 'quiz' ? null : S.sel;
  if (!s || !s.mesh || !mode(s)) { pin.style.display = 'none'; return; }
  const q = project(anchorOf(s)); if (!q) { pin.style.display = 'none'; return; }
  pin.style.display = 'block';
  const dot_ = pin.querySelector('.dot'), lbl = pin.querySelector('.lbl'), ln = $('#pinline');
  dot_.style.left = q[0] + 'px'; dot_.style.top = q[1] + 'px';
  lbl.textContent = s.full; const lx = q[0] + 40, ly = q[1] - 46;
  lbl.style.left = (lx - 14) + 'px'; lbl.style.top = (ly + 30) + 'px';
  ln.setAttribute('x1', q[0]); ln.setAttribute('y1', q[1]); ln.setAttribute('x2', lx); ln.setAttribute('y2', ly + 6);
}

// ---------------- 3D interaction ----------------
{
  const pts = new Map(); let drag = null, lastTap = 0, hoverT = 0;
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
    drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, b: G.cam.b, u: G.cam.u, ref: G.cam.ref, t: G.cam.t.slice(), dist: G.cam.dist, roll: e.altKey, touch: e.pointerType !== 'mouse', pan: e.shiftKey || e.button === 2 || e.button === 1, moved: 0, pinch: null };
    cancelAnimationFrame(camAnim); camJump = null; if (drag.touch) { G.touching = true; G.lastF = 0; G.nF = 0; G.ema = 16; }
    if (pts.size === 2) { const [a, b] = [...pts.values()]; drag.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), dist: G.cam.dist, mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2, t: G.cam.t.slice(), a: Math.atan2(b[1] - a[1], b[0] - a[0]), u: G.cam.u, ref: G.cam.ref, tw: false }; }
  });
  cv.addEventListener('pointermove', e => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (!drag) { const now = performance.now(); if (now - hoverT > 70 && e.pointerType === 'mouse') { hoverT = now; const r = cv.getBoundingClientRect(); const s = pick(e.clientX - r.left, e.clientY - r.top); if (s !== S.hover) { S.hover = s; G.need = true; schedule(); } const tip = $('#tip'); if (s) { tip.style.display = 'block'; tip.textContent = s.full; tip.style.left = (e.clientX - r.left + 14) + 'px'; tip.style.top = (e.clientY - r.top + 12) + 'px'; } else tip.style.display = 'none'; } return; }
    $('#tip').style.display = 'none';
    if (drag.pinch && pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); G.cam.dist = clamp(drag.pinch.dist * drag.pinch.d / Math.max(d, 1), 60, 1200);
      let tw = Math.atan2(b[1] - a[1], b[0] - a[0]) - drag.pinch.a; tw = Math.atan2(Math.sin(tw), Math.cos(tw)); if (!drag.pinch.tw && Math.abs(tw) > 0.17) { drag.pinch.tw = true; drag.pinch.a += Math.sign(tw) * 0.17; tw -= Math.sign(tw) * 0.17; } if (drag.pinch.tw) roll(tw, drag.pinch); // two fingers twisted past 10 degrees tilt the view
      const v = camVecs(), k = panK(G.cam.dist); G.cam.t = add(drag.pinch.t, add(mul(v.right, -((a[0] + b[0]) / 2 - drag.pinch.mx) * k), mul(v.up, ((a[1] + b[1]) / 2 - drag.pinch.my) * k))); drag.moved = 99; G.need = true; schedule(); return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy));
    if (drag.touch && drag.moved < 8) return; // a fingertip wobbles
    if (drag.pan) { const v = camVecs(), k = panK(G.cam.dist); G.cam.t = add(drag.t, add(mul(v.right, -dx * k), mul(v.up, dy * k))); }
    else if (drag.roll) { const r = cv.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; roll(Math.atan2(e.clientY - cy, e.clientX - cx) - Math.atan2(drag.sy - cy, drag.sx - cx), drag); }
    else { const k = S.scope ? 0.0028 : 0.008; orbit(drag, dx * k, dy * k); }
    G.need = true; schedule();
  });
  const end = e => {
    pts.delete(e.pointerId);
    if (drag && drag.moved < (drag.touch ? 8 : 5) && !drag.pinch && e.type === 'pointerup' && e.button === 0) {
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, s = pick(x, y, drag.touch), now = performance.now();
      if (s && now - lastTap < 320) focusOn(s); else clickStruct(s, x, y);
      lastTap = now;
    }
    if (!pts.size) { drag = null; if (G.touching) { G.touching = false; if (G.slow) { G.need = true; schedule(); } } }
    else if (drag) { const [q] = [...pts.values()]; Object.assign(drag, { x: q[0], y: q[1], sx: q[0], sy: q[1], b: G.cam.b, u: G.cam.u, ref: G.cam.ref, roll: false, t: G.cam.t.slice(), pinch: null, moved: 99 }); } // one finger left after a pinch: carry on from here
  };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  cv.addEventListener('pointerleave', () => { if (S.hover) { S.hover = null; G.need = true; schedule(); } $('#tip').style.display = 'none'; });
  cv.addEventListener('wheel', e => { e.preventDefault(); if (S.slice !== 'off' && !e.ctrlKey && !e.metaKey) { moveCut(clamp(e.deltaY * (e.deltaMode ? 1 : 0.035), -4, 4)); return; } G.cam.dist = clamp(G.cam.dist * Math.exp(e.deltaY * (e.ctrlKey ? 0.008 : 0.0012)), 60, 1200); G.need = true; schedule(); }, { passive: false });
}
function clickStruct(s, x, y) {
  if (S.tab === 'quiz' && S.quiz.mode === 'find') { if (s) quizAnswer(s); return; }
  if (!s) { if (S.tool === 'select') select(null); return; }
  if (S.tool === 'hide') { setOv([s.key], 0); toast(`${s.full} hidden`); return; }
  if (S.tool === 'fade') { setOv([s.key], 1); return; }
  if (S.tool === 'isolate') { isolate([s.key]); select(s); return; }
  const hp = G.pickPt || hitMesh(s, rayAt(x, y)) || nearestPoint(s, rayAt(x, y));
  s.anchor = hp;
  select(s, hp ? G.pickPt || add(hp, mul(rayAt(x, y).d, 0.8)) : null, true);
}
function select(s, crossPt, hold) {
  if (S.sel && S.sel !== s) S.sel.anchor = null;
  S.sel = s;
  if (s) { const p = crossPt || s.c; if (p) setCross(p, hold); }
  G.need = true; schedule(); if (S.tab === 'anatomy') renderSide(); else renderTree();
  if (s && S.tab === 'anatomy') $('#side').scrollTop = 0;
}
function focusOn(s, keepDist) {
  const b = s.bb, c = s.c, size = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]);
  animCam({ t: c, dist: keepDist ? G.cam.dist : clamp(size * 3.2 + 60, 90, 700) });
}
function aimAt(s) {
  const b = s.bb, size = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]); let d = sub(s.c, [0, -18, 6]); if (len(d) < 8) d = [0.6, 0.8, 0.2]; d = norm(d);
  animCam({ t: s.c, yaw: Math.atan2(d[0], d[1]), pitch: clamp(Math.asin(clamp(d[2], -1, 1)), -1.2, 1.2), dist: clamp(size * 3 + 170, 180, 600) });
}
let camAnim = 0, camJump = null; // camJump finishes a camera move at once
function animCam(to) { // to: b (or yaw and pitch) for the direction, up for the screen-up axis, t for the target, dist
  const c = G.cam, F = [cross(c.u, c.b), c.u, c.b], f = { dist: c.dist, t: c.t.slice() }, t0 = performance.now(), D = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 450;
  let ax = null, an = 0; const b1 = to.yaw != null ? dirYP(to.yaw, to.pitch) : to.b ? norm(to.b) : null, ref1 = to.up || c.ref, u1 = b1 && perp(ref1, b1);
  if (b1) { // the single turn that takes the old orientation to the new one
    const T = [cross(u1, b1), u1, b1], R = [0, 1, 2].map(i => [0, 1, 2].map(j => T[0][i] * F[0][j] + T[1][i] * F[1][j] + T[2][i] * F[2][j]));
    an = Math.acos(clamp((R[0][0] + R[1][1] + R[2][2] - 1) / 2, -1, 1)); ax = [R[2][1] - R[1][2], R[0][2] - R[2][0], R[1][0] - R[0][1]];
    if (len(ax) < 1e-3) { const k = [0, 1, 2].reduce((m, i) => R[i][i] > R[m][m] ? i : m, 0); ax = [0, 1, 2].map(i => R[i][k] + (i === k ? 1 : 0)); } ax = norm(ax);
  }
  cancelAnimationFrame(camAnim);
  const step = end => { const k = end === true ? 1 : Math.min(1, (performance.now() - t0) / D), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    if (b1) { if (k < 1) { c.b = norm(rotV(F[2], ax, an * e)); c.u = perp(rotV(F[1], ax, an * e), c.b); } else { c.b = b1; c.u = u1; } c.ref = ref1; }
    if (to.dist != null) c.dist = f.dist + (to.dist - f.dist) * e;
    if (to.t) c.t = add(f.t, mul(sub(to.t, f.t), e));
    G.need = true; schedule(); if (k < 1) camAnim = requestAnimationFrame(step); else camJump = null; };
  camJump = () => step(true); step();
}
const VIEWS = { A: [0, 0.05], P: [Math.PI, 0.05], L: [-Math.PI / 2, 0.05], R: [Math.PI / 2, 0.05], S: [0, 1.5], I: [0, -1.5] };
$$('#views button[data-v]').forEach(b => b.addEventListener('click', () => { const v = b.dataset.v; if (v === 'reset') { if (S.pose) setPose(null); animCam({ yaw: 0.55, pitch: 0.2, up: [0, 0, 1], dist: 440, t: [0, -14, -14] }); } else { leaveScope(); animCam({ yaw: VIEWS[v][0], pitch: VIEWS[v][1], up: upAxis() }); } }));
$('#colmode').addEventListener('change', e => { S.colour = e.target.value; G.need = true; schedule(); });
$$('#tools button[data-m]').forEach(b => b.addEventListener('click', () => { S.tool = b.dataset.m; $$('#tools button[data-m]').forEach(x => x.classList.toggle('on', x === b)); showMode(); closePops(); }));
$('#undoBtn').addEventListener('click', undo); $('#allBtn').addEventListener('click', showAll);
$('#depth').addEventListener('input', e => setDepth(+e.target.value));
function setDepth(d) { // with a head on the table for an approach, every layer is whole, with the opening drawn on it
  if (S.appr && S.pose) { S.layer = d; closeCorridor(S.appr, d); syncPose(); } else { S.depth = d; $('#depth').value = d; S.ov.clear(); S.iso = null; afterVis(); }
}
$('#depth').addEventListener('pointerdown', () => pushUndo());
$('#ghostPeel').addEventListener('change', e => { S.ghostPeel = e.target.checked; afterVis(); });
function renderTicks() { $('#layerticks').innerHTML = KB.LAYERS.map((n, i) => `<span class="${i === S.depth ? 'on' : ''}">${n}</span>`).join(''); }
const CUTVIEW = { ax: [0.5, 0.95], cor: [0.55, 0.32], sag: [1.15, 0.28] };
function setSlice(k, keepCam) {
  const was = S.slice; if (k !== 'off') { leaveScope(); if (S.op != null) closeCorridor(S.appr, S.depth); } S.slice = k; S.pathOff = 0;
  $$('#sliceSeg button').forEach(x => x.classList.toggle('on', x.dataset.s === k)); document.body.dataset.cut = k === 'off' ? '' : k; if (k in AXI && isSmall()) { const b = $(`#pv [data-pv=${k}]`); if (b && !b.classList.contains('on')) b.click(); }
  if (k in AXI) S.cut = S.cross.slice(); syncCut();
  if (k !== 'off' && !keepCam) { if (CUTVIEW[k]) animCam({ yaw: CUTVIEW[k][0], pitch: CUTVIEW[k][1], t: [0, -14, isSmall() ? -14 : -38], dist: Math.max(G.cam.dist, 380) }); if (was === 'off') toast(LITE ? 'Drag the slider on the right to move through the head. Drag the model to turn it.' : 'Scroll to move through the head. Drag to turn it. Ctrl-scroll or pinch to zoom.'); }
  G.need = true; schedule();
}
function syncCut() { // slider and read-out beside the model
  const sl = $('#cutpos'); if (S.slice === 'off' || !S.dims) return; const path = S.slice === 'path', ax = AXI[S.slice];
  const lo = path ? -70 : S.O[ax], hi = path ? 70 : S.O[ax] + S.dims[ax] - 1, v = path ? S.pathOff : S.cut[ax];
  sl.min = lo; sl.max = hi; sl.value = v; $('#cutmm').textContent = (path ? 'path ' : 'xyz'[ax] + ' ') + (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(0);
}
$$('#sliceSeg button').forEach(b => b.addEventListener('click', () => setSlice(b.dataset.s)));
$('#cutpos').addEventListener('input', e => { const v = +e.target.value; if (S.slice === 'path') { S.pathOff = v; G.need = true; schedule(); syncCut(); } else { const p = S.cross.slice(); p[AXI[S.slice]] = v; setCross(p); } });
$('#sliceMri').addEventListener('change', e => { S.sliceMri = e.target.checked; G.need = true; schedule(); });
$('#relief').addEventListener('input', e => { S.relief = +e.target.value; $('#reliefmm').textContent = S.relief + ' mm'; G.need = true; schedule(); });
addEventListener('resize', () => { G.need = true; schedule(); MV.views.forEach(v => v.dirty = true); scheduleMV(); });
addEventListener('keydown', e => {
  if (e.target.matches('input,select,textarea')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
  const s = S.sel;
  if (S.slice !== 'off' && /^(ArrowUp|ArrowDown|PageUp|PageDown)$/.test(e.key)) { e.preventDefault(); moveCut((/Down/.test(e.key) ? 1 : -1) * (/Page/.test(e.key) ? 10 : 1)); return; }
  if (/^[\[\]]$/.test(e.key)) { roll(e.key === '[' ? -0.087 : 0.087); G.need = true; schedule(); return; }
  if (e.key === 'Escape') { if (S.scope) overview(); else select(null); }
  else if (s && e.key.toLowerCase() === 'h') setOv([s.key], 0);
  else if (s && e.key.toLowerCase() === 'f') setOv([s.key], 1);
  else if (s && e.key.toLowerCase() === 'i') isolate([s.key]);
  else if (/^[1-6]$/.test(e.key)) { pushUndo(); setDepth(+e.key - 1); }
});

// ---------------- MRI views ----------------
const MV = { views: [], wl: [128, 255], raf: 0 };
function setCross(p, hold) { // the cut follows the crosshair, except when a click on the 3D model placed it
  S.cross = [clamp(p[0], S.O[0], S.O[0] + S.dims[0] - 1), clamp(p[1], S.O[1], S.O[1] + S.dims[1] - 1), clamp(p[2], S.O[2], S.O[2] + S.dims[2] - 1)];
  if (!hold) S.cut = S.cross.slice();
  MV.views.forEach(v => v.dirty = true); scheduleMV(); G.need = true; schedule(); syncCut();
}
function tisAt(p) {
  if (!S.tis) return 0;
  const i = Math.round(p[0] - S.O[0]), j = Math.round(p[1] - S.O[1]), k = Math.round(p[2] - S.O[2]);
  if (i < 0 || j < 0 || k < 0 || i >= S.dims[0] || j >= S.dims[1] || k >= S.dims[2]) return 0;
  return S.tis[i + S.dims[0] * (j + S.dims[1] * k)];
}
function tissueName(t) { return t && S.plan ? S.plan.tissue[t] : ''; }
function structAt(p) { const id = labAt(p) & 0x7fff; if (id) return S.byLab[id]; const t = tisAt(p); return t >= 5 ? S.byKey.get('bp:' + tissueName(t)) || null : null; }
function nameAt(p) { const id = labAt(p) & 0x7fff; if (id) return S.byLab[id].full; const t = tisAt(p); if (t) return tissueName(t); return labAt(p) & 0x8000 ? 'Unlabelled tissue' : 'Outside the head'; }
function labAt(p) {
  const i = Math.round(p[0] - S.O[0]), j = Math.round(p[1] - S.O[1]), k = Math.round(p[2] - S.O[2]);
  if (i < 0 || j < 0 || k < 0 || i >= S.dims[0] || j >= S.dims[1] || k >= S.dims[2]) return 0;
  return S.lab[i + S.dims[0] * (j + S.dims[1] * k)];
}
function initMV() {
  for (const el of $$('.mv')) {
    const v = { el, plane: el.dataset.p, cv: el.querySelector('canvas'), hd: el.querySelector('.hd'), zoom: 1, pan: [0, 0, 0], dirty: true };
    v.ctx = v.cv.getContext('2d'); MV.views.push(v);
    v.sl = el.querySelector('.sl'); const ai = { ax: 2, cor: 1, sag: 0 }[v.plane]; v.sl.min = S.O[ai]; v.sl.max = S.O[ai] + S.dims[ai] - 1;
    v.sl.addEventListener('input', () => { const p = S.cross.slice(); p[ai] = +v.sl.value; setCross(p); });
    el.querySelectorAll('.ctl button').forEach(b => b.addEventListener('click', () => { const z = b.dataset.z; if (z === 'max') { el.classList.toggle('max'); MV.views.forEach(x => x.dirty = true); } else v.zoom = clamp(v.zoom * (z === '+' ? 1.25 : 0.8), 0.6, 8); v.dirty = true; scheduleMV(); }));
    mvEvents(v);
  }
}
function mvBasis(v) { // returns fn(px,py)->world and inverse
  const r = v.cv.getBoundingClientRect(), W = r.width, H = r.height, D = S.dims, O = S.O;
  const span = v.plane === 'ax' ? Math.max(D[0], D[1]) : v.plane === 'cor' ? Math.max(D[0], D[2]) : Math.max(D[1], D[2]);
  const mmpp = span / Math.min(W, H) / v.zoom * 1.02;
  const cen = [O[0] + D[0] / 2 + v.pan[0], O[1] + D[1] / 2 + v.pan[1], O[2] + D[2] / 2 + v.pan[2]];
  const c = S.cross;
  const f = (px, py) => {
    const a = (px - W / 2) * mmpp, b = (py - H / 2) * mmpp;
    if (v.plane === 'ax') return [cen[0] - a, cen[1] - b, c[2]];
    if (v.plane === 'cor') return [cen[0] - a, c[1], cen[2] - b];
    return [c[0], cen[1] - a, cen[2] - b];
  };
  const inv = p => {
    if (v.plane === 'ax') return [W / 2 + (cen[0] - p[0]) / mmpp, H / 2 + (cen[1] - p[1]) / mmpp];
    if (v.plane === 'cor') return [W / 2 + (cen[0] - p[0]) / mmpp, H / 2 + (cen[2] - p[2]) / mmpp];
    return [W / 2 + (cen[1] - p[1]) / mmpp, H / 2 + (cen[2] - p[2]) / mmpp];
  };
  return { f, inv, W, H, mmpp };
}
function scheduleMV() { if (!MV.raf) MV.raf = requestAnimationFrame(() => { MV.raf = 0; for (const v of MV.views) if (v.dirty) renderMV(v); }); }
function renderMV(v) {
  v.dirty = false; if (!S.t1 || $('#dock').classList.contains('off')) return;
  const r = v.cv.getBoundingClientRect(); if (r.width < 2) return;
  let dpr = Math.min(devicePixelRatio || 1, 2); if (LITE) dpr = Math.max(1, Math.min(dpr, Math.sqrt(420000 / (r.width * r.height))));
  v.sl.value = S.cross[{ ax: 2, cor: 1, sag: 0 }[v.plane]];
  const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
  if (v.cv.width !== W || v.cv.height !== H) { v.cv.width = W; v.cv.height = H; }
  const B = mvBasis(v), img = v.ctx.createImageData(W, H), d = img.data, vol = S.contrast === 't2' && S.t2 ? S.t2 : S.t1, D = S.dims, O = S.O, NX = D[0], NXY = D[0] * D[1];
  const lab = S.lab, la = S.labA, selId = S.sel && S.sel.lab ? S.sel.lab : -1, cols = S.labCol;
  const wl0 = MV.wl[0], ww = MV.wl[1];
  const ids = new Int32Array(W * H);
  const p0 = B.f(0, 0), p1 = B.f(1, 0), p2 = B.f(0, 1), step = 1 / dpr;
  const sx = sub(p1, p0), sy = sub(p2, p0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const wx = p0[0] + (sx[0] * x + sy[0] * y) * step, wy = p0[1] + (sx[1] * x + sy[1] * y) * step, wz = p0[2] + (sx[2] * x + sy[2] * y) * step;
    const fx = wx - O[0], fy = wy - O[1], fz = wz - O[2], o4 = (x + y * W) * 4;
    if (fx < 0 || fy < 0 || fz < 0 || fx > D[0] - 1 || fy > D[1] - 1 || fz > D[2] - 1) { d[o4 + 3] = 255; ids[x + y * W] = -1; continue; }
    // bilinear in-plane, nearest across
    let val;
    const i0 = Math.floor(fx), j0 = Math.floor(fy), k0 = Math.floor(fz);
    if (v.plane === 'ax') { const k = Math.round(fz), tx = fx - i0, ty = fy - j0, o = Math.min(i0, NX - 2) + NX * Math.min(j0, D[1] - 2) + NXY * k; val = (vol[o] * (1 - tx) + vol[o + 1] * tx) * (1 - ty) + (vol[o + NX] * (1 - tx) + vol[o + NX + 1] * tx) * ty; }
    else if (v.plane === 'cor') { const j = Math.round(fy), tx = fx - i0, tz = fz - k0, o = Math.min(i0, NX - 2) + NX * j + NXY * Math.min(k0, D[2] - 2); val = (vol[o] * (1 - tx) + vol[o + 1] * tx) * (1 - tz) + (vol[o + NXY] * (1 - tx) + vol[o + NXY + 1] * tx) * tz; }
    else { const i = Math.round(fx), ty = fy - j0, tz = fz - k0, o = i + NX * Math.min(j0, D[1] - 2) + NXY * Math.min(k0, D[2] - 2); val = (vol[o] * (1 - ty) + vol[o + NX] * ty) * (1 - tz) + (vol[o + NXY] * (1 - ty) + vol[o + NXY + NX] * ty) * tz; }
    let g = (val - wl0) / ww + 0.5; g = g < 0 ? 0 : g > 1 ? 255 : g * 255;
    const li = lab[Math.round(fx) + NX * Math.round(fy) + NXY * Math.round(fz)] & 0x7fff; ids[x + y * W] = li;
    let R = g, Gc = g, Bc = g;
    if (li && la > 0) { const c = cols[li]; R = R * (1 - la) + c[0] * la; Gc = Gc * (1 - la) + c[1] * la; Bc = Bc * (1 - la) + c[2] * la; }
    if (li === selId) { R = R * 0.55 + 255 * 0.45; Gc = Gc * 0.55 + 211 * 0.45; Bc = Bc * 0.55 + 77 * 0.45; }
    d[o4] = R; d[o4 + 1] = Gc; d[o4 + 2] = Bc; d[o4 + 3] = 255;
  }
  if (selId > 0) for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = x + y * W; if (ids[i] === selId && (ids[i - 1] !== selId || ids[i + 1] !== selId || ids[i - W] !== selId || ids[i + W] !== selId)) { const o = i * 4; d[o] = 255; d[o + 1] = 211; d[o + 2] = 77; } }
  v.ctx.putImageData(img, 0, 0);
  // crosshair
  const c = B.inv(S.cross).map(q => q * dpr), ctx = v.ctx;
  ctx.lineWidth = Math.max(1, dpr * 0.8);
  const colH = v.plane === 'ax' ? '#5fb3ff' : '#ff6a55', colV = v.plane === 'sag' ? '#5fb3ff' : '#f2c14e';
  ctx.globalAlpha = 0.85; ctx.strokeStyle = colV; ctx.beginPath(); ctx.moveTo(c[0], 0); ctx.lineTo(c[0], c[1] - 8 * dpr); ctx.moveTo(c[0], c[1] + 8 * dpr); ctx.lineTo(c[0], H); ctx.stroke();
  ctx.strokeStyle = colH; ctx.beginPath(); ctx.moveTo(0, c[1]); ctx.lineTo(c[0] - 8 * dpr, c[1]); ctx.moveTo(c[0] + 8 * dpr, c[1]); ctx.lineTo(W, c[1]); ctx.stroke(); ctx.globalAlpha = 1;
  // trajectory
  if (S.appr && S.appr.entry) {
    const a = B.inv(S.appr.entry).map(q => q * dpr), b = B.inv(S.appr.target).map(q => q * dpr);
    ctx.strokeStyle = 'rgba(64,235,200,.9)'; ctx.setLineDash([6 * dpr, 4 * dpr]); ctx.lineWidth = 1.6 * dpr; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#40ebc8'; ctx.beginPath(); ctx.arc(b[0], b[1], 3.5 * dpr, 0, 7); ctx.fill();
    if (S.showAlt && S.appr.alt) { const c2 = B.inv(S.appr.alt.tip).map(q => q * dpr); ctx.strokeStyle = 'rgba(255,170,50,.95)'; ctx.setLineDash([3 * dpr, 3 * dpr]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c2[0], c2[1]); ctx.stroke(); ctx.setLineDash([]); }
  }
  // orientation letters
  ctx.fillStyle = 'rgba(220,228,238,.75)'; ctx.font = `${12 * dpr}px Figtree, sans-serif`; ctx.textAlign = 'center';
  const L = v.plane === 'ax' ? ['A', 'P', 'R', 'L'] : v.plane === 'cor' ? ['S', 'I', 'R', 'L'] : ['S', 'I', 'A', 'P'];
  const mx = Math.max(6 * dpr, W / 2 - H * 0.44); // R and L stay beside the head, clear of the buttons
  ctx.fillText(L[0], W / 2, (LITE && W / dpr > 300 ? 14 : 34) * dpr); ctx.fillText(L[1], W / 2, H - 10 * dpr); ctx.textAlign = 'left'; ctx.fillText(L[2], mx, H / 2); ctx.textAlign = 'right'; ctx.fillText(L[3], W - mx, H / 2);
  const nm = { ax: 'Axial', cor: 'Coronal', sag: 'Sagittal' }[v.plane], val = { ax: 'z', cor: 'y', sag: 'x' }[v.plane], ci = { ax: 2, cor: 1, sag: 0 }[v.plane];
  const hereName = (labAt(S.cross) & 0xffff) ? nameAt(S.cross) : '';
  v.hd.innerHTML = `<b>${nm}</b> ${val} ${S.cross[ci] >= 0 ? '+' : '−'}${Math.abs(S.cross[ci]).toFixed(0)} mm` + (v.plane === 'ax' && hereName && S.tab !== 'quiz' ? `<span class="at"><br>${esc(hereName)}</span>` : '');
}
function mvEvents(v) {
  const c = v.cv; let drag = null, lastTap = 0; const pts = new Map();
  c.addEventListener('contextmenu', e => e.preventDefault());
  const panBy = (dx, dy) => {
    const k = mvBasis(v).mmpp, a = dx * k, b = dy * k, o = drag.pan0;
    v.pan = v.plane === 'ax' ? [o[0] + a, o[1] + b, o[2]] : v.plane === 'cor' ? [o[0] + a, o[1], o[2] + b] : [o[0], o[1] + a, o[2] + b];
    v.dirty = true; scheduleMV();
  };
  const reset = () => { v.zoom = 1; v.pan = [0, 0, 0]; MV.wl = [128, 255]; MV.views.forEach(x => x.dirty = true); scheduleMV(); };
  const toWorld = e => { const r = c.getBoundingClientRect(); return mvBasis(v).f(e.clientX - r.left, e.clientY - r.top); };
  c.addEventListener('pointerdown', e => {
    c.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
    const wl = e.button === 2 || e.altKey, pan = e.shiftKey || e.button === 1;
    const touch = e.pointerType !== 'mouse', cross0 = drag && pts.size > 1 ? drag.cross0 : S.cross.slice();
    drag = { x: e.clientX, y: e.clientY, wl, pan, w0: MV.wl.slice(), pan0: v.pan.slice(), moved: 0, touch, cross0 };
    if (pts.size === 2) { const [a, b] = [...pts.values()]; drag.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: v.zoom, mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2 }; setCross(cross0); }
    if (!touch && !wl && !pan && pts.size === 1) mvClick(v, e, false);
  });
  c.addEventListener('pointermove', e => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (!drag) { const p = toWorld(e); c.title = S.tab !== 'quiz' && (labAt(p) & 0x8000 || labAt(p)) ? nameAt(p) : ''; return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
    if (drag.pinch && pts.size === 2) { const [a, b] = [...pts.values()]; v.zoom = clamp(drag.pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / drag.pinch.d, 0.6, 8); panBy((a[0] + b[0]) / 2 - drag.pinch.mx, (a[1] + b[1]) / 2 - drag.pinch.my); return; }
    if (drag.pinched || (drag.touch && drag.moved < 6)) return;
    if (drag.wl) { MV.wl = [clamp(drag.w0[0] - dy * 0.8, 0, 255), clamp(drag.w0[1] + dx * 1.2, 10, 600)]; MV.views.forEach(x => x.dirty = true); scheduleMV(); if (S.slice !== 'off') { G.need = true; schedule(); } return; }
    if (drag.pan) { panBy(dx, dy); return; }
    if (pts.size === 1) mvClick(v, e, true);
  });
  const end = e => {
    pts.delete(e.pointerId);
    if (drag && drag.moved < (drag.touch ? 6 : 4) && !drag.wl && !drag.pan && !drag.pinch && !drag.pinched && e.type === 'pointerup') {
      const now = performance.now();
      if (drag.touch && now - lastTap < 320) reset(); else mvClick(v, e, false, true);
      lastTap = now;
    }
    if (!pts.size) drag = null; else if (drag && drag.pinch) { drag.pinch = null; drag.pinched = true; }
  };
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  c.addEventListener('dblclick', reset);
  c.addEventListener('wheel', e => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) { v.zoom = clamp(v.zoom * Math.exp(-e.deltaY * 0.004), 0.6, 8); v.dirty = true; scheduleMV(); return; }
    const ax = { ax: 2, cor: 1, sag: 0 }[v.plane], p = S.cross.slice(); p[ax] += e.deltaY > 0 ? -1 : 1; setCross(p);
  }, { passive: false });
}
function mvClick(v, e, dragging, final) {
  const r = v.cv.getBoundingClientRect(), p = mvBasis(v).f(e.clientX - r.left, e.clientY - r.top);
  setCross(p);
  if (!final) return;
  const s = structAt(p);
  if (S.tab === 'quiz' && S.quiz.mode === 'find') { if (s) quizAnswer(s); return; }
  if (S.tab === 'approach') return;
  if (s) { s.anchor = null; S.sel = s; if (!mode(s)) ensureVisible(s); G.need = true; schedule(); renderSide(); MV.views.forEach(x => x.dirty = true); scheduleMV(); }
}
$$('#dockbar button[data-c]').forEach(b => b.addEventListener('click', async () => { if (b.dataset.c === 't2' && !S.t2 && !await loadT2()) return; S.contrast = b.dataset.c; $$('#dockbar button[data-c]').forEach(x => x.classList.toggle('on', x === b)); MV.views.forEach(x => x.dirty = true); scheduleMV(); }));
$$('#pv button').forEach(b => b.addEventListener('click', () => { $$('#pv button').forEach(x => x.classList.toggle('on', x === b)); $$('.mv').forEach(m => m.classList.toggle('show', m.dataset.p === b.dataset.pv)); MV.views.forEach(x => x.dirty = true); scheduleMV(); }));
document.querySelector('.mv[data-p=ax]').classList.add('show');
$('#labA').addEventListener('input', e => { S.labA = e.target.value / 100; MV.views.forEach(x => x.dirty = true); scheduleMV(); });
$('#mriBtn').addEventListener('click', () => { const d = $('#dock'); d.classList.toggle('off'); $('#mriBtn').classList.toggle('on', !d.classList.contains('off')); G.need = true; schedule(); MV.views.forEach(x => x.dirty = true); scheduleMV(); });

let t2P = null;
function loadT2() { // touch devices fetch the T2 scan only when it is asked for
  if (!t2P) { toast('Loading the T2 scan…'); t2P = (async () => { const w = newWorker(); try { S.t2 = await decodeIn(w, await fetchBuf('data/t2.png'), 't2'); toast('T2 scan ready'); return true; } catch (e) { t2P = null; toast('Could not load the T2 scan. Check the connection and try again.'); return false; } finally { w.terminate(); } })(); }
  return t2P;
}
$('#labBtn').addEventListener('click', () => { S.labA = S.labA > 0 ? 0 : 0.3; $('#labA').value = S.labA * 100; $('#labBtn').classList.toggle('on', S.labA > 0); MV.views.forEach(x => x.dirty = true); scheduleMV(); });

// ---------------- phone and tablet layout ----------------
const sheet = $('#sheet'), grip = $('#gripTop'), gripX = $('#gripX');
function redrawAll() { G.need = true; schedule(); MV.views.forEach(x => x.dirty = true); scheduleMV(); }
function setView(w) { S.view = w; document.body.dataset.view = w; $$('#vseg button').forEach(b => { b.classList.toggle('on', b.dataset.w === w); b.setAttribute('aria-pressed', b.dataset.w === w); }); closePops(); redrawAll(); }
$$('#vseg button').forEach(b => b.addEventListener('click', () => { if (isPort() && S.sheet === 'full') setSheet('peek'); setView(b.dataset.w); }));
function closePops(except) { $$('#mbar button').forEach(b => { const on = b.dataset.pop === except; b.classList.toggle('on', on); b.setAttribute('aria-expanded', on); $('#' + b.dataset.pop).classList.toggle('open', on); }); }
$$('#mbar button').forEach(b => b.addEventListener('click', () => closePops(b.classList.contains('on') ? null : b.dataset.pop)));
function showMode() { const b = $('#tools button[data-m].on'); $('#modeBtn').innerHTML = b.querySelector('svg').outerHTML; $('#modeBtn').setAttribute('aria-label', 'What a tap does: ' + b.textContent.trim()); }
function snaps() { const H = $('main').clientHeight; return { peek: $('#grip').offsetHeight, half: Math.round(clamp(H * 0.52, 250, H - 150)), full: H - 4 }; }
function layoutSheet() {
  if (!isPort()) { sheet.style.height = ''; $('#center').style.bottom = ''; return; }
  const h = snaps(); sheet.style.height = h[S.sheet] + 'px'; $('#center').style.bottom = Math.min(h[S.sheet], h.half) + 'px';
  document.body.dataset.arr = S.sheet !== 'peek' || $('main').clientHeight - h.peek < 345 ? 'row' : 'col'; // 3D and MRI side by side, or stacked
}
function setSheet(k) { S.sheet = k; document.body.dataset.sheet = k; if (!isPort()) return; grip.setAttribute('aria-expanded', k !== 'peek'); if (k !== 'peek') closePops(); layoutSheet(); if (k === 'peek') { $('#side').scrollTop = 0; $('#q').blur(); } }
function probeTo(t) {
  const a = S.appr; if (!a) return; S.apprDepth = t; setCross(add(a.entry, mul(a.din, t)));
  const tt = Math.min(t, a.L - 1), at = a.segs.find(s => tt >= s.from && tt <= s.to + 0.5), nm = at ? at.nm : '—';
  if ($('#probe')) { $('#probe').value = t; $('#tipIn').textContent = nm; $('#pd').textContent = t.toFixed(0) + ' mm'; }
  $$('#side .seg').forEach((r, i) => r.classList.toggle('at', a.segs[i] === at));
  if ($('#probeM')) { $('#probeM').value = t; grip.querySelector('span').textContent = `Probe at ${t.toFixed(0)} mm: ${nm}`; }
}
function renderGrip() { // what the panel says while it is closed
  if (!isPort()) return; const s = S.sel, Q = S.quiz, a = S.appr; let t, d, x = '';
  if (S.tab === 'approach') {
    t = a ? a.name : 'Neurosurgical approaches'; d = a ? '' : `${KB.APPROACHES.length} planned on this head · swipe up`;
    if (a) x = `<input type="range" id="probeM" min="0" max="${a.L.toFixed(1)}" step="0.5" value="${S.apprDepth}" aria-label="Probe depth"><div class="acts"><button data-x="tb">On the table</button><button data-x="dv">Microscope</button><button data-x="more">Plan &amp; steps</button></div>`;
  } else if (S.tab === 'quiz') { t = !Q.cur ? 'Anatomy quiz' : Q.mode === 'find' ? 'Find: ' + Q.cur.full : 'Name the glowing structure'; d = `Score ${Q.score}/${Q.n} · streak ${Q.streak}` + (Q.mode === 'find' && !Q.answered ? ' · tap it in 3D or on the MRI' : ''); }
  else { t = s ? s.full : 'Tap a structure'; d = s ? `${KB.SYS[SYSI[s.sys]][1]} · swipe up for details` : `${S.structs.length} to explore · swipe up to browse`; }
  grip.querySelector('b').textContent = t; grip.querySelector('span').textContent = d; gripX.innerHTML = x;
  if (a && x) {
    $('#probeM').oninput = e => probeTo(+e.target.value); probeTo(S.apprDepth);
    gripX.querySelectorAll('button').forEach(b => b.onclick = () => { if (b.dataset.x === 'tb') tableView(); else if (b.dataset.x === 'dv') scopeView(); else setSheet('half'); });
  }
  layoutSheet();
}
{ // drag the panel by its handle, or tap it
  let d = null;
  grip.addEventListener('pointerdown', e => { d = { y: e.clientY, h: sheet.offsetHeight, moved: 0, ly: e.clientY, lt: e.timeStamp, v: 0 }; grip.setPointerCapture(e.pointerId); });
  grip.addEventListener('pointermove', e => {
    if (!d) return; const dy = e.clientY - d.y; d.moved = Math.max(d.moved, Math.abs(dy)); if (d.moved < 6) return;
    const dt = Math.max(1, e.timeStamp - d.lt); d.v = 0.6 * d.v + 0.4 * (e.clientY - d.ly) / dt; d.ly = e.clientY; d.lt = e.timeStamp;
    const h = snaps(); sheet.classList.add('drag'); sheet.style.height = clamp(d.h - dy, h.peek, h.full) + 'px';
  });
  const up = e => {
    if (!d) return; sheet.classList.remove('drag'); const o = d; d = null; const order = ['peek', 'half', 'full'], h = snaps();
    if (e.type === 'pointercancel') return layoutSheet();
    if (o.moved < 6) return setSheet(S.sheet === 'half' ? 'peek' : 'half');
    const y = sheet.offsetHeight - (e.timeStamp - o.lt > 80 ? 0 : o.v * 160); // where the flick is heading
    setSheet(order.reduce((a, k) => Math.abs(h[k] - y) < Math.abs(h[a] - y) ? k : a));
  };
  grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
  grip.addEventListener('click', e => { if (e.detail === 0) setSheet(S.sheet === 'half' ? 'peek' : 'half'); }); // keyboard and screen readers
}
$('#findBtn').addEventListener('click', () => { if (S.tab !== 'anatomy') setTab('anatomy'); setSheet('full'); $('#q').focus(); $('#q').select(); });
function placeSearch() { // the search box lives in the panel on phones, in the header elsewhere
  const q = $('#q'); if (isPort()) { if (q.parentElement !== sheet) sheet.insertBefore(q, $('#side')); } else if (q.parentElement === sheet) $('header').insertBefore(q, $('#vseg'));
  q.placeholder = isSmall() ? 'Search structures' : 'Search: putamen, Heschl, MCA…';
  if (isSmall()) $('#dock').classList.remove('off'); $('#mriBtn').classList.toggle('on', !$('#dock').classList.contains('off'));
  closePops(); renderGrip(); layoutSheet(); if (S.loaded) redrawAll();
}
for (const m of [mqPort, mqLand]) m.addEventListener('change', placeSearch);
if (window.ResizeObserver) { const ro = new ResizeObserver(() => { if (isPort() && !sheet.classList.contains('drag')) layoutSheet(); if (S.loaded) redrawAll(); }); [$('#stage'), $('#dock'), $('main')].forEach(x => ro.observe(x)); }
document.body.dataset.tab = S.tab; document.body.dataset.sheet = S.sheet;
// phones drop the 3D context when the app sits in the background
cv.addEventListener('webglcontextlost', e => { e.preventDefault(); toast('The 3D view was paused by the device. Reloading…'); });
cv.addEventListener('webglcontextrestored', () => location.reload());

// ---------------- side panel ----------------
$$('#tabs button').forEach(b => b.addEventListener('click', () => {
  const t = b.dataset.t; if (isPort() && t === S.tab) { setSheet(S.sheet === 'peek' ? (t === 'approach' && !S.appr ? 'full' : 'half') : 'peek'); return; }
  setTab(t); setSheet(t === 'approach' ? 'full' : t === 'quiz' && S.quiz.mode === 'name' ? 'half' : 'peek');
}));
function setTab(t) {
  S.tab = t; document.body.dataset.tab = t; closePops(); $$('#tabs button').forEach(x => x.classList.toggle('on', x.dataset.t === t));
  if (t !== 'approach') { leaveScope(); endOp(); G.key = null; G.tube = null; G.tube2 = null; S.appr = null; S.showAlt = false; syncPose(); }
  if (t !== 'quiz') S.quiz.cur = null;
  renderSide(); $('#side').scrollTop = 0; G.need = true; schedule(); MV.views.forEach(x => x.dirty = true); scheduleMV();
}
$('#q').addEventListener('input', e => { S.query = e.target.value.trim().toLowerCase(); document.body.classList.toggle('searching', !!S.query); if (S.tab !== 'anatomy') setTab('anatomy'); else renderTree(); });
$('#q').addEventListener('keydown', e => { if (e.key === 'Enter') { const m = matches()[0]; if (m) { select(m); focusOn(m); ensureVisible(m); picked(); } } });
function picked() { if (!isPort()) return; $('#q').blur(); $('#q').value = ''; S.query = ''; document.body.classList.remove('searching'); renderTree(); $('#side').scrollTop = 0; setSheet('half'); }
$('#helpBtn').addEventListener('click', () => $('#help').showModal());
function matches() { const q = S.query; if (!q) return []; return S.structs.filter(s => s.full.toLowerCase().includes(q) || (s.raw || '').toLowerCase().includes(q)).sort((a, b) => a.full.length - b.full.length); }
function ensureVisible(s) { if (!mode(s)) { pushUndo(); S.ov.set(s.key, 2); afterVis(); } }
function sysChip(s) { const r = KB.SYS[SYSI[s.sys]]; const c = s.nat.map(x => Math.round(x * 255)); return `<span class="chip"><i style="background:rgb(${c})"></i>${esc(r[1])}</span>`; }
function renderSide() {
  const el = $('#side');
  if (S.tab === 'anatomy') {
    el.innerHTML = `<div id="selcard"></div><h3>Systems</h3><div id="tree"></div>`;
    renderSel(); renderTree();
  } else if (S.tab === 'approach') renderApproaches();
  else renderQuiz();
  renderGrip();
}
function renderSel() {
  const el = $('#selcard'); if (!el) return; const s = S.sel;
  if (!s) { el.innerHTML = `<div class="card"><h2>Pick a structure</h2><p class="note">${TAP} anything in 3D or on the MRI, or search above. Peel layers with the slider; the MRI follows every click.</p><p class="note">${S.structs.length} structures · real 3T MRI of one volunteer.</p></div>`; return; }
  const [desc, pearl, def, ref] = s.info, srcNote = s.src === 'mri' ? 'Traced on this person’s MRI.' : s.src === 'rhoton' ? 'Modelled: course follows Rhoton’s description between points seen on this MRI. The fine path is approximate.' : s.src === 'bp3d' ? (s.sys === 'artery' ? 'BodyParts3D branch, moved to follow the arteries traced on this MRI. Its exact course is not this person’s.' : 'BodyParts3D model fitted to this head (expect 2–3 mm misfit).') : s.src === 'head' ? 'Built from the MRI head outline.' : 'Segmented on this MRI (SPL/PNL atlas).';
  const vol = s.vox ? `${(s.vox / 1000).toFixed(s.vox < 1000 ? 2 : 1)} cm³ · ` : '';
  const q = encodeURIComponent(s.name.replace(/\s*\(.*?\)\s*/g, ' ').replace(/,.*$/, '').trim());
  el.innerHTML = `<div class="card"><h2>${esc(s.name)}</h2>
    <div class="chips">${s.side ? `<span class="chip">${s.side === 'L' ? 'Left' : 'Right'}</span>` : ''}${sysChip(s)}</div>
    <div class="acts"><button id="aFocus">Focus</button><button id="aHide">Hide</button><button id="aFade">Fade</button><button id="aIso">Isolate</button>${s.lab ? '<button id="aMri">Centre MRI</button>' : ''}</div>
    ${desc ? `<p>${esc(desc)}</p>` : ''}${pearl ? `<p class="pearl">${esc(pearl)}</p>` : ''}${def ? `<p class="def">If injured: ${esc(def)}</p>` : ''}${ref ? `<p class="note">Rhoton: ${esc(ref)}</p>` : ''}
    <p class="note mono">${vol}x ${fmt(s.c[0])} · y ${fmt(s.c[1])} · z ${fmt(s.c[2])} mm from the anterior commissure</p>
    <p class="note">${srcNote} <a href="https://radiopaedia.org/search?lang=us&scope=articles&q=${q}" target="_blank" rel="noopener">Look up on Radiopaedia</a></p></div>`;
  $('#aFocus').onclick = () => { ensureVisible(s); focusOn(s); };
  $('#aHide').onclick = () => setOv([s.key], 0); $('#aFade').onclick = () => setOv([s.key], 1); $('#aIso').onclick = () => { isolate([s.key]); focusOn(s); };
  if (s.lab) $('#aMri').onclick = () => setCross(s.c);
}
const fmt = v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(0);
function renderTree() {
  renderSel(); const el = $('#tree'); if (!el) return;
  const q = S.query, ms = q ? new Set(matches().map(s => s.key)) : null;
  const VN = ['Hidden', 'Faded', 'Shown'];
  el.innerHTML = KB.SYS.map(([k, name]) => {
    let list = S.structs.filter(s => s.sys === k && s.mesh); if (ms) list = list.filter(s => ms.has(s.key)); if (!list.length) return '';
    list.sort((a, b) => a.name.localeCompare(b.name) || a.side.localeCompare(b.side));
    const modes = list.map(mode), allM = modes.every(m => m === modes[0]) ? modes[0] : -1;
    const open = q || S.open.has(k) || (S.sel && S.sel.sys === k);
    const c = KB.SYS[SYSI[k]][3];
    return `<div class="sys ${open ? 'open' : ''}" data-s="${k}"><div class="sysrow"><i class="sw" style="background:rgb(${c})"></i><button class="nm">${esc(name)} <span class="ct">${list.length}</span></button><button class="vis" data-sv="${k}">${allM < 0 ? 'Mixed' : VN[allM]}</button></div>
      <div class="items">${open ? list.map(s => `<div class="it ${S.sel === s ? 'sel' : ''}" data-k="${esc(s.key)}"><span class="sd">${s.side}</span><button class="n">${esc(s.name)}</button><button class="e ${mode(s) ? '' : 'h'}" title="Show / fade / hide">${['hide', 'fade', 'show'][mode(s)]}</button></div>`).join('') : ''}</div></div>`;
  }).join('') || '<p class="note">No match.</p>';
  el.querySelectorAll('.sys .nm').forEach(b => b.onclick = () => { const k = b.closest('.sys').dataset.s; S.open.has(k) ? S.open.delete(k) : S.open.add(k); renderTree(); });
  el.querySelectorAll('.vis').forEach(b => b.onclick = () => { const k = b.dataset.sv, list = S.structs.filter(s => s.sys === k); const m = mode(list[0]); const next = m === 2 ? 1 : m === 1 ? 0 : 2; setOv(list.map(s => s.key), next); });
  el.querySelectorAll('.it').forEach(r => { const s = S.byKey.get(isNaN(r.dataset.k) ? r.dataset.k : +r.dataset.k) || S.byKey.get(r.dataset.k);
    r.querySelector('.n').onclick = () => { ensureVisible(s); select(s); focusOn(s, !isPort()); picked(); };
    r.querySelector('.e').onclick = () => { const m = mode(s); setOv([s.key], m === 2 ? 1 : m === 1 ? 0 : 2); }; });
}

// ---------------- approaches ----------------
const mean = P => mul(P.reduce((a, p) => add(a, p), [0, 0, 0]), 1 / Math.max(1, P.length));
function pathSegs(entry, target) {
  const L = len(sub(target, entry)), din = norm(sub(target, entry)), segs = [];
  for (let t = 0; t <= L; t += 0.5) {
    const q = add(entry, mul(din, t)), id = labAt(q) & 0x7fff, nm = nameAt(q);
    const last = segs[segs.length - 1]; if (last && last.nm === nm) last.to = t; else segs.push({ nm, from: t, to: t, id });
  }
  // fold sub-millimetre flickers into their neighbours
  const out = [];
  for (const g of segs) { const last = out[out.length - 1]; if (last && (g.to - g.from < 0.6 && !g.id)) { last.to = g.to; continue; } if (last && last.nm === g.nm) { last.to = g.to; continue; } out.push({ ...g }); }
  return out;
}
function computeApproach(a) {
  const P = S.plan && S.plan.approaches[a.id]; if (!P) return null;
  const entry = P.entry, target = P.target, din = norm(sub(target, entry)), d = mul(din, -1), L = len(sub(target, entry));
  const near = [];
  for (const s of S.structs) if ((s.sys === 'artery' || s.sys === 'vein') && s.mesh) {
    const p = s.mesh.pos; let best = 1e9, at = 0;
    for (let i = 0; i < p.length; i += 6) { const q = [p[i], p[i + 1], p[i + 2]], w = sub(q, entry), t = clamp(dot(w, din), 0, L), dd = len(sub(w, mul(din, t))); if (dd < best) { best = dd; at = t; } }
    if (best < 5) near.push([best, s, at]);
  }
  near.sort((x, y) => x[0] - y[0]);
  let cutN = cross(d, [0, 0, 1]); if (len(cutN) < 0.35) cutN = [1, 0, 0]; cutN = norm(sub(cutN, mul(d, dot(cutN, d)))); // plane that holds the whole path
  return { ...a, ...P, target, entry, d, din, L, cutN, segs: pathSegs(entry, target), near };
}
function renderApproaches() {
  const el = $('#side'), a = S.appr;
  if (!a) {
    el.innerHTML = `<h2>Neurosurgical approaches</h2><p class="note">Each one is planned on this real head: the target is taken from the MRI anatomy, the entry is where the planned direction meets the scalp, and the corridor lists every structure the trajectory crosses. Skull-base and open approaches follow Rhoton; EVD and DBS targets follow standard practice.</p>` +
      (S.plan.qa ? `<details class="card"><summary><b>How this head compares with Rhoton</b></summary><p class="note">Measured here against the values he reports. Differences are shown, not hidden.</p><div class="checks">${S.plan.qa.map(c => `<div class="ck ${c.ok ? 'ok' : 'no'}"><span class="mk">${c.ok ? '✓' : '!'}</span><span>${esc(c.label)}<br><small>${esc(c.value)} · Rhoton ${esc(c.rhoton)} (p. ${esc(c.page)})</small></span></div>`).join('')}</div></details>` : '') +
      `<input id="aq" type="search" placeholder="Filter ${KB.APPROACHES.length} approaches" aria-label="Filter approaches" value="${esc(S.aq || '')}"><div id="alist"></div>`;
    const list = () => {
      const q = (S.aq || '').toLowerCase().split(/\s+/).filter(Boolean), by = id => KB.APPROACHES.find(x => x.id === id), hit = x => { const t = (x.name + ' ' + x.indication).toLowerCase(); return q.every(w => t.includes(w)); };
      $('#alist').innerHTML = KB.GROUPS.map(([n, ids]) => { const L = ids.map(by).filter(hit); return L.length ? `<h3>${esc(n)}</h3><div class="agrid">` + L.map(x => `<button class="card acard" data-a="${x.id}"><span class="pic"><img src="img/${x.id}.webp" alt="" loading="lazy" decoding="async" width="480" height="320"><i>${esc(KB.TARGET[x.id])}</i></span><b>${esc(x.name)}</b><span class="note">${esc(x.indication)}</span></button>`).join('') + '</div>' : ''; }).join('') || '<p class="note">No approach matches.</p>';
      $('#alist').querySelectorAll('[data-a]').forEach(c => c.onclick = () => openApproach(c.dataset.a));
    };
    $('#aq').oninput = e => { S.aq = e.target.value; list(); }; list();
    return;
  }
  const tipAt = t => { const tt = Math.min(t, a.L - 1); return a.segs.find(s => tt >= s.from && tt <= s.to + 0.5); };
  const atT = S.apprDepth, at = tipAt(atT);
  el.innerHTML = `<button id="back">← All approaches</button><h2 style="margin-top:12px">${esc(a.name)}</h2>
   <p class="note">${esc(a.indication)}</p>
   <figure class="apfig"><button id="bigpic" aria-label="Enlarge the picture"><img src="img/${a.id}-full.webp" alt="Labelled view of the ${esc(a.name)} approach on this head. Target: ${esc(KB.TARGET[a.id])}." width="720" height="480"></button><figcaption class="note">Drawn from this head’s 3D model. Ringed: ${esc(KB.TARGET[a.id])}. The main vessels and nerves are left in place; small branches are removed.${a.ref ? ' For his own dissections see <a href="https://www.aans.org/education-publications/references/the-rhoton-collection/" target="_blank" rel="noopener">the Rhoton Collection</a> (free account).' : ''}</figcaption></figure>
   <div class="card"><b>How it is planned on this head</b><p style="margin:6px 0 8px">${esc(a.how)}</p>
     <div class="checks">${a.checks.map(c => `<div class="ck ${c.ok ? 'ok' : 'no'}"><span class="mk">${c.ok ? '✓' : '!'}</span><span>${esc(c.label)}<br><small>${esc(String(c.value))}${typeof c.value === 'number' ? '' : ''} · expected ${esc(c.expect)}</small></span></div>`).join('')}</div>
     ${a.alt ? `<div class="acts"><button id="altBtn" class="${S.showAlt ? 'on' : ''}">${S.showAlt ? 'Hide' : 'Show'} ${esc(a.alt.name.toLowerCase())}</button></div><p class="note">${esc(a.alt.note)}</p>` : ''}
     <p class="note">Landmarks are measured on this head: skull points from the fitted skull (±3 mm), brain, sinus and nerve points from the MRI. ${S.showLm ? '' : ''}<button id="lmBtn" class="linkish">${S.showLm ? 'Hide' : 'Show'} landmarks</button></p></div>
   <div class="card"><b>Trajectory</b> <span class="mono">${a.L.toFixed(0)} mm</span> from scalp to target.
     <div class="acts"><button id="tb" class="${S.pose && !S.scope ? 'on' : ''}">On the table</button><button id="dv" class="${S.scope ? 'on' : ''}">Microscope</button><button id="ov">Overview</button><button id="cp" class="${S.slice === 'path' ? 'on' : ''}">Cut along the path</button><button id="kh" class="${S.keyhole ? 'on' : ''}">Show opening</button></div>
     <label class="note" style="display:block;margin-top:6px">Probe depth <span class="mono" id="pd">${atT.toFixed(0)} mm</span></label>
     <input type="range" id="probe" min="0" max="${a.L.toFixed(1)}" step="0.5" value="${atT}" style="width:100%;accent-color:#40ebc8">
     <p style="margin:4px 0 0">Tip is in: <b id="tipIn">${esc(at ? at.nm : '—')}</b></p></div>
   <h3>Structures along the path</h3><div class="path">${a.segs.map((s, i) => `<div class="seg ${at === s ? 'at' : ''}" data-i="${i}"><span class="mono">${s.from.toFixed(0)} mm</span><span>${esc(s.nm)}</span><span class="bar" style="width:${Math.max(4, (s.to - s.from) * 1.6)}px"></span></div>`).join('')}</div>
   ${a.near.length ? `<h3>Vessels within 5 mm of the line</h3>${a.near.slice(0, 6).map(([d, s, t]) => `<p class="warn">${d.toFixed(1)} mm from the line at ${t.toFixed(0)} mm depth — ${esc(s.full)}</p>`).join('')}` : ''}
   <h3>Position</h3><p>${esc(a.position)}</p><p class="note">${esc(poseNote(a.id))}</p><h3>Steps</h3><ol class="steps">${a.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
   <h3>At risk</h3><div class="chips">${a.risk.map(r => { const c = S.structs.filter(x => x.mesh && x.full.toLowerCase().includes(r.toLowerCase())), sd = a.entry[0] < 0 ? 'L' : 'R', s = c.find(x => x.side === sd) || c[0]; return s ? `<button class="chip" data-k="${esc(s.key)}">${esc(r)}</button>` : `<span class="chip">${esc(r)}</span>`; }).join('')}</div>
   <p class="pearl">${esc(a.pearl)}</p>
   <p class="note">${a.ref ? `Rhoton: ${esc(a.ref)}. Paraphrased; page numbers are those of the one-volume PDF.` : esc(a.src || '')}</p>`;
  $('#back').onclick = () => { if (S.slice === 'path') setSlice('off'); leaveScope(); endOp(); S.appr = null; G.key = null; G.tube = null; G.tube2 = null; S.showAlt = false; renderSide(); syncPose(); G.need = true; schedule(); MV.views.forEach(x => x.dirty = true); scheduleMV(); };
  $('#bigpic').onclick = () => { const d = $('#picdlg'); d.querySelector('img').src = `img/${a.id}-full.webp`; d.querySelector('img').alt = a.name; d.showModal(); };
  $('#tb').onclick = () => { tableView(); setSheet('peek'); }; $('#ov').onclick = overview; $('#dv').onclick = () => { scopeView(); setSheet('peek'); };
  if ($('#altBtn')) $('#altBtn').onclick = () => { S.showAlt = !S.showAlt; G.tube2 = S.showAlt ? buildTube(a.entry, a.alt.tip, 0.8) : null; renderApproaches(); G.need = true; schedule(); MV.views.forEach(x => x.dirty = true); scheduleMV(); };
  $('#lmBtn').onclick = () => { S.showLm = !S.showLm; renderApproaches(); schedule(); };
  $('#cp').onclick = () => { if (S.slice === 'path') { setSlice('off'); overview(); } else { setSlice('path', true); overview(); } renderApproaches(); setSheet('peek'); };
  $('#kh').onclick = () => { S.keyhole = !S.keyhole; $('#kh').classList.toggle('on', S.keyhole); G.need = true; schedule(); };
  $('#probe').oninput = e => probeTo(+e.target.value);
  el.querySelectorAll('.seg').forEach(r => r.onclick = () => { const s = a.segs[+r.dataset.i]; probeTo((s.from + s.to) / 2); });
  el.querySelectorAll('button.chip[data-k]').forEach(b => b.onclick = () => { const s = S.byKey.get(isNaN(b.dataset.k) ? b.dataset.k : +b.dataset.k); if (s) { ensureVisible(s); S.sel = s; G.need = true; schedule(); toast(s.full); } });
}
function openApproach(id) {
  const a = computeApproach(KB.APPROACHES.find(x => x.id === id)); if (!a) { toast('Could not place this target on the atlas'); return; }
  S.appr = a; S.apprDepth = a.L; S.sel = null; S.showAlt = false; G.tube2 = null; S.showLm = true;
  G.tube = buildTube(a.entry, a.target, 0.9);
  G.key = { p: a.entry, d: a.din, r: a.r, len: a.L, kind: a.kind };
  setCross(a.target); renderSide(); $('#side').scrollTop = 0; setSheet('peek');
  pushUndo(); S.ov.clear(); S.iso = null; S.depth = 2; S.ghostPeel = $('#ghostPeel').checked = true; $('#depth').value = 2; afterVis();
  S.layer = 0; leaveScope(); endOp(); if (S.pose) { setPose(poseOf(a.id)); tableView(); } else overview();
}
// ---------------- dissection view ----------------
// Opens the approach the way a dissection does: whatever fills the corridor is taken out whole, while the main vessels, nerves, inner ear and target stay.
const MINOR = /branch|central|sulcus|parietal|prefrontal|frontobasal|temporal artery|occipital artery|perforating|geniculate|splenial|callosomarginal|medial choroidal|spinal/i, minor = s => s.sys === 'artery' && MINOR.test(s.name);
const ORBITAL = /supra-?orbital|trochlear nerve$|nasociliary|ciliary|lacrimal nerve|frontal nerve|ethmoidal nerve/i, FRONTAL = new Set(['pterional', 'orbitozygomatic', 'transcavernous', 'subfrontal', 'antfrontal', 'transbasal', 'extfrontal', 'orbitofrontal']);
function clearCorridor(a, r, stop = 5) {
  const pic = structAt(a.target); S.ghostPeel = false; S.ov.clear(); S.iso = null; S.depth = 2;
  for (const s of S.structs) {
    if (!s.mesh) continue;
    if (s.sys === 'dura' || minor(s) || (FRONTAL.has(a.id) && s.sys === 'nerve' && s.name !== 'Trochlear nerve' && ORBITAL.test(s.name))) { S.ov.set(s.key, 0); continue; }
    if (s === pic || ['artery', 'vein', 'nerve', 'ear', 'eye', 'bone', 'muscle', 'skin', 'brainstem'].includes(s.sys)) continue;
    const p = s.mesh.pos; let hit = 0;
    for (let i = 0; i < p.length && hit < 4; i += 9) { const w = sub([p[i], p[i + 1], p[i + 2]], a.entry), t = dot(w, a.din); if (t > 0 && t < a.L - stop && len(sub(w, mul(a.din, t))) < r * 0.8) hit++; }
    if (hit > 3) S.ov.set(s.key, 0);
  }
  G.key = { p: a.entry, d: a.din, r, len: a.L + 3, olen: a.L - 1, kind: a.kind, rin: 0.01, keep: () => true };
}
const openR = a => a.kind === 'burr' ? 7 : a.open || Math.max(20, a.r * 1.25);
function dissect() {
  const a = S.appr; endOp(); if (!(G.key && G.key.olen)) pushUndo(); if (S.slice !== 'off') setSlice('off'); S.keyhole = true; clearCorridor(a, openR(a)); $('#depth').value = 2; $('#ghostPeel').checked = false; afterVis();
}
function overview() {
  const a = S.appr; if (!a) return; leaveScope(); if (S.op != null) closeCorridor(a, 2); const side = norm(cross(a.d, [0, 0, 1])); let v = len(side) < 0.1 ? [1, 0, 0] : side; if (a.entry[0] * v[0] < 0) v = mul(v, -1); const dv = norm(add(v, mul(a.d, 0.5)));
  animCam({ t: mean([a.entry, a.target]), yaw: Math.atan2(dv[0], dv[1]), pitch: Math.asin(clamp(dv[2], -1, 1)) * 0.6 + 0.15, up: upAxis(), dist: 400 });
}
// ---------------- the head on the operating table, and the microscope ----------------
// The atlas stays in head coordinates; the pose says how the room sits around it. Room axes: y toward the head end of the table, z to the ceiling, x to the left of a patient lying face up.
const RAD = Math.PI / 180, NECK = [0, -40, -150];
const m3 = (a, b) => a.map(r => [0, 1, 2].map(j => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j]));
const rotX = d => { const c = Math.cos(d * RAD), s = Math.sin(d * RAD); return [[1, 0, 0], [0, c, -s], [0, s, c]]; }, rotY = d => { const c = Math.cos(d * RAD), s = Math.sin(d * RAD); return [[c, 0, s], [0, 1, 0], [-s, 0, c]]; };
const FACEUP = [[-1, 0, 0], [0, 0, 1], [0, 1, 0]];
const poseM = p => m3(m3(rotX(p.table + p.vertex), rotY(p.turn)), m3(FACEUP, rotX(p.flex))); // head to room
const toRoom = (M, v) => M.map(r => dot(r, v)), toHead = (M, v) => [0, 1, 2].map(j => M[0][j] * v[0] + M[1][j] * v[1] + M[2][j] * v[2]);
const mkPose = (r, src) => ({ turn: r[0], flex: r[1], vertex: r[2], table: r[3], body: r[4], seat: r[5], src });
const poseOf = id => mkPose(KB.POSE[id], KB.POSE[id][6]);
const upAxis = () => S.pose ? toHead(poseM(S.pose), [0, 0, 1]) : [0, 0, 1];
function poseNote(id) { const s = KB.POSE[id][6]; return s === 'q' ? 'The position is described in words; the angles used on the table are typical settings, so adjust them.' : s ? `Head angle from Rhoton, p. ${s}. The other settings are typical.` : 'Standard practice, not from Rhoton. The angles used on the table are typical settings.'; }
function seatDir(p, M) { // horizontal direction from the head to the surgeon
  if (p.seat === 'head') return [0, 1, 0]; if (p.seat === 'front') return [0, -1, 0];
  const q = toRoom(M, [0, -1, 0]); return Math.hypot(q[0], q[1]) < 0.3 ? [0, 1, 0] : norm([q[0], q[1], 0]);
}
function scopeUp(p, M) { const s = seatDir(p, M); return norm(toHead(M, [-s[0], -s[1], 1])); } // far side of the patient, and the ceiling, are up in the eyepieces
function setPose(p) { // the camera stays where it is in the room while the head moves
  const old = S.pose, c = G.cam; cancelAnimationFrame(camAnim); if (camJump) camJump(); S.pose = p; document.body.dataset.pose = p ? '1' : '';
  if (p) {
    const M = poseM(p);
    if (old) { const O = poseM(old), t = v => toHead(M, toRoom(O, v)); c.b = norm(t(c.b)); c.u = perp(t(c.u), c.b); if (!S.scope) c.t = add(NECK, t(sub(c.t, NECK))); c.ref = norm(t(c.ref)); }
    if (S.scope && S.appr) { if (old) c.b = S.scopeB || c.b; c.ref = scopeUp(p, M); c.u = perp(c.ref, c.b); }
    buildBody(p, M);
  } else { leaveScope(); endOp(); c.ref = [0, 0, 1]; }
  syncPose(); G.need = true; schedule();
}
function loft(rings) { // rings of room points, closed at both ends
  const N = rings[0].length, pos = [], idx = []; rings.forEach(r => r.forEach(q => pos.push(...q)));
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < N; i++) { const j = (i + 1) % N, a = k * N; idx.push(a + i, a + j, a + N + i, a + j, a + N + j, a + N + i); }
  [0, rings.length - 1].forEach(k => { const c = pos.length / 3; pos.push(...mean(rings[k])); for (let i = 0; i < N; i++) { const j = (i + 1) % N; idx.push(...(k ? [c, k * N + i, k * N + j] : [c, j, i])); } });
  const P3 = new Float32Array(pos), I = new Uint16Array(idx), O = mean(rings[rings.length >> 1]); let vol = 0;
  for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [0, 1, 2].map(k => sub([P3[I[i + k] * 3], P3[I[i + k] * 3 + 1], P3[I[i + k] * 3 + 2]], O)); vol += dot(a, cross(b, c)); }
  if (vol < 0) for (let i = 0; i < I.length; i += 3) { const q = I[i]; I[i] = I[i + 1]; I[i + 1] = q; } return mkMesh(P3, vertexNormals(P3, I), new Uint8Array(P3.length / 3), I);
}
function dropMesh(m) { if (m) gl.deleteVertexArray(m.vao); }
const TRUNK = [[-8, 60, 66], [25, 64, 68], [50, 88, 76], [75, 140, 88], [100, 188, 98], [135, 212, 108], [240, 202, 118], [380, 172, 112], [520, 188, 116], [720, 176, 100], [900, 150, 88], [990, 120, 70], [1010, 60, 30]]; // mm from the base of the neck, half width, half depth
function buildBody(p, M) {
  const B = m3(m3(rotX(p.table), rotY(p.body)), FACEUP), R = [B[0][0], B[1][0], B[2][0]], A = [B[0][1], B[1][1], B[2][1]], U = [B[0][2], B[1][2], B[2][2]], H = [M[0][2], M[1][2], M[2][2]];
  const head = q => add(NECK, toHead(M, q)), rings = [], NS = 48; let prev = [0, 0, 0], pt = 0;
  const at = (t, k) => { for (let i = 1; i < TRUNK.length; i++) if (t <= TRUNK[i][0]) { const a = TRUNK[i - 1], b = TRUNK[i], f = (t - a[0]) / (b[0] - a[0]), g = f * f * (3 - 2 * f); return a[k] + (b[k] - a[k]) * g; } return TRUNK[TRUNK.length - 1][k]; };
  for (let t = -8; t <= 1010; t += t < 150 ? 8 : t < 960 ? 40 : 10) {
    const f = clamp(t / 60, 0, 1), n = norm(add(mul(H, 1 - f), mul(U, f))); prev = add(prev, mul(n, pt - t)); pt = t;
    const e1 = norm(sub(R, mul(n, dot(R, n)))), e2 = cross(n, e1), w = at(t, 1), d = at(t, 2);
    rings.push(Array.from({ length: NS }, (_, i) => { const a = i / NS * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), pw = x => Math.sign(x) * Math.pow(Math.abs(x), 0.8); return head(add(prev, add(mul(e1, w * pw(c)), mul(e2, d * pw(s))))); }));
  }
  dropMesh(G.body); G.body = loft(rings);
  // table: a padded slab under the trunk
  const X = [1, 0, 0], T = [0, Math.cos(p.table * RAD), Math.sin(p.table * RAD)], N3 = cross(X, T), c = Math.cos(p.body * RAD), s = Math.sin(p.body * RAD), h = Math.hypot(116 * c, 208 * s) + 4, W = 270, slab = [];
  for (const [z, k] of [[0, 0.96], [-8, 1], [-52, 1], [-60, 0.96]]) slab.push(Array.from({ length: 64 }, (_, i) => { const a = i / 64 * 2 * Math.PI, q = x => Math.sign(x) * Math.pow(Math.abs(x), 0.18); return head(add(add(mul(X, W * k * q(Math.cos(a))), mul(T, -600 + 540 * k * q(Math.sin(a)))), mul(N3, z - h))); }));
  dropMesh(G.table); G.table = loft(slab);
}
const PZ = ['turn', 'flex', 'vertex', 'table', 'body'], TWIST = 85; // TWIST: how far the face can turn on the shoulders before the rest has to follow
const PT = [v => v ? `${Math.abs(v)}° ${v > 0 ? 'left' : 'right'}` : 'face up', v => v ? `${Math.abs(v)}° ${v > 0 ? 'up' : 'down'}` : 'neutral', v => v ? `${Math.abs(v)}° ${v > 0 ? 'up' : 'down'}` : 'level', v => v ? `${Math.abs(v)}° ${v > 0 ? 'up' : 'down'}` : 'flat', v => v ? Math.abs(v) === 180 ? 'on front' : `${Math.abs(v)}° ${v > 0 ? 'left' : 'right'}` : 'on back'];
function syncPose() {
  const p = S.pose, a = S.appr; $('#poseBtn').classList.toggle('on', !!p); document.body.dataset.scope = S.scope ? '1' : '';
  $('#poseActs').style.display = $('#poseUsual').style.display = a ? '' : 'none'; $('#poseSeg').style.display = a ? 'none' : ''; $('#poseline').style.display = a ? '' : 'none'; $('#poseOff').style.display = p ? '' : 'none';
  $$('#poseActs button').forEach(b => b.classList.toggle('on', b.dataset.p === 'scope' ? !!S.scope : b.dataset.p === 'table' ? !!p && !S.scope : false));
  if ($('#tb')) { $('#tb').classList.toggle('on', !!p && !S.scope); $('#dv').classList.toggle('on', !!S.scope); }
  const q = p || (a ? poseOf(a.id) : mkPose(KB.POSES.supine[1]));
  PZ.forEach((k, i) => { $('#pz' + i).value = q[k]; $('#pv' + i).textContent = PT[i](q[k]); });
  $('#posesub').textContent = !p ? 'Move a slider to lay the head on the table' : S.scope ? '' : a ? (q.seat === 'head' ? 'Surgeon at the head of the table' : q.seat === 'front' ? 'Surgeon facing the patient' : 'Surgeon behind the head') : '';
  $$('#poseSeg button').forEach(b => { const r = KB.POSES[b.dataset.k][1]; b.classList.toggle('on', !!p && PZ.every((k, i) => p[k] === r[i])); });
  if (!S.scope) $('#scopeinfo').textContent = '';
  layerBtns();
  syncOp(); fitPose();
}
function fitPose() { // keep the head, and the round microscope field, clear of the panel
  const st = $('#stage'), H = st.clientHeight, W = st.clientWidth, ph = S.pose && !isSmall() ? $('#posebox').offsetHeight + 14 : 0, pt = S.pose && S.appr ? $('#openbar').offsetHeight + 12 : 0; G.sh = H ? (ph - pt) / H : 0;
  const m = $('#scopemask').style; m.setProperty('--r', Math.max(40, Math.min(W, H - ph - pt) / 2 - 2) + 'px'); m.setProperty('--y', (H - ph + pt) / 2 + 'px'); G.need = true;
}
function leaveScope() { if (!S.scope) return; S.scope = false; S.scopeB = null; G.cam.ref = upAxis(); syncPose(); }
function plainKey(a) { G.key = { p: a.entry, d: a.din, r: a.r, len: a.L, kind: a.kind, solid: !!S.pose }; }
function closeCorridor(a, depth) { endOp(); plainKey(a); if (S.pose) G.op = outline(opening(a)); S.ov.clear(); S.iso = null; S.depth = depth; $('#depth').value = depth; S.ghostPeel = $('#ghostPeel').checked = true; afterVis(); }
function tableView(p) { // from beside the surgeon, far enough back to see how the patient lies
  const a = S.appr, first = !S.pose; leaveScope(); if (p || first) setPose(p || (a ? poseOf(a.id) : mkPose(KB.POSES.supine[1])));
  if (first && !a && S.tab !== 'quiz') { pushUndo(); S.depth = 0; $('#depth').value = 0; afterVis(); }
  if (a && S.op == null) closeCorridor(a, S.layer || 0);
  animCam({ b: tableDir(), up: upAxis(), t: add(NECK, toHead(poseM(S.pose), [0, -70, 0])), dist: 1150 / (1 - G.sh * 0.6) }); syncPose();
}
function tableDir() {
  const a = S.appr, M = poseM(S.pose), s = seatDir(S.pose, M), d = a ? toRoom(M, a.d) : [0, 0, 1], side = Math.sign(d[0]) || (S.pose.turn < 0 ? 1 : -1);
  const v = norm(add(add(mul(s, 0.55), [0.75 * side, 0, 0.62]), mul(d, 0.45))); if (v[2] < 0.3) v[2] = 0.3;
  return toHead(M, norm(v));
}
function scopeView() { // down the opened corridor, the way up the seated surgeon sees it
  const a = S.appr; if (!a) return; if (!S.pose) setPose(poseOf(a.id)); if (S.op == null) dissect(); S.scope = true; S.scopeB = null; syncPose();
  animCam({ b: a.d, up: scopeUp(S.pose, poseM(S.pose)), t: a.target, dist: a.L + Math.max(35, openR(a) * 1.2 / (tanFov() * Math.min(G.W / G.H, 1 - G.sh))) }); syncPose();
}
// ---------------- opening the approach: skin flap, muscle, burr holes, bone flap, dura ----------------
// The flaps are the atlas's own skin, muscle and skull: the shader keeps only what lies inside the outline and folds or lifts it. Outlines are simplified (a horseshoe for skin, muscle and dura, a round bone flap).
const NATURAL = new Set(['endonasal', 'sublabial', 'transseptal', 'transsphenclivus', 'transoral', 'transmaxclivus', 'medialorbit', 'transmaxorbit', 'transcervical']);
const TO_SINUS = new Set(['transcallosal', 'postcallosal', 'antfrontal', 'postcortical', 'occtent']), DURA_UP = new Set(['sci', 'suboccipital']); // where Rhoton bases the dural flap (pp. 666, 677, 686, 694, 696); elsewhere it follows the skin flap
const ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
let OPN = null; // geometry of the current approach's opening
function opening(a) {
  if (OPN && OPN.id === a.id) return OPN;
  const n = a.d, e = a.entry, flat = v => { const q = sub(v, mul(n, dot(v, n))); return len(q) < 0.3 ? null : norm(q); }, side = Math.sign(e[0]) || 1;
  const B = (Math.abs(n[2]) > 0.8 ? flat([side, 0, 0]) : flat([0, e[1] > 0 && Math.abs(n[1]) < 0.8 ? 0.6 : 0, -1])) || flat([1, 0, 0]), BD = (TO_SINUS.has(a.id) ? flat([-side, 0, 0]) : DURA_UP.has(a.id) ? flat([0, 0, 1]) : null) || B;
  const type = a.kind === 'burr' ? 'burr' : a.kind === 'crani' ? 'flap' : NATURAL.has(a.id) ? 'natural' : 'drill', R = type === 'burr' ? 7 : type === 'natural' ? Math.max(10, a.r * 1.4) : openR(a);
  const X = cross(a.din, B), at = (x, y, t) => add(e, add(add(mul(X, x), mul(B, y)), mul(a.din, t))), Rs = type === 'burr' ? 14 : R + 9, Rm = type === 'burr' ? 11 : R + 5;
  const near = s => { const p = s.mesh.pos; for (let i = 0; i < p.length; i += 9) { const w = [p[i] - e[0], p[i + 1] - e[1], p[i + 2] - e[2]], t = dot(w, a.din); if (t > -60 && t < 60 && len(sub(w, mul(a.din, t))) < Rs * 1.45) return true; } return false; };
  const outer = S.structs.filter(s => s.mesh && s.layer <= 2 && near(s)), skin = outer.filter(s => s.sys === 'skin'), muscle = outer.filter(s => s.layer === 1), bone = outer.filter(s => s.sys === 'bone');
  const first = (list, x, y) => { const o = at(x, y, -80); let b = null; for (const s of list) { const h = hitMesh(s, { o, d: a.din }); if (h) { const t = dot(sub(h, e), a.din); if (t < 60 && (b == null || t < b)) b = t; } } return b; };
  // inner surface of the skull, read from the MRI labels: the first point inside the head's meninges along each line
  const inside = p => { const id = labAt(p) & 0x7fff; if (id) { const s = S.byLab[id]; return !!s && !['muscle', 'skin', 'eye', 'bone'].includes(s.sys); } const t = tisAt(p); return t === 3 || t === 4; };
  const NR = 13, NA = 48, Rd = R + 3; let dura = null, F = [];
  if (type === 'flap' || type === 'burr') {
    const dep = (x, y) => { for (let t = -10; t < 60; t += 0.5) if (inside(at(x, y, t)) && inside(at(x, y, t + 1.5))) return t; return null; };
    for (let i = 0; i <= NR; i++) F.push(Array.from({ length: NA }, (_, j) => { const r = Rd * i / NR, g = j / NA * 2 * Math.PI; return dep(r * Math.cos(g), r * Math.sin(g)); }));
    const all = F.flat().filter(v => v != null).sort((p, q) => p - q), md = all.length ? all[all.length >> 1] : 18; F = F.map(r => r.map(v => v == null ? md : clamp(v, md - 22, md + 22)));
    const raw = F.map(r => r.slice()); F[0] = F[0].map(() => mean(F[1].map(v => [v, 0, 0]))[0]);
    for (let k = 0; k < 10; k++) F = F.map((r, i) => r.map((v, j) => i === 0 ? F[1].reduce((q, w) => q + w, 0) / NA : (2 * v + r[(j + 1) % NA] + r[(j + NA - 1) % NA] + F[i - 1][j] + (F[i + 1] || r)[j]) / 6));
    let up = 0; F.forEach((r, i) => i && r.forEach((v, j) => { up = Math.max(up, Math.min(3, v - raw[i][j])); })); F = F.map(r => r.map(v => v - 0.8 - up * 0.6));
    const pos = [], idx = []; F.forEach((r, i) => r.forEach((t, j) => { const g = j / NA * 2 * Math.PI, q = Rd * i / NR; pos.push(...at(q * Math.cos(g), q * Math.sin(g), t)); }));
    for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const p = i * NA + j, q = i * NA + (j + 1) % NA; idx.push(p, p + NA, q, q, p + NA, q + NA); }
    const P3 = new Float32Array(pos), I = new Uint16Array(idx); let N3 = vertexNormals(P3, I); if (dot([N3[NA * 6 * 3], N3[NA * 6 * 3 + 1], N3[NA * 6 * 3 + 2]], n) < 0) { for (let i = 0; i < I.length; i += 3) { const q = I[i]; I[i] = I[i + 1]; I[i + 1] = q; } N3 = vertexNormals(P3, I); }
    const c0 = norm([0, 1, 2].map(k => { let q = 0; for (let j = 0; j < NA; j++) q += N3[(NA * 2 + j) * 3 + k]; return q; })); for (let j = 0; j < NA; j++) for (let k = 0; k < 3; k++) { N3[j * 3 + k] = c0[k]; N3[(NA + j) * 3 + k] = (N3[(NA + j) * 3 + k] + c0[k]) / 2; }
    dura = mkMesh(P3, N3, new Uint8Array(P3.length / 3), I);
  }
  const dt = (r, g) => F.length ? F[Math.min(NR, Math.round(r / Rd * NR))][((Math.round(g / 2 / Math.PI * NA) % NA) + NA) % NA] : 20;
  const bone0 = first(bone, 0, 0), boneT = bone0 == null ? Math.max(4, dt(0, 0) - 7) : bone0, holes = type === 'flap' ? [0.785, 2.356, 3.927, 5.498].map(g => { const x = R * Math.cos(g), y = R * Math.sin(g), i = dt(R, g), o = first(bone, x, y); return { x, y, o: o == null || o > i ? i - 6 : o, i: Math.max(i, (o || 0) + 3) }; }) : [];
  const deep = F.length ? Math.max(...F.slice(0, NR).flat()) + 2 : boneT + 12, sh = first(skin, 0, Rs), mh = first(muscle, 0, Rm), rim = Math.max(boneT, ...holes.map(h => h.o));
  const dbs = /stn|gpi|vim/.test(a.id), st = type === 'flap' ? [['skin', 'Skin flap', 2.4], ...(muscle.length ? [['muscle', 'Muscle flap', 1.5]] : []), ['holes', 'Burr holes', 3], ['saw', 'Cutting the bone flap', 2.4], ['lift', 'Lifting the bone flap', 1.8], ['dura', 'Opening the dura', 1.8], ['brain', 'Brain exposed', 0.6], ['way', 'Down to the target', 0.8]]
    : type === 'burr' ? [['skin', 'Skin incision', 1.6], ['hole', 'Drilling the burr hole', 2.2], ['dura', 'Opening the dura', 1], ['pass', dbs ? 'Passing the electrode' : 'Passing the catheter', 2.6]]
    : type === 'drill' ? [['skin', 'Skin flap', 2.4], ...(muscle.length ? [['muscle', 'Muscle flap', 1.5]] : []), ['drill', 'Drilling the bone', 4], ['way', 'Down to the target', 0.8]]
    : [['enter', a.id === 'transcervical' ? 'Incision and retraction' : 'Opening the way in', 2], ['drill', 'Through the bone', 3], ['way', 'Down to the target', 0.8]];
  let s0 = 0; const stages = st.map(([k, name, d]) => { const o = { k, name, a: s0, b: s0 + d }; s0 += d; return o; }), stop = stages.find(x => x.k === 'brain');
  const hb = first(bone, dot(BD, X) * (R + 2), dot(BD, B) * (R + 2)), hd = dt(R - 2, Math.atan2(dot(BD, B), dot(BD, X))); // the dural flap has to roll clear of the bone edge
  if (OPN && OPN.dura) dropMesh(OPN.dura);
  return OPN = { id: a.id, a, type, R, Rs, Rm, B, BD, X, at, skin, muscle, bone, dura, duraT: dt(0, 0), duraTop: F.length ? Math.min(...F.flat()) : 0, hingeD: hd, hingeR: clamp((hd - (hb == null ? hd - 6 : hb) + 2) / 1.85, 3.5, 9), boneT, holes, deep, rim, thick: rim - (mh == null ? rim : mh), hingeS: sh == null ? 0 : sh, hingeM: mh == null ? (sh || 0) + 5 : mh, stages, total: s0, stop: stop ? stop.b : s0, stopAt: stop ? stop.b : s0 };
}
function layerBtns() { if (S.pose) $$('#poseLayers button').forEach(b => b.classList.toggle('on', S.op == null && !(G.key && G.key.olen) && S.depth === +b.dataset.l)); }
function opState(O, p) { // everything the drawing needs, for a moment p on the opening's own clock
  const f = k => { const s = O.stages.find(x => x.k === k); return s ? clamp((p - s.a) / (s.b - s.a), 0, 1) : 0; }, a = O.a, none = { R: 0 }, o = { clear: f('way') > 0 };
  const flap = (R, len, x, cutPart) => ({ R: x > cutPart ? R : 0, len, U: 1, saw: [R, clamp(x / cutPart, 0, 1) * 6.2832], th: ease((x - cutPart) / (1 - cutPart)) * 2.75 });
  if (O.type === 'natural') {
    const r = O.R * ease(f('enter')), L0 = a.L * 0.3, l = L0 + (a.L - 1 - L0) * f('drill'); o.skin = o.muscle = o.bone = { R: r, len: l, U: 0 }; if (f('drill') > 0 && f('drill') < 1) o.tool = [O.at(0, 0, l), 0.35];
    return o;
  }
  const s = f('skin'); o.skin = flap(O.Rs, 45, s, 0.35);
  const m = O.type === 'burr' ? (s >= 0.35 ? 1 : 0) : f('muscle'); o.muscle = O.type === 'burr' ? { R: m ? O.Rm : 0, len: O.boneT + 4, U: 0 } : { ...flap(O.Rm, O.rim + 8, m, 0.2), saw: null };
  if (O.type === 'burr') {
    const h = f('hole'), l = O.boneT - 1 + (O.duraT + 1 - O.boneT) * h; o.bone = { R: h > 0 ? O.R : 0, len: l, U: 0 }; if (h > 0 && h < 1) o.tool = [O.at(0, 0, l), 1.3];
    o.dura = f('dura'); o.showDura = h > 0; o.pass = f('pass');
  } else if (O.type === 'drill') {
    const h = f('drill'), l = O.boneT - 1 + (a.L - O.boneT) * h, g = h * 40; o.bone = { R: h > 0 ? O.R : 0, len: l, U: 0 }; if (h > 0 && h < 1) o.tool = [O.at(O.R * 0.6 * Math.cos(g), O.R * 0.6 * Math.sin(g), l), 1];
  } else {
    const h = f('holes') * 4, w = f('saw'), l = f('lift'), d = f('dura');
    o.bone = { R: l > 0 ? O.R : 0, len: O.deep, U: 0, saw: w > 0 ? [O.R, 0.785 + w * 6.2832, 0.785] : null, holes: O.holes.map((q, i) => [q.x, q.y, h > i ? q.o - 1 + (q.i + 1 - q.o) * clamp((h - i) / 0.85, 0, 1) : -90, 5.5]) };
    const k = Math.floor(h); if (h > 0 && h < 4 && h - k < 0.93) { const q = O.holes[k]; o.tool = [O.at(q.x, q.y, q.o - 1 + (q.i + 1 - q.o) * Math.min(1, (h - k) / 0.85)), 1]; }
    if (w > 0 && w < 1) { const g = 0.785 + w * 6.2832, i = O.holes.map(q => (q.o + q.i) / 2), z = (g - 0.785) / 1.5708, j = Math.floor(z) % 4; o.tool = [O.at(O.R * Math.cos(g), O.R * Math.sin(g), i[j] + (i[(j + 1) % 4] - i[j]) * (z % 1)), 0.45]; }
    o.lift = l; o.past = l > 0; o.gone = ease(d * 1.6); o.dura = d; o.showDura = h > 0;
    if (o.clear) o.bone = { R: O.R, len: a.L - 1, U: 0 };
  }
  if (o.clear) { o.bone.len = a.L - 1; if (O.type === 'drill') o.muscle = { ...o.muscle, len: a.L - 1 }; }
  return o;
}
const outline = O => O.type === 'natural' ? { skin: { R: 0, len: 45, U: 0, ring: O.R } } : { skin: { R: 0, len: 45, U: 1, ring: O.Rs }, rest: { R: 0, len: 45, U: 0, ring: O.R } }; // drawn on like a marker, on whichever layer is showing
function opHides(s) { // surface arteries stay under the closed dura; the scalp's and orbit's small nerves leave with the flaps
  const o = G.op; return (o.showDura && !o.dura && s.sys === 'artery') || (o.past && s.sys === 'nerve' && s.name !== 'Trochlear nerve' && FRONTAL.has(OPN.id) && ORBITAL.test(s.name));
}
function opKey(u, s) { // the part of one structure that has been cut away so far
  const O = OPN, a = O.a, o = G.op, c = o.rest && s.sys !== 'skin' ? (['artery', 'vein', 'nerve'].includes(s.sys) ? null : o.rest) : s.sys === 'skin' ? o.skin : s.layer === 1 ? o.muscle : s.sys === 'bone' ? o.bone : o.clear && s.layer <= 2 ? { R: O.R, len: a.L - 1, U: 0 } : o.past && ['artery', 'vein', 'nerve'].includes(s.sys) ? { R: O.R, len: O.duraTop - 0.5, U: 0 } : null; // o.past: vessels and nerves outside the dura go with the flaps
  gl.uniform1i(u.uKeyOn, c ? 1 : 0); if (!c) return;
  gl.uniform4f(u.uKey, a.entry[0], a.entry[1], a.entry[2], c.R); gl.uniform3fv(u.uKeyDir, a.din); gl.uniform1f(u.uKeyLen, c.len); opEdge(u, O.B, c);
}
function opEdge(u, B, c) {
  gl.uniform3fv(u.uKeyB, B); gl.uniform1i(u.uKeyU, c && c.U ? 1 : 0); const w = c && c.saw; gl.uniform3f(u.uSaw, w ? w[0] : 0, w ? w[1] : 0, w && w[2] || 0);
  gl.uniform1f(u.uRing, c && c.ring || 0); const h = (c && c.holes) || []; for (let i = 0; i < 4; i++) gl.uniform4fv(u['uHole[' + i + ']'], h[i] || [0, 0, -99, 0]);
}
function drill() { // burr, shaft and handle, tip at the origin
  if (G.drill) return G.drill; const ring = (r, z) => Array.from({ length: 20 }, (_, i) => [r * Math.cos(i * Math.PI / 10), r * Math.sin(i * Math.PI / 10), z]);
  return G.drill = loft([[0.3, 0], [2.6, 0.8], [4.4, 3], [5, 5.5], [4.4, 8], [2.4, 10], [2.2, 24], [2.4, 34], [5, 38], [6, 43], [6, 88], [4.5, 98], [2.5, 102]].map(([r, z]) => ring(r, z)));
}
function drawOpening(u) {
  const o = G.op, O = OPN, a = O.a, n = a.d; gl.useProgram(P.p);
  const bend = (hinge, B, rad, th, gather = 1, flat = 1) => { gl.uniform1f(u.uBS, gather); gl.uniform1f(u.uBK, flat); gl.uniform1i(u.uMv, 1); gl.uniform4f(u.uBH, hinge[0], hinge[1], hinge[2], rad); gl.uniform3fv(u.uBF, mul(B, -1)); gl.uniform3fv(u.uBN, n); gl.uniform1f(u.uBT, th); };
  const piece = (list, back) => { gl.uniform1i(u.uInv, 1); gl.uniform3fv(u.uBack, back); for (const s of list) if ((S.ov.get(s.key) ?? 2) === 2) drawS(s, u, 1); };
  if (o.skin && o.skin.R && o.skin.U) { bend(O.at(0, O.Rs, O.hingeS), O.B, 7, o.skin.th); piece(O.skin, [0.74, 0.40, 0.34]); }
  // thick neck muscle is swept aside and flattened, as under a retractor
  if (o.muscle && o.muscle.R && o.muscle.U) { bend(O.at(0, O.Rm, O.hingeM), O.B, 5, o.muscle.th, ...(O.thick > 14 ? [1 - 0.45 * o.muscle.th / 2.75, 1 - (1 - 9 / O.thick) * o.muscle.th / 2.75] : [])); piece(O.muscle, [0.60, 0.26, 0.22]); }
  if (o.lift > 0 && o.gone < 1) { // up off the dura, then aside
    const l1 = ease(o.lift * 2), l2 = ease(o.lift * 2 - 1), an = -0.5 * l1 - 0.35 * l2, k = 1 - o.gone, c = O.at(0, 0, O.boneT), f = mul(O.B, -1), to = add(c, add(mul(n, 26 * l1), mul(f, O.R * 1.9 * l2)));
    const cs = [0, 1, 2].map(i => mul(rotV([+(i === 0), +(i === 1), +(i === 2)], O.X, an), k)), t = sub(to, [0, 1, 2].map(r => cs[0][r] * c[0] + cs[1][r] * c[1] + cs[2][r] * c[2]));
    gl.uniform1i(u.uMv, 2); gl.uniformMatrix4fv(u.uM, false, [...cs[0], 0, ...cs[1], 0, ...cs[2], 0, ...t, 1]); piece(O.bone, [0.62, 0.50, 0.40]);
  }
  gl.uniform1i(u.uInv, 0); gl.uniform1i(u.uMv, 0);
  if (O.dura && o.showDura && !o.clear) {
    const Rd = O.R - 2, own = O.BD !== O.B, th = ease(o.dura) * (own ? 2.6 : 1.8), sheet = () => { gl.bindVertexArray(O.dura.vao); gl.drawElements(gl.TRIANGLES, O.dura.n, O.dura.type, 0); };
    gl.uniform3f(u.uCol, 0.80, 0.72, 0.68); gl.uniform1f(u.uAlpha, 1); gl.uniform1f(u.uSel, 0); gl.uniform1f(u.uAOk, 0); gl.uniform1f(u.uSpec, 0.35); gl.uniform1f(u.uShin, 30); gl.uniform1f(u.uEmis, 0); gl.uniform1i(u.uClipOn, 0); gl.uniform3f(u.uBack, 0.86, 0.80, 0.76);
    const key = R => { gl.uniform1i(u.uKeyOn, 1); gl.uniform4f(u.uKey, a.entry[0], a.entry[1], a.entry[2], R); gl.uniform3fv(u.uKeyDir, a.din); gl.uniform1f(u.uKeyLen, 90); opEdge(u, O.BD, { U: 1 }); };
    key(th > 0.01 ? Rd : 0); sheet(); if (th > 0.01) { gl.uniform1i(u.uInv, 1); bend(add(add(a.entry, mul(O.BD, Rd)), mul(a.din, O.hingeD)), O.BD, own ? O.hingeR : 3.5, th, 1 - ease(o.dura) * (own ? 0.35 : 0.55)); sheet(); gl.uniform1i(u.uInv, 0); gl.uniform1i(u.uMv, 0); }
  }
  gl.uniform3f(u.uBack, 0, 0, 0);
  if (o.tool) {
    const [p, z] = o.tool, zc = norm(add(n, mul(O.hand, 0.85))), xc = norm(cross(O.B, zc)), yc = cross(zc, xc); gl.uniform1i(u.uMv, 2); gl.uniformMatrix4fv(u.uM, false, [...mul(xc, z), 0, ...mul(yc, z), 0, ...mul(zc, Math.max(z, 0.7)), 0, ...p, 1]);
    drawProp(u, drill(), [0.66, 0.70, 0.76]); gl.uniform1i(u.uMv, 0);
  }
}
let opPlay = 0;
function endOp() { cancelAnimationFrame(opPlay); opPlay = 0; S.op = null; G.op = null; G.opClear = false; if (G.passTube) { dropMesh(G.passTube); G.passTube = null; } }
function setOpening(p) {
  const a = S.appr; if (!a) return; const O = opening(a);
  if (S.op == null) { S.keyhole = true; if (S.slice !== 'off') setSlice('off'); closeCorridor(a, 0); }
  S.op = clamp(p, 0, O.total); const o = opState(O, S.op);
  if (o.clear !== !!G.opClear) { if (o.clear) { clearCorridor(a, O.R); S.depth = 0; } else { S.ov.clear(); plainKey(a); } G.opClear = o.clear; afterVis(); }
  if (G.passTube) { dropMesh(G.passTube); G.passTube = null; } if (o.pass > 0) G.passTube = buildTube(add(a.entry, mul(a.d, 40)), add(a.entry, mul(a.din, a.L * o.pass)), 1);
  const tb = norm(add(a.d, mul(tableDir(), 0.6))), hd = norm(cross(upAxis(), tb)); O.hand = norm(sub(hd, mul(a.d, dot(hd, a.d)))); // the hand comes in from the side of the usual view
  G.op = o; layerBtns(); syncOp(); G.need = true; schedule();
}
function openView() { // closer, over the surgeon's shoulder
  const a = S.appr, b = norm(add(a.d, mul(tableDir(), 0.6))); animCam({ b, up: upAxis(), t: add(a.entry, mul(a.din, 12)), dist: Math.max(330, openR(a) * 13) / (1 - G.sh * 0.5) });
}
function playOpening() {
  const a = S.appr; if (!a) return; if (opPlay) { cancelAnimationFrame(opPlay); opPlay = 0; syncOp(); return; }
  if (!S.pose) setPose(poseOf(a.id)); const O = opening(a), end = S.op == null || S.op < O.stopAt - 0.01 ? O.stopAt : O.total;
  if (S.op == null || S.op >= O.total - 0.01) { const sc = S.scope; setOpening(0); if (!sc) openView(); return playFrom(O, O.stopAt); } playFrom(O, end);
}
function playFrom(O, end) {
  let last = performance.now(); const step = () => { const now = performance.now(), d = Math.min(0.2, (now - last) / 1000); last = now; const id = S.appr && S.appr.id; if (id !== O.id || S.op == null) { opPlay = 0; return; }
    setOpening(Math.min(end, S.op + d)); if (S.op < end) opPlay = requestAnimationFrame(step); else { opPlay = 0; syncOp(); } };
  opPlay = requestAnimationFrame(step); syncOp();
}
function syncOp() {
  const a = S.appr, on = !!a && !!S.pose; document.body.dataset.op = on ? S.op != null ? '2' : '1' : ''; if (!on) return; const O = opening(a), sl = $('#opPos');
  sl.max = O.total; sl.value = S.op || 0; const s = S.op == null ? null : O.stages.find(x => S.op <= x.b + 1e-6) || O.stages[O.stages.length - 1];
  $('#opName').textContent = s ? S.op === 0 ? 'Skin' : s.name : 'Open it step by step'; $('#opPlay').textContent = opPlay ? '❚❚' : '▶'; $('#opPlay').setAttribute('aria-label', opPlay ? 'Pause' : 'Play the opening');
}
$('#opPlay').addEventListener('click', playOpening);
$('#opPos').addEventListener('input', e => { const v = +e.target.value, first = S.op == null; if (opPlay) { cancelAnimationFrame(opPlay); opPlay = 0; } setOpening(v); if (first && !S.scope) openView(); });
$('#poseLayers').innerHTML = KB.LAYERS.map((n, i) => `<button data-l="${i}">${n}</button>`).join('');
$$('#poseLayers button').forEach(b => b.addEventListener('click', () => { leaveScope(); setDepth(+b.dataset.l); if (G.cam.dist > 700 || (S.appr && G.key && G.cam.dist < 200)) animCam({ b: G.cam.b, up: upAxis(), t: [0, -12, 0], dist: 640 / (1 - G.sh * 0.6) }); }));
function compass() { // which way the head points, where the floor is, and what the microscope is doing
  const v = camVecs(), P2 = d => [dot(d, v.right) * 27, -dot(d, v.up) * 27, dot(d, v.fwd)];
  const ax = [['R', [1, 0, 0]], ['L', [-1, 0, 0]], ['A', [0, 1, 0]], ['P', [0, -1, 0]], ['S', [0, 0, 1]], ['I', [0, 0, -1]]].map(([n, d]) => [n, P2(d)]).sort((a, b) => b[1][2] - a[1][2]);
  let h = ax.map(([n, q]) => { const o = (0.95 - 0.6 * (q[2] + 1) / 2).toFixed(2); return `<line x1="0" y1="0" x2="${q[0].toFixed(1)}" y2="${q[1].toFixed(1)}" stroke="#dfe5ee" stroke-width="1.3" opacity="${o}"/><circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="6.500" fill="#1b212b" stroke="#dfe5ee" stroke-opacity="${o}"/><text x="${q[0].toFixed(1)}" y="${q[1].toFixed(1)}" fill="#fff" opacity="${o}">${n}</text>`; }).join('');
  if (S.pose) { const M = poseM(S.pose), f = P2(toHead(M, [0, 0, -1])), l = Math.hypot(f[0], f[1]); if (l > 5) { const x = f[0] / l, y = f[1] / l; h += `<path d="M${(x * 41).toFixed(1)} ${(y * 41).toFixed(1)}L${(x * 34 - y * 4).toFixed(1)} ${(y * 34 + x * 4).toFixed(1)}L${(x * 34 + y * 4).toFixed(1)} ${(y * 34 - x * 4).toFixed(1)}z" fill="#ffb35c"/>`; } }
  $('#compass').innerHTML = h;
  if (S.scope && S.appr && S.pose) {
    const a = S.appr, b = G.cam.b, off = Math.acos(clamp(dot(b, a.d), -1, 1)) / RAD, vert = Math.acos(clamp(toRoom(poseM(S.pose), b)[2], -1, 1)) / RAD; S.scopeB = b;
    const r = G.key ? G.key.r : a.r, ok = Math.tan(Math.min(off, 89) * RAD) * a.L <= r;
    $('#scopeinfo').innerHTML = `Microscope ${vert.toFixed(0)}° from vertical · ${off < 1 ? 'on the planned line' : off.toFixed(0) + '° off the planned line'} · <b class="${ok ? '' : 'bad'}">${ok ? 'Target inside the opening' : 'Past the edge of the opening'}</b>`;
  }
}
$('#poseSeg').innerHTML = Object.entries(KB.POSES).map(([k, [n]]) => `<button data-k="${k}">${n}</button>`).join('');
$$('#poseSeg button').forEach(b => b.addEventListener('click', () => { tableView(mkPose(KB.POSES[b.dataset.k][1])); }));
$('#poseBtn').addEventListener('click', () => { if (S.pose) poseOff(); else tableView(); });
$('#poseOff').addEventListener('click', () => poseOff());
function poseOff() { setPose(null); closePops(); if (S.appr) { closeCorridor(S.appr, 2); overview(); } else animCam({ yaw: 0.55, pitch: 0.2, up: [0, 0, 1], dist: 440, t: [0, -14, -14] }); }
$$('#poseActs button').forEach(b => b.addEventListener('click', () => { const k = b.dataset.p; if (k === 'table') tableView(); else scopeView(); }));
$('#poseUsual').addEventListener('click', () => { setPose(poseOf(S.appr.id)); if (S.scope) scopeView(); else tableView(); });
PZ.forEach((k, i) => $('#pz' + i).addEventListener('input', e => { const had = S.pose, p = { ...(had || (S.appr ? poseOf(S.appr.id) : mkPose(KB.POSES.supine[1]))) }, v = +e.target.value; p[k] = v; if (k === 'turn') p.body = clamp(p.body, v - TWIST, v + TWIST); if (k === 'body') p.turn = clamp(p.turn, v - TWIST, v + TWIST); if (had) setPose(p); else tableView(p); }));
$$('#views button[data-r]').forEach(b => { let iv = 0; const r = +b.dataset.r, stop = () => { clearInterval(iv); iv = 0; };
  if (!r) { b.addEventListener('click', () => animCam({ b: G.cam.b, up: S.scope ? scopeUp(S.pose, poseM(S.pose)) : upAxis() })); return; }
  const go = () => { cancelAnimationFrame(camAnim); if (camJump) camJump(); roll(r * 0.035); G.need = true; schedule(); };
  b.addEventListener('pointerdown', () => { go(); iv = setInterval(go, 40); }); ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => b.addEventListener(t, stop)); b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }); });

// ---------------- quiz ----------------
function renderQuiz() {
  const el = $('#side'), Q = S.quiz;
  el.innerHTML = `<h2>Anatomy quiz</h2>
   <div class="seg2" id="qm"><button data-m="name" class="${Q.mode === 'name' ? 'on' : ''}">Name it</button><button data-m="find" class="${Q.mode === 'find' ? 'on' : ''}">Find it</button></div>
   <div class="chips" style="margin-top:10px" id="qp">${KB.QUIZ.map(([k, n]) => `<button class="chip" style="${Q.pool === k ? 'border-color:var(--acc);color:var(--ink)' : ''}" data-p="${k}">${esc(n)}</button>`).join('')}</div>
   <div class="stats"><div><span class="big">${Q.score}/${Q.n}</span><small>Score</small></div><div><span class="big">${Q.streak}</span><small>Streak</small></div><div><span class="big">${Q.best}</span><small>Best streak</small></div></div>
   <div class="card" id="qcard"></div>`;
  el.querySelectorAll('#qm button').forEach(b => b.onclick = () => { Q.mode = b.dataset.m; Q.cur = null; renderQuiz(); nextQ(); setSheet(Q.mode === 'name' ? 'half' : 'peek'); });
  el.querySelectorAll('#qp button').forEach(b => b.onclick = () => { Q.pool = b.dataset.p; Q.cur = null; renderQuiz(); nextQ(); });
  if (!Q.cur) nextQ(); else renderQCard();
}
function pool() { const f = KB.QUIZ.find(x => x[0] === S.quiz.pool)[2]; return S.structs.filter(s => s.mesh && f(s) && (s.vox == null || s.vox > 120) && s.sys !== 'skin' && !/unsegmented|^part of/i.test(s.raw || '')); }
function nextQ() {
  const Q = S.quiz, P = pool(); if (!P.length) return;
  Q.cur = P[Math.floor(Math.random() * P.length)]; Q.answered = false;
  const same = P.filter(s => s.name !== Q.cur.name && s.sys === Q.cur.sys), other = P.filter(s => s.name !== Q.cur.name);
  const names = new Set([Q.cur.name]); const src = same.length >= 3 ? same : other;
  while (names.size < 4 && names.size < src.length + 1) names.add(src[Math.floor(Math.random() * src.length)].name);
  Q.opts = [...names].sort(() => Math.random() - 0.5);
  if (Q.mode === 'name') { pushUndo(); S.ov.clear(); S.iso = null; S.depth = Math.min(Q.cur.layer, 5); $('#depth').value = S.depth; S.ov.set(Q.cur.key, 2); afterVis(); aimAt(Q.cur); setCross(Q.cur.c); }
  S.sel = null; renderQCard(); G.need = true; schedule();
}
function renderQCard() {
  const Q = S.quiz, el = $('#qcard'); if (!el || !Q.cur) return; const s = Q.cur;
  if (Q.mode === 'name') {
    el.innerHTML = `<p class="note qhint">Name the highlighted structure (glowing in 3D, at the MRI crosshair).</p><div class="opts">${Q.opts.map(n => `<button data-n="${esc(n)}" class="${Q.answered ? (n === s.name ? 'ok' : (n === Q.pick ? 'no' : '')) : ''}">${esc(n)}</button>`).join('')}</div>${Q.answered ? fb() : ''}`;
    el.querySelectorAll('.opts button').forEach(b => b.onclick = () => { if (Q.answered) return; Q.pick = b.dataset.n; score(Q.pick === s.name); renderQuiz(); });
  } else {
    el.innerHTML = `<p class="note">${TAP} it in 3D or on any MRI view.</p><h2>${esc(s.full)}</h2>${Q.answered ? fb() : ''}`;
  }
  const nb = el.querySelector('#nq'); if (nb) nb.onclick = () => { nextQ(); $('#side').scrollTop = 0; setSheet(Q.mode === 'name' ? 'half' : 'peek'); };
  renderGrip();
  function fb() { const [d] = s.info; return `<p>${Q.lastOk ? '<b style="color:var(--ok)">Correct.</b>' : `<b style="color:var(--bad)">Not quite.</b> ${Q.mode === 'find' && Q.clicked ? 'You picked ' + esc(Q.clicked) + '. ' : ''}It is the <b>${esc(s.full)}</b>.`}</p>${d ? `<p class="note">${esc(d)}</p>` : ''}<button id="nq" class="on">Next question</button>`; }
}
function score(ok) { const Q = S.quiz; Q.answered = true; Q.lastOk = ok; Q.n++; if (ok) { Q.score++; Q.streak++; if (Q.streak > Q.best) { Q.best = Q.streak; saveQ(); } } else Q.streak = 0; }
function quizAnswer(s) {
  const Q = S.quiz; if (Q.answered || !Q.cur) return;
  const ok = s === Q.cur || (s.name === Q.cur.name && s.side === Q.cur.side); Q.clicked = s.full; score(ok);
  S.sel = Q.cur; ensureVisible(Q.cur); focusOn(Q.cur, true); setCross(Q.cur.c); renderQuiz(); setSheet('half');
}

// ---------------- boot ----------------
async function boot() {
  try {
    showProg('Loading the atlas');
    const atlas = await (await fetch('data/atlas.json')).json();
    S.dims = atlas.dims; S.O = atlas.origin;
    S.labCol = [[0, 0, 0]]; atlas.labels.forEach(L => S.labCol[L.id] = L.rgb);
    // SPL structures
    for (const L of atlas.labels) {
      const pr = KB.pretty(L.name), cls = KB.spl(L.v, L.name);
      const s = addStruct({ key: L.id, lab: L.id, v: L.v, raw: L.name, name: pr.base, side: pr.side, sys: cls.sys, lobe: cls.lobe, layer: cls.layer, rgb: L.rgb, src: 'spl' });
      S.byLab[L.id] = s;
    }
    addStruct({ key: 'head', name: 'Skin of head and neck', side: '', sys: 'skin', src: 'head', raw: 'skin' });
    const plan = atlas.labels.map(L => ({ key: L.id, ids: [L.id], step: (L.v === 2 || L.v === 41 || (L.v >= 4000 && !(L.v >= 4011 && L.v <= 4028))) ? 2 : 1 }));
    plan.push({ key: 'head', head: true, step: 2 });
    prog.meshTotal = plan.length + 1;
    const w = newWorker(), w2 = newWorker();
    const labBuf = await fetchBuf('data/lab.png');
    const labReady = new Promise((res, rej) => {
      w.onmessage = e => {
        const m = e.data;
        if (m.cmd === 'lab') { S.lab = new Uint16Array(m.lab); res(); }
        else if (m.cmd === 'stats') { S.bb = new Int32Array(m.bb); const cnt = new Int32Array(m.cnt); for (const s of S.structs) if (s.lab) s.vox = cnt[s.lab]; }
        else if (m.cmd === 'mesh') { gotMesh(m); prog.meshes = m.done; showProg(`Building surfaces · ${m.done} of ${m.total}`); building(m.done, m.total); }
        else if (m.cmd === 'done') { w.terminate(); prog.meshes = prog.meshTotal; building(1, 1); if (S.tab === 'anatomy') renderTree(); else if (S.tab === 'quiz' && !S.quiz.cur) renderQuiz(); }
        else if (m.cmd === 'error') rej(new Error(m.msg));
      };
    });
    w.postMessage({ cmd: 'mesh', buf: labBuf, dims: S.dims, origin: S.O, nIds: atlas.labels.length, plan }, [labBuf]);
    const [bpj, planJ, bpBuf, t1b, tisb, t2b] = await Promise.all([fetch('data/bp3d.json').then(r => r.json()), fetch('data/plan.json').then(r => r.json()), fetchBuf('data/bp3d.png'), fetchBuf('data/t1.png'), fetchBuf('data/tis.png'), LITE ? null : fetchBuf('data/t2.png')]);
    const [bp, t1, tis, t2] = await Promise.all([decodeIn(w2, bpBuf, 'bp'), decodeIn(w2, t1b, 't1'), decodeIn(w2, tisb, 'tis'), t2b ? decodeIn(w2, t2b, 't2') : null]);
    S.plan = planJ; S.tis = tis; S.LM = {}; planJ.landmarks.forEach(l => S.LM[l.key] = l);
    w2.terminate();
    S.t1 = t1; S.t2 = t2;
    loadBP3D(bpj, bp);
    await labReady;
    upload3D();
    S.loaded = true; finish();
  } catch (err) { console.error(err); lmsg.textContent = 'Could not load: ' + err.message; }
}
function building(a, b) { const el = $('#tip2'); if (!el) return; el.style.display = a < b ? 'block' : 'none'; el.textContent = `Building 3D surfaces · ${a} of ${b}`; }
let finished = 0;
function finish() { if (++finished < 1) return; $('#load').style.display = 'none'; renderSide(); renderTicks(); initDone(); }
function gotMesh(m) {
  const s = S.byKey.get(m.key); if (!s) return;
  const pos = new Float32Array(m.pos), nrm = new Float32Array(m.nrm), ao = new Uint8Array(m.ao), idx = new Uint32Array(m.idx);
  s.mesh = mkMesh(pos, nrm, ao, idx); bounds(s);
  G.need = true; schedule();
}
function bounds(s) {
  const p = s.mesh.pos, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < p.length; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; cx += x; cy += y; cz += z; if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (z < b[2]) b[2] = z; if (x > b[3]) b[3] = x; if (y > b[4]) b[4] = y; if (z > b[5]) b[5] = z; }
  const n = p.length / 3; s.bb = b; s.c = [cx / n, cy / n, cz / n];
}
function loadBP3D(j, bytes) {
  const buf = bytes.buffer;
  for (const m of j.meshes) {
    const q = new Uint16Array(buf, bytes.byteOffset + m.o, m.nv * 3), pos = new Float32Array(m.nv * 3);
    for (let i = 0; i < q.length; i++) pos[i] = j.lo[i % 3] + q[i] * j.sc[i % 3];
    const io = m.o + m.nv * 6, idx = m.u32 ? new Uint32Array(buf.slice(bytes.byteOffset + io, bytes.byteOffset + io + m.nt * 12)) : new Uint16Array(buf.slice(bytes.byteOffset + io, bytes.byteOffset + io + m.nt * 6));
    const raw = m.name; let side = /^left /i.test(raw) ? 'L' : /^right /i.test(raw) ? 'R' : ''; if (!side) side = / left /i.test(raw) ? 'L' : / right /i.test(raw) ? 'R' : '';
    let name = raw.replace(/\b(left|right) /gi, '').trim(); name = name.charAt(0).toUpperCase() + name.slice(1);
    const sys = { bone: 'bone', teeth: 'bone', artery: 'artery', nerve: 'nerve', dura: 'dura', eye: 'eye', vein: 'vein', ear: 'ear' }[m.g];
    const s = addStruct({ key: 'bp:' + raw, name, side, sys, src: m.s || 'bp3d', raw });
    if (m.g === 'dura') s.defGhost = true, s.ghostA = 0.35;
    s.pend = { pos, idx };
  }
}
function faceOut(p, I) { // some traced surfaces are wound inside-out: a negative volume gives them away
  let v = 0; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3; v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]); }
  if (v < 0) for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
}
// The skull is fitted to this head, so in places it comes out a millimetre or two proud of the scalp. Those points are set back under the skin.
function tuckUnderSkin(p) {
  let n = 0; for (let i = 0; i < p.length; i += 3) {
    const v = [p[i], p[i + 1], p[i + 2]]; if (v[2] < S.O[2] + 4) continue; const o = norm(sub(v, [0, -10, clamp(v[2], -40, 10)]));
    for (let k = 0; k <= 32; k++) { const q = add(v, mul(o, 2 - k * 0.5)); if (labAt(q)) { if (k) { p[i] = q[0] - o[0] * 2; p[i + 1] = q[1] - o[1] * 2; p[i + 2] = q[2] - o[2] * 2; n++; } break; } }
  } return n;
}
function upload3D() {
  for (const s of S.structs) if (s.pend) { const { pos, idx } = s.pend; faceOut(pos, idx); if (S.lab && s.sys === 'bone') S.tucked = (S.tucked || 0) + tuckUnderSkin(pos); s.mesh = mkMesh(pos, vertexNormals(pos, idx), new Uint8Array(pos.length / 3), idx); bounds(s); s.pend = null; }
  // MRI volume texture for the 3D slice
  G.volTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, G.volTex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, S.dims[0], S.dims[1], S.dims[2], 0, gl.RED, gl.UNSIGNED_BYTE, S.t1);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, p, gl.CLAMP_TO_EDGE);
  G.need = true; schedule();
}
function initDone() {
  initMV(); const ac = [0, 0, 0]; setCross(ac);
  window.NA = { S, G, opening, setOpening, playOpening, setDepth,  KB, gl, cv, draw, pickPass, capHit, hitMesh, rayAt, camVecs, lookFrom, setPose, poseM, tableView, scopeView, roll, orbit, tanFov, structAt, mode, openApproach, setSlice, clearCorridor, minor, openR, schedule, buildTube };
}
renderTicks(); resize(); showMode(); setView('split'); placeSearch(); boot();
}
