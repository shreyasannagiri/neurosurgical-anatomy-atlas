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
// How living tissue moves. Each structure belongs to one bank of a fissure or sulcus and moves as a whole, so no gyrus is ever split;
// where a spatula lies on it the surface is pressed flat against the blade. The brain also beats with the pulse.
const TISSUE = `
uniform vec3 uRO, uRD, uRE; uniform vec4 uRA, uRB, uRC; uniform vec2 uRG;
// uRA: middle of the gap, (free), bank (1 or -1 whole, 2 between two banks, 3 lies on the one moving bank, 0 still), opening radius. uRB: depth reached, limit for surface vessels, beat, how far under the cortex
// uRC: face of the + blade, face of the - blade, half its width, depth of its tip. uRG: how far each bank moves
vec3 tissue(vec3 p){
  vec3 d=p-uRO; float t=dot(d,uRD); vec3 q=d-t*uRD, o=vec3(0.0); float y=dot(q,uRE), R=uRA.w, m=uRA.z; vec3 X=q-y*uRE;
  if(m!=0.0&&uRG.x+uRG.y>0.0){ float k=m==1.0||m==3.0?1.0:m==-1.0?-1.0:(y>=uRA.x?1.0:-1.0), D=k>0.0?uRG.x:uRG.y, lx=length(X);
    if(m==2.0) D*=smoothstep(0.0,6.0,abs(y-uRA.x)); if(m==3.0) D*=smoothstep(-3.0,5.0,y-uRA.x);
    float zf=1.0-smoothstep(uRB.x-5.0,uRB.x+9.0,t); if(uRB.y>0.0) zf*=1.0-smoothstep(uRB.y-8.0,uRB.y,t);
    float a=max(k*y,0.0)/(2.0*R), yn=k*y+D*exp(-a*a)*exp(-lx*lx/(1.9*R*R))*zf;
    if(abs(m)==1.0&&D>0.0){ float f=(k>0.0?uRC.x:uRC.y)+uRB.w+0.02*lx*lx, e=yn-f, w=(1.0-smoothstep(uRC.z+3.0,uRC.z+13.0,lx))*(1.0-smoothstep(uRC.w,uRC.w+12.0,t)); yn=mix(yn,f+0.5*(e+sqrt(e*e+1.2))+1.3*(exp(min(e,0.0)/14.0)-1.0)+0.4,w); }
    o+=uRE*(k*yn-y); }
  if(uRB.z!=0.0) o-=uRD*uRB.z*exp(-dot(q,q)/(2.4*R*R))*exp(-max(t,0.0)/40.0);
  return o; }`;
const VS = `#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in float aO;
uniform mat4 uVP, uM; uniform int uMv; uniform vec4 uBH; uniform vec3 uBF, uBN; uniform float uBT, uBS, uBK; uniform vec4 uPush; uniform vec3 uPushV;
${TISSUE}
out vec3 vP; out vec3 vN; out float vO; out vec3 vW;
void main(){ vP=aP; vO=aO; vec3 w=aP, n=aN;
  if(uMv==1){ // a soft flap rolled back over its hinge: uBH hinge and roll radius, uBF into the flap, uBN outward, uBT how far
    vec3 d=aP-uBH.xyz; float s=dot(d,uBF), k0=dot(d,uBN); if(s>0.0){ vec3 x=d-dot(d,uBF)*uBF-k0*uBN; float k=uBK<0.0 ? (k0<0.0 ? mix(k0,uBK*(1.0-exp(-k0/uBK)),min(1.0,s/3.0)) : k0) : k0*mix(1.0,uBK,min(1.0,s/15.0)); // below zero: thick muscle is squashed to that depth
    float th=min(s/uBH.w,uBT), e=(s-uBH.w*th)*uBS; vec3 f=uBF*cos(th)+uBN*sin(th), m=uBN*cos(th)-uBF*sin(th);
    w=uBH.xyz+x+uBF*uBH.w*sin(th)+uBN*uBH.w*(1.0-cos(th))+f*e+m*k; float a=dot(aN,uBF), b=dot(aN,uBN); n=aN-a*uBF-b*uBN+a*f+b*m; } }
  else if(uMv==2){ w=(uM*vec4(aP,1.0)).xyz; n=mat3(uM)*aN; }
  if(uRA.w>0.0){ vec3 o0=tissue(aP); w+=o0; if(uRA.z!=0.0&&uRG.x+uRG.y>0.0&&dot(o0,o0)>0.02){ vec3 n0=normalize(aN), a=normalize(cross(n0,abs(n0.z)<0.8?vec3(0,0,1):vec3(1,0,0))), b=cross(n0,a);
    vec3 m=cross(0.7*a+tissue(aP+0.7*a)-o0,0.7*b+tissue(aP+0.7*b)-o0); float l=length(m); if(l>0.02) n=normalize(mix(n0,m/l,smoothstep(0.02,0.10,l))); } }
  if(uPush.w>0.0){ vec3 d=aP-uPush.xyz; w+=uPushV*exp(-dot(d,d)/(uPush.w*uPush.w)); } // skin gives under a blade
  vN=n; vW=w; gl_Position=uVP*vec4(w,1.0); }`;
const CUT = `
uniform vec4 uClip; uniform int uClipOn; uniform vec4 uKey; uniform vec3 uKeyDir; uniform float uKeyLen; uniform int uKeyOn;
uniform vec3 uKeyB; uniform int uKeyU, uInv; uniform vec3 uSaw; uniform vec4 uHole[4], uTilt[4]; // uTilt: slope of the skull at each burr hole, and the depth of its ledge
bool cut(vec3 p){
  if(uClipOn==1 && dot(vec4(p,1.0),uClip)>0.0) return true;
  if(uKeyOn==1){ vec3 d=p-uKey.xyz; float t=dot(d,uKeyDir); vec3 q=d-t*uKeyDir; float y=dot(q,uKeyB), x=dot(q,cross(uKeyDir,uKeyB));
    float r=uKeyU==1&&y>0.0 ? max(abs(x),y) : length(q); bool on=t>-80.0&&t<uKeyLen;
    if(uKeyU==2){ // the dura under intact bone: seen only through the burr holes and the saw cut
      for(int i=0;i<4;i++) if(uHole[i].z>-80.0&&distance(vec2(x,y),uHole[i].xy)<uHole[i].w) return false;
      float g=atan(y,x); g+=g<uSaw.z?6.2831853:0.0; return !(uSaw.x>0.0&&abs(r-uSaw.x)<1.0&&g<uSaw.y); }
    if((on&&r<uKey.w)!=(uInv==1)) return true;
    if(uSaw.x>0.0&&on&&abs(r-uSaw.x)<0.95&&!(uKeyU==1&&y>uSaw.x-1.5)){ float g=atan(y,x); g+=g<uSaw.z?6.2831853:0.0; if(g<uSaw.y) return true; }
    for(int i=0;i<4;i++) if(uHole[i].w>0.0&&t>-80.0){ vec2 q2=vec2(x,y)-uHole[i].xy; float t2=t-dot(q2,uTilt[i].xy); if(t2<uHole[i].z&&length(q2)<uHole[i].w*(t2<uTilt[i].z?1.0:0.77)) return true; } }
  return false; }`;
const FS = `#version 300 es
precision highp float;
in vec3 vP; in vec3 vN; in float vO; in vec3 vW;
uniform vec3 uEye, uCol, uL1, uL2, uBack; uniform vec4 uPick; uniform float uAlpha, uSel, uAOk, uSpec, uShin, uEmis, uRing, uMetal, uInk; uniform vec4 uSpot; uniform vec3 uSpotD, uFib; uniform int uTis;
${CUT}${TISSUE}
float h3(vec3 p){ p=fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float ns(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float vein(vec3 p, float w){ float a=ns(p)*0.7+ns(p*2.3+7.0)*0.3; return 1.0-smoothstep(0.0,w,abs(a-0.5)); }
out vec4 o;
void main(){
  if(cut(vP)) discard;
  if(uPick.w>0.0){ o=uPick.w<1.5?vec4(uPick.rgb,1.0):vec4(((uPick.w<2.5?vP:vW)-uPick.xyz)/(uPick.w<2.5?256.0:512.0),1.0); return; } // what is under a tap: which structure, or where
  vec3 N=normalize(vN); vec3 V=normalize(uEye-vW); bool back=!gl_FrontFacing; if(back) N=-N;
  vec3 K=uCol, Kb=uBack; float wet=1.0;
  if(uTis>0){ // surface detail while operating: 1 scalp, 2 muscle, 3 bone, 4 dura, 5 brain, 7 cut brain, 8 cotton
    float a=ns(vP*0.32), b=ns(vP*1.3), h=0.0, hb=0.0;
    if(uTis==1){ h=ns(vP*4.2)*0.05; K*=0.95+0.08*a; float g=ns(vP*0.75)*0.6+ns(vP*2.0)*0.4; Kb=mix(uBack,vec3(0.90,0.66,0.40),smoothstep(0.52,0.76,g)*0.42); Kb=mix(Kb,vec3(0.52,0.07,0.07),0.75*vein(vP*0.16,0.035)); Kb*=0.86+0.24*b; hb=g*0.32; }
    else if(uTis==2){ vec3 q=vP-dot(vP,uFib)*uFib*0.94; float f=ns(q*2.1)*0.6+ns(q*5.0)*0.4; K=uCol*(0.48+0.72*f); K=mix(K,vec3(0.86,0.74,0.64),0.35*smoothstep(0.66,0.84,ns(q*1.1))); Kb=uBack*(0.62+0.72*f); h=hb=f*0.8; wet=1.6; }
    else if(uTis==3){ K*=vec3(1.04,0.955,0.86)*(0.90+0.13*a+0.06*b); K=mix(K,vec3(0.70,0.18,0.13),0.55*smoothstep(0.84,0.97,ns(vP*1.15+9.0)*0.8+ns(vP*0.16)*0.32)); K=mix(K,vec3(0.72,0.30,0.22),0.30*smoothstep(0.55,0.85,ns(vP*0.55))*smoothstep(0.45,0.8,b)); h=ns(vP*2.6)*0.08; Kb=mix(uBack,vec3(0.70,0.40,0.30),0.6*b); }
    else if(uTis==4){ K*=0.88+0.18*a; K=mix(K,vec3(0.62,0.13,0.13),0.80*vein(vP*0.085,0.022)); K=mix(K,vec3(0.72,0.30,0.28),0.45*vein(vP*0.23+3.0,0.03)); Kb*=0.9+0.15*b; h=hb=ns(vP*1.1)*0.09; wet=1.5; if(uKeyU==2){ bool in4=false; vec3 d=vP-uKey.xyz; vec2 q=vec2(dot(d,cross(uKeyDir,uKeyB)),dot(d,uKeyB)); for(int i=0;i<4;i++) if(uHole[i].z>-80.0&&distance(q,uHole[i].xy)<uHole[i].w) in4=true; if(!in4){ K=vec3(0.36,0.04,0.04); wet=2.5; } } }
    else if(uTis==5){ K=mix(uCol,vec3(0.96,0.62,0.54),0.55)*(0.88+0.18*a); K=mix(K,vec3(0.74,0.10,0.10),0.72*vein(vP*0.19,0.022)); K=mix(K,vec3(0.78,0.22,0.20),0.55*vein(vP*0.5+5.0,0.045)); K=mix(K,vec3(0.40,0.12,0.22),0.75*vein(vP*0.075+11.0,0.012)); h=b*0.12; wet=2.4; }
    else if(uTis==7){ K=vO<0.25?mix(vec3(0.74,0.52,0.48),vec3(0.90,0.80,0.71),smoothstep(0.08,0.25,vO)):mix(vec3(0.90,0.80,0.71),vec3(0.80,0.58,0.55),smoothstep(0.5,1.0,vO)); K*=0.84+0.2*b; K=mix(K,vec3(0.55,0.08,0.08),0.7*smoothstep(0.80,0.86,ns(vP*1.7))); Kb=K; h=hb=b*0.12; wet=1.6; }
    else if(uTis==9){ K=mix(K,vec3(0.44,0.05,0.04),0.35+0.45*b); wet=2.0; }
    else if(uTis==8){ float w=0.5+0.5*sin(dot(vP,vec3(5.1,3.7,4.3))); K*=0.86+0.16*w; h=w*0.12; wet=0.2; }
    h=back?hb:h; vec3 dx=dFdx(vW), dy=dFdy(vW), r1=cross(dy,N), r2=cross(N,dx); float dt=dot(dx,r1); vec3 g=sign(dt)*(dFdx(h)*r1+dFdy(h)*r2); vec3 M=abs(dt)*N-g; if(dot(M,M)>1e-12) N=normalize(M);
    if(uTis==3) for(int i=0;i<4;i++) if(uHole[i].w>0.0&&uHole[i].z>-80.0&&uKeyOn==1){ vec3 d=vP-uKey.xyz; vec2 q=vec2(dot(d,cross(uKeyDir,uKeyB)),dot(d,uKeyB)); float e=(distance(q,uHole[i].xy)-uHole[i].w)*(0.6+0.8*a); if(e<4.5) K=mix(K,vec3(0.50,0.09,0.07),0.62*(1.0-smoothstep(0.0,4.5,e))); }
    if(uTis==3&&uKeyOn==1&&uSaw.x>0.0){ vec3 d=vP-uKey.xyz; float y=dot(d,uKeyB), x=dot(d,cross(uKeyDir,uKeyB)), g2=atan(y,x); g2+=g2<uSaw.z?6.2831853:0.0; if(g2>=uSaw.y&&abs(length(vec2(x,y))-uSaw.x)<0.42+0.25*b) K=mix(K,vec3(0.32,0.12,0.50),0.8); else if(g2<uSaw.y) K=mix(K,vec3(0.58,0.16,0.12),0.55*(1.0-smoothstep(0.8,2.6,abs(length(vec2(x,y))-uSaw.x)*(0.7+0.6*b)))); } }
  float occ=vO; float ao=mix(1.0, clamp(1.38-occ*1.15,0.30,1.0), uAOk);
  float d1=max(dot(N,uL1),0.0), d2=max(dot(N,uL2),0.0);
  float hemi=0.5+0.5*N.z;
  vec3 amb=mix(vec3(0.17,0.16,0.18),vec3(0.36,0.37,0.42),hemi);
  vec3 H=normalize(uL1+V); float sp=pow(max(dot(N,H),0.0),uShin)*uSpec*wet;
  float fr=pow(1.0-max(dot(N,V),0.0),3.0);
  vec3 c=K*(amb*ao + vec3(1.0,0.96,0.92)*d1*(0.30+0.70*ao)*0.95 + vec3(0.55,0.65,0.85)*d2*0.30) + vec3(sp)*ao + fr*0.10*uCol;
  if(back) c=uBack.x>0.0 ? Kb*(amb*0.9+vec3(1.0,0.96,0.92)*d1*0.8+vec3(0.55,0.65,0.85)*d2*0.25)+vec3(sp)*0.8*float(uTis>0) : uKeyOn==1 ? uCol*vec3(0.70,0.57,0.47)*(0.75+0.25*d1) : uCol*vec3(0.42,0.36,0.36);
  c=mix(c, vec3(1.0,0.82,0.28), uSel*0.42) + uSel*fr*vec3(1.0,0.75,0.2)*0.6 + uCol*uEmis;
  if(uClipOn==1){ float dd=max(0.0,-dot(vec4(vP,1.0),uClip)); c*=mix(1.0,0.30,smoothstep(4.0,105.0,dd)); }
  if(uMetal>0.0){ // polished metal: a few soft lamps and a dark room mirrored in it
    vec3 R=reflect(-V,N); float up=0.5+0.5*dot(R,uL1), l1=smoothstep(0.80,0.95,dot(R,uL1)), l2=smoothstep(0.72,0.92,dot(R,uL2)), band=smoothstep(0.30,0.36,up)*(1.0-smoothstep(0.44,0.62,up));
    vec3 m=uCol*(0.13+0.50*up*up+0.30*band+0.16*d1)+mix(uCol,vec3(1.0),0.45)*(1.05*l1+0.38*l2)+fr*vec3(0.30,0.34,0.40); c=mix(c,m,uMetal); }
  if(uSpot.w>0.0){ vec3 d=vW-uSpot.xyz; d-=dot(d,uSpotD)*uSpotD; float q=dot(d,d); c*=mix(1.0,0.32+0.66*exp(-q/10500.0),uSpot.w); } // the operating light
  if(uKeyOn==1&&uRing>0.0){ vec3 d=vP-uKey.xyz; float t=dot(d,uKeyDir); vec3 q=d-t*uKeyDir; float y=dot(q,uKeyB), r=uKeyU==1&&y>0.0?max(abs(dot(q,cross(uKeyDir,uKeyB))),y):length(q); if(uInk>0.0){ float x=dot(q,cross(uKeyDir,uKeyB)), g=atan(y,x), w=abs(r-uRing)/mix(0.35,1.5,smoothstep(0.02,0.5,uInk-atan(y,x)-(atan(y,x)<2.3561?6.2831853:0.0))); g+=g<2.3561?6.2831853:0.0; if(t>-60.0&&t<45.0&&w<1.35&&g<uInk&&y<uRing-1.0) c=mix(c,mix(vec3(0.34,0.02,0.03),c*vec3(1.0,0.62,0.58),smoothstep(0.3,1.3,w)),0.95); }
    else if(t>-60.0&&t<45.0&&abs(r-uRing)<0.75) c=mix(c,vec3(0.10,0.86,0.72),0.9); }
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
$('#poseMore').addEventListener('click', () => { const w = $('#posebox').classList.toggle('wide'); $('#poseMore').textContent = w ? 'Less' : 'Adjust'; fitPose(); schedule(); });
function resize() {
  const r = cv.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2) * (G.touching && G.slow ? 0.6 : 1);
  if (r.width < 2 || r.height < 2) return;
  const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; G.need = true; fitPose(); }
  G.W = W; G.H = H;
}
function mkMesh(pos, nrm, ao, idx) {
  const vao = gl.createVertexArray(), bufs = []; gl.bindVertexArray(vao);
  const b = (data, loc, n, type, normd) => { const buf = gl.createBuffer(); bufs.push(buf); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, type, normd, 0, 0); };
  b(pos, 0, 3, gl.FLOAT, false); b(nrm, 1, 3, gl.FLOAT, false); b(ao, 2, 1, gl.UNSIGNED_BYTE, true);
  const ib = gl.createBuffer(); bufs.push(ib); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, bufs, n: idx.length, type: idx instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, pos, idx };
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
function undo() { if (G.noSp) { G.noSp = false; G.need = true; schedule(); return; } const u = S.undo.pop(); if (!u) { toast('Nothing to undo'); return; } S.ov = u.ov; S.iso = u.iso; S.depth = u.depth; $('#depth').value = S.depth; afterVis(); }
function setOv(keys, m) { pushUndo(); for (const k of keys) S.ov.set(k, m); afterVis(); }
function isolate(keys) { pushUndo(); S.iso = new Set(keys); afterVis(); toast(LITE ? 'Isolated. Tap undo or the + button to bring the rest back.' : 'Isolated. Use “Show everything” or Ctrl Z to bring the rest back.'); }
function showAll() { G.noSp = false; pushUndo(); S.ov.clear(); S.iso = null; afterVis(); }
function afterVis() { renderTicks(); layerBtns(); G.need = true; schedule(); if (S.tab === 'anatomy') renderTree(); }

// ---------------- rendering ----------------
let raf = 0; function schedule() { if (!raf) raf = requestAnimationFrame(frame); }
function frame() {
  raf = 0;
  // if this device cannot keep up while a finger is moving, draw fewer pixels until it lifts
  if (G.touching && !G.slow) { const now = performance.now(), dt = now - (G.lastF || 0); G.lastF = now; if (dt < 400) { G.ema = (G.ema || 16) * 0.8 + dt * 0.2; if (++G.nF > 12 && G.ema > 45) G.slow = true; } }
  const live = S.op != null && G.op && G.op.beats && !still(); if (live) { const t = performance.now() / 1000, c = (t * 1.15) % 1; G.beat = 0.75 * (Math.exp(-Math.pow((c - 0.18) / 0.10, 2)) + 0.45 * Math.exp(-Math.pow((c - 0.46) / 0.13, 2))) + 0.45 * Math.sin(t * 1.5); G.amp = (G.amp ?? 1) + ((performance.now() - (G.lastPt || -1e9) < 5000 && !opPlay ? 0 : 1) - (G.amp ?? 1)) * 0.14; G.beat *= G.amp > 0.01 ? G.amp : 0; if (!opPlay && performance.now() - (G.lastAct || 0) < 45000 && !document.hidden) { clearTimeout(G.beatT); G.beatT = setTimeout(() => { G.soft = G.amp > 0.01; schedule(); }, G.amp > 0.01 ? 33 : 300); } } else G.beat = 0;
  resize(); if (G.need || G.soft) { if (G.need) G.pickOK = false; G.need = G.soft = false; draw(); compass(); } placePin(); placeLandmarks(); }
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
  { const on = S.op != null && G.op && S.appr, e = on ? S.appr.entry : [0, 0, 0]; gl.uniform4f(u.uSpot, e[0], e[1], e[2], on ? ease(S.op / 0.8) : 0); gl.uniform3fv(u.uSpotD, on ? S.appr.d : [0, 0, 1]); gl.uniform1f(u.uMetal, 0); }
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
  if (S.pose && S.appr) drawClamp(u);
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
  if (xr && xr.mesh && !(S.op != null && G.op && (xr.layer <= 2 || ['cortex', 'wm', 'cereb'].includes(xr.sys)))) { // while operating, only for what lies deep: a glowing lobe would hide the field
    gl.useProgram(PX.p); if (S.op != null && G.op && OPN) setTissue(PX.u, 0, ...tisOf(xr)); else setTissue(PX.u); gl.uniformMatrix4fv(PX.u.uVP, false, G.vp); gl.uniform3fv(PX.u.uEye, v.eye); gl.uniform3f(PX.u.uCol, 1, 0.83, 0.3);
    cutUniforms(PX.u, xr);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE); gl.depthMask(false); gl.depthFunc(gl.GREATER);
    gl.bindVertexArray(xr.mesh.vao); gl.drawElements(gl.TRIANGLES, xr.mesh.n, xr.mesh.type, 0);
    gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND);
  }
  if (S.op == null) drawCrossMarker();
  gl.bindVertexArray(null);
}
const VESSEL = new Set(['artery', 'vein']), STILL = new Set(['nerve', 'eye', 'ear', 'bone', 'muscle', 'skin', 'dura', 'brainstem']);
function setTissue(u, tis = 0, bank = null, limit = 0, back = 0) { // bank: null still, 0 only beats, otherwise the side of the gap it belongs to
  gl.uniform1i(u.uTis, tis); if (bank == null || !G.op || !OPN) { gl.uniform4f(u.uRA, 0, 0, 0, 0); gl.uniform2f(u.uRG, 0, 0); return; } const T = OPN.ret, O = OPN, a = O.a, r = T ? G.op.ret || 0 : 0;
  gl.uniform3fv(u.uRO, a.entry); gl.uniform3fv(u.uRD, a.din); gl.uniform3fv(u.uRE, T ? T.e : O.B); gl.uniform4f(u.uRA, T ? T.mid : 0, 0, r > 0 ? bank : 0, O.R); gl.uniform4f(u.uRB, O.duraT + (a.L - O.duraT) * Math.min(1, 0.4 + 0.6 * r), limit, G.beat || 0, back);
  if (T) { gl.uniform2f(u.uRG, T.D[0] * r, T.D[1] * r); gl.uniform4f(u.uRC, T.f[0] - T.D[0] * (1 - r), T.f[1] - T.D[1] * (1 - r), T.w / 2, T.tip - (T.tip - O.duraT) * 0.8 * (1 - r)); }
}
function tisOf(s) { // [side of the gap, depth limit, how far under the cortex]
  const T = OPN.ret, own = T && T.bank.get(s), v = VESSEL.has(s.sys), shut = G.op.showDura && !G.op.duraOpen && !(G.op.ret > 0);
  return [own ? own : STILL.has(s.sys) || s === OPN.pic || /sinus/i.test(s.name) ? null : shut || !T || !v ? 0 : T.D[1] ? 2 : 3, v ? Math.min(OPN.duraT + 26, OPN.a.L - 6) : 0, own && s.sys !== 'cortex' && !(s.sys === 'cereb' && !/white|nucle/i.test(s.name)) ? 2.6 : 0];
}
function moved(p, s) { // where a point of a structure lies while the brain is retracted: the same rule as TISSUE, without the pulse
  if (S.op == null || !G.op || !OPN || !OPN.ret || !(G.op.ret > 0)) return p; const O = OPN, a = O.a, T = O.ret, r = G.op.ret, [m, lim, back] = tisOf(s); if (!m) return p;
  const ss = (l, h, x) => { x = clamp((x - l) / (h - l), 0, 1); return x * x * (3 - 2 * x); }, d = sub(p, a.entry), t = dot(d, a.din), q = sub(d, mul(a.din, t)), y = dot(q, T.e), lx = len(sub(q, mul(T.e, y))), k = m === 1 || m === 3 ? 1 : m === -1 ? -1 : y >= T.mid ? 1 : -1, i = k > 0 ? 0 : 1; let D = T.D[i] * r;
  if (m === 2) D *= ss(0, 6, Math.abs(y - T.mid)); if (m === 3) D *= ss(-3, 5, y - T.mid); const z = O.duraT + (a.L - O.duraT) * Math.min(1, 0.4 + 0.6 * r); let zf = 1 - ss(z - 5, z + 9, t); if (lim > 0) zf *= 1 - ss(lim - 8, lim, t);
  const g = Math.max(k * y, 0) / (2 * O.R); let yn = k * y + D * Math.exp(-g * g) * Math.exp(-lx * lx / (1.9 * O.R * O.R)) * zf;
  if (Math.abs(m) === 1 && D > 0) { const f = T.f[i] - T.D[i] * (1 - r) + back + 0.02 * lx * lx, e = yn - f, tip = T.tip - (T.tip - O.duraT) * 0.8 * (1 - r), w = (1 - ss(T.w / 2 + 3, T.w / 2 + 13, lx)) * (1 - ss(tip, tip + 12, t)), v = f + 0.5 * (e + Math.sqrt(e * e + 1.2)) + 1.3 * (Math.exp(Math.min(e, 0) / 14) - 1) + 0.4; yn += (v - yn) * w; }
  return add(p, mul(T.e, k * yn - y));
}
function drawS(s, u, alpha) { if (G.picking) pickId(u, G.picking.get(s) || 0);
  if (S.op != null && G.op && OPN) { const t = S.colour === 'atlas' ? 0 : s.sys === 'skin' ? 1 : s.layer === 1 ? 2 : s.sys === 'bone' ? 3 : s.layer > 2 && !VESSEL.has(s.sys) && !STILL.has(s.sys) && s.sys !== 'vent' ? 5 : 0, v = VESSEL.has(s.sys); if (t === 2) gl.uniform3fv(u.uFib, OPN.B);
    setTissue(u, t, ...tisOf(s));
    const p = s.sys === 'skin' && G.op.press; gl.uniform4f(u.uPush, ...(p ? [...p.p, p.r] : [0, 0, 0, 0])); if (p) gl.uniform3fv(u.uPushV, p.v); } else { setTissue(u); gl.uniform4f(u.uPush, 0, 0, 0, 0); }
  const col = S.colour === 'atlas' ? s.atl : s.nat;
  gl.uniform3fv(u.uCol, col); gl.uniform1f(u.uAlpha, alpha);
  const hl = (S.sel === s ? 1 : 0) || (S.tab === 'quiz' && S.quiz.cur === s && S.quiz.mode === 'name' ? 1 : 0);
  gl.uniform1f(u.uSel, hl ? 1 : (S.hover === s ? 0.35 : 0));
  gl.uniform1f(u.uAOk, G.clip && raised(s) ? s.aok * 0.35 : G.key && G.key.olen && S.keyhole ? s.aok * 0.5 : s.aok); gl.uniform1f(u.uSpec, S.op != null && s.layer > 2 ? s.spec[0] * 1.8 + 0.12 : s.spec[0]); gl.uniform1f(u.uShin, s.spec[1]); gl.uniform1f(u.uEmis, 0);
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
  gl.useProgram(P.p); setTissue(u); gl.uniform4f(u.uPush, 0, 0, 0, 0); gl.uniform3fv(u.uCol, col); gl.uniform1f(u.uAlpha, 1); gl.uniform1f(u.uSel, 0); gl.uniform1f(u.uAOk, 0); gl.uniform1f(u.uSpec, 0.08); gl.uniform1f(u.uShin, 12); gl.uniform1f(u.uEmis, 0);
  gl.uniform1i(u.uClipOn, 0); gl.uniform1i(u.uKeyOn, 0); gl.bindVertexArray(T.vao); gl.drawElements(gl.TRIANGLES, T.n, T.type, 0);
}
function drawTube(u, T, col) {
  gl.useProgram(P.p); setTissue(u); gl.uniform4f(u.uPush, 0, 0, 0, 0); gl.uniform3fv(u.uCol, col); gl.uniform1f(u.uAlpha, 1); gl.uniform1f(u.uSel, 0); gl.uniform1f(u.uAOk, 0); gl.uniform1f(u.uSpec, 0.5); gl.uniform1f(u.uShin, 40); gl.uniform1f(u.uEmis, 0.35);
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
const THINGS = [], pickId = (u, id) => { if (G.pickAt) gl.uniform4f(u.uPick, ...G.pickAt); else gl.uniform4f(u.uPick, (id & 255) / 255, ((id >> 8) & 255) / 255, 0, 1); }, thingId = n => { if (!n) return 0; let i = THINGS.indexOf(n); if (i < 0) i = THINGS.push(n) - 1; return 50000 + i; };
function opPass() { // while operating, a tap looks through exactly what is on the screen: moved brain, folded flaps and instruments included
  const u = P.u, any = S.structs.filter(s => s.mesh && mode(s) === 2 && !opHides(s)); gl.useProgram(P.p); gl.uniformMatrix4fv(u.uVP, false, G.vp); gl.uniform1i(u.uMv, 0); gl.uniform1i(u.uInv, 0); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
  G.picking = new Map(any.map((s, i) => [s, i + 1])); for (const s of S.structs) if (s.mesh && !G.picking.has(s) && mode(s) === 2) G.picking.set(s, any.push(s));
  try { for (const s of any) if (!opHides(s)) drawS(s, u, 1); TH = ''; if (S.pose && G.body && S.appr.entry[2] > -108) { pickId(u, 0); drawProp(u, G.body, [0, 0, 0]); } if (S.pose && S.appr) { TH = 'Head clamp and retractor arm'; drawClamp(u); TH = ''; } drawOpening(u); }
  finally { G.picking = null; TH = ''; gl.useProgram(P.p); gl.uniform4f(u.uPick, 0, 0, 0, 0); }
  return any;
}
function opPoint(px, py) { // the tapped spot: p in the head as scanned, w where it lies now
  const r = cv.getBoundingClientRect(), k = G.pickW / r.width, x = clamp(Math.floor(px * k), 0, G.pickW - 1), y = clamp(Math.floor((1 - py / r.height) * G.pickH), 0, G.pickH - 1), out = new Uint8Array(4), get = at => { G.pickAt = at; gl.bindFramebuffer(gl.FRAMEBUFFER, G.pickFB); gl.viewport(0, 0, G.pickW, G.pickH); gl.enable(gl.SCISSOR_TEST); gl.scissor(x, y, 1, 1); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); opPass(); gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out); gl.disable(gl.SCISSOR_TEST); G.pickAt = null; return out[3] ? [0, 1, 2].map(i => out[i] / 255 * (at[3] < 2.5 ? 256 : 512) + at[i]) : null; };
  const c = S.dims.map((d, i) => S.O[i] + d / 2), p = get([...c.map(v => v - 128), 2]), w = get([...c.map(v => v - 256), 3]); G.pickOK = false; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null); gl.viewport(0, 0, G.W, G.H); if (!p || !w) return null; const ray = rayAt(px, py); return { p, w: add(ray.o, mul(ray.d, dot(sub(w, ray.o), ray.d))) };
}
function pickPass() { // draws every structure in its own flat colour; leaves that buffer bound
  ensurePick(); if (G.pickOK) { gl.bindFramebuffer(gl.FRAMEBUFFER, G.pickFB); return G.pickAny; } G.pickOK = true; // nothing has moved since the last look
  gl.bindFramebuffer(gl.FRAMEBUFFER, G.pickFB); gl.viewport(0, 0, G.pickW, G.pickH);
  gl.clearColor(0, 0, 0, 0); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
  if (S.op != null && G.op && OPN && !G.clip) return G.pickAny = opPass();
  gl.useProgram(PP.p); gl.uniformMatrix4fv(PP.u.uVP, false, G.vp);
  const list = S.structs.filter(s => s.mesh && mode(s) === 2 && !(G.clip && FLUID(s)));
  const any = list.length ? list : S.structs.filter(s => s.mesh && mode(s) === 1);
  any.forEach((s, i) => { const id = i + 1; gl.uniform3f(PP.u.uId, (id & 255) / 255, ((id >> 8) & 255) / 255, ((id >> 16) & 255) / 255); cutUniforms(PP.u, s); gl.bindVertexArray(s.mesh.vao); gl.drawElements(gl.TRIANGLES, s.mesh.n, s.mesh.type, 0); });
  if (G.clip && list.length && G.labTex) { const at = new Map(any.map((s, i) => [s, i + 1])); stencilCaps(true, (s, u) => { const id = at.get(s); gl.uniform3f(u.uFill, (id & 255) / 255, ((id >> 8) & 255) / 255, 128 / 255); }); } // blue 128 marks a filled cut face
  return G.pickAny = any;
}
function pickMesh(px, py, touch) { // css px; a touch also catches thin vessels and nerves right beside the finger
  if (!G.vp) return null;
  const any = pickPass(), r = cv.getBoundingClientRect();
  const k = G.pickW / r.width, x = clamp(Math.floor(px * k), 0, G.pickW - 1), y = clamp(Math.floor((1 - py / r.height) * G.pickH), 0, G.pickH - 1);
  const R = Math.round((touch ? 14 : S.op != null ? 5 : 0) * k), n = 2 * R + 1, out = new Uint8Array(4 * n * n);
  gl.readPixels(x - R, y - R, n, n, gl.RGBA, gl.UNSIGNED_BYTE, out);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null);
  gl.viewport(0, 0, G.W, G.H);
  const at = i => { const id = out[i] + (out[i + 1] << 8); return id >= 50000 ? { thing: THINGS[id - 50000] } : id ? any[id - 1] || null : null; };
  G.pickCap = out[4 * (R * n + R) + 2] >= 128;
  const mid = at(4 * (R * n + R)), thin = s => s.sys === 'artery' || s.sys === 'nerve' || s.sys === 'vein';
  const goal = S.tab === 'quiz' && S.quiz.mode === 'find' && S.quiz.cur, near = s => goal ? thin(s) === thin(goal) : thin(s); // in the quiz, favour the kind of structure asked for
  if (!R || (mid && near(mid))) return mid;
  let best = null, bd = 1e9; const lim = (!touch ? 5 : mid ? mid.thing ? 3 : 6 : 14) * k;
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
  const an = anchorOf(s), q = project(s.anchor && s.anchorW ? an : moved(an, s)); if (!q) { pin.style.display = 'none'; return; }
  pin.style.display = 'block';
  const dot_ = pin.querySelector('.dot'), lbl = pin.querySelector('.lbl'), ln = $('#pinline');
  dot_.style.left = q[0] + 'px'; dot_.style.top = q[1] + 'px';
  lbl.textContent = s.full; const R = cv.getBoundingClientRect(), lx = Math.max(16, Math.min(q[0] + 40, R.width - lbl.offsetWidth - 6)), ly = Math.max(q[1] - 46, 26); // kept inside the picture
  lbl.style.left = (lx - 14) + 'px'; lbl.style.top = (ly + 30) + 'px';
  ln.setAttribute('x1', q[0]); ln.setAttribute('y1', q[1]); ln.setAttribute('x2', lx); ln.setAttribute('y2', ly + 6);
}

// ---------------- 3D interaction ----------------
{
  const pts = new Map(); let drag = null, lastTap = 0, hoverT = 0;
  cv.addEventListener('contextmenu', e => e.preventDefault());
  ['pointerdown', 'wheel'].forEach(t => cv.addEventListener(t, () => { G.opCam = false; G.lastPt = G.lastAct = performance.now(); if (S.op != null) { G.need = true; schedule(); } }, { passive: true })); // taking hold of the view stops the guided camera
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
    drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, b: G.cam.b, u: G.cam.u, ref: G.cam.ref, t: G.cam.t.slice(), dist: G.cam.dist, roll: e.altKey, touch: e.pointerType !== 'mouse', pan: e.shiftKey || e.button === 2 || e.button === 1, moved: 0, pinch: null };
    cancelAnimationFrame(camAnim); camJump = null; if (drag.touch) { G.touching = true; G.lastF = 0; G.nF = 0; G.ema = 16; }
    if (pts.size === 2) { const [a, b] = [...pts.values()]; drag.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), dist: G.cam.dist, mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2, t: G.cam.t.slice(), a: Math.atan2(b[1] - a[1], b[0] - a[0]), u: G.cam.u, ref: G.cam.ref, tw: false }; }
  });
  cv.addEventListener('pointermove', e => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (!drag) { const now = performance.now(); if (now - hoverT > 70 && e.pointerType === 'mouse' && !opPlay) { hoverT = now; G.lastPt = G.lastAct = now; const r = cv.getBoundingClientRect(); const s = pick(e.clientX - r.left, e.clientY - r.top), hs = s && s.thing ? null : s; if (hs !== S.hover) { S.hover = hs; G.soft = true; schedule(); } const tip = $('#tip'); if (s && s !== S.sel) { tip.style.display = 'block'; tip.textContent = s.full || s.thing; tip.style.left = (e.clientX - r.left + 14) + 'px'; tip.style.top = (e.clientY - r.top + 12) + 'px'; } else tip.style.display = 'none'; } return; }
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
      if (s && !s.thing && now - lastTap < 320) focusOn(s); else clickStruct(s, x, y);
      lastTap = now;
    }
    if (!pts.size) { drag = null; if (G.touching) { G.touching = false; if (G.slow) { G.need = true; schedule(); } } }
    else if (drag) { const [q] = [...pts.values()]; Object.assign(drag, { x: q[0], y: q[1], sx: q[0], sy: q[1], b: G.cam.b, u: G.cam.u, ref: G.cam.ref, roll: false, t: G.cam.t.slice(), pinch: null, moved: 99 }); } // one finger left after a pinch: carry on from here
  };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  cv.addEventListener('pointerleave', () => { if (S.hover) { S.hover = null; G.soft = true; schedule(); } $('#tip').style.display = 'none'; });
  cv.addEventListener('wheel', e => { e.preventDefault(); if (S.slice !== 'off' && !e.ctrlKey && !e.metaKey) { moveCut(clamp(e.deltaY * (e.deltaMode ? 1 : 0.035), -4, 4)); return; } G.cam.dist = clamp(G.cam.dist * Math.exp(e.deltaY * (e.ctrlKey ? 0.008 : 0.0012)), 60, 1200); G.need = true; schedule(); }, { passive: false });
}
function clickStruct(s, x, y) {
  if (S.tab === 'quiz' && S.quiz.mode === 'find') { if (s) quizAnswer(s); return; }
  if (!s) { if (S.tool === 'select') select(null); return; }
  if (s.thing) { if (S.tool !== 'select' && /spatula|Cotton|Retractor arm/.test(s.thing)) { G.noSp = true; G.need = true; schedule(); toast('Retractors hidden; the brain stays open. Undo brings them back.'); } else toast(s.thing); return; }
  if (S.tool === 'hide') { setOv([s.key], 0); toast(`${s.full} hidden`); return; }
  if (S.tool === 'fade') { setOv([s.key], 1); return; }
  if (S.tool === 'isolate') { isolate([s.key]); select(s); return; }
  if (S.op != null && G.op && OPN && !G.clip) { const q = opPoint(x, y), d = rayAt(x, y).d; let p = q && q.p; if (p) for (const k of [0.8, 1.6, 2.6, 0, 4]) { const z = add(q.p, mul(d, k)); if (structAt(z) === s) { p = z; break; } } // the MRI gets the spot as scanned, the label stays where the tissue is now
    const on = q && len(sub(moved(q.p, s), q.w)) < 6; s.anchor = on ? q.p : q ? q.w : null; s.anchorW = !!q && !on; select(s, p, true); return; }
  s.anchorW = false; const hp = G.pickPt || hitMesh(s, rayAt(x, y)) || nearestPoint(s, rayAt(x, y));
  s.anchor = hp;
  select(s, hp ? G.pickPt || add(hp, mul(rayAt(x, y).d, 0.8)) : null, true);
}
function select(s, crossPt, hold) {
  if (S.sel && S.sel !== s) S.sel.anchor = null;
  S.sel = s;
  if (s) { const p = crossPt || s.c; if (p) setCross(p, hold); if (S.tab === 'approach' && isPort()) grip.querySelector('span').textContent = 'Selected: ' + s.full; }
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
function clearCorridor(a, r, stop = 5, whole = false) {
  const pic = structAt(a.target); S.ghostPeel = false; S.ov.clear(); S.iso = null; S.depth = 2;
  for (const s of S.structs) {
    if (!s.mesh) continue;
    if (s.sys === 'dura' || minor(s) || (FRONTAL.has(a.id) && s.sys === 'nerve' && s.name !== 'Trochlear nerve' && ORBITAL.test(s.name))) { S.ov.set(s.key, 0); continue; }
    if (whole || s === pic || ['artery', 'vein', 'nerve', 'ear', 'eye', 'bone', 'muscle', 'skin', 'brainstem'].includes(s.sys)) continue;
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
function dropMesh(m) { if (!m) return; gl.deleteVertexArray(m.vao); (m.bufs || []).forEach(b => gl.deleteBuffer(b)); m.bufs = null; }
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
// Where the brain opens, for each approach: which structures lie on each bank of the fissure or sulcus, and how far they must move to clear the way.
// Two spatulas for a fissure, one to lift a lobe off the skull base, falx or tentorium (Rhoton pp. 45-47).
const SYLVIAN = new Set(['pterional', 'orbitozygomatic', 'transcavernous']), LOBE = { temporal: /tempor|fusiform|parahippocampal|ambiens/i, insula: /insula/i, medial: /superior frontal|cingulate|paracentral|rectus/i, spl: /superior parietal|precuneus|paracentral|cuneus|cingul|calcarine/i, low: /inferior temporal|fusiform|parahippocampal|ambiens/i, floor: /fusiform|parahippocampal|ambiens/i };
function banks(a, O) {
  const { R, side } = O, id = a.id, up = [0, 0, 1], mine = s => s.mid[0] * side > -1, ctx = s => s.sys === 'cortex', cbl = s => s.sys === 'cereb', cer = s => ctx(s) || s.sys === 'wm', isT = s => LOBE.temporal.test(s.name), isI = s => LOBE.insula.test(s.name);
  let e, of, split = null, fis;
  if (SYLVIAN.has(id)) { e = up; fis = 'Sylvian fissure'; of = s => !mine(s) ? 0 : ctx(s) ? isI(s) ? 0 : isT(s) ? -1 : 1 : s.sys === 'wm' ? 2 : s.sys === 'limbic' ? -1 : 0; }
  else if (id === 'antcortical') { e = [side, -0.2, -0.3]; fis = 'superior frontal sulcus'; of = s => mine(s) && ctx(s) && !isT(s) && !isI(s) ? LOBE.medial.test(s.name) ? -1 : 1 : 0; split = /white|callos/i; }
  else if (id === 'postcortical') { e = [side, 0, -0.3]; fis = 'intraparietal sulcus'; of = s => mine(s) && ctx(s) && !isT(s) && !isI(s) ? LOBE.spl.test(s.name) ? -1 : 1 : 0; split = /white|callos/i; }
  else if (id === 'sah' || id === 'anttemporal') { e = up; fis = 'inferior temporal sulcus'; of = s => mine(s) && ctx(s) && !isI(s) ? LOBE.low.test(s.name) ? -1 : 1 : 0; split = /cerebral white/i; }
  else if (id === 'subtempchoroidal') { e = up; fis = 'occipitotemporal sulcus'; of = s => mine(s) && ctx(s) && !isI(s) && !LOBE.floor.test(s.name) ? 1 : 0; split = /cerebral white/i; }
  else if (/callosal|occtent/.test(id)) { e = [side, 0, id === 'occtent' ? 0.5 : 0]; fis = 'interhemispheric fissure'; of = s => mine(s) && cer(s) ? 1 : 0; split = id === 'occtent' ? null : /callos/i; }
  else if (/subtemporal|middlefossa|antpetrosal/.test(id)) { e = up; fis = 'floor of the middle fossa'; of = s => mine(s) && (cer(s) || s.sys === 'limbic') ? 1 : 0; }
  else if (/frontal|transbasal/.test(id)) { e = up; fis = 'floor of the anterior fossa'; const two = /transbasal|extfrontal/.test(id); of = s => (two || mine(s)) && cer(s) && !(ctx(s) && (isT(s) || isI(s))) ? 1 : 0; }
  else if (id === 'suboccipital') { e = [1, 0, 0]; fis = 'cerebellomedullary fissure'; of = s => cbl(s) && !/vermis\)/.test(s.name) ? s.mid[0] > 0 ? 1 : -1 : cbl(s) && /paravermis/.test(s.name) ? s.mid[0] > 0 ? 1 : -1 : 0; }
  else if (id === 'sci') { e = [0, 0, -1]; fis = 'underside of the tentorium'; of = s => cbl(s) ? 1 : 0; }
  else { e = { presigmoid: [0, -1, 0.2], retrosigmoid: [-side, -0.6, 0], suprameatal: [-side, -0.6, 0] }[id] || [-side, 0, 0.6]; fis = 'cerebellar surface'; of = s => s.mid[0] * side > -6 && (cbl(s) || (id === 'presigmoid' && ctx(s) && (isT(s) || /occipital|lingual/i.test(s.name)))) ? 1 : 0; }
  let tip = Math.min(a.L * 0.8, O.duraT + 40); e = O.flat(e) || O.B; const x = cross(a.din, e), w = clamp(R * 0.62, 7, 15), rc = clamp(R * 0.32, 5.5, 8.5), bank = new Map(), Y = [[], []], cut = [], top = [O.duraT, O.duraT];
  for (const s of S.structs) { if (!s.mesh) continue; const p = s.mesh.pos; if (!s.mid) { const m = [0, 0, 0]; let n = 0; for (let i = 0; i < p.length; i += 30) { m[0] += p[i]; m[1] += p[i + 1]; m[2] += p[i + 2]; n++; } s.mid = m.map(v => v / n); } if (split && (s.sys === 'wm' || s.sys === 'tracts') && split.test(s.name) && (s.sys === 'tracts' || mine(s))) cut.push(s); const k = of(s); if (!k) continue; bank.set(s, k); if (Math.abs(k) !== 1 || s.sys === 'wm' || s.sys === 'limbic') continue;
    for (let i = 0; i < p.length; i += 3) { const v = [p[i] - a.entry[0], p[i + 1] - a.entry[1], p[i + 2] - a.entry[2]], t = dot(v, a.din); if (Math.abs(dot(v, x)) < w / 2 + 2 && t > O.duraT - 18 && k * dot(v, e) > -6 && k * dot(v, e) < R + 3) top[k > 0 ? 0 : 1] = Math.min(top[k > 0 ? 0 : 1], t); if (t < O.duraT || t > tip + 4 || Math.abs(dot(v, x)) > w / 2 + 1) continue; const y = k * dot(v, e); if (y < 2.2 * R) Y[k > 0 ? 0 : 1].push(y); } }
  const f = [rc, rc], D = [0, 0]; Y.forEach((l, i) => { if (!l.length) return; l.sort((p, q) => p - q); const y = l[Math.floor(l.length * 0.08)]; f[i] = clamp(y + 2, rc, R * 0.8); D[i] = clamp(f[i] - y, 2, 24); });
  for (const s of S.structs) { if (!s.mesh || cut.includes(s) || !['cortex', 'wm', 'limbic', 'basal', 'thal', 'hypo', 'brainstem', 'cereb'].includes(s.sys)) continue; const b = bank.get(s); if (b && b !== 2) continue; const p = s.mesh.pos; // the blade stops above anything that stays put
    for (let i = 0; i < p.length; i += 3) { const v = [p[i] - a.entry[0], p[i + 1] - a.entry[1], p[i + 2] - a.entry[2]], t = dot(v, a.din); if (t < O.duraT + 4 || t > tip + 1.5 || Math.abs(dot(v, x)) > w / 2) continue; const y = dot(v, e); if ((Y[0].length && y > f[0] - 3.5 && y < f[0] + 0.5) || (Y[1].length && -y > f[1] - 3.5 && -y < f[1] + 0.5)) tip = Math.max(O.duraT + 8, t - 1.5); } }
  const both = Y[1].length > 0, e0 = Y[0].length ? f[0] - D[0] : 0, e1 = both ? D[1] - f[1] : 0; return { e, x, both, f, D, w, tip, top, bank, cut, fis, mid: both ? (e0 + e1) / 2 : e0 };
}
function opening(a) {
  if (OPN && OPN.id === a.id && OPN.whole === !!G.built) return OPN; // rebuilt once every surface has loaded
  const n = a.d, e = a.entry, flat = v => { const q = sub(v, mul(n, dot(v, n))); return len(q) < 0.3 ? null : norm(q); }, side = Math.sign(e[0]) || 1;
  const B = (Math.abs(n[2]) > 0.8 ? flat([side, 0, 0]) : flat([0, e[1] > 0 && Math.abs(n[1]) < 0.8 ? 0.6 : 0, -1])) || flat([1, 0, 0]), BD = (TO_SINUS.has(a.id) ? flat([-side, 0, 0]) : DURA_UP.has(a.id) ? flat([0, 0, 1]) : null) || B;
  const type = a.kind === 'burr' ? 'burr' : a.kind === 'crani' ? 'flap' : NATURAL.has(a.id) ? 'natural' : 'drill', R = type === 'burr' ? 7 : type === 'natural' ? Math.max(10, a.r * 1.4) : openR(a);
  const X = cross(a.din, B), at = (x, y, t) => add(e, add(add(mul(X, x), mul(B, y)), mul(a.din, t))), Rs = type === 'burr' ? 15 : R + (type === 'flap' ? 11.5 : 9), Rm = type === 'burr' ? 12 : R + 6;
  const near = s => { const p = s.mesh.pos; for (let i = 0; i < p.length; i += 9) { const w = [p[i] - e[0], p[i + 1] - e[1], p[i + 2] - e[2]], t = dot(w, a.din); if (t > -60 && t < 60 && len(sub(w, mul(a.din, t))) < Rs * 1.45) return true; } return false; };
  const outer = S.structs.filter(s => s.mesh && s.layer <= 2 && near(s)), skin = outer.filter(s => s.sys === 'skin'), muscle = outer.filter(s => s.layer === 1), bone = outer.filter(s => s.sys === 'bone');
  const first = (list, x, y) => { const o = at(x, y, -80); let b = null; for (const s of list) { const h = hitMesh(s, { o, d: a.din }); if (h) { const t = dot(sub(h, e), a.din); if (t < 60 && (b == null || t < b)) b = t; } } return b; };
  // inner surface of the skull, read from the MRI labels: the first point inside the head's meninges along each line
  const inside = p => { const id = labAt(p) & 0x7fff; if (id) { const s = S.byLab[id]; return !!s && !['muscle', 'skin', 'eye', 'bone'].includes(s.sys); } const t = tisAt(p); return t === 3 || t === 4; };
  const NR = 13, NA = 48, Rd = R + 3; let dura = null, duraP = [], F = [];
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
    const c0 = norm([0, 1, 2].map(k => { let q = 0; for (let j = 0; j < NA; j++) q += N3[(NA * 2 + j) * 3 + k]; return q; })); for (let j = 0; j < NA; j++) for (let k = 0; k < 3; k++) { N3[j * 3 + k] = c0[k]; N3[(NA + j) * 3 + k] = c0[k]; N3[(NA * 2 + j) * 3 + k] = (N3[(NA * 2 + j) * 3 + k] + c0[k]) / 2; }
    dura = mkMesh(P3, N3, new Uint8Array(P3.length / 3), I); duraP = P3;
  }
  const dt = (r, g) => F.length ? F[Math.min(NR, Math.round(r / Rd * NR))][((Math.round(g / 2 / Math.PI * NA) % NA) + NA) % NA] : 20;
  const bone0 = first(bone, 0, 0), boneT = bone0 == null ? Math.max(4, dt(0, 0) - 7) : bone0, holes = type === 'flap' ? [0.785, 2.356, 3.927, 5.498].map(g => { const x = R * Math.cos(g), y = R * Math.sin(g), i = dt(R, g), o = first(bone, x, y); const q = { x, y, o: o == null || o > i ? i - 6 : o, i: Math.max(i, (o || 0) + 3) }; q.s = q.o + 0.6 * (q.i - q.o); return q; }) : [], hr = type === 'burr' ? R : clamp(R * 0.36, 4.8, 7);
  const deep = F.length ? Math.max(...F.slice(0, NR).flat()) + 2 : boneT + 12, sh = first(skin, 0, Rs), mh = first(muscle, 0, Rm), rim = Math.max(boneT, ...holes.map(h => h.o));
  const dbs = /stn|gpi|vim/.test(a.id), st = type === 'flap' ? [['skin', 'Skin flap and clips', 5], ...(muscle.length ? [['muscle', 'Muscle flap', 2]] : []), ['holes', 'Burr holes', 8], ['saw', 'Craniotome joins the holes', 6], ['lift', 'Lifting the bone flap', 3], ['dura', 'Opening the dura', 3.6], ['brain', 'Brain exposed', 1.6], ['way', 'Retracting the brain', 4], ['sew', 'Sewing the dura', 3], ['back', 'Bone flap goes back', 1.8], ['plate', 'Plates and screws', 6.5], ...(muscle.length ? [['mback', 'Muscle back', 1.2]] : []), ['sback', 'Stapling the scalp', 3.4]]
    : type === 'burr' ? [['skin', 'Skin incision', 2.4], ['hole', 'Drilling the burr hole', 3.4], ['dura', 'Opening the dura', 1.2], ['pass', dbs ? 'Passing the electrode' : 'Passing the catheter', 2.6], ['sback', 'Stapling the scalp', 2]]
    : type === 'drill' ? [['skin', 'Skin flap and clips', 3.6], ...(muscle.length ? [['muscle', 'Muscle flap', 1.5]] : []), ['drill', 'Drilling the bone', 4.5], ['way', 'Down to the target', 1], ...(muscle.length ? [['mback', 'Muscle back', 1.2]] : []), ['sback', 'Stapling the scalp', 3.4]]
    : [['enter', a.id === 'transcervical' ? 'Incision and retraction' : 'Opening the way in', 2], ['drill', 'Through the bone', 3], ['way', 'Down to the target', 0.8]];
  let s0 = 0; const stages = st.map(([k, name, d]) => { const o = { k, name, a: s0, b: s0 + d }; s0 += d; return o; }), stop = stages.find(x => x.k === 'brain');
  const hb = first(bone, dot(BD, X) * (R + 2), dot(BD, B) * (R + 2)), hd = dt(R - 2, Math.atan2(dot(BD, B), dot(BD, X))); // the dural flap has to roll clear of the bone edge
  if (OPN) { if (OPN.dura) dropMesh(OPN.dura); dropGear(OPN); }
  const end = k => { const x = stages.find(q => q.k === k); return x ? [x.b] : []; }, stops = [...end('brain'), ...end(type === 'burr' ? 'pass' : 'way'), s0].filter((x, i, l) => !i || x > l[i - 1] + 0.01);
  const ret = type === 'flap' && G.built ? banks(a, { R, B, X, at, side, flat, duraT: dt(0, 0) }) : null;
  OPN = { id: a.id, whole: !!G.built, stops, dt, ret, hr, pic: structAt(a.target), a, type, R, Rs, Rm, B, BD, X, at, skin, muscle, bone, dura, duraP, duraT: dt(0, 0), duraTop: F.length ? Math.min(...F.flat()) : 0, hingeD: hd, hingeR: clamp((hd - (hb == null ? hd - 6 : hb) + 2) / 1.85, 3.5, 9), boneT, holes, deep, rim, thick: rim - (mh == null ? rim : mh), hingeS: sh == null ? 0 : sh, hingeM: mh == null ? (sh || 0) + 5 : mh, stages, total: s0, stopAt: stops[0] };
  if (type === 'flap') { // the plating step lasts as long as its screws; with hardly any skull round the opening the bone is left out
    const k = gear(OPN).screws.length, L = OPN.stages.filter(x => k > 4 || (x.k !== 'back' && x.k !== 'plate')); let t = 0; L.forEach(x => { const d = x.k === 'plate' ? Math.max(2, k * 0.34) : x.b - x.a; x.a = t; x.b = t += d; }); OPN.stages = L; OPN.total = t; OPN.stops = [...['brain', 'way'].map(q => L.find(x => x.k === q).b), t]; OPN.stopAt = OPN.stops[0];
  }
  return OPN;
}
function layerBtns() { if (S.pose) $$('#poseLayers button').forEach(b => b.classList.toggle('on', S.op == null && !(G.key && G.key.olen) && S.depth === +b.dataset.l)); }
function opState(O, p) { // everything the drawing needs, for a moment p on the opening's own clock
  const st = k => O.stages.find(x => x.k === k), f = k => { const s = st(k); return s ? clamp((p - s.a) / (s.b - s.a), 0, 1) : 0; }, a = O.a, way = st('way'), o = { clear: f('way') > 0 && (!way || p <= way.b + 1e-6) }, g = gear(O), SC = 0.45;
  const flap = (R, len, x, cutPart) => ({ R: x > cutPart ? R : 0, len, U: 1, ring: x > 0 && cutPart > 0.4 ? R : 0, ink: x > 0 ? shoeAng(R, x / cutPart) : 0, peel: clamp((x - cutPart) / (1 - cutPart), 0, 1) });
  if (O.type === 'natural') {
    const r = O.R * ease(f('enter')), L0 = a.L * 0.3, l = L0 + (a.L - 1 - L0) * f('drill'); o.skin = o.muscle = o.bone = { R: r, len: l, U: 0 }; if (f('drill') > 0 && f('drill') < 1) o.tool = { k: 'burr', p: O.at(0, 0, l), s: 0.6, tilt: 0.12 };
    return o;
  }
  const s = f('skin'), sb = f('sback'), x = sb > 0 ? Math.max(SC, 1 - sb * 1.35) : s, mb = f('mback'); o.skin = flap(O.Rs, 45, x, SC); o.clips = sb > 0 ? 0 : clamp((s - 0.55) / 0.42, 0, 1); o.staple = clamp((sb - 0.45) / 0.5, 0, 1);
  if (s > 0 && s < SC) { const u = s / SC, [q, w] = shoe(O.Rs, u), [q1, w1] = shoe(O.Rs, Math.min(1, u + 0.01)), [q0, w0] = shoe(O.Rs, Math.max(0, u - 0.01)), t = g.hs(q, w); if (t != null) o.tool = { k: 'knife', p: O.at(q, w, t + 1.5), x: cross(dir2(O, q1 - q0, w1 - w0), a.d), tilt: 0.6 }; if (t != null) o.press = { p: O.at(q, w, t), r: 9, v: mul(a.din, 1.6) }; }
  if (o.staple > 0 && o.staple < 1) { const z = o.staple * g.staple.length, c = g.staple[Math.floor(z)]; if (c) { const d = sub(c.o, a.entry), y = dot(d, O.B), q = dot(d, O.X); o.press = { p: c.o, r: 8, v: mul(c.n, -1.8 * Math.pow(Math.sin((z % 1) * Math.PI), 2)) }; o.tool = { k: 'stapler', p: add(c.o, mul(c.n, 1.2 + 5 * Math.abs(Math.cos((z % 1) * Math.PI)))), n: c.n, x: dir2(O, q, Math.min(0, y)), tilt: 0.25 }; } }
  const m = O.type === 'burr' ? (s >= SC ? 1 : 0) : f('muscle') * (1 - mb); o.muscle = O.type === 'burr' ? { R: m ? O.Rm : 0, len: O.boneT + 4, U: 0 } : flap(O.Rm, O.rim + 8, m, 0.2);
  if (O.type === 'burr') {
    const h = f('hole'), l = O.boneT - 1 + (O.duraT + 1 - O.boneT) * h; o.bone = { R: h > 0 ? O.R : 0, len: l, U: 0 }; if (h > 0 && h < 1) { o.tool = { k: 'perf', p: O.at(0, 0, l), dust: true, tilt: 0.12, s: O.hr / 7 }; o.floor = { x: 0, y: 0, t: l, f: h }; } if (h > 0) o.bone.holes = [[0, 0, l + (h >= 1 ? 8 : 0), O.R, O.holes[0]]], o.bone.R = 0; o.duraOpen = o.dura > 0; o.beats = h >= 1;
    o.dura = f('dura'); o.showDura = h > 0; o.pass = f('pass'); o.lift = 0; o.rimOn = h >= 1;
  } else if (O.type === 'drill') {
    const h = f('drill'), l = O.boneT - 1 + (a.L - O.boneT) * h, q = h * 40; o.bone = { R: h > 0 ? O.R : 0, len: l, U: 0 }; if (h > 0 && h < 1) o.tool = { k: 'burr', p: O.at(O.R * 0.6 * Math.cos(q), O.R * 0.6 * Math.sin(q), l), dust: h < 0.6, tilt: 0.55 };
  } else {
    const h = f('holes') * 4, w = f('saw'), bk = f('back'), l = f('lift') * (1 - bk), sw = f('sew'), cutD = clamp(f('dura') / 0.42, 0, 1), d = clamp((f('dura') - 0.42) / 0.58, 0, 1) * (1 - ease((sw - 0.18) * 2.8)), HZ = z => clamp((z - 0.16) / 0.54, 0, 1);
    o.bone = { R: l > 0 ? O.R : 0, len: O.deep, U: 0, saw: w > 0 ? [O.R, 0.785 + w * 6.2832, 0.785] : p >= st('holes').a - 0.6 ? [O.R, 0.785, 0.785] : null, holes: O.holes.map((q, i) => [q.x, q.y, h > i + 0.16 ? q.o - 1 + (q.i + 1 - q.o) * HZ(h - i) + (h - i > 0.7 ? 8 : 0) : -90, O.hr, q]) };
    const k = Math.min(3, Math.floor(h)), hz = h - k; if (h > 0 && h < 4) { // down, drill, up and across to the next one
      const q = O.holes[k], nx = O.holes[Math.min(3, k + 1)], mv = ease((hz - 0.86) / 0.14), up = 24 * (1 - ease(hz / 0.16)) + 24 * ease((hz - 0.72) / 0.15), t = q.o - 1 + (q.i + 1.2 - q.o) * HZ(hz), P = [q.x + (nx.x - q.x) * mv, q.y + (nx.y - q.y) * mv];
      o.tool = { k: 'perf', p: O.at(P[0], P[1], t + (nx.o - q.o) * mv - up), dust: hz > 0.16 && hz < 0.7, tilt: 0.12, n: g.hb.n(P[0], P[1]) }; if (hz > 0.16 && hz < 0.72) o.floor = { x: q.x, y: q.y, t, f: HZ(hz) }; o.look = O.at(q.x, q.y, q.o); }
    if (w > 0 && w < 1) { // foot plate under the bone, bit upright, leaning back a little from the cut; it slows down as it leaves and reaches each hole
      const z = o.sawZ = (n => { const e = Math.floor(n), r = n - e; return e + 0.55 * r + 0.45 * ease(r); })(Math.min(3.9999, w * 4)), q = 0.785 + z * 1.5708, j = Math.floor(z) % 4, i = O.holes.map(v => v.i), t = i[j] + (i[(j + 1) % 4] - i[j]) * (z % 1), T = dir2(O, -Math.sin(q), Math.cos(q)), p = O.at(O.R * Math.cos(q), O.R * Math.sin(q), t - 9.4), c = g.hb.n(O.R * Math.cos(q), O.R * Math.sin(q));
      o.tool = { k: 'saw', p: add(p, mul(O.B, 0.12 * Math.sin(S.op * 60))), n: norm(add(add(a.d, mul(c, 0.5)), mul(T, -0.22))), x: T, tilt: 0.1, dust: true, at: O.at(O.R * Math.cos(q), O.R * Math.sin(q), t - 8) }; o.look = o.tool.at; o.bone.saw = [O.R, q, 0.785]; }
    if (o.pry0 = f('lift') > 0 && f('lift') < 0.42) o.tool = { k: 'elev', p: O.at(-O.B[0] * 0, -(O.R - 1), O.boneT + 5 - 4 * Math.sin(f('lift') / 0.42 * Math.PI)), tilt: 0.9, x: O.X };
    if (cutD > 0 && cutD < 1) { const Rd = O.R - 2, [x, y] = shoe(Rd, cutD), Xd = cross(a.din, O.BD), v = add(mul(Xd, x), mul(O.BD, y)), X = dot(v, O.X), Y = dot(v, O.B); o.tool = { k: 'sciss', p: O.at(X, Y, O.dt(Math.hypot(X, Y), Math.atan2(Y, X)) - 0.6), tilt: 0.9, snip: Math.abs(Math.sin(S.op * 11)) }; o.look = o.tool.p; }
    if (o.tool && o.tool.k === 'perf') o.tool.s = O.hr / 7;
    o.lift = l; o.past = l > 0; o.gone = sw > 0 || bk > 0 ? 1 - ease(bk * 2.2) : ease(f('dura') * 2.2); o.pry = bk > 0 ? 0 : f('lift'); o.cutD = cutD; o.duraOpen = cutD > 0 && sw < 0.55; o.beats = l > 0.3 || (sw > 0 && !bk) || f('dura') > 0 && !bk; o.sawn = w; o.dura = d; o.showDura = h > 0; o.sewn = clamp((sw - 0.4) / 0.58, 0, 1); o.tacks = bk > 0 ? 0 : clamp((f('lift') - 0.55) / 0.42, 0, 1); o.dust = l > 0.25 || f('lift') >= 1 ? 0 : h; o.h = h; o.way = sw > 0 ? Math.max(0, 1 - sw / 0.3) * (f('way') >= 1 ? 1 : 0) : f('way'); o.ret = ease((o.way - 0.3) / 0.62); o.plate = f('plate');
    if (O.ret && sw === 0 && o.way > 0.24 && o.way < 1) { // suction in one hand, bipolar forceps in the other, working down as the gap opens
      const T = O.ret, out = 60 * Math.pow(1 - ease((o.way - 0.24) / 0.12), 2) + 60 * ease((o.way - 0.88) / 0.12), c = T.both ? ((T.f[0] - T.D[0] * (1 - o.ret)) - (T.f[1] - T.D[1] * (1 - o.ret))) / 2 : T.f[0] - T.D[0] * (1 - o.ret) - 3.5, t = O.duraT + 1 + (Math.min(a.L - 3, O.duraT + 46) - O.duraT) * o.ret - out, w1 = Math.sin(S.op * 5), at2 = (x, y) => add(O.at(0, 0, t), add(mul(T.x, x), mul(T.e, y)));
      o.tool = { k: 'bip', p: at2(3.4 + w1 * 0.8, c), tilt: 0, s: 0.8, n: add(a.d, mul(T.x, 0.42)), x: T.e, snip: 0.5 + 0.5 * Math.sin(S.op * 7) }; o.tool2 = { k: 'suck', p: at2(-3.8 - 0.8 * Math.cos(S.op * 4), c - 0.6), tilt: 0, s: 0.75, n: add(a.d, mul(T.x, -0.42)), x: T.e }; }
    if (o.sewn > 0 && o.sewn < 1) { const z = o.sewn * g.sew.length, c = g.sew[Math.floor(z)]; if (c) o.tool = { k: 'needle', p: add(c, mul(a.d, 1 + 6 * Math.abs(Math.cos((z % 1) * Math.PI)))), tilt: 0.55 }; }
    if (o.plate > 0 && o.plate < 1 && g.screws.length) { const z = Math.min(o.plate / 0.97, 1) * g.screws.length, i = Math.min(g.screws.length - 1, Math.floor(z)), q = g.screws[i], t = z >= g.screws.length ? 1 : z % 1, up = 7 * (1 - ease((t - 0.2) / 0.7)); o.screw = { i, t, up }; if (z < g.screws.length) o.tool = { k: 'driver', p: pt(q, 0, 0, 0.9 + up), n: q.z, tilt: 0.4 }; }
    if (o.clear) o.bone = { ...o.bone, R: O.R, len: a.L - 1, U: 0, saw: null };
  }
  if (sb > 0 && x <= SC) { o.showDura = false; o.plate = o.sewn = o.dust = 0; } // under the closed scalp
  if (o.clear) { o.bone.len = a.L - 1; if (O.type === 'drill') o.muscle = { ...o.muscle, len: a.L - 1 }; }
  return o;
}
const outline = O => O.type === 'natural' ? { skin: { R: 0, len: 45, U: 0, ring: O.R } } : { skin: { R: 0, len: 45, U: 1, ring: O.Rs }, rest: { R: 0, len: 45, U: 0, ring: O.R } }; // drawn on like a marker, on whichever layer is showing
function opHides(s) { // surface arteries stay under the closed dura; the scalp's and orbit's small nerves leave with the flaps
  const o = G.op; return (o.ret > 0 && OPN.ret && OPN.ret.cut.includes(s)) || (o.showDura && !o.dura && s.sys === 'artery') || (o.past && s.sys === 'nerve' && s.name !== 'Trochlear nerve' && FRONTAL.has(OPN.id) && ORBITAL.test(s.name));
}
function opKey(u, s) { // the part of one structure that has been cut away so far
  const O = OPN, a = O.a, o = G.op, c = o.rest && s.sys !== 'skin' ? (['artery', 'vein', 'nerve'].includes(s.sys) ? null : o.rest) : s.sys === 'skin' ? o.skin : s.layer === 1 ? o.muscle : s.sys === 'bone' ? o.bone : o.clear && s.layer <= 2 ? { R: O.R, len: a.L - 1, U: 0 } : o.past && ['artery', 'vein', 'nerve'].includes(s.sys) ? { R: O.R, len: O.duraTop - 0.5, U: 0 } : null; // o.past: vessels and nerves outside the dura go with the flaps
  gl.uniform1i(u.uKeyOn, c ? 1 : 0); if (!c) return;
  gl.uniform4f(u.uKey, a.entry[0], a.entry[1], a.entry[2], c.R); gl.uniform3fv(u.uKeyDir, a.din); gl.uniform1f(u.uKeyLen, c.len); opEdge(u, O.B, c);
}
function opEdge(u, B, c) {
  gl.uniform3fv(u.uKeyB, B); gl.uniform1i(u.uKeyU, c && c.U ? +c.U : 0); const w = c && c.saw; gl.uniform3f(u.uSaw, w ? w[0] : 0, w ? w[1] : 0, w && w[2] || 0);
  gl.uniform1f(u.uRing, c && c.ring || 0); gl.uniform1f(u.uInk, c && c.ink || 0); const h = (c && c.holes) || []; const H = new Float32Array(16), T = new Float32Array(16); for (let i = 0; i < 4; i++) { const q = h[i]; H.set(q ? q.slice(0, 4) : [0, 0, -99, 0], i * 4); T.set(q && q[4] ? [q[4].g[0], q[4].g[1], q[4].s, 0] : [0, 0, 999, 0], i * 4); }
  gl.uniform4fv(u['uHole[0]'], H); gl.uniform4fv(u['uTilt[0]'], T);
}
// ---------------- instruments and hardware ----------------
// Order of steps and choice of hardware follow Rhoton, pp. 9-19: pinion headholder bolted to the table, cutting burr, foot-plate cutter, tack-up sutures, silk for the dura, burr hole covers or plates with screws, staples for the scalp. Shapes are generic.
const geo = () => ({ p: [], i: [], m: [] }), STEEL = [0.80, 0.83, 0.88], TITAN = [0.74, 0.77, 0.84], GOLD = [0.95, 0.72, 0.30], DARK = [0.30, 0.34, 0.41], SILK = [0.07, 0.08, 0.13];
function addPart(g, P, I) { // append a closed shape, wound outward
  const c = mean(P); let v = 0; for (let k = 0; k < I.length; k += 3) v += dot(sub(P[I[k]], c), cross(sub(P[I[k + 1]], c), sub(P[I[k + 2]], c)));
  const b = g.p.length / 3; P.forEach(q => g.p.push(q[0], q[1], q[2])); for (let k = 0; k < I.length; k += 3) v < 0 ? g.i.push(b + I[k], b + I[k + 2], b + I[k + 1]) : g.i.push(b + I[k], b + I[k + 1], b + I[k + 2]);
}
function rings(g, R, loop) { const N = R[0].length, P = R.flat(), I = [], K = R.length; for (let k = 0; k < (loop ? K : K - 1); k++) for (let i = 0; i < N; i++) { const a = k * N, b = ((k + 1) % K) * N, j = (i + 1) % N; I.push(a + i, a + j, b + i, a + j, b + j, b + i); }
  if (!loop) for (const k of [0, K - 1]) for (let i = 1; i < N - 1; i++) k ? I.push(k * N, k * N + i, k * N + i + 1) : I.push(0, i + 1, i); addPart(g, P, I); }
const fr = (o, z, x) => { z = norm(z); x = x || (Math.abs(z[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0]); x = norm(sub(x, mul(z, dot(x, z)))); return { o, x, y: cross(z, x), z }; }, W0 = fr([0, 0, 0], [0, 0, 1]);
const pt = (f, a, b, c) => [0, 1, 2].map(i => f.o[i] + f.x[i] * a + f.y[i] * b + f.z[i] * c);
// turned shape: a profile point given twice makes a crisp edge; flutes and twist make cutting burrs
function lathe(g, f, prof, seg = 16, fl = 0, tw = 0) { rings(g, prof.map(([r, z, q]) => Array.from({ length: seg }, (_, i) => { const a = i / seg * 2 * Math.PI, k = q && fl ? 1 - 0.22 * (((i * fl / seg + z * tw) % 1 + 1) % 1) : 1; return pt(f, r * k * Math.cos(a), r * k * Math.sin(a), z); }))); }
function sweep(g, P, W, w, h, loop) { // rounded bar along a path, w across in direction W, h thick
  rings(g, P.map((p, i) => { const n = P.length, T = norm(sub(P[loop ? (i + 1) % n : Math.min(n - 1, i + 1)], P[loop ? (i + n - 1) % n : Math.max(0, i - 1)])), D = norm(sub(W, mul(T, dot(W, T)))), H = cross(T, D), c = 0.32 * Math.min(w, h); return [[w / 2, h / 2 - c], [w / 2 - c, h / 2], [c - w / 2, h / 2], [-w / 2, h / 2 - c], [-w / 2, c - h / 2], [c - w / 2, -h / 2], [w / 2 - c, -h / 2], [w / 2, c - h / 2]].map(([a, b]) => add(p, add(mul(D, a), mul(H, b)))); }), loop);
}
function wire(g, P, r) { let W = norm(cross(sub(P[1], P[0]), [0.31, 0.52, 0.79])); sweep(g, P, W, r * 2, r * 2); }
const bez = (a, b, c, d, n) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, s = 1 - t; return [0, 1, 2].map(k => s * s * s * a[k] + 3 * s * s * t * b[k] + 3 * s * t * t * c[k] + t * t * t * d[k]); });
const fin = g => { if (!g.i.length) return null; const p = new Float32Array(g.p), i = new Uint32Array(g.i), m = mkMesh(p, vertexNormals(p, i), new Uint8Array(p.length / 3), i); m.m = g.m; return m; };
const mark = g => g.m.push(g.i.length);
function heights(O, list, rad) { // the outer surface of some structures as a height map over the opening
  const C = 3, N = Math.ceil(rad / C), cell = new Map(), e = O.a.entry, V = [];
  for (const s of list) {
    const p = s.mesh.pos, I = s.mesh.idx, L = new Float32Array(p.length); for (let i = 0; i < p.length; i += 3) { const w = [p[i] - e[0], p[i + 1] - e[1], p[i + 2] - e[2]]; L[i] = dot(w, O.X); L[i + 1] = dot(w, O.B); L[i + 2] = dot(w, O.a.din); }
    for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3], x0 = Math.min(L[a], L[b], L[c]), x1 = Math.max(L[a], L[b], L[c]), y0 = Math.min(L[a + 1], L[b + 1], L[c + 1]), y1 = Math.max(L[a + 1], L[b + 1], L[c + 1]); if (x1 < -rad || x0 > rad || y1 < -rad || y0 > rad || L[a + 2] < -60 || L[a + 2] > 60) continue;
      const k = V.length; V.push([L[a], L[a + 1], L[a + 2], L[b], L[b + 1], L[b + 2], L[c], L[c + 1], L[c + 2]]); for (let u = Math.max(-N, Math.floor(x0 / C)); u <= Math.min(N, Math.floor(x1 / C)); u++) for (let v = Math.max(-N, Math.floor(y0 / C)); v <= Math.min(N, Math.floor(y1 / C)); v++) { const q = u * 1000 + v; let l = cell.get(q); if (!l) cell.set(q, l = []); l.push(k); } }
  }
  const h = (x, y) => { let t = null; for (const k of cell.get(Math.floor(x / C) * 1000 + Math.floor(y / C)) || []) { const q = V[k], d = (q[4] - q[7]) * (q[0] - q[6]) + (q[6] - q[3]) * (q[1] - q[7]); if (Math.abs(d) < 1e-9) continue; const a = ((q[4] - q[7]) * (x - q[6]) + (q[6] - q[3]) * (y - q[7])) / d, b = ((q[7] - q[1]) * (x - q[6]) + (q[0] - q[6]) * (y - q[7])) / d; if (a < -1e-6 || b < -1e-6 || a + b > 1 + 1e-6) continue; const z = a * q[2] + b * q[5] + (1 - a - b) * q[8]; if (t == null || z < t) t = z; } return t; };
  h.n = (x, y) => { const c = h(x, y), s = 3.5, g = (dx, dy) => { const p = h(x + dx, y + dy), m = h(x - dx, y - dy); return p == null || m == null ? 0 : clamp((p - m) / (2 * s), -1.2, 1.2); }; return norm(add(add(mul(O.X, g(s, 0)), mul(O.B, g(0, s))), O.a.d)); }; return h;
}
function shoe(R, u) { // along the horseshoe from one end of the hinge to the other
  const L = (2 + Math.PI) * R, s = clamp(u, 0, 1) * L; if (s < R) return [-R, R - s, -1, 0]; if (s > L - R) return [R, s - L + R, 1, 0]; const g = Math.PI + (s - R) / R; return [R * Math.cos(g), R * Math.sin(g), Math.cos(g), Math.sin(g)];
}
const shoeAng = (R, u) => { const [x, y] = shoe(R, u); let g = Math.atan2(y, x); if (g < 2.3561) g += 2 * Math.PI; return g; };
function strips(O, pts, bands, top, bot) { // the cut edge of scalp or skull, in coloured layers; pts are [x, y]
  const T = pts.map(([x, y]) => top(x, y)), D = pts.map(([x, y], i) => T[i] == null ? null : bot(x, y, T[i]));
  return bands.map(([a, b, col]) => { const g = geo(); for (let i = 0; i + 1 < pts.length; i++) { if (T[i] == null || T[i + 1] == null || Math.abs(T[i] - T[i + 1]) > 6) continue; const q = [[i, a], [i + 1, a], [i, b], [i + 1, b]].map(([k, f]) => O.at(pts[k][0], pts[k][1], T[k] + (D[k] - T[k]) * f)), n = g.p.length / 3; q.forEach(v => g.p.push(...v)); g.i.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); } return [fin(g), col]; });
}
const BONEB = [[0, 0.24, [0.90, 0.85, 0.74]], [0.24, 0.76, [0.66, 0.36, 0.27]], [0.76, 1, [0.88, 0.82, 0.71]]], SKINB = [[0, 0.3, [0.84, 0.54, 0.47]], [0.3, 1, [0.90, 0.68, 0.36]]];
function gear(O) { // everything that depends on this approach; built the first time it is opened
  if (O.gear) return O.gear; const g = O.gear = { all: [] }, a = O.a, keep = m => { if (m) g.all.push(m); return m; }, hs = heights(O, O.skin, O.Rs * 1.5 + 14), hb = heights(O, O.bone, O.Rs * 1.5); g.hs = hs; g.hb = hb;
  if (O.type === 'natural') return g; const put = (h, x, y, up = 0) => { const t = h(x, y); return t == null ? null : { o: add(O.at(x, y, t), mul(h.n(x, y), up)), n: h.n(x, y) }; }, dir = (x, y) => add(mul(O.X, x), mul(O.B, y));
  const wall = L => { L.forEach(q => keep(q[0])); return L; }, path = r => Array.from({ length: 97 }, (_, i) => shoe(r, i / 96)), circ = (r, x = 0, y = 0, n = 72) => Array.from({ length: n + 1 }, (_, i) => [x + r * Math.cos(i / n * 6.28318), y + r * Math.sin(i / n * 6.28318)]);
  const skinB = (x, y, t) => { const b = hb(x, y); return b == null ? t + 4.5 : clamp(b - 0.4, t + 2, t + 5); };
  g.skinOut = wall(strips(O, path(O.Rs + 0.15), SKINB, hs, skinB)); g.skinIn = wall(strips(O, path(O.Rs - 0.15), SKINB, hs, skinB));
  // how far the flap can be laid back before it would sink into the face or neck beyond the hinge
  let rise = 0.39; for (let d = 6; d < O.Rs * 0.5 + 12; d += 4) for (const x of [-0.7, -0.35, 0, 0.35, 0.7]) { const t = hs(x * O.Rs, O.Rs + d); if (t != null) rise = Math.max(rise, Math.asin(clamp((O.hingeS - t - 11) / d, 0, 0.55))); } g.lay = Math.PI - rise;
  // scalp clips on both edges
  g.clipOut = geo(); g.clipIn = geo(); const L = (2 + Math.PI) * O.Rs, nc = O.type === 'burr' ? 0 : Math.round(L / 9.5);
  for (let i = 0; i < nc; i++) for (const [k, G1, r] of [[1, g.clipOut, O.Rs], [-1, g.clipIn, O.Rs]]) { const [x, y, dx, dy] = shoe(r, (i + 0.5) / nc), c = put(hs, x + dx * k * 1.2, y + dy * k * 1.2); if (c) { const N = c.n, U = norm(sub(dir(dx * k, dy * k), mul(N, dot(dir(dx * k, dy * k), N)))), W = cross(N, U); sweep(G1, Array.from({ length: 10 }, (_, j) => { const h = 0.15 + j / 9 * 4.1; return add(c.o, add(mul(U, 1.4 + 3.1 * Math.cos(h)), mul(N, -1.2 + 2.7 * Math.sin(h)))); }), W, 6.4, 0.95); } mark(G1); }
  g.clipOut = keep(fin(g.clipOut)); g.clipIn = keep(fin(g.clipIn));
  // staples
  const gs = geo(), ns = Math.max(3, Math.round(L / 7.5)); g.staple = []; for (let i = 0; i < ns; i++) { const [x, y, dx, dy] = shoe(O.Rs, (i + 0.5) / ns), c = put(hs, x, y); if (c) { const U = norm(sub(dir(dx, dy), mul(c.n, dot(dir(dx, dy), c.n)))), q = (u, h) => add(c.o, add(mul(U, u), mul(c.n, h))); wire(gs, [q(-3.1, -1.5), q(-3.1, 0.7), q(-2.5, 1.1), q(2.5, 1.1), q(3.1, 0.7), q(3.1, -1.5)], 0.42); g.staple.push(c); } else g.staple.push(null); mark(gs); } g.staples = keep(fin(gs));
  if (O.type === 'drill') return g;
  const inner = (x, y, t) => clamp(O.dt(Math.hypot(x, y), Math.atan2(y, x)), t + 2.5, t + 11);

  // stepped burr holes: a wide outer cut, a ledge, then a narrower hole through the inner table; and both sides of the craniotome's kerf
  const hole = [], one = O.type === 'burr'; if (one) O.holes = [{ x: 0, y: 0, o: O.boneT, i: O.duraT, s: O.boneT + 0.6 * (O.duraT - O.boneT) }]; const ok = O.holes.map(q => hb(q.x, q.y) != null && q.o > hb(q.x, q.y) - 0.6 && Math.abs(q.o - hb(q.x, q.y)) < 1.2), slope = q => { const n = hb.n(q.x, q.y), c = Math.max(0.5, dot(n, a.d)); q.g = [dot(n, O.X) / c, dot(n, O.B) / c]; }, off = (q, x, y) => q.g[0] * (x - q.x) + q.g[1] * (y - q.y); O.holes.forEach(slope); const stepB = q => [wall(strips(O, circ(O.hr - 0.05, q.x, q.y, 36), BONEB.slice(0, 2).map(([p, r, c]) => [p / 0.7, Math.min(1, r / 0.7), c]), hb, (x, y, t) => Math.max(t + 0.4, q.s + off(q, x, y)))), wall(strips(O, circ(O.hr * 0.77 - 0.05, q.x, q.y, 36), [[0, 0.4, BONEB[1][2]], [0.4, 1, BONEB[2][2]]], (x, y) => q.s + off(q, x, y), (x, y) => q.i + 0.8 + off(q, x, y)))].flat();
  g.boneOut = wall(strips(O, circ(O.R + 0.95), BONEB, hb, inner)); g.boneIn = wall(strips(O, circ(O.R - 0.95), BONEB, hb, inner)); O.holes.forEach((q, i) => { hole.push(ok[i] ? stepB(q) : []); }); g.holes = hole;
  if (O.type === 'burr') return g;
  // bone dust left round the holes
  const du = geo(); let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647; O.holes.forEach(q => { for (let i = 0; i < 46; i++) { const r = O.hr + 0.4 + 5.5 * rnd() * rnd(), an = rnd() * 6.283, c = put(hb, q.x + r * Math.cos(an), q.y + r * Math.sin(an), 0.2); if (c) { const f = fr(c.o, [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), z = 0.3 + 0.65 * rnd(); addPart(du, [pt(f, z, 0, 0), pt(f, -z, z * 0.8, 0), pt(f, -z, -z * 0.8, 0), pt(f, 0, 0, z * 1.2)], [0, 1, 2, 0, 3, 1, 1, 3, 2, 2, 3, 0]); } } mark(du); });
  for (let k = 0; k < 28; k++) { for (let i = 0; i < 9; i++) { const an = 0.785 + (k + rnd()) / 28 * 6.2832, r = O.R + (rnd() < 0.5 ? -1 : 1) * (1.4 + 3.2 * rnd() * rnd()), c = put(hb, r * Math.cos(an), r * Math.sin(an), 0.15); if (c) { const f = fr(c.o, [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), z = 0.22 + 0.42 * rnd(); addPart(du, [pt(f, z, 0, 0), pt(f, -z, z * 0.8, 0), pt(f, -z, -z * 0.8, 0), pt(f, 0, 0, z * 1.2)], [0, 1, 2, 0, 3, 1, 1, 3, 2, 2, 3, 0]); } } mark(du); } g.dust = keep(fin(du));
  // dura: tack-up sutures at the bone edge, then the closing stitches
  const tk = geo(), da = (x, y) => O.dt(Math.hypot(x, y), Math.atan2(y, x)); if (a.entry[2] > -40) for (let i = 0; i < 8; i++) { const an = (i + 0.5) / 8 * 6.283, x = Math.cos(an), y = Math.sin(an), c = put(hb, x * (O.R + 3.2), y * (O.R + 3.2), 0.35), e = put(hb, x * (O.R + 0.9), y * (O.R + 0.9), 0.4), D = da(x * O.R, y * O.R); if (c && e && D - hb(x * (O.R + 0.9), y * (O.R + 0.9)) < 14) { wire(tk, [sub(c.o, mul(c.n, 1.2)), c.o, e.o, O.at(x * (O.R + 0.2), y * (O.R + 0.2), D - 1.5), O.at(x * (O.R - 1.6), y * (O.R - 1.6), D - 0.4)], 0.32); lathe(tk, fr(sub(c.o, mul(c.n, 0.3)), c.n), [[0.01, 0], [0.9, 0.2], [0.9, 0.7], [0.01, 1]], 8); } mark(tk); } g.tacks = keep(fin(tk));
  const st = geo(), Rd = O.R - 2, Ld = (2 + Math.PI) * Rd, nd = Math.round(Ld / 5), Xd = cross(a.din, O.BD), loc = (x, y) => { const w = add(mul(Xd, x), mul(O.BD, y)); return [dot(w, O.X), dot(w, O.B)]; }; g.sew = [];
  for (let i = 0; i < nd; i++) { const [x, y, dx, dy] = shoe(Rd, (i + 0.5) / nd), q = (k, up) => { const [u, v] = loc(x + dx * k, y + dy * k); return O.at(u, v, da(u, v) - up); }; if (Math.hypot(...loc(x, y)) < O.R + 1) { wire(st, [q(-1.9, -0.5), q(-1.7, 0.35), q(0, 0.75), q(1.7, 0.35), q(1.9, -0.5)], 0.3); lathe(st, fr(q(1.1, 0.4), a.d), [[0.01, 0], [0.75, 0.25], [0.6, 0.8], [0.01, 1]], 7); g.sew.push(q(0, 0.6)); } else g.sew.push(null); mark(st); } g.stitches = keep(fin(st));
  // titanium: a cover on each burr hole, two-hole plates between them, and every screw
  const ti = geo(), sc = geo(), sl = geo(); g.screws = []; g.plateOf = [];
  const screw = (o, n) => { const f = fr(o, n); g.screws.push(f); }, eye = (o, n) => lathe(ti, fr(o, n), [[1.1, -0.05], [1.1, -0.05], [2.35, -0.05], [2.35, -0.05], [2.35, 0.55], [2.2, 0.7], [1.2, 0.7], [1.2, 0.7], [1.1, -0.05]], 20);
  const stage = () => { mark(ti); g.plateOf.push(g.screws.length); };
  O.holes.forEach((q, i) => { if (!ok[i]) return; const base = Math.atan2(q.y, q.x), P = [0.785, 2.356, 3.927, 5.498].map(k => put(hb, q.x + (O.hr + 3) * Math.cos(base + k), q.y + (O.hr + 3) * Math.sin(base + k), 0.25)); if (P.some(c => !c)) return;
    const c = mean(P.map(v => v.o)), n = norm(P.reduce((s, v) => add(s, v.n), [0, 0, 0])), hi = Math.max(...P.map(v => dot(sub(v.o, c), n))); if (hi > 3) return; const f = fr(add(c, mul(n, 0.5)), n, sub(P[0].o, c)), ringP = r => Array.from({ length: 30 }, (_, k) => pt(f, r * Math.cos(k / 30 * 6.28318), r * Math.sin(k / 30 * 6.28318), 0.35));
    sweep(ti, ringP(O.hr + 0.4), n, 0.7, 1.5, true); sweep(ti, ringP(2.4), n, 0.75, 1.2, true); for (let k = 0; k < 6; k++) { const g2 = k * Math.PI / 3, u = r => pt(f, r * Math.cos(g2), r * Math.sin(g2), 0.35); sweep(ti, [u(2.6), u(O.hr + 0.2)], n, 0.6, 1.1); }
    P.forEach(v => { const o = add(v.o, mul(n, 0)), w = norm(sub(sub(o, f.o), mul(n, dot(sub(o, f.o), n)))); sweep(ti, [add(f.o, add(mul(w, O.hr + 0.8), mul(n, 0.35))), add(add(f.o, mul(w, O.hr + 1.5)), mul(n, 0.35)), add(o, mul(v.n, 0.35))], n, 0.6, 1.7); eye(o, v.n); screw(add(o, mul(v.n, 0.55)), v.n); }); stage(); });
  [0, 1.5708, 3.1416, 4.7124].forEach(k => { const w = [Math.cos(k), Math.sin(k)], P = [-4.6, 4.6].map(d => put(hb, w[0] * (O.R + d), w[1] * (O.R + d), 0.25)); if (P.some(c => !c) || Math.abs(dot(sub(P[0].o, P[1].o), a.d)) > 5) return; const mid = put(hb, w[0] * O.R, w[1] * O.R, 0.6), n = norm(add(P[0].n, P[1].n)); if (mid) { sweep(ti, [add(P[0].o, mul(P[0].n, 0.35)), add(mid.o, mul(n, 0)), add(P[1].o, mul(P[1].n, 0.35))], n, 0.6, 1.9); P.forEach(v => { eye(v.o, v.n); screw(add(v.o, mul(v.n, 0.55)), v.n); }); stage(); } });
  g.screws.forEach(f => { lathe(sc, f, SCREW, 18); mark(sc); crossSlot(sl, f); mark(sl); }); g.plates = keep(fin(ti)); g.screwM = keep(fin(sc)); g.slotM = keep(fin(sl)); clampGear(O, g, keep); if (O.ret && O.ret.cut.length) splitGear(O, g, keep); return g;
}
const SCREW = [[0.01, -4.6], [0.5, -3.6], [0.85, -3.4], [0.55, -3], [0.85, -2.7], [0.55, -2.3], [0.85, -2], [0.55, -1.6], [0.85, -1.3], [0.6, -0.9], [0.7, 0], [0.7, 0], [1.75, 0.05], [1.75, 0.05], [1.7, 0.45], [1.3, 0.85], [0.7, 1], [0.01, 1.02]];
const crossSlot = (g, f) => [[1, 0], [0, 1]].forEach(([x, y]) => sweep(g, [pt(f, -x * 1.05, -y * 1.05, 0.98), pt(f, x * 1.05, y * 1.05, 0.98)], f.z, 0.22, 0.42));
// The three-pin headholder: clear of the opening, the face, the temporalis and the mastoid (Rhoton pp. 17, 19), and bowed away from the surgeon
function clampGear(O, g, keep) {
  const e = O.a.entry, sk = S.structs.filter(s => s.sys === 'skin' && s.mesh), El = [76, 98, 86], C = [0, -12, 0]; let best = null;
  const bad = p => (p[1] > 45 && p[2] < 62 ? 60 : 0) + (Math.abs(p[0]) > 52 && p[1] > -28 && p[2] < 46 ? 45 : 0) + (p[2] < 12 ? (12 - p[2]) * 2 : 0);
  for (const z of [22, 34, 46]) for (let k = 0; k < 24; k++) for (const tilt of [-0.25, 0, 0.25]) {
    const u = norm([Math.cos(k * Math.PI / 12), Math.sin(k * Math.PI / 12), tilt]), c = [0, C[1], z]; let w = add(mul(O.a.d, -1), [0, 0, 0.55]); w = sub(w, mul(u, dot(w, u))); if (len(w) < 0.25) continue; w = norm(w); const v = cross(u, w), far = (o, d) => { const A = [0, 1, 2].map(i => (o[i] - C[i]) / El[i]), D = [0, 1, 2].map(i => d[i] / El[i]), q = dot(D, D), b = dot(A, D), cc = dot(A, A) - 1, s = b * b - q * cc; return s < 0 ? null : add(o, mul(d, (-b + Math.sqrt(s)) / q)); };
    const P = [far(c, u), far(add(c, mul(v, 24)), mul(u, -1)), far(add(c, mul(v, -24)), mul(u, -1))]; if (P.some(p => !p)) continue; const m = Math.min(...P.map(p => len(sub(p, e)))) - O.Rs; const sc = Math.min(m, 60) - Math.max(...P.map(bad)) - 6 * Math.abs(tilt) - (w[2] < -0.3 ? 30 : 0); if (!best || sc > best.sc) best = { sc, u, w, v, c, m };
  }
  if (!best || best.m < 12) return; const { u, w, v, c } = best, hit = (o, d) => { let b = null; for (const s of sk) { const h = hitMesh(s, { o: add(o, mul(d, 220)), d: mul(d, -1) }); if (h && (!b || dot(sub(h, b), d) > 0)) b = h; } return b; }, p1 = hit(c, u), p2 = hit(add(c, mul(v, 22)), mul(u, -1)), p3 = hit(add(c, mul(v, -22)), mul(u, -1)); if (!p1 || !p2 || !p3) return;
  const pins = geo(), bar = geo(), acc = geo(), pin = (p, d) => { lathe(pins, fr(sub(p, mul(d, 4)), d), [[0.05, 0], [1.6, 7], [2.4, 7.5], [2.4, 12], [2.4, 12], [4.2, 12], [4.2, 12], [4.2, 16]], 18); };
  pin(p1, u); pin(p2, mul(u, -1)); pin(p3, mul(u, -1)); const a1 = dot(sub(p1, c), u) + 34, a2 = -Math.min(dot(sub(p2, c), u), dot(sub(p3, c), u)) + 30, ext = Math.hypot(El[0] * w[0], El[1] * w[1], El[2] * w[2]) + dot(sub(C, c), w) + 30, m = (a1 - a2) / 2, A = (a1 + a2) / 2, bow = Array.from({ length: 41 }, (_, i) => { const t = i / 40 * Math.PI, q = x => Math.sign(x) * Math.pow(Math.abs(x), 0.72); return add(c, add(mul(u, m + A * q(Math.cos(t))), mul(w, ext * q(Math.sin(t))))); });
  bow.unshift(add(bow[0], mul(w, -9))); bow.push(add(bow[bow.length - 1], mul(w, -9))); sweep(bar, bow, v, 20, 11);
  lathe(pins, fr(add(p1, mul(u, 10)), u), [[4.2, 0], [5.4, 1], [5.4, 14], [5.4, 14], [4, 14], [4, 34], [4, 34]], 20); lathe(acc, fr(add(c, mul(u, a1 + 6)), u), [[0.01, 0], [10, 0], [10, 0], [11, 2, 1], [11, 15, 1], [10, 17], [10, 17], [0.01, 18]], 48, 12);
  const mid = c && add(c, mul(u, -a2 + 14)), arm = [p2, p3].map(p => add(c, add(mul(v, dot(sub(p, c), v)), mul(u, dot(sub(p, c), u) - 13)))); sweep(bar, [arm[0], add(mid, add(mul(v, 10), mul(u, -4))), add(mid, add(mul(v, -10), mul(u, -4))), arm[1]], w, 13, 9); arm.forEach(q => lathe(bar, fr(add(q, mul(u, 5)), mul(u, -1)), [[0.01, 0], [6.5, 0], [6.5, 0], [6.5, 10], [6.5, 10], [0.01, 10]], 20));
  lathe(acc, fr(add(c, add(mul(u, -a2 + 2), mul(v, 0))), mul(u, -1)), [[0.01, -14], [7, -14], [7, -14], [7, 8], [7, 8], [0.01, 9]], 24);
  const J = add(c, add(mul(u, m), mul(w, ext))); lathe(bar, fr(J, w), [[0.01, -8], [15, -8], [15, -8], [15, 5], [15, 5], [0.01, 5]], 32); lathe(pins, fr(J, w), [[0.01, 5], [17, 5], [17, 5, 1], [17, 10, 1], [17, 10], [0.01, 10]], 72, 24);
  g.clamp = { J, w, c, u, ends: [add(c, mul(u, a1)), add(c, mul(u, -a2))] }; g.cPins = keep(fin(pins)); g.cBar = keep(fin(bar)); g.cAcc = keep(fin(acc));
  // tapered spatulas on beaded arms from the clamp (pp. 44-47), each lying on a cotton strip that protects the brain
  const T = O.ret; if (!T) return; const E2 = [dot(T.e, O.X), dot(T.e, O.B)], X2 = [dot(T.x, O.X), dot(T.x, O.B)], xy = (y, x = 0) => [E2[0] * y + X2[0] * x, E2[1] * y + X2[1] * x]; g.sp = [];
  for (const k of T.both ? [1, -1] : [1]) {
    const bl = geo(), sn = geo(), ct = geo(), th = geo(), d = xy(k), y1 = T.f[k > 0 ? 0 : 1], w0 = T.w, bt = O.boneT, edge = O.R + 1.5, tip = T.tip, S1 = [[edge + 20, bt - (d[1] > -0.2 ? 40 : 22)], [edge + 8, bt - (d[1] > -0.2 ? 29 : 15)], [Math.min(edge, y1 + 7), Math.min(bt, O.duraT, T.top[k > 0 ? 0 : 1] + 3) - 6], [y1 + 0.6, Math.min(O.duraT + 1, T.top[k > 0 ? 0 : 1] + 1)], [y1 - 1.3, O.duraT + 9], [y1 - 1.5, (O.duraT + 9 + tip) / 2], [y1 - 1.1, tip]];
    { const over = (y, m) => { let t = 1e9; for (const x of [-w0 / 2, 0, w0 / 2]) for (const v of [y - 3, y, y + 4]) { const [X, Y] = xy(k * v, x), h = g.hb(X, Y); if (h != null) t = Math.min(t, h - m); } return t; }, own = O.BD !== O.B, cd = dot(dir2(O, d[0], d[1]), O.BD), hr = own ? O.hingeR : 3.5, up = Math.sin(Math.PI - g.lay), // clear of whichever flaps are laid back on this side
      flapped = !(cd > 0.35) ? [] : (() => { const L = [], th = own ? 2.6 : 2.2, gs = own ? 0.65 : 0.5, H = O.at(...(p => [dot(p, O.X), dot(p, O.B)])(mul(O.BD, O.R - 2)), O.hingeD), F = mul(O.BD, -1), N = mul(O.a.din, -1); // the dural flap as it lies once folded back
        for (let i = 0; i < O.duraP.length; i += 3) { const v = sub([O.duraP[i], O.duraP[i + 1], O.duraP[i + 2]], O.a.entry), z = dot(v, O.a.din), r = sub(v, mul(O.a.din, z)); if (len(r) > O.R - 2 && dot(r, O.BD) < 0) continue; if (len(r) > O.R + 4 || z > O.hingeD + 25) continue; const q = sub(add(v, O.a.entry), H), s0 = dot(q, F); if (s0 <= 0) continue;
          const k0 = dot(q, N), t1 = Math.min(s0 / hr, th), e = (s0 - hr * t1) * gs, W2 = add(add(H, sub(sub(q, mul(F, s0)), mul(N, k0))), add(add(mul(F, hr * Math.sin(t1) + Math.cos(t1) * e - Math.sin(t1) * k0), mul(N, hr * (1 - Math.cos(t1)) + Math.sin(t1) * e + Math.cos(t1) * k0)), [0, 0, 0])), g2 = sub(W2, O.a.entry); if (Math.abs(dot(g2, T.x)) < w0 / 2 + 3) L.push([k * dot(g2, T.e), dot(g2, O.a.din)]); } return L; })(),
      lie = y => { let t = 1e9; if (cd > 0.35) for (const q of flapped) if (Math.abs(q[0] - y) < 5) t = Math.min(t, q[1] - 4); if (d[1] > 0.35) { const Y = y * d[1]; if (O.muscle && O.muscle.length && Y > O.Rm - 11) t = Math.min(t, O.hingeM - 21 - up * Math.max(0, Y - O.Rm)); if (Y > O.Rs - 8) t = Math.min(t, O.hingeS - 19 - up * Math.max(0, Y - O.Rs)); } return t; };
      S1.splice(2, 0, [edge, Math.min(S1[2][1], over(edge, 3.5), lie(edge))]); S1[1][1] = Math.min(S1[1][1], over(edge + 8, 5), lie(edge + 8)); S1[0][1] = Math.min(S1[0][1], lie(edge + 20)); if (S1[3][0] > edge - 4) S1[3][0] = edge - 4; S1[3][1] = Math.min(S1[3][1], S1[2][1] + 6, lie(S1[3][0]) + 2); }
    S1.slice(0, 2).forEach((q, i) => { const [x, y] = xy(k * q[0]), t = g.hs(x, y) ?? g.hb(x, y); if (t != null) q[1] = Math.min(q[1], t - (y > O.R * 0.6 ? 36 : 8) + i * 3); });
    const curve = off => { const P = S1.map(([y, t]) => O.at(...xy(k * (y + off)), t)), Q = []; for (let i = 0; i + 1 < P.length; i++) for (let j = 0; j < 5; j++) { const u = j / 5, p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)]; Q.push([0, 1, 2].map(m => 0.5 * (2 * p1[m] + (p2[m] - p0[m]) * u + (2 * p0[m] - 5 * p1[m] + 4 * p2[m] - p3[m]) * u * u + (3 * p1[m] - p0[m] - 3 * p2[m] + p3[m]) * u * u * u))); } Q.push(P[P.length - 1]); return Q; };
    const Bc = curve(0), taper = (gg, Q, wa, wb, h) => rings(gg, Q.map((p, i) => { const n = Q.length, z = norm(sub(Q[Math.min(n - 1, i + 1)], Q[Math.max(0, i - 1)])), W = T.x, H = norm(cross(z, W)), u = i / (n - 1), end = Math.min(1, (n - 1 - i) / 2.2 + 0.45), ww = (wa + (wb - wa) * u) / 2 * end; return [[ww, h / 4], [ww * 0.9, h / 2], [-ww * 0.9, h / 2], [-ww, h / 4], [-ww, -h / 4], [-ww * 0.9, -h / 2], [ww * 0.9, -h / 2], [ww, -h / 4]].map(([p1, p2]) => add(p, add(mul(W, p1), mul(H, p2)))); }));
    taper(bl, Bc, w0, w0 * 0.66, 0.9); const Ct = curve(0.95).slice(18); taper(ct, Ct, w0 + 3, w0 * 0.66 + 3.5, 0.9); const c0 = add(Ct[0], mul(T.x, w0 / 2 + 1.5)); wire(th, bez(c0, add(c0, add(mul(O.a.d, 9), dir2(O, d[0] * 5, d[1] * 5))), O.at(...xy(k * (edge + 12), w0 / 2 + 7), bt - 13), O.at(...xy(k * (edge + 34), w0 / 2 + 15), bt - 8), 16), 0.45);
    const at0 = Bc[0], en = g.clamp.ends.slice().sort((p, q) => dot(sub(q, p), dir2(O, d[0], d[1])))[0], K = bez(at0, add(at0, add(mul(O.a.d, 26), dir2(O, d[0] * 40, d[1] * 40))), add(en, add(mul(w, -52), mul(O.a.d, 26))), add(en, mul(w, -12)), 34);
    K.forEach((q, j) => { const z = sub(K[Math.min(34, j + 1)], K[Math.max(0, j - 1)]), h = len(z) / 2, m = 0.8 + 0.35 * j / 34; lathe(sn, fr(q, z), [[2.2 * m, -h * 0.52], [3.9 * m, -h * 0.25], [4.1 * m, 0], [3.9 * m, h * 0.25], [2.2 * m, h * 0.52]], 12); }); // largest beads next to the clamp
    lathe(sn, fr(at0, sub(Bc[0], Bc[2])), [[0.01, -5], [3.4, -5], [3.4, -5], [3.4, 4], [3.4, 4], [0.01, 4]], 18); g.sp.push({ k, bl: keep(fin(bl)), sn: keep(fin(sn)), ct: keep(fin(ct)), th: keep(fin(th)) });
  }
}
const lerp3 = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
function splitGear(O, g, keep) { // under a sulcus the white matter itself is opened: each half goes with the gyrus it belongs to
  const T = O.ret, a = O.a; g.halves = []; const near = []; for (const r of [1.5, 3, 4.5]) for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) for (const w of [-1, 0, 1]) if (u || v || w) near.push(mul(norm([u, v, w]), r));
  for (const s of T.cut) { const p = s.mesh.pos, I = s.mesh.idx, n = p.length / 3, c = new Int8Array(n), A = new Uint8Array(n).fill(105);
    for (let i = 0; i < n; i++) { const P = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], v = sub(P, a.entry), t = dot(v, a.din), y = dot(v, T.e), x = dot(v, T.x); let k = 0; if (s.sys === 'wm' && Math.abs(x) < O.R * 2.2 && Math.abs(y) < O.R * 2.2 && t < a.L + 5) for (const q of near) { const z = structAt(add(P, q)), b = z && T.bank.get(z); if (b) { k = b; break; } } c[i] = k || (y >= T.mid ? 1 : -1); }
    // smooth the border between the halves, cut the triangles along it, and give the opening a wall that goes down as far as this tissue does
    let F = Float32Array.from(c), W = new Float32Array(n), Q = new Float32Array(n); for (let r = 0; r < 14; r++) { W.fill(0); Q.fill(0); for (let i = 0; i < I.length; i += 3) { const x = I[i], y = I[i + 1], z = I[i + 2], q = F[x] + F[y] + F[z]; Q[x] += q; Q[y] += q; Q[z] += q; W[x] += 3; W[y] += 3; W[z] += 3; } for (let i = 0; i < n; i++) if (W[i]) F[i] = Q[i] / W[i] || 1e-4; }
    const N = vertexNormals(p, I), at3 = (B, i) => [B[i * 3], B[i * 3 + 1], B[i * 3 + 2]], key = s.key, down = P => { let t = 0; while (t < 40) { const z = structAt(add(P, mul(a.din, t + 1.5))); if (!z || z.key !== key) break; t += 1.5; } return t; };
    for (const k of [1, -1]) { const P = Array.from(p), M = Array.from(N), J = [], mid = new Map(), rim = [];
      const X = (u, v) => { const q = u < v ? u * n + v : v * n + u; if (!mid.has(q)) { const f = F[u] / (F[u] - F[v]); mid.set(q, P.length / 3); P.push(...lerp3(at3(p, u), at3(p, v), f)); M.push(...lerp3(at3(N, u), at3(N, v), f)); } return mid.get(q); };
      for (let i = 0; i < I.length; i += 3) { const T3 = [I[i], I[i + 1], I[i + 2]], on = T3.map(v => F[v] * k > 0), m = on[0] + on[1] + on[2]; if (m === 3) J.push(...T3); if (m === 0 || m === 3) continue;
        const o = on.findIndex(v => v === (m === 1)), u = T3[o], v = T3[(o + 1) % 3], w = T3[(o + 2) % 3], g1 = X(u, v), g2 = X(u, w); if (m === 1) J.push(u, g1, g2); else J.push(g1, v, w, g1, w, g2); rim.push(m === 1 ? [g1, g2] : [g2, g1]); }
      const dep = new Map(), col = new Map(), nr = mul(T.e, -k), stack = g => { if (!col.has(g)) { const q = at3(P, g), d = dep.get(g), L = []; for (let j = 0; j <= 8; j++) { L.push(P.length / 3); P.push(...add(q, mul(a.din, d * j / 8))); M.push(...nr); } col.set(g, L); } return col.get(g); };
      for (const [g1, g2] of rim) for (const g of [g1, g2]) if (!dep.has(g)) { const q = at3(P, g), v = sub(q, a.entry), t = dot(v, a.din); dep.set(g, t > 0 && t < a.L + 5 && Math.abs(dot(v, T.x)) < O.R * 1.8 ? down(q) : 0); }
      for (let r = 0; r < 6; r++) { const A2 = new Map(); for (const [g1, g2] of rim) { for (const [x, y] of [[g1, g2], [g2, g1]]) { const q = A2.get(x) || [dep.get(x), 1]; q[0] += dep.get(y); q[1]++; A2.set(x, q); } } A2.forEach((q, g) => dep.set(g, q[0] / q[1])); }
      for (const [g1, g2] of rim) { if (dep.get(g1) < 1 && dep.get(g2) < 1) continue; const A1 = stack(g1), B1 = stack(g2); for (let j = 0; j < 8; j++) J.push(A1[j], A1[j + 1], B1[j], B1[j], A1[j + 1], B1[j + 1]); }
      if (!J.length) continue; const to = new Int32Array(P.length / 3).fill(-1), P2 = [], M2 = [], J2 = new Uint32Array(J.length); J.forEach((v, i) => { if (to[v] < 0) { to[v] = P2.length / 3; P2.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); M2.push(M[v * 3], M[v * 3 + 1], M[v * 3 + 2]); } J2[i] = to[v]; }); // only the points this half uses
      g.halves.push([keep(mkMesh(new Float32Array(P2), new Float32Array(M2), new Uint8Array(P2.length / 3).fill(105), J2)), k, s]); } }
}
// turn that carries the planned line onto the skull's own normal, so a burr hole sits square to the bone
const rotFrame = (din, n) => { const f = mul(n, -1), ax = cross(din, f), l = len(ax), q = v => l < 1e-4 ? v : rotV(v, mul(ax, 1 / l), Math.asin(Math.min(1, l))); return { x: q([1, 0, 0]), y: q([0, 1, 0]), z: q([0, 0, 1]) }; };
const dir2 = (O, x, y) => add(mul(O.X, x), mul(O.B, y));
function tableArm(g) { // jointed arm from the clamp to the end of the table, rebuilt when the head moves
  const p = S.pose, key = [p.turn, p.flex, p.vertex, p.table, p.body].join(); if (g.armKey === key) return; g.armKey = key; if (g.arm) { dropMesh(g.arm); dropMesh(g.armJ); }
  const M = poseM(p), head = q => add(NECK, toHead(M, q)), T = [0, Math.cos(p.table * RAD), Math.sin(p.table * RAD)], N3 = cross([1, 0, 0], T), h = Math.hypot(116 * Math.cos(p.body * RAD), 208 * Math.sin(p.body * RAD)) + 4, { J, w, c } = g.clamp;
  const end = head(add(mul(T, -58), mul(N3, -h - 30))), e2 = head(add(mul(T, 20), mul(N3, -h - 42))), e1 = add(J, mul(w, 34)), out = q => { const d = sub(q, c), l = len(d); return l < 165 ? add(c, mul(d, 165 / (l || 1))) : q; }, md = out(mul(add(e1, e2), 0.5)), P = [add(J, mul(w, 8)), e1, md, e2, end], b = geo(), j = geo();
  for (let i = 0; i + 1 < P.length; i++) { const L = len(sub(P[i + 1], P[i])); lathe(b, fr(P[i], sub(P[i + 1], P[i])), [[8, 0], [8, L], [8, L]], 20); } P.slice(1, 4).forEach((q, i) => { const ax = norm(cross(sub(P[i + 2], q), sub(P[i], q))); lathe(j, fr(q, len(ax) > 0.5 ? ax : w), [[0.01, -13], [12, -13], [12, -13], [15, -11, 1], [15, 11, 1], [12, 13], [12, 13], [0.01, 13]], 48, 16); }); lathe(j, fr(end, sub(end, e2)), [[0.01, -8], [20, -8], [20, -8], [20, 6], [20, 6], [0.01, 6]], 28); g.arm = fin(b); g.armJ = fin(j);
}
function dropGear(O) { const g = O && O.gear; if (!g) return; g.all.forEach(dropMesh); dropMesh(g.arm); dropMesh(g.armJ); }
function tools(k) { // instruments, tip at the origin, handle up z: [mesh, colour, metal, spins]
  G.tools = G.tools || {}; if (G.tools[k]) return G.tools[k]; const A = geo(), H = geo(), C = geo(), D = geo(), E = geo();
  const hand = (z, s = 1) => { lathe(H, W0, [[2.2, z], [4.2 * s, z + 6], [5.4 * s, z + 9], [5.4 * s, z + 9], [5.9 * s, z + 10, 1], [5.9 * s, z + 34, 1], [5.4 * s, z + 35], [5.4 * s, z + 35], [6.6 * s, z + 40], [6.9 * s, z + 74], [6 * s, z + 80], [6 * s, z + 80], [3, z + 82]], 48, 16); lathe(C, W0, [[6.1 * s, z + 35.5], [7 * s, z + 36], [7 * s, z + 39.5], [6.4 * s, z + 40]], 32); wire(D, bez([0, 0, z + 80], [0, 0, z + 110], [55, 0, z + 112], [170, 0, z + 20], 24), 1.5); };
  if (k === 'perf') { // two cutters in one: a narrow one leading, a wide one behind it, which is what leaves the ledge
    lathe(A, W0, [[0.05, 0], [1.2, 0.1, 1], [5.3, 0.9, 1], [5.39, 2.3, 1], [5.39, 2.4, 1], [6.95, 2.9, 1], [7, 4, 1], [7, 13, 1], [6.6, 14, 1], [6.6, 14], [6, 14.5]], 72, 3, 0.035); lathe(C, W0, [[6.4, 14], [7.7, 14.4], [7.7, 14.4], [7.7, 21], [7.7, 21], [6, 21.5]], 40);
    lathe(H, W0, [[5, 21], [5, 30], [5, 30], [3.2, 31], [3.2, 40], [3.2, 40], [6.5, 41], [8, 46], [8, 46]], 32); lathe(E, W0, [[7, 45], [7.6, 47], [7.6, 47], [7.8, 47.5, 1], [7.8, 62, 1], [7.6, 62.5], [7.6, 62.5], [6.6, 65], [6.6, 69], [7.8, 72], [8, 92], [7, 100], [7, 100], [3, 102]], 120, 40); wire(D, bez([0, 0, 99], [0, 0, 128], [55, 0, 130], [170, 0, 20], 24), 1.6); }
  if (k === 'burr') { lathe(A, W0, [[0.05, 0], [2.4, 0.7, 1], [4, 2.4, 1], [4.5, 4.4, 1], [4, 6.6, 1], [2.4, 8.2, 1], [1.5, 9], [1.4, 9], [1.4, 44]], 60, 12, 0.05); hand(36, 0.85); }
  if (k === 'saw') { // craniotome: a slim side-cutting bit, a strut behind it in the cut, and a foot that rides under the bone
    lathe(A, W0, [[0.5, -9.4], [0.95, -9, 1], [1.12, -8, 1], [1.12, 10, 1], [1.2, 13], [1.2, 24]], 36, 3, 0.16);
    sweep(H, [[-4.2, 0, -9.6], [-2.6, 0, -10.1], [0, 0, -10.3], [2.6, 0, -10.2], [4.4, 0, -9.7], [5.4, 0, -8.9]], [0, 1, 0], 4.4, 0.8); sweep(H, [[-3, 0, -10], [-3.1, 0, -4], [-3.1, 0, 6], [-2.9, 0, 12], [-2, 0, 17]], [0, 1, 0], 1.4, 1.7);
    lathe(H, W0, [[1.5, 12.5], [3, 13.5], [3.5, 16], [3.7, 34], [3.7, 34], [4.6, 35.5], [4.6, 38], [4.6, 38], [4.1, 38.5], [4.1, 41], [6.6, 50], [6.6, 50]], 32); lathe(C, W0, [[6.6, 49.6], [7.1, 50.2], [7.1, 50.2], [7.1, 53], [7.1, 53], [6.5, 53.4]], 40);
    lathe(E, W0, [[6.5, 53], [7.3, 54.5], [7.3, 54.5], [7.5, 55, 1], [7.5, 86, 1], [7.3, 86.5], [7.3, 86.5], [6.7, 88], [6.7, 92], [7.4, 94], [7.4, 112], [7.4, 112], [5, 114], [3, 118]], 96, 24); wire(D, bez([0, 0, 116], [0, 0, 145], [55, 0, 145], [170, 0, 30], 24), 1.4); }
  if (k === 'bip') [[H, 1], [E, -1]].forEach(([q, m]) => { sweep(q, [[0.5 * m, 0, 0], [0.9 * m, 0, 8], [1.8 * m, 0, 30], [2.4 * m, 0, 42]], [0, 1, 0], 1.5, 1.1); sweep(m > 0 ? C : D, [[2.4 * m, 0, 41], [3.2 * m, 6, 62], [5.2 * m, 9, 92], [4.4 * m, 10, 128], [1.4 * m, 10, 150]], [0, 1, 0], 5, 1.7); });
  if (k === 'suck') { lathe(H, W0, [[1.0, 0], [1.0, 0], [1.25, 0.6], [1.25, 58], [1.9, 60], [1.9, 74]], 18); sweep(H, [[0, 0, 72], [0, 3, 84], [0, 10, 96], [0, 16, 120]], [1, 0, 0], 4.6, 4.6); sweep(H, [[0, 4, 86], [0, 7, 92], [0, 9.5, 97]], [1, 0, 0], 9, 6); wire(D, bez([0, 15, 118], [0, 24, 150], [30, 60, 165], [80, 130, 90], 18), 3); }
  if (k === 'elev') { sweep(H, [[0, 6.5, 1.2], [0, 3, 0.1], [0, -1.5, 1.6], [0, -5, 6]], [1, 0, 0], 7, 0.8); sweep(H, [[0, -4.5, 5], [0, -7, 14], [0, -8, 30]], [1, 0, 0], 3.4, 2.6); lathe(E, fr([0, -8, 28], [0, -0.05, 1]), [[1.4, 0], [3.4, 4, 1], [3.8, 60, 1], [2.8, 74, 1], [1.4, 80], [1.4, 80], [0.01, 81]], 48, 8); }
  if (k === 'sciss') [[H, 1], [E, -1]].forEach(([q, m]) => { sweep(q, [[0, 0, 0], [0.45 * m, -0.3, 6], [0.8 * m, -0.5, 14], [0.2 * m, 0, 22], [-1.5 * m, 0.5, 30], [-4.5 * m, 1, 60], [-5.5 * m, 1, 84]], [0, 1, 0], 2.1, 1.1); sweep(q, Array.from({ length: 24 }, (_, i) => [-10.5 * m + 6.4 * Math.cos(i / 24 * 6.2832), 1, 92 + 9 * Math.sin(i / 24 * 6.2832)]), [0, 1, 0], 2.4, 2.2, true); lathe(C, fr([-1.6, 0, 22], [1, 0, 0]), m > 0 ? [[0.01, 0], [1.5, 0], [1.5, 0], [1.5, 3.2], [1.5, 3.2], [0.01, 3.3]] : [[0.01, 0], [1, 0], [1, 1], [0.01, 1]], 14); });
  if (k === 'knife') { addPart(A, [[-0.3, -4.6, 13], [0.3, -4.6, 13], [0, 1.4, -0.6], [-0.35, 2.6, 13], [0.35, 2.6, 13], [0, -4.4, 5]], [0, 5, 1, 0, 2, 5, 1, 5, 2, 0, 3, 2, 1, 2, 4, 2, 3, 4, 0, 1, 4, 0, 4, 3]); sweep(H, [[0, -1, 11], [0, -1, 24], [0, -1, 60], [0, -1, 112], [0, -1, 120]], [0, 1, 0], 7.2, 2); sweep(D, [[0, -1, 34], [0, -1, 60]], [0, 1, 0], 7.6, 2.4); }
  if (k === 'driver') { lathe(A, W0, [[0.7, 0], [0.9, 1.4], [1.7, 3], [1.7, 40], [2.6, 42], [2.6, 48]], 20); lathe(C, W0, [[2.6, 46], [4.8, 50], [5.6, 55, 1], [5.6, 84, 1], [4.6, 90, 1], [3.6, 93], [3.6, 93], [0.01, 94]], 48, 8); lathe(H, W0, [[0.01, 93], [4.4, 94], [4.4, 94], [4.4, 97], [0.01, 98]], 28); }
  if (k === 'stapler') { sweep(H, [[0, 0, 0.5], [0, 0, 5], [0, 0, 15]], [1, 0, 0], 12, 7); sweep(D, [[0, 0, 14], [0, 3, 24], [0, 10, 46], [0, 22, 92], [0, 24, 98]], [1, 0, 0], 13, 15); sweep(C, [[0, -5, 22], [0, 1, 45], [0, 8.5, 76]], [1, 0, 0], 8, 5); }
  if (k === 'needle') { wire(A, Array.from({ length: 12 }, (_, i) => { const t = i / 11 * 3.1; return [0, 3.4 * Math.cos(t), 0.4 - 3.4 * Math.sin(t) + 3.4]; }), 0.32); sweep(H, [[0, 3.4, 2.6], [0, 3.4, 12], [0, 2.4, 30], [0, 5, 46], [0, 9, 110]], [1, 0, 0], 2.6, 2.2); sweep(H, [[0, 4.4, 2.6], [0, 4.4, 12], [0, 5.2, 30], [0, 2, 46], [0, -4, 110]], [1, 0, 0], 2.6, 2.2); lathe(C, fr([-2.6, 3.8, 31], [1, 0, 0]), [[0.01, 0], [2.6, 0], [2.6, 0], [2.6, 5.2], [2.6, 5.2], [0.01, 5.2]], 18); }
  const T = G.tools[k] = [[fin(A), k === 'driver' || k === 'knife' || k === 'needle' ? STEEL : [0.84, 0.80, 0.72], 1, k !== 'knife' && k !== 'needle'], [fin(H), k === 'stapler' ? [0.92, 0.93, 0.95] : STEEL, k === 'stapler' ? 0 : 1, k === 'driver'], [fin(C), k === 'driver' ? [0.12, 0.34, 0.62] : k === 'needle' ? GOLD : k === 'perf' ? [0.08, 0.24, 0.78] : k === 'saw' ? [0.42, 0.74, 0.92] : k === 'sciss' ? STEEL : k === 'bip' ? [0.10, 0.30, 0.66] : [0.98, 0.45, 0.32], k === 'needle' || k === 'sciss' ? 1 : 0, k === 'driver'], [fin(D), k === 'stapler' ? [0.88, 0.90, 0.93] : k === 'bip' ? [0.10, 0.30, 0.66] : k === 'suck' ? [0.72, 0.80, 0.82] : [0.13, 0.15, 0.19], 0, false], [fin(E), k === 'perf' ? [0.66, 0.69, 0.74] : k === 'saw' ? [0.60, 0.63, 0.68] : STEEL, 1, false, true]].filter(q => q[0]); T.cable = 'perf burr saw'.includes(k) ? T.findIndex(q => q[1][0] === 0.13) : -1; return T; // the cable always trails away from the viewer
}
let PK = 0, TI = 0, TB = 0, TH = '', HL = 0; const TOOL = { perf: 'Perforator (cranial drill)', saw: 'Craniotome', elev: 'Periosteal elevator', sciss: 'Dural scissors', bip: 'Bipolar forceps', suck: 'Suction', driver: 'Screwdriver', knife: 'Scalpel', needle: 'Needle holder' }; // for part(): keep the opening's cut on; surface detail to use
const M4 = (f, s = 1) => [...mul(f.x, s), 0, ...mul(f.y, s), 0, ...mul(f.z, s), 0, ...f.o, 1];
function part(u, m, col, metal = 0, cnt, both, from = 0) { // cnt: how many of the repeated items to show
  if (!m) return; if (G.picking) pickId(u, typeof TH === 'number' ? TH : thingId(TH)); setTissue(u, TI, TI === 7 ? TB : null, 0, TI === 7 ? 2.6 : 0); gl.uniform4f(u.uPush, 0, 0, 0, 0); const n = cnt == null ? m.n : cnt <= 0 ? 0 : m.m[Math.min(m.m.length, Math.ceil(cnt)) - 1] || 0, n0 = from ? m.m[from - 1] : 0; if (n <= n0) return; gl.uniform1f(u.uMetal, metal); if (both) gl.uniform3fv(u.uBack, col);
  gl.uniform3fv(u.uCol, col); gl.uniform1f(u.uAlpha, 1); gl.uniform1f(u.uSel, HL); gl.uniform1f(u.uAOk, 0); gl.uniform1f(u.uSpec, metal ? 0.6 : 0.28); gl.uniform1f(u.uShin, metal ? 60 : 24); gl.uniform1f(u.uEmis, 0); gl.uniform1i(u.uClipOn, 0); gl.uniform1i(u.uKeyOn, PK); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, n - n0, m.type, n0 * 4); gl.uniform1f(u.uMetal, 0); if (both) gl.uniform3f(u.uBack, 0, 0, 0);
}
function drawClamp(u) { const O = OPN, g = O && O.type === 'flap' && S.appr && O.id === S.appr.id && S.pose && !(S.depth > 2 && S.op == null) && gear(O); if (!g || !g.clamp) return; gl.useProgram(P.p); gl.uniform1i(u.uMv, 0); tableArm(g); part(u, g.cBar, DARK, 1); part(u, g.cPins, STEEL, 1); part(u, g.cAcc, [0.16, 0.44, 0.72], 0.6); part(u, g.arm, [0.62, 0.66, 0.73], 1); part(u, g.armJ, DARK, 1); }
function drawTool(u, t, B) {
  const spin = S.op * (t.k === 'driver' ? 9 : 31), z = norm(add(t.n || OPN.a.d, mul(OPN.hand, t.tilt == null ? 0.7 : t.tilt))), f = fr(t.p, z, t.x || B), s = t.s || 1, c = Math.cos(spin), q = Math.sin(spin), F = { o: f.o, z: f.z, x: add(mul(f.x, c), mul(f.y, q)), y: add(mul(f.y, c), mul(f.x, -q)) }; gl.uniform1i(u.uMv, 2);
  tools(t.k).forEach(([m, col, metal, sp, two], i) => { let Q = sp ? F : f; if (t.snip != null && t.k === 'sciss' && (i === 1 || two)) { const an = (two ? 1 : -1) * 0.16 * t.snip, c1 = Math.cos(an), s1 = Math.sin(an), x = add(mul(f.x, c1), mul(f.z, -s1)), z1 = add(mul(f.z, c1), mul(f.x, s1)), pv = add(f.o, mul(f.z, 22 * s)); Q = { x, y: f.y, z: z1, o: sub(pv, mul(z1, 22 * s)) }; } if (i === tools(t.k).cable) Q = fr(f.o, f.z, add(mul(G.cam.b, -1), mul(f.x, 0.01))); gl.uniformMatrix4fv(u.uM, false, M4(Q, s)); part(u, m, col, metal); });
  if (t.dust) { const g = G.chip || (G.chip = (() => { const k = geo(); addPart(k, [[1, 0, 0], [-1, 0.8, 0], [-1, -0.8, 0], [0, 0, 1.2]], [0, 1, 2, 0, 3, 1, 1, 3, 2, 2, 3, 0]); return fin(k); })()); // bone chips thrown off the burr
    for (let i = 0; i < 26; i++) { const h = Math.sin(i * 127.1) * 43758.5, r1 = h - Math.floor(h), r2 = (r1 * 57.3) % 1, a = r1 * 6.283 * 7, l = (S.op * 1.9 + r2) % 1, v = 9 + 16 * r2, o = add(t.at || t.p, add(add(mul(f.x, Math.cos(a) * l * v), mul(f.y, Math.sin(a) * l * v)), mul(OPN.a.d, 3 + 34 * l * (1 - l) * (0.5 + r1) - 4 * l))); gl.uniformMatrix4fv(u.uM, false, M4(fr(o, [Math.cos(a + S.op * 9), Math.sin(a), 0.4]), 0.75 * (1 - l * 0.6))); part(u, g, [0.95, 0.90, 0.80]); } }
  gl.uniform1i(u.uMv, 0);
}
function drawOpening(u) {
  const o = G.op, O = OPN, a = O.a, n = a.d; gl.useProgram(P.p);
  const bend = (hinge, B, rad, th, gather = 1, flat = 1) => { gl.uniform1f(u.uBS, gather); gl.uniform1f(u.uBK, flat); gl.uniform1i(u.uMv, 1); gl.uniform4f(u.uBH, hinge[0], hinge[1], hinge[2], rad); gl.uniform3fv(u.uBF, mul(B, -1)); gl.uniform3fv(u.uBN, n); gl.uniform1f(u.uBT, th); };
  const piece = (list, back) => { gl.uniform1i(u.uInv, 1); gl.uniform3fv(u.uBack, back); for (const s of list) if ((S.ov.get(s.key) ?? 2) === 2) drawS(s, u, 1); };
  const g = gear(O), edge = (L, ti = 0) => { TI = ti; if (L) for (const [m, col] of L) part(u, m, col, 0, null, true); TI = 0; }, rim = (L, inv, R, ti = 3) => { PK = 1; holeKey(u, O, R, o.bone.holes); gl.uniform1i(u.uInv, inv ? 1 : 0); edge(L, ti); PK = 0; gl.uniform1i(u.uInv, 0); }
  // a flap is peeled from its free edge back to the hinge: the fold travels, and what it has not reached yet lies still
  const peel = (R, p, rad, B, depth, end, g0 = 1, f0 = 1) => { const y = R - 2 * R * (1 - ease(p)), th = end * ease(p * 3.2); bend(add(add(a.entry, mul(B, y)), mul(a.din, depth(y))), B, rad, th, 1 - (1 - g0) * ease(p), f0 < 0 ? f0 : 1 - (1 - f0) * ease(p)); }, along = (h, base) => y => { const t = h(0, clamp(y, -O.Rs, O.Rs)), z = h(0, O.Rs * 0.98); return t == null || z == null ? base : base + clamp(t - z, -14, 14); }, plain = () => { gl.uniform1i(u.uInv, 0); gl.uniform1i(u.uMv, 0); };
  if (o.skin && o.skin.U && o.skin.ink) {
    if (o.skin.R) { peel(O.Rs, o.skin.peel, 6 + 2 * o.skin.peel, O.B, along(g.hs, O.hingeS), g.lay); piece(O.skin, [0.74, 0.40, 0.34]); gl.uniform1i(u.uInv, 0); edge(g.skinIn, 1); TH = 'Scalp clips'; if (o.clips && g.clipIn) part(u, g.clipIn, [0.16, 0.46, 0.86], 0.25, o.clips * g.clipIn.m.length); TH = ''; plain(); edge(g.skinOut, 1); TH = 'Scalp clips'; if (o.clips && g.clipOut) part(u, g.clipOut, [0.16, 0.46, 0.86], 0.25, o.clips * g.clipOut.m.length); TH = ''; }
    if (o.staple) part(u, g.staples, STEEL, 1, o.staple * g.staple.length);
  }
  // thick neck muscle is swept aside and flattened, as under a retractor
  if (o.muscle && o.muscle.R && o.muscle.U) { peel(O.Rm, o.muscle.peel, 2.6, O.B, along(g.hb, O.hingeM), g.lay, 0.55, -6); piece(O.muscle, [0.60, 0.26, 0.22]); }
  if (o.lift > 0 && o.gone < 1) { // up off the dura, then aside
    // levered up on its far edge first, so the dura strips off, then clear
    const pr = ease(o.lift / 0.42), l1 = ease((o.lift - 0.36) / 0.36), l2 = ease((o.lift - 0.6) / 0.4), an = -0.26 * pr - 0.34 * l1 - 0.25 * l2, k = 1 - o.gone * o.gone * o.gone, c = O.at(0, O.R, O.boneT + 3), f = mul(O.B, -1), to = add(c, add(mul(n, 24 * l1 + 70 * o.gone), mul(f, O.R * 1.9 * l2 + 150 * o.gone)));
    const cs = [0, 1, 2].map(i => mul(rotV([+(i === 0), +(i === 1), +(i === 2)], O.X, an), k)), t = sub(to, [0, 1, 2].map(r => cs[0][r] * c[0] + cs[1][r] * c[1] + cs[2][r] * c[2]));
    gl.uniform1i(u.uMv, 2); gl.uniformMatrix4fv(u.uM, false, [...cs[0], 0, ...cs[1], 0, ...cs[2], 0, ...t, 1]); piece(O.bone, [0.62, 0.50, 0.40]);
    rim(g.boneIn, false, 0); (g.holes || []).forEach(q => rim(q, true));
  }
  plain();
  if (g.boneOut && O.type === 'flap' && (o.sawn > 0 || o.lift > 0)) { const wetK = o.lift > 0 ? 3 : 9; rim(g.boneOut, false, 0, wetK); if (!(o.lift > 0)) rim(g.boneIn, false, 0, wetK); }
  if (g.holes && o.bone.holes) { if (!g.cup) { const q = g.cup = [geo(), geo()], r = O.hr * 0.77, W = fr([0, 0, 0], a.din, O.X); sweep(q[0], Array.from({ length: 40 }, (_, i) => pt(W, (O.hr + r) / 2 * Math.cos(i / 40 * 6.28318), (O.hr + r) / 2 * Math.sin(i / 40 * 6.28318), 0.2)), a.din, 0.4, O.hr - r, true); lathe(q[1], W, [[0.01, 0.9], [r * 0.3, 0.7], [r * 0.7, 0.1], [r, -0.2], [r, -0.2], [r, 1.4]], 36); g.cup = q.map(z => { const m = fin(z); if (m) g.all.push(m); return m; }); }
    const cup = (m, h, t) => { gl.uniform1i(u.uMv, 2); gl.uniformMatrix4fv(u.uM, false, M4({ ...rotFrame(a.din, g.hb.n(h[0], h[1])), o: O.at(h[0], h[1], t) })); if (o.lift > 0) { PK = 1; } const q = O.holes.find(v => v.x === h[0] && v.y === h[1]), z = clamp((t - q.o) / (q.i - q.o), 0, 1); TI = 3; part(u, m, z < 0.25 ? BONEB[0][2] : z < 0.78 ? [0.70, 0.42, 0.32] : BONEB[2][2]); TI = 0; PK = 0; plain(); };
    o.bone.holes.forEach((h, i) => { if (h[2] < -80) return; const q = O.holes[i]; rim(g.holes[i], false, o.lift > 0 ? O.R : 0); if (o.lift > 0) return; cup(g.cup[0], h, Math.min(h[2] - 2.4, q.s)); if (h[2] < q.i - 0.2) cup(g.cup[1], h, h[2]); }); }
  TH = 'Bone dust'; if (o.dust && g.dust) part(u, g.dust, [0.93, 0.88, 0.78], 0, o.dust + (o.sawn || 0) * 28);
  TH = 'Dural tack-up stitches'; if (o.tacks) part(u, g.tacks, SILK, 0, o.tacks * 8);
  TH = 'Dural stitches'; if (o.sewn) part(u, g.stitches, SILK, 0, o.sewn * g.sew.length);
  TH = ''; if (o.way && g.sp && O.ret) { // in over the edge, down along the surface, then the brain is drawn aside slowly
    if (g.halves && o.ret > 0) for (const [m, k, s] of g.halves) { if ((S.ov.get(s.key) ?? 2) !== 2) continue; TH = G.picking ? G.picking.get(s) || 0 : ''; HL = S.sel === s ? 1 : S.hover === s ? 0.35 : 0; TI = 7; TB = k > 0 || O.ret.both ? k : 0; part(u, m, [0.92, 0.84, 0.76], 0, null, true); TI = TB = HL = 0; TH = ''; }
    const T = O.ret, inn = ease(o.way / 0.34); for (const q of G.noSp ? [] : g.sp) { const v = add(mul(n, 75 * (1 - inn) + (T.tip - O.duraT) * 0.8 * (1 - o.ret)), mul(T.e, -q.k * T.D[q.k > 0 ? 0 : 1] * (1 - o.ret) + q.k * 6 * (1 - inn))); gl.uniform1i(u.uMv, 2); gl.uniformMatrix4fv(u.uM, false, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...v, 1]); TH = 'Brain spatula (retractor)'; part(u, q.bl, STEEL, 1); TH = 'Retractor arm'; part(u, q.sn, [0.52, 0.56, 0.63], 1); TH = 'Cotton strip protecting the brain'; TI = 8; part(u, q.ct, [0.94, 0.93, 0.89], 0); TI = 0; part(u, q.th, [0.10, 0.45, 0.42], 0); TH = ''; plain(); } }
  TH = 'Titanium plates and screws'; if (o.plate && g.plates) { // each plate drops into place, then its screws go in one by one
    const w = o.screw || { i: g.screws.length, t: 1, up: 0 }; let j = 0, first = 0; g.plateOf.forEach((e, i) => { const a0 = i ? g.plateOf[i - 1] : 0; if (w.i >= a0) { j = i; first = a0; } });
    const fresh = w.i === first && w.t < 0.3 && o.screw; part(u, g.plates, TITAN, 1, fresh ? j : j + 1); if (fresh) { gl.uniform1i(u.uMv, 2); gl.uniformMatrix4fv(u.uM, false, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...mul(n, 14 * (1 - ease(w.t / 0.3))), 1]); part(u, g.plates, TITAN, 1, j + 1, false, j); plain(); }
    const done = o.screw ? w.i : g.screws.length; part(u, g.screwM, GOLD, 1, done); part(u, g.slotM, [0.10, 0.08, 0.05], 0, done);
    if (o.screw) { const q = g.screws[w.i], an = S.op * 9, F = { o: pt(q, 0, 0, w.up), z: q.z, x: add(mul(q.x, Math.cos(an)), mul(q.y, Math.sin(an))), y: add(mul(q.y, Math.cos(an)), mul(q.x, -Math.sin(an))) }; if (!G.screw1) { const k = geo(); lathe(k, W0, SCREW, 18); G.screw1 = fin(k); } gl.uniform1i(u.uMv, 2); gl.uniformMatrix4fv(u.uM, false, M4(F)); part(u, G.screw1, GOLD, 1); plain(); }
  }
  if (O.dura && o.showDura && !(o.clear && O.type === 'burr')) {
    if (G.picking) pickId(u, thingId('Dura mater')); const Rd = O.R - 2, own = O.BD !== O.B, th = o.dura > 0.004 ? 1 : 0, sheet = () => { gl.bindVertexArray(O.dura.vao); gl.drawElements(gl.TRIANGLES, O.dura.n, O.dura.type, 0); };
    setTissue(u, S.colour === 'atlas' ? 0 : 4, o.beats ? 0 : null); gl.uniform4f(u.uPush, 0, 0, 0, 0); gl.uniform3f(u.uCol, 0.82, 0.71, 0.66); gl.uniform1f(u.uAlpha, 1); gl.uniform1f(u.uSel, 0); gl.uniform1f(u.uAOk, 0); gl.uniform1f(u.uSpec, 0.35); gl.uniform1f(u.uShin, 30); gl.uniform1f(u.uEmis, 0); gl.uniform1i(u.uClipOn, 0); gl.uniform3f(u.uBack, 0.72, 0.60, 0.56);
    const key = R => { gl.uniform1i(u.uKeyOn, 1); gl.uniform4f(u.uKey, a.entry[0], a.entry[1], a.entry[2], R); gl.uniform3fv(u.uKeyDir, a.din); gl.uniform1f(u.uKeyLen, 90); opEdge(u, O.BD, { U: 1, ring: o.cutD > 0 && !o.sewn ? Rd : 0, ink: o.cutD > 0 ? shoeAng(Rd, o.cutD) : 0 }); };
    key(th > 0.01 ? Rd : 0); if (O.type === 'flap' && !(o.lift > 0)) opEdge(u, O.B, { ...o.bone, U: 2 }); sheet(); if (th > 0.01) { gl.uniform1i(u.uInv, 1); peel(Rd, o.dura, own ? O.hingeR : 3.5, O.BD, y => O.hingeD + (O.dt(Math.abs(y), Math.atan2(Math.sign(y) * dot(O.BD, O.B), Math.sign(y) * dot(O.BD, O.X))) - O.hingeD) * (1 - ease(o.dura)), own ? 2.6 : 2.2, own ? 0.65 : 0.5); sheet(); gl.uniform1i(u.uInv, 0); gl.uniform1i(u.uMv, 0); }
  }
  gl.uniform3f(u.uBack, 0, 0, 0);
  if (o.tool) { TH = TOOL[o.tool.k] || 'Instrument'; drawTool(u, o.tool, O.B); } if (o.tool2) { TH = TOOL[o.tool2.k] || 'Instrument'; drawTool(u, o.tool2, O.B); } TH = '';
}
function holeKey(u, O, R = O.R, holes = null) { const e = O.a.entry; gl.uniform4f(u.uKey, e[0], e[1], e[2], R); gl.uniform3fv(u.uKeyDir, O.a.din); gl.uniform1f(u.uKeyLen, O.deep + 14); opEdge(u, O.B, R ? null : { holes }); }
let opPlay = 0;
function endOp() { G.noSp = false; cancelAnimationFrame(opPlay); opPlay = 0; S.op = null; G.op = null; G.opClear = false; if (G.passTube) { dropMesh(G.passTube); G.passTube = null; } }
function setOpening(p) {
  const a = S.appr; if (!a) return; const O = opening(a);
  if (S.op == null) { S.keyhole = true; if (S.slice !== 'off') setSlice('off'); closeCorridor(a, 0); }
  S.op = clamp(p, 0, O.total); const o = opState(O, S.op);
  if (o.clear !== !!G.opClear) { if (o.clear) { clearCorridor(a, O.R, 5, !!O.ret); S.depth = 0; } else { S.ov.clear(); plainKey(a); } G.opClear = o.clear; afterVis(); }
  if (G.passTube) { dropMesh(G.passTube); G.passTube = null; } if (o.pass > 0) G.passTube = buildTube(add(a.entry, mul(a.d, 40)), add(a.entry, mul(a.din, a.L * o.pass)), 1);
  const tb = norm(add(a.d, mul(tableDir(), 0.6))), hd = norm(cross(upAxis(), tb)); O.hand = norm(sub(hd, mul(a.d, dot(hd, a.d)))); // the hand comes in from the side of the usual view
  G.op = o; layerBtns(); syncOp(); G.need = true; schedule();
}
function openView() { // closer, over the surgeon's shoulder
  const a = S.appr, b = norm(add(a.d, mul(tableDir(), 0.6))); animCam({ b, up: upAxis(), t: add(a.entry, mul(a.din, 12)), dist: Math.max(330, openR(a) * 13) / (1 - G.sh * 0.5) });
}
const OPVIEW = { skin: [1, -10], muscle: [0.9, -4], holes: [0.6, 30], hole: [0.56, 40], saw: [0.62, 30], lift: [0.8, 10], dura: [0.68, -6], brain: [0.55, -14], way: [0.5, 2], pass: [0.85, 10], drill: [0.7, 8], enter: [0.85, -8], sew: [0.58, 8], back: [0.88, 16], plate: [0.56, -12], mback: [0.85, -4], sback: [0.9, 10] };
function follow(O, dt) { // while it plays, the camera drifts to the best view of each step, until you take hold of it
  const a = O.a, c = G.cam, s = O.stages.find(x => S.op <= x.b + 1e-6) || O.stages[0], [z, az] = OPVIEW[s.k] || [1, 0], q = 1 - Math.exp(-dt * 1.9), mix = (x, y) => add(mul(x, 1 - q), mul(y, q)), up = upAxis();
  const b = rotV(norm(add(a.d, mul(a.entry[2] >= -15 ? tableDir() : Math.abs(a.entry[0]) < 20 ? [0, 0, 0.45] : mul(tableDir(), -0.4), (s.k === 'way' ? 0.25 : s.k === 'saw' || s.k === 'holes' || s.k === 'hole' ? 1.15 : 0.6)))), up, (az + 5 * Math.sin(S.op * 0.5)) * RAD); c.b = norm(mix(c.b, b)); c.ref = up; c.u = perp(up, c.b); const o = G.op, ctr = add(a.entry, mul(a.din, 10)); c.t = mix(c.t, o && o.look ? add(mul(ctr, 0.35), mul(o.look, 0.65)) : ctr); c.dist += (Math.max(330, openR(a) * 13) * z * (isSmall() ? 1.28 : 1) / (1 - G.sh * 0.5) - c.dist) * q;
}
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function playOpening() {
  const a = S.appr; if (!a) return; if (opPlay) { cancelAnimationFrame(opPlay); opPlay = 0; syncOp(); return; }
  if (!S.pose) setPose(poseOf(a.id)); const O = opening(a); G.opCam = !S.scope && !still(); cancelAnimationFrame(camAnim); if (camJump) camJump();
  if (S.op == null || S.op >= O.total - 0.01) { const sc = S.scope; setOpening(0); if (!sc && still()) openView(); }
  playFrom(O, O.stops.find(x => x > S.op + 0.01) || O.total);
}
function playFrom(O, end) {
  let last = performance.now(); const step = () => { const now = performance.now(), d = Math.min(0.2, (now - last) / 1000); last = now; const id = S.appr && S.appr.id; if (id !== O.id || S.op == null) { opPlay = 0; return; }
    if (G.opCam && !S.scope) follow(O, d); setOpening(Math.min(end, S.op + d)); if (S.op < end) opPlay = requestAnimationFrame(step); else { opPlay = 0; syncOp(); } };
  opPlay = requestAnimationFrame(step); syncOp();
}
function syncOp() {
  const a = S.appr, on = !!a && !!S.pose; { const was = document.body.dataset.op, now = on ? S.op != null ? '2' : '1' : ''; if (was !== now) { document.body.dataset.op = now; fitPose(); } } if (!on) return; const O = opening(a), sl = $('#opPos');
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
        else if (m.cmd === 'mesh') { gotMesh(m); prog.meshes = m.done; showProg(`Building surfaces · ${m.done} of ${m.total}`); building(m.done, m.total); if (m.done >= m.total) { G.built = true; if (S.op != null && S.appr) setOpening(Math.min(S.op, opening(S.appr).total)); } }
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
// The scan is cropped where the back of the head and the left ear touch its edge, which leaves holes in the scalp. They are closed here with a shallow dome.
function closeScalp(pos, nrm, ao, idx) {
  const E = new Map(), K = 1e6; for (let i = 0; i < idx.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const x = idx[i + a], y = idx[i + b], k = Math.min(x, y) * K + Math.max(x, y); E.set(k, (E.get(k) || 0) + 1); }
  const adj = new Map(), link = (x, y) => adj.has(x) ? adj.get(x).push(y) : adj.set(x, [y]); for (const [k, n] of E) if (n === 1) { const x = Math.floor(k / K), y = k % K; link(x, y); link(y, x); }
  const P = Array.from(pos), N = Array.from(nrm), A = Array.from(ao), I = Array.from(idx), seen = new Set(), at = (V, i) => [V[i * 3], V[i * 3 + 1], V[i * 3 + 2]];
  for (const s of adj.keys()) {
    if (seen.has(s)) continue; const loop = [s]; seen.add(s); for (let v = s; ;) { const w = adj.get(v).find(q => !seen.has(q)); if (w == null) break; seen.add(w); loop.push(w); v = w; }
    if (loop.length < 3 || loop.length > 120) continue; const n = loop.length, c = mean(loop.map(v => at(pos, v))), out = norm(mean(loop.map(v => at(nrm, v)))), rad = mean(loop.map(v => [len(sub(at(pos, v), c)), 0, 0]))[0], RN = 4; let prev = loop;
    for (let r = 1; r <= RN; r++) { const f = r / RN, row = []; for (let j = 0; j < (r === RN ? 1 : n); j++) { const b = at(pos, loop[j]), q = add(add(mul(b, 1 - f), mul(c, f)), mul(out, 0.13 * rad * (1 - (1 - f) * (1 - f)))), m = norm(add(mul(at(nrm, loop[j]), 1 - f), mul(out, 0.4 + f))); row.push(P.length / 3); P.push(...q); N.push(...m); A.push(ao[loop[j]] * (1 - f) | 0); }
      for (let j = 0; j < n; j++) { const j1 = (j + 1) % n; for (const t of r === RN ? [[prev[j], prev[j1], row[0]]] : [[prev[j], prev[j1], row[j]], [prev[j1], row[j1], row[j]]]) { const [a, b, d] = t.map(v => at(P, v)); I.push(...(dot(cross(sub(b, a), sub(d, a)), out) > 0 ? t : [t[0], t[2], t[1]])); } } prev = row; }
  }
  return [new Float32Array(P), new Float32Array(N), new Uint8Array(A), new Uint32Array(I)];
}
function gotMesh(m) {
  const s = S.byKey.get(m.key); if (!s) return;
  const pos = new Float32Array(m.pos), nrm = new Float32Array(m.nrm), ao = new Uint8Array(m.ao), idx = new Uint32Array(m.idx);
  s.mesh = s.sys === 'skin' ? mkMesh(...closeScalp(pos, nrm, ao, idx)) : mkMesh(pos, nrm, ao, idx); bounds(s);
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
  window.NA = { pick, moved, opPoint, THINGS, S, G, gear, follow, opening, setOpening, playOpening, setDepth,  KB, gl, cv, draw, pickPass, capHit, hitMesh, rayAt, camVecs, lookFrom, setPose, poseM, tableView, scopeView, roll, orbit, tanFov, structAt, mode, openApproach, setSlice, clearCorridor, minor, openR, schedule, buildTube };
}
renderTicks(); resize(); showMode(); setView('split'); placeSearch(); boot();
}
