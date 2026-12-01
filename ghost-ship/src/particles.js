import * as THREE from 'three';

const vert = /* glsl */ `
attribute vec4 aCol; attribute float aSize; attribute float aRot; attribute float aKind;
uniform float uScale;
varying vec4 vCol; varying float vRot; varying float vKind;
void main(){
  vec4 mv = modelViewMatrix*vec4(position,1.0);
  gl_Position = projectionMatrix*mv;
  gl_PointSize = min(aSize*uScale/max(-mv.z,0.1), 900.0);
  vCol = aCol; vRot = aRot; vKind = aKind;
}`;
const frag = /* glsl */ `
precision highp float;
varying vec4 vCol; varying float vRot; varying float vKind;
float hh(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float hn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hh(i),hh(i+vec2(1,0)),f.x), mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x), f.y); }
void main(){
  vec2 p = gl_PointCoord - 0.5;
  float c = cos(vRot), s = sin(vRot);
  p = vec2(c*p.x - s*p.y, s*p.x + c*p.y);
  float r = length(p)*2.0;
  float a;
  if (vKind < 0.5) { a = smoothstep(1.0, 0.0, r); a *= a; }
  else if (vKind < 1.5) {
    float n = hn(p*4.0 + vRot*5.0)*0.6 + hn(p*9.0 - vRot*3.0)*0.4;
    a = smoothstep(1.0, 0.15, r + (n-0.5)*0.9);
    a *= a*(3.0 - 2.0*a);
  } else { a = exp(-r*r*7.0); }
  if (a < 0.003) discard;
  gl_FragColor = vec4(vCol.rgb, vCol.a*a);
}`;

export class Particles {
  constructor(max, additive) {
    this.max = max;
    this.i = 0;
    const g = (this.geo = new THREE.BufferGeometry());
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.rot = new Float32Array(max);
    this.kind = new Float32Array(max);
    const A = (arr, n, name) => {
      const a = new THREE.BufferAttribute(arr, n);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    this.aPos = A(this.pos, 3, 'position');
    this.aCol = A(this.col, 4, 'aCol');
    this.aSize = A(this.size, 1, 'aSize');
    this.aRot = A(this.rot, 1, 'aRot');
    this.aKind = A(this.kind, 1, 'aKind');
    this.vel = new Float32Array(max * 3);
    this.age = new Float32Array(max);
    this.life = new Float32Array(max); // 0 = dead
    this.s0 = new Float32Array(max);
    this.s1 = new Float32Array(max);
    this.c0 = new Float32Array(max * 4);
    this.c1 = new Float32Array(max * 4);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.spin = new Float32Array(max);
    this.scroll = new Float32Array(max);
    this.fi = new Float32Array(max);
    for (let k = 0; k < max; k++) this.pos[k * 3 + 1] = -1000;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 800 } },
    });
    const v = new THREE.Vector2();
    this.mat.onBeforeRender = (renderer, scene, camera) => {
      const rt = renderer.getRenderTarget();
      const h = rt ? rt.height : renderer.getDrawingBufferSize(v).y;
      this.mat.uniforms.uScale.value = h * 0.5 * camera.projectionMatrix.elements[5];
    };
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
  }
  spawn(o) {
    const k = this.i;
    this.i = (this.i + 1) % this.max;
    const p = o.pos;
    this.pos[k * 3] = p.x;
    this.pos[k * 3 + 1] = p.y;
    this.pos[k * 3 + 2] = p.z;
    const v = o.vel;
    this.vel[k * 3] = v ? v.x : 0;
    this.vel[k * 3 + 1] = v ? v.y : 0;
    this.vel[k * 3 + 2] = v ? v.z : 0;
    this.age[k] = 0;
    this.life[k] = o.life;
    this.s0[k] = o.s0;
    this.s1[k] = o.s1;
    this.c0.set(o.c0, k * 4);
    this.c1.set(o.c1, k * 4);
    this.drag[k] = o.drag || 0;
    this.grav[k] = o.grav || 0;
    this.spin[k] = o.spin || 0;
    this.scroll[k] = o.scroll === undefined ? 0 : o.scroll;
    this.fi[k] = o.fi === undefined ? 0.05 : o.fi;
    this.kind[k] = o.kind || 0;
    this.rot[k] = o.rot !== undefined ? o.rot : Math.random() * 6.28;
    this.size[k] = o.s0;
  }
  update(dt, scrollX) {
    const n = this.max;
    for (let k = 0; k < n; k++) {
      const life = this.life[k];
      if (life <= 0) continue;
      let age = (this.age[k] += dt);
      if (age >= life) {
        this.life[k] = 0;
        this.size[k] = 0;
        this.col[k * 4 + 3] = 0;
        this.pos[k * 3 + 1] = -1000;
        continue;
      }
      const f = age / life;
      const d = Math.exp(-this.drag[k] * dt);
      let vx = this.vel[k * 3] * d,
        vy = (this.vel[k * 3 + 1] - this.grav[k] * dt) * d,
        vz = this.vel[k * 3 + 2] * d;
      this.vel[k * 3] = vx;
      this.vel[k * 3 + 1] = vy;
      this.vel[k * 3 + 2] = vz;
      this.pos[k * 3] += (vx + scrollX * this.scroll[k]) * dt;
      this.pos[k * 3 + 1] += vy * dt;
      this.pos[k * 3 + 2] += vz * dt;
      this.size[k] = this.s0[k] + (this.s1[k] - this.s0[k]) * f;
      this.rot[k] += this.spin[k] * dt;
      const fade = Math.min(1, age / Math.max(this.fi[k], 1e-3));
      for (let c = 0; c < 4; c++) {
        const a = this.c0[k * 4 + c],
          b = this.c1[k * 4 + c];
        this.col[k * 4 + c] = (a + (b - a) * f) * (c === 3 ? fade : 1);
      }
    }
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aSize.needsUpdate = this.aRot.needsUpdate = this.aKind.needsUpdate = true;
  }
}
