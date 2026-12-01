import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { WAVE_GLSL } from './waves.js';
import { SKY_COMMON, MOON_DIR } from './sky.js';
import { makeWaterTexture } from './util.js';

const vertexShader = /* glsl */ `
uniform float uTime, uTravel;
uniform mat4 textureMatrix;
uniform mat4 uModelInv;
varying vec3 vWorld; varying vec3 vN; varying float vFold; varying vec2 vWP; varying vec2 vP0;
varying vec4 vRefl; varying float vY;
${WAVE_GLSL}
void main(){
  vec4 w0 = modelMatrix * vec4(position, 1.0);
  vec2 p0 = w0.xz;
  vec2 wp = p0 + vec2(uTravel, 0.0);
  float dist = length(p0 - cameraPosition.xz);
  vec3 nrm; float fold;
  vec3 d = gerstner(wp, uTime, dist, nrm, fold);
  vec3 wpos = vec3(p0.x + d.x, d.y, p0.y + d.z);
  vWorld = wpos; vN = nrm; vFold = fold; vWP = wp; vP0 = p0; vY = d.y;
  vRefl = textureMatrix * (uModelInv * vec4(wpos, 1.0));
  gl_Position = projectionMatrix * viewMatrix * vec4(wpos, 1.0);
}`;

const fragmentShader = /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse;
uniform sampler2D uNoise;
uniform float uTime, uTravel, uBoost;
uniform vec4 uRings[12];
uniform vec3 color;
varying vec3 vWorld; varying vec3 vN; varying float vFold; varying vec2 vWP; varying vec2 vP0;
varying vec4 vRefl; varying float vY;
${SKY_COMMON}

float hullHW(float u){
  float s = smoothstep(-19.0,-5.0,u);
  float b = clamp((u-2.0)/16.0,0.0,1.0);
  float w = 4.8*mix(0.45,1.0,s)*pow(max(1.0-pow(b,2.2),0.0),0.6);
  return w * step(-19.6,u) * step(u,18.4);
}

float nz(vec2 uv){ return texture2D(uNoise, uv).a; }

void main(){
  vec3 V = normalize(cameraPosition - vWorld);
  float dist = length(cameraPosition - vWorld);
  vec2 w = vWP;

  // ---- fine detail normals (distance faded)
  vec2 s1 = texture2D(uNoise, w*0.041 + vec2(uTime*0.010, uTime*0.006)).rg - 0.5;
  vec2 s2 = texture2D(uNoise, w*0.121 + vec2(-uTime*0.020, uTime*0.012)).rg - 0.5;
  vec2 s3 = texture2D(uNoise, w*0.43 + vec2(uTime*0.030, -uTime*0.045)).rg - 0.5;
  vec2 s4 = texture2D(uNoise, w*1.3 + vec2(-uTime*0.05, uTime*0.04)).rg - 0.5;
  float dfade = 1.0/(1.0 + dist*0.010);
  vec2 slope = s1*0.9 + s2*1.0 + s3*0.9*dfade + s4*0.8*dfade*dfade;
  vec3 N = normalize(vN + vec3(slope.x, 0.0, slope.y)*(0.8 + 0.8*dfade));

  // ---- reflection (planar, distorted)
  vec4 rc = vRefl; rc.xy += N.xz * 0.06 * rc.w * (0.4 + 0.6*dfade);
  vec3 refl = texture2DProj(tDiffuse, rc).rgb;

  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fres = clamp(0.03 + 0.9*pow(1.0 - ndv, 4.2), 0.0, 1.0);

  // ---- body colour: near-black deep water, teal glimmer on crests
  float h01 = clamp(vY*0.35 + 0.5, 0.0, 1.0);
  vec3 body = mix(vec3(0.0008,0.003,0.005), vec3(0.003,0.02,0.026), pow(h01,2.4));
  body += vec3(0.0,0.05,0.045)*clamp(vFold*3.0,0.0,1.0)*0.4;
  vec3 col = mix(body, refl, fres);

  // ---- moon glitter
  vec3 R = reflect(-V, N);
  float sp = max(dot(R, uMoonDir), 0.0);
  float sparkle = smoothstep(0.52, 0.9, texture2D(uNoise, w*2.1 + vec2(uTime*0.07, uTime*0.05)).b)
                * smoothstep(0.4, 0.85, texture2D(uNoise, w*3.3 - vec2(uTime*0.04, uTime*0.06)).b);
  vec3 mcol = vec3(0.75,0.92,1.0);
  col += mcol*(pow(sp, 160.0)*0.8 + pow(sp, 2200.0)*(4.0 + 50.0*sparkle)) * (0.4 + 0.6*dfade);

  // ---- whitecaps
  float fn = nz(w*0.21 + vec2(uTime*0.01, 0.0))*0.6 + nz(w*0.8 - vec2(0.0,uTime*0.02))*0.4;
  float cap = smoothstep(0.26, 0.50, vFold*1.3 + (fn-0.5)*0.25);
  cap *= 0.65 + 0.35*smoothstep(0.35,0.65,fn);

  // ---- ship wake / bow wave / hull foam (ship space: u forward, v starboard)
  vec2 sp2 = vP0;
  float u = sp2.x, v = sp2.y;
  float hw = hullHW(u);
  float outside = abs(v) - hw;
  float inLen = smoothstep(-21.0,-17.0,u) * (1.0 - smoothstep(18.0,22.0,u));
  float hullFoam0 = (1.0 - smoothstep(0.0, 1.0, outside)) * inLen * (0.45 + 0.55*fn);
  float hullFoam = hullFoam0*smoothstep(-4.0, 0.0, outside + 4.0) * smoothstep(0.30,0.62, fn + 0.1*sin(u*0.9 + uTime));

  // bow wave arms
  float bu = 17.5 - u;
  float armOff = 0.8 + bu*0.34;
  float armW = 1.0 + bu*0.06;
  float bowArms = (1.0 - smoothstep(0.0, armW, abs(abs(v) - armOff))) * step(0.0,bu) * (1.0 - smoothstep(14.0, 30.0, bu));
  bowArms *= smoothstep(0.0,3.0,bu) * (0.5 + 0.8*nz(w*0.5 + vec2(0.0, uTime*0.03)));
  float bowCrest = (1.0 - smoothstep(0.0, 3.5, length(vec2(u - 19.5, v*0.8)))) * (0.6 + 0.6*fn);

  // trail behind stern
  float su = max(-17.5 - u, 0.0);
  float trailW = 3.2 + su*0.10;
  float trail = (1.0 - smoothstep(0.0, trailW, abs(v))) * step(u, -15.0) * exp(-su*0.016) * smoothstep(0.0, 4.0, su + 2.0);
  trail *= 0.45 + 0.9*smoothstep(0.25,0.7,nz(w*0.33 + vec2(0.0, uTime*0.02)) + (nz(w*0.37)-0.5)*0.5);
  // Kelvin arms
  float kOff = 3.4 + su*0.34;
  float kW = 1.2 + su*0.05;
  float kelvin = (1.0 - smoothstep(0.0, kW, abs(abs(v) - kOff))) * step(u, -14.0) * exp(-su*0.013);
  kelvin *= 0.2 + 0.9*smoothstep(0.4,0.7,nz(w*0.45 + vec2(5.0,2.0)) + (nz(w*1.7)-0.5)*0.4);
  float cusp = 0.5 + 0.5*sin(su*1.1 + abs(v)*0.5);
  float kelvinW = kelvin*(0.5+0.5*cusp);
  // faint inner wake ripples
  float ripples = (0.5 + 0.5*sin(su*0.9 - abs(v)*2.3)) * step(u,-12.0) * exp(-su*0.02) * (1.0 - smoothstep(0.0, kOff + 3.0, abs(v)));

  // splash rings from cannonballs
  float ringF = 0.0;
  for (int i=0;i<12;i++){
    vec4 rg = uRings[i];
    float age = uTime - rg.z;
    if (rg.w > 0.0 && age > 0.0 && age < 5.0) {
      float r = length(w - rg.xy);
      float front = age*5.5;
      ringF += (1.0 - smoothstep(0.0, 1.0 + age*0.5, abs(r - front))) * exp(-age*0.8) * rg.w;
      ringF += (1.0 - smoothstep(0.0, 2.5, r)) * exp(-age*3.0) * rg.w;
    }
  }

  float whiteFoam = clamp(cap*0.85 + hullFoam*0.8 + bowArms*0.9 + bowCrest*0.8 + kelvinW*0.6 + trail*0.55 + ringF*0.8, 0.0, 1.0);
  vec3 foamLit = vec3(0.30,0.42,0.46) * (0.55 + 0.9*pow(max(dot(N, uMoonDir),0.0), 1.2));
  foamLit += vec3(0.04,0.25,0.12)*(hullFoam*0.8 + bowArms*0.6 + trail*0.7);
  col = mix(col, foamLit, whiteFoam*0.82);

  // bioluminescent ghost-green glow
  float glow = hullFoam*0.35 + bowArms*0.9 + bowCrest*0.8 + trail*0.8 + kelvinW*0.45 + ripples*0.18 + ringF*0.5;
  col += vec3(0.05,1.0,0.42)*glow*0.95*(0.7 + 0.5*fn);
  // faint aura in the water around the hull
  float au = (u + 1.5)/23.0; float av = v/7.5;
  float aura = exp(-(au*au + av*av)*1.15);
  col += vec3(0.02,0.40,0.20)*aura*(0.55 + 0.45*sin(uTime*0.9 + u*0.15 + fn*6.0))*0.26*(0.5 + fn);

  // ---- sea haze toward the horizon (matches sky gradient)
  vec3 hdir = normalize(vec3(-V.x, 0.012, -V.z));
  vec3 haze = skyBase(hdir);
  float hz = 1.0 - exp(-dist*0.00030);
  col = mix(col, haze*0.9, clamp(hz*1.0, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}`;

function polarGeometry(nr, na, r1) {
  const r0 = 1.5;
  const pos = new Float32Array((nr + 1) * (na + 1) * 3);
  let k = 0;
  for (let i = 0; i <= nr; i++) {
    const r = i === 0 ? 0 : r0 * Math.pow(r1 / r0, (i - 1) / (nr - 1));
    for (let j = 0; j <= na; j++) {
      const a = (j / na) * Math.PI * 2;
      pos[k++] = Math.cos(a) * r;
      pos[k++] = Math.sin(a) * r;
      pos[k++] = 0;
    }
  }
  const idx = [];
  for (let i = 0; i < nr; i++)
    for (let j = 0; j < na; j++) {
      const a = i * (na + 1) + j,
        b = a + 1,
        c = a + na + 1,
        d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export function createOcean(rtW, rtH) {
  const noise = makeWaterTexture(512);
  const geo = polarGeometry(340, 480, 6000);
  const shader = {
    name: 'GhostOcean',
    uniforms: {
      color: { value: null },
      tDiffuse: { value: null },
      textureMatrix: { value: null },
      uNoise: { value: null },
      uTime: { value: 0 },
      uTravel: { value: 0 },
      uBoost: { value: 1 },
      uModelInv: { value: new THREE.Matrix4() },
      uMoonDir: { value: MOON_DIR },
      uRings: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 0, -100, 0)) },
    },
    vertexShader,
    fragmentShader,
  };
  const mesh = new Reflector(geo, {
    shader,
    textureWidth: rtW,
    textureHeight: rtH,
    clipBias: 0.002,
    multisample: 2,
  });
  mesh.rotation.x = -Math.PI / 2;
  mesh.frustumCulled = false;
  mesh.updateMatrixWorld(true);
  mesh.material.uniforms.uNoise.value = noise;
  mesh.material.uniforms.uMoonDir.value = MOON_DIR;
  const u = mesh.material.uniforms;
  const inv = u.uModelInv.value;
  const prev = mesh.onBeforeRender;
  mesh.onBeforeRender = function (renderer, scene, camera, ...rest) {
    inv.copy(mesh.matrixWorld).invert();
    prev.call(this, renderer, scene, camera, ...rest);
  };
  let ringI = 0;
  return {
    mesh,
    uniforms: u,
    addRing(wx, wz, t, strength = 1) {
      u.uRings.value[ringI].set(wx, wz, t, strength);
      ringI = (ringI + 1) % 12;
    },
  };
}
