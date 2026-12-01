import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const tmpM = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const s = new THREE.Vector3();
const p = new THREE.Vector3();

function prep(g) {
  let geo = g;
  if (!geo.index) {
    const n = geo.attributes.position.count;
    const idx = new Uint32Array(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
  if (!geo.attributes.normal) geo.computeVertexNormals();
  for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
  return geo;
}

export class Batcher {
  constructor() {
    this.map = new Map();
  }
  // add geometry (cloned) with a transform
  add(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    const g = prep(geo.clone());
    e.set(rx, ry, rz, 'XYZ');
    q.setFromEuler(e);
    p.set(x, y, z);
    s.set(sx, sy, sz);
    tmpM.compose(p, q, s);
    g.applyMatrix4(tmpM);
    if (!this.map.has(mat)) this.map.set(mat, []);
    this.map.get(mat).push(g);
    return g;
  }
  addMatrix(geo, mat, m) {
    const g = prep(geo.clone());
    g.applyMatrix4(m);
    if (!this.map.has(mat)) this.map.set(mat, []);
    this.map.get(mat).push(g);
  }
  // add an already-built world-space geometry (no clone)
  addRaw(geo, mat) {
    const g = prep(geo);
    if (!this.map.has(mat)) this.map.set(mat, []);
    this.map.get(mat).push(g);
  }
  flush(parent, { cast = true, receive = true } = {}) {
    for (const [mat, list] of this.map) {
      const merged = mergeGeometries(list, false);
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
      parent.add(mesh);
      list.forEach((g) => g.dispose());
    }
    this.map.clear();
  }
}

// polyline rope tube builder (4-sided), optional per-vertex sway weight
export class RopeBuilder {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.uv = [];
    this.idx = [];
    this.sway = [];
    this.n = 0;
  }
  line(pts, r = 0.04, sway = 0, swayPhase = 0) {
    const m = pts.length;
    if (m < 2) return;
    const t = new THREE.Vector3();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    let len = 0;
    for (let i = 0; i < m; i++) {
      if (i < m - 1) t.subVectors(pts[i + 1], i > 0 ? pts[i - 1] : pts[i]).normalize();
      else t.subVectors(pts[i], pts[i - 1]).normalize();
      a.crossVectors(t, Math.abs(t.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : up).normalize();
      b.crossVectors(t, a).normalize();
      if (i > 0) len += pts[i].distanceTo(pts[i - 1]);
      const k = i / (m - 1);
      for (let j = 0; j < 4; j++) {
        const ang = (j / 4) * Math.PI * 2 + Math.PI / 4;
        const cx = Math.cos(ang),
          cy = Math.sin(ang);
        this.pos.push(pts[i].x + (a.x * cx + b.x * cy) * r, pts[i].y + (a.y * cx + b.y * cy) * r, pts[i].z + (a.z * cx + b.z * cy) * r);
        this.nor.push(a.x * cx + b.x * cy, a.y * cx + b.y * cy, a.z * cx + b.z * cy);
        this.uv.push(j / 4, len * 2);
        this.sway.push(sway * k * k, swayPhase);
      }
    }
    for (let i = 0; i < m - 1; i++) {
      for (let j = 0; j < 4; j++) {
        const j2 = (j + 1) % 4;
        const a0 = this.n + i * 4 + j,
          a1 = this.n + i * 4 + j2,
          b0 = this.n + (i + 1) * 4 + j,
          b1 = this.n + (i + 1) * 4 + j2;
        this.idx.push(a0, b0, a1, a1, b0, b1);
      }
    }
    this.n += m * 4;
  }
  // straight/sagging rope between two points
  span(A, B, r = 0.04, sag = 0, segs = 0, sway = 0, ph = 0) {
    const n = segs || Math.max(1, Math.round(A.distanceTo(B) / 3));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const pt = A.clone().lerp(B, k);
      pt.y -= sag * 4 * k * (1 - k);
      pts.push(pt);
    }
    this.line(pts, r, sway, ph);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.sway, 2));
    g.setIndex(this.idx);
    return g;
  }
}
