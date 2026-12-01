import * as THREE from 'three';
import { RopeBuilder } from './batch.js';
import { hullAt } from './hull.js';
import { mulberry, canvasTexture } from './util.js';
import { MOON_DIR } from './sky.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const up = new THREE.Vector3(0, 1, 0);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();

export function cylBetween(B, mat, A, Bp, r0, r1, seg = 8) {
  const d = new THREE.Vector3().subVectors(Bp, A);
  const len = d.length();
  const geo = new THREE.CylinderGeometry(r1, r0, len, seg, 1);
  _q.setFromUnitVectors(up, d.clone().normalize());
  _m.compose(A.clone().add(Bp).multiplyScalar(0.5), _q, new THREE.Vector3(1, 1, 1));
  B.addMatrix(geo, mat, _m);
  geo.dispose();
}

// ---------------- sails ----------------
const NOISE = /* glsl */ `
float hh(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float hn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hh(i),hh(i+vec2(1,0)),f.x), mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*hn(p); p=p*2.03+vec2(11.3,7.1); a*=.5; } return s; }
`;

const sailVert = /* glsl */ `
uniform float uTime, uPhase, uType, uW, uDrop, uBillow, uFlutter;
uniform vec3 uBdir, uT, uP, uC;
varying vec2 vUv; varying vec3 vN; varying vec3 vWP; varying vec3 vV;
vec3 restPos(vec2 uv){
  if (uType < 0.5) {
    float wv = 1.0 + 0.10*uv.y;
    vec3 p = vec3(0.0, -uv.y*uDrop, (uv.x-0.5)*uW*wv);
    p.y += uv.y*uv.y*sin(3.14159*uv.x)*0.55;
    return p;
  }
  vec3 head = mix(uT, uP, uv.x);
  return mix(head, uC, uv.y);
}
vec3 sailPos(vec2 uv){
  vec3 p = restPos(uv);
  float su = sin(3.14159*clamp(uv.x,0.0,1.0));
  float prof = smoothstep(0.0,0.5,uv.y)*(1.0 - 0.3*uv.y*uv.y);
  if (uType > 0.5) prof = sin(3.14159*clamp(uv.y*0.9+0.05,0.0,1.0))*0.9;
  float b = uBillow*pow(su,0.7)*prof*(1.0 + 0.10*sin(uTime*0.7 + uPhase));
  float fl = sin(uv.x*7.0 + uv.y*4.0 - uTime*2.6 + uPhase)*0.10 + sin(uv.x*13.0 - uv.y*7.0 - uTime*4.1 + uPhase*1.7)*0.05;
  float freer = (0.2 + 0.8*uv.y)*(0.35 + 0.65*su);
  float gust = sin(uTime*0.55 + uPhase + uv.x*2.0)*0.10*prof*uBillow;
  p += uBdir*(b + fl*freer*uFlutter*1.6 + gust);
  // edges flap sideways a bit
  p.y += sin(uv.x*5.0 - uTime*3.0 + uPhase)*0.05*uv.y*uFlutter;
  return p;
}
void main(){
  vUv = uv;
  vec3 p = sailPos(uv);
  vec3 pu = sailPos(uv + vec2(0.012,0.0));
  vec3 pv = sailPos(uv + vec2(0.0,0.012));
  vec3 n = normalize(cross(pu-p, pv-p));
  vN = normalize(mat3(modelMatrix)*n);
  vec4 wp = modelMatrix*vec4(p,1.0);
  vWP = wp.xyz;
  vV = cameraPosition - wp.xyz;
  gl_Position = projectionMatrix*viewMatrix*wp;
}`;

const sailFrag = /* glsl */ `
precision highp float;
uniform float uTime, uPhase, uType, uW, uDrop, uSeed, uHoleAmt, uGlow;
uniform vec3 uMoonDir;
varying vec2 vUv; varying vec3 vN; varying vec3 vWP; varying vec3 vV;
${NOISE}
float segd(vec2 p, vec2 a, vec2 b){ vec2 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.); return length(pa-ba*h); }
void main(){
  vec2 uv = vUv;
  vec2 m = uv*vec2(uW, uDrop);
  // ---- cloth mask: ragged foot, ragged sides, holes, slashes
  float s = 100.0;
  float stripW = 0.34;
  float strip = floor(m.x/stripW);
  float hs = hh(vec2(strip, uSeed));
  float depth = 0.05 + 1.1*pow(hs,3.2) + 0.12*hn(vec2(m.x*3.0, uSeed));
  depth += (fract(m.x/stripW)-0.5)*0.35*hs;
  if (uType < 0.5) s = min(s, (1.0-uv.y)*uDrop - depth);
  float sideCut = hh(vec2(floor(m.y*2.5), uSeed+3.0))*0.30 + 0.04;
  float sideDist = min(uv.x, 1.0-uv.x)*uW;
  s = min(s, sideDist - sideCut);
  // holes
  for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++){
    vec2 cell = floor(m/2.4) + vec2(float(i),float(j));
    float r1 = hh(cell + uSeed*1.7);
    if (r1 < uHoleAmt) {
      vec2 c = (cell + vec2(hh(cell+3.1), hh(cell+7.7)))*2.4;
      float rad = 0.25 + 0.65*hh(cell+11.3);
      vec2 q = (m - c)/vec2(rad, rad*(0.6+0.8*hh(cell+5.0)));
      float sh = (length(q) - 1.0 + (hn(m*4.5+cell)-0.5)*0.55)*rad;
      s = min(s, sh);
    }
  }
  // slashes
  for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++){
    vec2 cell = floor(m/4.6) + vec2(float(i),float(j));
    float r1 = hh(cell + uSeed*2.9 + 40.0);
    if (r1 < uHoleAmt*0.7) {
      vec2 c = (cell + vec2(hh(cell+8.1), hh(cell+2.7)))*4.6;
      float ang = hh(cell+9.9)*3.14159;
      vec2 dir = vec2(cos(ang), sin(ang));
      float L = 0.7 + 1.5*hh(cell+1.3);
      float sh = segd(m, c-dir*L, c+dir*L) - (0.03 + 0.10*hn(m*5.0)*(0.6+0.4*sin(dot(m-c,dir)*2.0)));
      s = min(s, sh);
    }
  }
  if (s < 0.0) discard;
  float edge = 1.0 - smoothstep(0.0, 0.16, s);

  // ---- ghost cloth
  vec3 base = vec3(0.12, 0.78, 0.42);
  float mild = fbm(m*0.28 + uSeed*3.0);
  float mildew = smoothstep(0.46, 0.78, mild);
  float pan = abs(fract(m.x/1.15) - 0.5);
  float seam = smoothstep(0.455, 0.5, pan);
  float weave = 0.93 + 0.07*sin(m.x*70.0)*sin(m.y*70.0);
  float stain = fbm(m*vec2(1.2,0.5) + 20.0 + uSeed);
  vec3 col = base*weave;
  col = mix(col, vec3(0.035,0.14,0.09), mildew*0.8);
  col = mix(col, vec3(0.10,0.30,0.20), smoothstep(0.55,0.9,stain)*0.5);
  col *= 1.0 - 0.38*seam;
  col *= 1.0 - 0.45*smoothstep(0.62,1.0,uv.y)*hn(m*0.9)*(uType<0.5?1.0:0.0);
  col *= 0.55 + 0.45*smoothstep(0.0,0.10,uv.y*(uType<0.5?1.0:1.0)); // darker toward the yard
  vec3 N = normalize(vN);
  vec3 V = normalize(vV);
  float nl = abs(dot(N, uMoonDir));
  float pulse = 0.86 + 0.20*sin(uTime*0.8 + uPhase) + 0.08*sin(uTime*2.1 + uPhase*2.0);
  float rim = pow(1.0 - abs(dot(N,V)), 2.0);
  vec3 outc = col*(0.42 + 0.7*nl + 0.45*rim)*pulse*uGlow;
  outc += vec3(0.3,1.0,0.65)*edge*0.9*pulse;
  gl_FragColor = vec4(outc, 1.0);
}`;

export function makeSail(opts) {
  const {
    type = 0, W = 10, drop = 6, billow = 1.2, bdir = V(1, 0, 0), T = V(0, 0, 0), P = V(0, 1, 0), C = V(1, 0, 0), seed = 1, hole = 0.3, phase = 0, glow = 0.72, flutter = 1,
  } = opts;
  const mat = new THREE.ShaderMaterial({
    vertexShader: sailVert,
    fragmentShader: sailFrag,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uPhase: { value: phase },
      uType: { value: type },
      uW: { value: type === 0 ? W : T.distanceTo(P) },
      uDrop: { value: type === 0 ? drop : Math.max(T.distanceTo(C), P.distanceTo(C)) * 0.7 },
      uBillow: { value: billow },
      uFlutter: { value: flutter },
      uBdir: { value: bdir },
      uT: { value: T },
      uP: { value: P },
      uC: { value: C },
      uSeed: { value: seed },
      uHoleAmt: { value: hole },
      uGlow: { value: glow },
      uMoonDir: { value: MOON_DIR },
    },
  });
  const geo = new THREE.PlaneGeometry(1, 1, 40, 30);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

// ---------------- flags ----------------
const flagVert = /* glsl */ `
uniform float uTime, uW, uH, uPhase;
varying vec2 vUv;
vec3 fp(vec2 uv){
  float k = uv.x;
  vec3 p = vec3(uv.x*uW, (uv.y-0.5)*uH, 0.0);
  float a = k*k*0.8 + 0.1*k;
  p.z += sin(uv.x*6.0 - uTime*5.0 + uPhase)*0.32*a*uW*0.16 + sin(uv.x*11.0 - uTime*8.2 + uv.y*2.0)*0.08*a;
  p.y += sin(uv.x*5.0 - uTime*4.0 + uPhase)*(0.18*uH + 0.25)*a + sin(uv.x*9.0 - uTime*6.5)*0.1*a;
  return p;
}
void main(){ vUv = uv; vec3 p = fp(uv); gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.0); }`;
const flagFrag = /* glsl */ `
precision highp float;
uniform sampler2D uTex; uniform float uTime, uPhase, uSeed, uGlow;
varying vec2 vUv;
${NOISE}
void main(){
  vec2 uv = vUv;
  float tat = 0.05 + 0.22*hn(vec2(floor(uv.y*14.0), uSeed))*smoothstep(0.55,1.0,uv.x);
  float rag = (1.0-uv.x) - tat*smoothstep(0.5,1.0,uv.x) + (hn(uv*vec2(8.0,14.0)+uSeed)-0.5)*0.08*uv.x;
  float edgeY = min(uv.y, 1.0-uv.y) - (hn(vec2(uv.x*10.0, uSeed))*0.05)*step(0.5,uv.x);
  if (rag < 0.0 || edgeY < 0.0) discard;
  vec4 t = texture2D(uTex, uv);
  float pulse = 0.8 + 0.3*sin(uTime*1.3 + uPhase);
  vec3 cloth = t.rgb*0.9;
  vec3 glow = vec3(0.30,1.0,0.60)*t.a*1.9*pulse*uGlow;
  float edge = 1.0 - smoothstep(0.0,0.04,rag);
  gl_FragColor = vec4(cloth + glow + vec3(0.1,0.6,0.35)*edge*0.5, 1.0);
}`;
export function skullFlagTexture() {
  return canvasTexture(512, 340, (ctx, w, h) => {
    ctx.fillStyle = '#0a0d0c';
    ctx.fillRect(0, 0, w, h);
    const rnd = mulberry(4);
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = `rgba(${20 + rnd() * 30},${30 + rnd() * 30},${25 + rnd() * 20},${rnd() * 0.5})`;
      ctx.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 40, 1 + rnd() * 3);
    }
    // glowing skull and crossbones painted into alpha (white = glow)
    const glow = document.createElement('canvas');
    glow.width = w; glow.height = h;
    const g = glow.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineCap = 'round';
    const cx = w * 0.5, cy = h * 0.46;
    g.lineWidth = 17;
    g.beginPath(); g.moveTo(cx - 140, cy + 100); g.lineTo(cx + 140, cy - 10); g.moveTo(cx + 140, cy + 100); g.lineTo(cx - 140, cy - 10); g.stroke();
    for (const [bx, by] of [[-150, 105], [-150, 85], [150, 105], [150, 85], [-150, -12], [-150, 8], [150, -12], [150, 8]]) { g.beginPath(); g.arc(cx + bx, cy + by - 5, 15, 0, 6.3); g.fill(); }
    g.beginPath(); g.ellipse(cx, cy - 30, 62, 58, 0, 0, 6.3); g.fill();
    g.fillRect(cx - 38, cy + 10, 76, 52);
    g.fillStyle = '#000';
    g.beginPath(); g.ellipse(cx - 24, cy - 26, 17, 20, 0, 0, 6.3); g.ellipse(cx + 24, cy - 26, 17, 20, 0, 0, 6.3); g.fill();
    g.beginPath(); g.moveTo(cx, cy - 2); g.lineTo(cx - 9, cy + 18); g.lineTo(cx + 9, cy + 18); g.fill();
    for (let i = -2; i <= 2; i++) g.fillRect(cx + i * 15 - 2, cy + 42, 4, 20);
    const gd = g.getImageData(0, 0, w, h);
    const id = ctx.getImageData(0, 0, w, h);
    for (let i = 0; i < id.data.length; i += 4) {
      const v = gd.data[i];
      id.data[i] = id.data[i] * (1 - v / 255) + 210 * (v / 255) * 0.4;
      id.data[i + 1] = id.data[i + 1] * (1 - v / 255) + 235 * (v / 255) * 0.4;
      id.data[i + 2] = id.data[i + 2] * (1 - v / 255) + 215 * (v / 255) * 0.4;
      id.data[i + 3] = v;
    }
    ctx.putImageData(id, 0, 0);
  }, { repeat: false });
}
export function plainFlagTexture(rgb = [14, 24, 20]) {
  return canvasTexture(64, 64, (ctx, w, h) => {
    ctx.fillStyle = `rgb(${rgb.join(',')})`;
    ctx.fillRect(0, 0, w, h);
    ctx.clearRect(0, 0, 0, 0);
  }, { repeat: false });
}
export function makeFlag({ w = 5, h = 3.4, tex, seed = 1, phase = 0, glow = 1 }) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: flagVert,
    fragmentShader: flagFrag,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uW: { value: w }, uH: { value: h }, uPhase: { value: phase }, uTex: { value: tex }, uSeed: { value: seed }, uGlow: { value: glow } },
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 30, 14), mat);
  mesh.frustumCulled = false;
  return mesh;
}

// ---------------- ropes with sway ----------------
export function makeRopeMaterial() {
  const mat = new THREE.MeshStandardMaterial({ color: 0x3e3427, roughness: 1, emissive: 0x03100b, emissiveIntensity: 1 });
  const u = { value: 0 };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = u;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aSway; uniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float sw = aSway.x;
        transformed.x += sw*(0.25 + 0.55*sin(uTime*1.3 + aSway.y)) + sw*0.25*sin(uTime*2.9 + aSway.y*2.0);
        transformed.z += sw*0.45*sin(uTime*1.7 + aSway.y*1.3 + 1.0);`,
      );
  };
  return { mat, time: u };
}

// ---------------- full rig ----------------
export const MASTS = {
  fore: { x: 9.0, base: 2.6, lowTop: 15.2, topTop: 23.2, tgTop: 28.0, plat: 14.6, platR: 2.1, r: 0.46 },
  main: { x: -1.5, base: 2.6, lowTop: 17.4, topTop: 25.8, tgTop: 32.0, plat: 16.8, platR: 2.5, r: 0.54 },
  miz: { x: -10.8, base: 5.0, lowTop: 15.4, topTop: 22.4, tgTop: 22.4, plat: 15.0, platR: 1.7, r: 0.38 },
};

export function buildRig(B, M, ropeB, sailsOut, tips) {
  const rnd = mulberry(77);
  const rb = ropeB;
  const channelPts = {};

  function mast(name, cfg) {
    const { x, base, lowTop, topTop, tgTop, plat, platR, r } = cfg;
    cylBetween(B, M.wood, V(x, base, 0), V(x, lowTop, 0), r, r * 0.66, 12);
    cylBetween(B, M.wood, V(x, lowTop - 1.2, 0), V(x, topTop, 0), r * 0.5, r * 0.34, 10);
    if (tgTop > topTop) cylBetween(B, M.wood, V(x, topTop - 1.0, 0), V(x, tgTop, 0), r * 0.32, r * 0.16, 8);
    // iron hoops
    for (let y = base + 1.2; y < lowTop - 1; y += 2.3) B.add(new THREE.TorusGeometry(r * 0.88 - (y - base) * 0.012, 0.045, 5, 14), M.iron, x, y, 0, Math.PI / 2, 0, 0);
    // top platform
    B.add(new THREE.CylinderGeometry(platR, platR * 0.92, 0.16, 18), M.wood, x, plat, 0);
    B.add(new THREE.TorusGeometry(platR, 0.05, 5, 24), M.wood, x, plat + 0.85, 0, Math.PI / 2, 0, 0);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      B.add(new THREE.CylinderGeometry(0.04, 0.04, 0.85, 5), M.wood, x + Math.cos(a) * platR * 0.97, plat + 0.45, Math.sin(a) * platR * 0.97);
    }
    // crosstrees + cap
    B.add(new THREE.BoxGeometry(0.2, 0.18, platR * 1.7), M.wood, x, lowTop + 0.1, 0);
    B.add(new THREE.BoxGeometry(1.6, 0.16, 0.2), M.wood, x, lowTop + 0.1, 0);
    B.add(new THREE.CylinderGeometry(r * 0.62, r * 0.7, 0.36, 10), M.iron, x, lowTop + 0.05, 0);
    if (topTop > lowTop) B.add(new THREE.CylinderGeometry(r * 0.4, r * 0.46, 0.3, 8), M.iron, x, topTop, 0);
    // finial
    const tipY = (tgTop > topTop ? tgTop : topTop) + 0.9;
    cylBetween(B, M.wood, V(x, tipY - 0.9, 0), V(x, tipY + 0.2, 0), r * 0.14, r * 0.05, 6);
    B.add(new THREE.SphereGeometry(r * 0.22, 8, 6), M.verd, x, tipY + 0.28, 0);
    tips.push({ pos: V(x, tipY + 0.45, 0), kind: 'mast' });
  }
  for (const [n, c] of Object.entries(MASTS)) mast(n, c);

  // ---- yards
  function yard(x, y, L, r, name) {
    const A = V(x, y, -L / 2),
      Bp = V(x, y, L / 2);
    cylBetween(B, M.wood, A, V(x, y, 0), r * 0.35, r, 8);
    cylBetween(B, M.wood, V(x, y, 0), Bp, r, r * 0.35, 8);
    B.add(new THREE.CylinderGeometry(r * 1.5, r * 1.5, 0.35, 10), M.iron, x, y, 0, Math.PI / 2, 0, 0);
    B.add(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.3, 6), M.iron, x, y, -L / 2 + 0.05, Math.PI / 2, 0, 0);
    B.add(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.3, 6), M.iron, x, y, L / 2 - 0.05, Math.PI / 2, 0, 0);
    tips.push({ pos: V(x + 0.1, y + 0.15, -L / 2), kind: 'yard' }, { pos: V(x + 0.1, y + 0.15, L / 2), kind: 'yard' });
    return { y, L, x, A, Bp };
  }

  const yards = {
    fore1: yard(MASTS.fore.x + 0.15, 11.2, 13, 0.2),
    fore2: yard(MASTS.fore.x + 0.15, 19.6, 9.6, 0.16),
    fore3: yard(MASTS.fore.x + 0.15, 25.0, 6.4, 0.11),
    main1: yard(MASTS.main.x + 0.15, 12.8, 16, 0.24),
    main2: yard(MASTS.main.x + 0.15, 22.0, 12, 0.18),
    main3: yard(MASTS.main.x + 0.15, 27.6, 8.2, 0.12),
    gibbet: yard(MASTS.miz.x + 0.1, 19.2, 10.5, 0.14),
  };

  // lateen yard on the mizzen
  const LT = V(-5.0, 8.4, 0.35),
    LP = V(-17.6, 20.0, 0.35),
    LC = V(-19.2, 9.4, 0.35);
  cylBetween(B, M.wood, LT, LP, 0.24, 0.1, 8);
  tips.push({ pos: LP.clone().add(V(0, 0.3, 0)), kind: 'yard' });
  cylBetween(B, M.wood, LC.clone().add(V(0.3, 0, 0)), V(-12.2, 8.2, 0.35), 0.1, 0.1, 6); // boom-ish sheet spar

  // ---- sails
  const W = (u) => (u ? 1 : 0);
  const bd = V(1, 0, -0.18).normalize();
  const addSail = (opt, pos) => {
    const s = makeSail(opt);
    s.position.copy(pos);
    sailsOut.push(s);
  };
  const sq = (y, ya, x, w, drop, billow, seed, hole, ph, glow = 0.72) =>
    addSail({ type: 0, W: w * 0.97, drop, billow, bdir: bd, seed, hole, phase: ph, glow }, V(x + 0.45, ya, 0));
  sq(0, 11.2, MASTS.fore.x, 13, 6.8, 1.5, 1.0, 0.34, 0.2);
  sq(0, 19.6, MASTS.fore.x, 9.6, 5.0, 1.15, 2.0, 0.28, 1.7);
  sq(0, 25.0, MASTS.fore.x, 6.4, 3.9, 0.85, 3.0, 0.24, 3.1);
  sq(0, 12.8, MASTS.main.x, 16, 7.4, 1.7, 4.0, 0.36, 4.4);
  sq(0, 22.0, MASTS.main.x, 12, 5.4, 1.3, 5.0, 0.3, 2.6);
  sq(0, 27.6, MASTS.main.x, 8.2, 4.1, 0.95, 6.0, 0.25, 5.2);
  // lateen
  addSail({ type: 1, T: LT.clone(), P: LP.clone(), C: LC.clone(), billow: 1.6, bdir: V(0, 0, -1), seed: 7.0, hole: 0.3, phase: 0.9, glow: 0.72 }, V(0, 0, 0));
  // jibs on the stays
  addSail({ type: 1, T: V(28.4, 8.9, 0.15), P: V(10.3, 24.6, 0.15), C: V(20.2, 7.4, 0.15), billow: 1.25, bdir: V(0, 0, -1), seed: 8.0, hole: 0.3, phase: 2.2, glow: 0.72 }, V(0, 0, 0));
  addSail({ type: 1, T: V(21.8, 7.0, 0.15), P: V(10.2, 16.8, 0.15), C: V(15.0, 5.4, 0.15), billow: 0.9, bdir: V(0, 0, -1), seed: 9.0, hole: 0.28, phase: 3.7, glow: 0.72 }, V(0, 0, 0));
  // spars for jib heads
  cylBetween(B, M.rope, V(28.4, 8.9, 0.15), V(10.3, 24.6, 0.15), 0.05, 0.05, 4);

  // ---- bowsprit
  cylBetween(B, M.wood, V(11.4, 4.5, 0), V(26.6, 8.5, 0), 0.38, 0.2, 10);
  cylBetween(B, M.wood, V(25.5, 8.2, 0), V(35.0, 10.7, 0), 0.17, 0.07, 8);
  B.add(new THREE.CylinderGeometry(0.25, 0.25, 0.3, 8), M.iron, 22.0, 7.4, 0, 0, 0, Math.atan2(4, 15.2) - Math.PI / 2 + Math.PI / 2 * 0);
  tips.push({ pos: V(35.1, 10.8, 0), kind: 'mast' });
  // spritsail yard
  cylBetween(B, M.wood, V(21.0, 6.7, -3.6), V(21.0, 6.7, 3.6), 0.09, 0.09, 6);
  yards.sprit = { y: 6.7, L: 7.2, x: 21 };
  addSail({ type: 0, W: 6.6, drop: 3.6, billow: 0.7, bdir: bd, seed: 10, hole: 0.3, phase: 1.1, glow: 0.7 }, V(21.3, 6.6, 0));

  // ---- shrouds + ratlines
  function shrouds(cfg, n, topY, spread, anchorY = 3.3) {
    const { x } = cfg;
    for (const side of [-1, 1]) {
      const tops = [],
        bots = [];
      for (let k = 0; k < n; k++) {
        const fx = (k - (n - 1) / 2) * spread;
        const topP = V(x + fx * 0.45 - 0.1, topY - 0.15, side * (cfg.platR * 0.6 + 0.12));
        const w = hullAt(x + fx, anchorY)[1];
        const bot = V(x + fx, anchorY + 0.05, side * (w + 0.75));
        tops.push(topP);
        bots.push(bot);
        rb.span(topP, bot, 0.06, 0.02, 4);
        // deadeye
        B.add(new THREE.CylinderGeometry(0.17, 0.17, 0.1, 8), M.wood, bot.x, bot.y, bot.z, Math.PI / 2, 0, 0);
      }
      // channel plank
      const w0 = hullAt(x, anchorY - 0.1)[1];
      B.add(new THREE.BoxGeometry(spread * n + 0.8, 0.14, 0.9), M.wood, x, anchorY - 0.15, side * (w0 + 0.45));
      // ratlines (some rotten ones missing)
      for (let k = 0; k < n - 1; k++) {
        const a0 = bots[k],
          a1 = bots[k + 1],
          b0 = tops[k],
          b1 = tops[k + 1];
        const steps = Math.floor((topY - 1.2 - (anchorY + 1.4)) / 0.62);
        for (let s = 1; s <= steps; s++) {
          if (rnd() < 0.17) continue;
          const f = s / (steps + 1) * 0.96 + 0.02;
          const P0 = a0.clone().lerp(b0, f),
            P1 = a1.clone().lerp(b1, f);
          rb.line([P0, P0.clone().lerp(P1, 0.5).add(V(0, -0.04, 0)), P1], 0.025);
        }
      }
    }
  }
  shrouds(MASTS.fore, 5, MASTS.fore.plat, 0.95);
  shrouds(MASTS.main, 6, MASTS.main.plat, 0.95);
  shrouds(MASTS.miz, 4, MASTS.miz.plat, 0.9, 5.1);

  // topmast shrouds from the crosstrees/platform to topmast head
  for (const [cfg, ymax] of [[MASTS.fore, 22.4], [MASTS.main, 25.0], [MASTS.miz, 21.6]]) {
    for (const side of [-1, 1]) {
      for (let k = -1; k <= 1; k++) {
        const topP = V(cfg.x + k * 0.12, ymax, side * 0.18);
        const bot = V(cfg.x + k * 0.9, cfg.plat + 0.3, side * (cfg.platR * 0.65));
        rb.span(topP, bot, 0.04, 0.02, 3);
      }
      const A = V(cfg.x - 0.1, cfg.plat + 1.0, side * (cfg.platR * 0.55)),
        Bq = V(cfg.x - 0.1, ymax - 0.8, side * 0.3);
      for (let s = 1; s < 8; s++) {
        if (rnd() < 0.25) continue;
        const f = s / 8;
        const p0 = A.clone().lerp(Bq, f).add(V(-0.45 * (1 - f), 0, side * 0.4 * (1 - f))),
          p1 = A.clone().lerp(Bq, f).add(V(0.45 * (1 - f), 0, -side * 0.0));
        rb.line([p0, p1], 0.02);
      }
    }
  }

  // ---- stays
  rb.span(V(MASTS.main.x, 27.0, 0), V(MASTS.fore.x - 0.2, 14.0, 0), 0.06, 0.7, 10); // main topmast stay
  rb.span(V(MASTS.main.x + 0.2, 17.2, 0), V(MASTS.fore.x - 0.3, 4.6, 0), 0.07, 0.5, 8);
  rb.span(V(MASTS.fore.x + 0.2, 22.8, 0), V(26.0, 8.3, 0), 0.07, 0.8, 12); // fore topmast stay
  rb.span(V(MASTS.fore.x + 0.1, 14.8, 0), V(24.0, 7.7, 0), 0.07, 0.5, 10);
  rb.span(V(MASTS.miz.x, 22.0, 0), V(MASTS.main.x - 0.2, 14.0, 0), 0.05, 0.6, 8);
  rb.span(V(MASTS.miz.x + 0.1, 14.9, 0), V(MASTS.main.x - 0.4, 6.0, 0), 0.06, 0.4, 8);
  // bowsprit gammoning & bobstays
  rb.span(V(34.6, 10.6, 0), V(18.9, 2.0, 0), 0.05, 0.1, 8);
  rb.span(V(26.4, 8.4, 0), V(18.7, 2.6, 0), 0.05, 0.1, 5);
  // backstays
  for (const side of [-1, 1]) {
    for (const [cfg, ytop, xs, yb] of [[MASTS.main, 25.2, [-6, -7.4], 5.9], [MASTS.fore, 22.6, [3, 2.2], 3.7], [MASTS.miz, 21.8, [-17, -17.8], 7.9]]) {
      xs.forEach((bx, i) => {
        const w = hullAt(bx, yb)[1];
        rb.span(V(cfg.x - 0.1 - i * 0.2, ytop - i * 0.3, side * 0.2), V(bx, yb, side * (w + 0.1)), 0.05, 0.35, 7);
      });
    }
  }

  // ---- yard lifts, braces, sheets
  const yardRig = (y, ymast, cfg, sheetXs) => {
    const yd = y;
    for (const side of [-1, 1]) {
      const end = V(yd.x, yd.y, side * yd.L * 0.5);
      rb.span(V(cfg.x + 0.1, ymast, side * 0.2), end, 0.035, 0.1, 5);
      // brace to deck aft
      const bx = cfg.x - 5.0;
      const w = hullAt(bx, 3.6)[1];
      rb.span(end, V(bx, 3.7, side * (w - 0.2)), 0.03, 0.8, 8);
      // sheets from foot corners
      const w2 = hullAt(cfg.x + sheetXs, 3.0)[1];
      rb.span(V(yd.x + 0.5, yd.y - yd.drop * 1.0, side * yd.L * 0.46), V(cfg.x + sheetXs, 3.1, side * (w2 - 0.1)), 0.04, 0.4, 7);
    }
  };
  yards.fore1.drop = 6.8; yards.fore2.drop = 5.0; yards.main1.drop = 7.4; yards.main2.drop = 5.4; yards.fore3.drop = 3.9; yards.main3.drop = 4.1;
  yardRig(yards.fore1, 14.8, MASTS.fore, 1.0);
  yardRig(yards.fore2, 22.5, MASTS.fore, 0.5);
  yardRig(yards.main1, 17.0, MASTS.main, 1.0);
  yardRig(yards.main2, 25.2, MASTS.main, 0.5);
  yardRig(yards.fore3, 27.6, MASTS.fore, 0.2);
  yardRig(yards.main3, 31.4, MASTS.main, 0.2);
  // gibbet yard lifts
  for (const side of [-1, 1]) {
    const end = V(yards.gibbet.x, yards.gibbet.y, side * 5.25);
    rb.span(V(MASTS.miz.x + 0.1, 22.0, side * 0.1), end, 0.035, 0.1, 4);
  }
  // lateen rigging
  rb.span(V(-9.5, 14.4, 0.4), V(-4.2, 5.4, 0.4), 0.05, 0.3, 6);
  rb.span(LP, V(-18.6, 7.6, 0.8), 0.05, 0.1, 6);
  rb.span(LC, V(-13.6, 7.3, 0.4), 0.04, 0.3, 6);

  // ---- hanging broken lines
  let ph = 0;
  const dangle = (x, y, z, len, r = 0.04) => {
    const pts = [];
    const n = 7;
    for (let i = 0; i <= n; i++) pts.push(V(x + 0.05 * Math.sin(i), y - (len * i) / n, z));
    rb.line(pts, r, 0.55 + len * 0.1, (ph += 1.7));
  };
  dangle(yards.main1.x, 12.7, -8.0, 5.5);
  dangle(yards.main1.x, 12.7, 7.6, 3.2);
  dangle(yards.main1.x - 0.2, 12.7, -4.3, 2.1);
  dangle(yards.main2.x, 21.9, 6.0, 4.4);
  dangle(yards.main2.x, 21.9, -5.9, 2.6);
  dangle(yards.fore1.x, 11.1, 6.4, 4.8);
  dangle(yards.fore1.x, 11.1, -6.4, 3.1);
  dangle(yards.fore2.x, 19.5, -4.8, 3.6);
  dangle(yards.fore3.x, 24.9, 3.2, 2.5);
  dangle(yards.main3.x, 27.5, -4.1, 3.0);
  dangle(MASTS.fore.x + 0.3, MASTS.fore.plat, 1.8, 4.2, 0.05);
  dangle(MASTS.main.x - 0.5, MASTS.main.plat, -2.2, 5.4, 0.05);
  dangle(MASTS.main.x + 0.4, MASTS.main.plat, 2.0, 3.2, 0.05);
  dangle(-17.2, 19.5, 0.4, 3.3, 0.04);
  dangle(yards.gibbet.x, 19.1, -5.2, 2.6);

  return { yards, LT, LP, LC };
}
