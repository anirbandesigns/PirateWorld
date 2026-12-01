import * as THREE from 'three';
import { canvasTexture, mulberry, clamp } from './util.js';

// ---------- procedural wood ----------
export function woodTexture({ size = 1024, rows = 16, base = [26, 22, 19], vari = 10, seed = 1, wear = 0.5, bump = false, greenTint = 0 }) {
  const rnd = mulberry(seed);
  return canvasTexture(size, size, (ctx, w, h) => {
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const j = (rnd() - 0.5) * 2 * vari;
      const cr = clamp(base[0] + j + rnd() * 4, 0, 255),
        cg = clamp(base[1] + j * 0.9 + greenTint * rnd() * 6, 0, 255),
        cb = clamp(base[2] + j * 0.8, 0, 255);
      ctx.fillStyle = `rgb(${cr | 0},${cg | 0},${cb | 0})`;
      ctx.fillRect(0, r * rh, w, rh);
      // grain
      for (let k = 0; k < 70; k++) {
        const y = r * rh + rnd() * rh;
        ctx.strokeStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '70,70,60'},${0.05 + rnd() * 0.16})`;
        ctx.lineWidth = 0.6 + rnd() * 1.4;
        ctx.beginPath();
        let x = rnd() * w * 0.5;
        ctx.moveTo(x, y);
        const len = 80 + rnd() * 380;
        for (let s = 0; s < 6; s++) {
          x += len / 6;
          ctx.lineTo(x, y + (rnd() - 0.5) * 3);
        }
        ctx.stroke();
      }
      // butt joints + nails
      const joints = 1 + ((rnd() * 2) | 0);
      for (let k = 0; k < joints; k++) {
        const x = rnd() * w;
        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.fillRect(x, r * rh, 3, rh);
        ctx.fillStyle = 'rgba(160,170,150,0.35)';
        for (const nx of [x - 10, x + 13]) {
          ctx.beginPath();
          ctx.arc(nx, r * rh + rh * 0.3, 1.6, 0, 6.3);
          ctx.arc(nx, r * rh + rh * 0.7, 1.6, 0, 6.3);
          ctx.fill();
        }
      }
      // knots
      if (rnd() < 0.5) {
        const kx = rnd() * w,
          ky = r * rh + rh * (0.25 + rnd() * 0.5);
        const g = ctx.createRadialGradient(kx, ky, 1, kx, ky, rh * 0.5);
        g.addColorStop(0, 'rgba(0,0,0,0.7)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(kx - rh, ky - rh, rh * 2, rh * 2);
      }
      // seam
      ctx.fillStyle = 'rgba(0,0,0,0.9)';
      ctx.fillRect(0, r * rh, w, 2.5);
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(0, r * rh + 3, w, 1);
    }
    // stains / mildew blotches
    for (let k = 0; k < 40; k++) {
      const x = rnd() * w,
        y = rnd() * h,
        rr = 30 + rnd() * 110;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
      const green = rnd() < 0.55 && greenTint > 0;
      g.addColorStop(0, green ? `rgba(30,90,60,${0.18 * wear})` : `rgba(0,0,0,${0.3 * wear})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
    if (bump) {
      const img = ctx.getImageData(0, 0, w, h);
      for (let i = 0; i < img.data.length; i += 4) {
        const l = (img.data[i] + img.data[i + 1] + img.data[i + 2]) / 3;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = clamp(l * 3.5, 0, 255);
      }
      ctx.putImageData(img, 0, 0);
    }
  }, { srgb: !bump });
}

export function speckTexture(seed = 5, base = '#1c4a40') {
  const rnd = mulberry(seed);
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) {
      const a = rnd();
      ctx.fillStyle = a < 0.5 ? `rgba(10,30,26,${rnd() * 0.5})` : `rgba(120,200,170,${rnd() * 0.25})`;
      const s = 1 + rnd() * 5;
      ctx.fillRect(rnd() * w, rnd() * h, s, s * (0.5 + rnd()));
    }
  });
}

const GLSL_NOISE = /* glsl */ `
float hh(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float hn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hh(i),hh(i+vec2(1,0)),f.x), mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x), f.y); }
`;

export const PORT_X = [-9.4, -6.2, -3.0, 0.2, 3.4, 6.6, 9.4];
export const PORT_Y = 1.45;
export const BREACHES = [
  // cx, cy, rx, ry, side(+1 starboard)
  [-3.6, 2.0, 1.25, 0.72, 1],
  [5.2, 1.5, 1.1, 0.8, -1],
  [-10.5, 4.0, 1.15, 0.95, -1],
  [12.4, 2.6, 0.95, 0.7, 1],
  [1.6, 2.1, 0.8, 0.55, -1],
  [-15.2, 5.5, 0.85, 0.9, 1],
];

export const shared = { time: { value: 0 }, breach: { value: BREACHES.map((b) => new THREE.Vector4(b[0], b[1], b[2], b[3])) }, breachSide: { value: BREACHES.map((b) => b[4]) } };

export function makeHullMaterial() {
  const map = woodTexture({ rows: 14, base: [32, 29, 27], vari: 9, seed: 3, wear: 1.0, greenTint: 1 });
  const bump = woodTexture({ rows: 14, base: [40, 36, 32], vari: 9, seed: 3, bump: true });
  const m = new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 2.2, roughness: 0.82, metalness: 0.02, side: THREE.DoubleSide, color: 0xffffff });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shared.time;
    sh.uniforms.uBr = shared.breach;
    sh.uniforms.uBrSide = shared.breachSide;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vOP; uniform float uTime; uniform vec4 uBr[6]; uniform float uBrSide[6];
${GLSL_NOISE}
const float PX[7] = float[7](${PORT_X.map((x) => x.toFixed(2)).join(',')});
float deckLevel(float x){ return x < -12.9 ? 7.0 : (x < -6.0 ? 5.0 : (x > 10.5 ? 4.4 : 2.6)); }
float holeField(vec3 o){
  float d = 10.0;
  vec2 p = o.xy;
  for (int i=0;i<7;i++){
    vec2 q = abs(p - vec2(PX[i], ${PORT_Y.toFixed(2)})) - vec2(0.50, 0.44);
    d = min(d, max(q.x, q.y) - 0.0);
  }
  for (int i=0;i<6;i++){
    if (uBrSide[i]*o.z < 0.0) continue;
    vec2 c = uBr[i].xy; vec2 r = uBr[i].zw;
    vec2 q = (p - c)/r;
    float row = floor(p.y/0.27);
    float jag = hh(vec2(row, c.x)) - 0.5;
    float shape = max(abs(q.x + jag*0.9), abs(q.y)*0.92);
    shape = mix(shape, length(q), 0.3);
    shape += (hn(p*4.0 + c*3.0) - 0.5)*0.42;
    d = min(d, (shape - 1.0)*min(r.x,r.y));
  }
  return d;
}`,
      )
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
float hd = holeField(vOP);
if (hd < 0.0) discard;
float rimGlow = 1.0 - smoothstep(0.0, 0.16, hd);`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  float y = vOP.y;
  vec2 q = vOP.xy;
  if (gl_FrontFacing) {
    float nzz = hn(q*1.7);
    float slime = smoothstep(2.0, 0.1, y + (nzz-0.5)*1.5);
    float barn = smoothstep(0.60, 0.80, hn(q*15.0 + 3.0)) * smoothstep(1.0, -0.4, y + (nzz-0.5)*1.0);
    float drips = smoothstep(0.62, 0.92, hn(vec2(q.x*5.0, q.y*0.45))) * smoothstep(-1.0, 3.0, y)*0.7;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012,0.055,0.030), slime*0.88);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03,0.10,0.07), drips*0.5);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.26,0.28,0.25)*(0.5+hn(q*40.0)), barn*0.9);
  } else {
    diffuseColor.rgb *= 0.7;
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.002,0.004,0.003), (1.0-smoothstep(0.0,0.1,holeField(vOP)))*0.9);
}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
{
  vec3 gg = vec3(0.10, 1.0, 0.42);
  float pulse = 0.85 + 0.15*sin(uTime*1.7 + vOP.x*0.4);
  totalEmissiveRadiance += gg * rimGlow * 1.5 * pulse;
  if (!gl_FrontFacing && vOP.y < deckLevel(vOP.x) - 0.05) {
    float rib = smoothstep(0.30, 0.46, abs(fract(vOP.x/1.35) - 0.5));
    float sh = 0.75 + 0.25*hn(vOP.xy*3.0);
    totalEmissiveRadiance += gg * (0.35 + 1.1*rib) * sh * pulse;
  }
  if (gl_FrontFacing) {
    float slime = smoothstep(1.2, 0.0, vOP.y + (hn(vOP.xy*1.7)-0.5)*1.2);
    totalEmissiveRadiance += vec3(0.01,0.09,0.035) * slime * (0.6 + 0.4*sin(uTime*1.2 + vOP.x*0.7));
  }
}`,
      );
  };
  return m;
}

export function makeMaterials() {
  const woodMap = woodTexture({ rows: 6, base: [26, 21, 17], vari: 8, seed: 8, wear: 1, greenTint: 1 });
  const deckMap = woodTexture({ rows: 16, base: [64, 57, 49], vari: 12, seed: 12, wear: 0.8, greenTint: 1 });
  const deckBump = woodTexture({ rows: 16, base: [64, 57, 49], vari: 12, seed: 12, bump: true });
  const verdTex = speckTexture(9, '#2a7a68');
  const M = {
    hull: makeHullMaterial(),
    wood: new THREE.MeshStandardMaterial({ map: woodMap, roughness: 0.85, color: 0xcfd6d0 }),
    deck: new THREE.MeshStandardMaterial({ map: deckMap, bumpMap: deckBump, bumpScale: 1.5, roughness: 0.9, color: 0xffffff }),
    iron: new THREE.MeshStandardMaterial({ color: 0x1c2224, roughness: 0.55, metalness: 0.75 }),
    verd: new THREE.MeshStandardMaterial({ map: verdTex, color: 0x5fae92, roughness: 0.6, metalness: 0.2, emissive: 0x03221a, emissiveIntensity: 0.8 }),
    rope: new THREE.MeshStandardMaterial({ color: 0x3a3126, roughness: 1 }),
    bone: new THREE.MeshStandardMaterial({ color: 0xc9d4be, roughness: 0.65, emissive: 0x1d4a2c, emissiveIntensity: 1.1 }),
    cloth: new THREE.MeshStandardMaterial({ color: 0x1b2420, roughness: 1, side: THREE.DoubleSide }),
    clothRed: new THREE.MeshStandardMaterial({ color: 0x3a1713, roughness: 1, side: THREE.DoubleSide }),
    inner: new THREE.MeshStandardMaterial({ color: 0x0c1a15, roughness: 0.9, emissive: new THREE.Color(0.03, 0.42, 0.18), emissiveIntensity: 0.9, side: THREE.DoubleSide }),
    black: new THREE.MeshStandardMaterial({ color: 0x07090a, roughness: 0.8 }),
  };
  M.rope.userData.sway = false;
  return M;
}
