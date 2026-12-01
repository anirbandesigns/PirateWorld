import * as THREE from 'three';
import { clamp } from './util.js';

export const X_STERN = -19,
  X_BOW = 18,
  B0 = 5.0;
export const DECK = { waist: 2.6, quarter: 5.0, poop: 7.0, fore: 4.4 };
export const X_QB = -6.0, // quarterdeck front bulkhead
  X_PB = -13.0, // poop front bulkhead
  X_FB = 10.6; // forecastle back bulkhead

const sm = (t) => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};
export const topY = (x) => 3.7 + 2.1 * sm((-5.2 - x) / 1.6) + 2.0 * sm((-12.2 - x) / 1.6) + 1.5 * sm((x - 9.8) / 1.6) + 1.0 * sm((x - 14) / 4);
export const keelY = (x) => -3.1 + 2.5 * Math.pow(sm((-11 - x) / 8), 1.4) + 3.0 * Math.pow(sm((x - 8) / 10), 1.1);
const refTop = (x) => 3.7 + 3.2 * sm((-4 - x) / 15) + 1.4 * sm((x - 8) / 10);
function plan(x) {
  if (x < -4) return 0.6 + 0.4 * Math.sin(((x + 19) / 15) * Math.PI * 0.5);
  if (x < 3) return 1;
  const b = (x - 3) / 15;
  return Math.pow(Math.max(1 - Math.pow(b, 2.1), 0), 0.62);
}
function g(tau) {
  if (tau < 0) return 0.07;
  if (tau < 0.5) return 0.07 + 0.93 * Math.pow(Math.sin((tau / 0.5) * Math.PI * 0.5), 0.7);
  return 1 - 0.14 * Math.pow((tau - 0.5) / 0.5, 1.4);
}
function rake(x, t) {
  let r = 0;
  if (x > 3) r += 2.4 * Math.pow(t, 1.7) * Math.pow((x - 3) / 15, 2);
  if (x < -8) r -= 1.0 * Math.pow(t, 1.6) * Math.pow((-8 - x) / 11, 1.5);
  return r;
}
// returns [x', halfWidth] of hull surface at station x and height y
export function hullAt(x, y) {
  const k = keelY(x),
    tp = topY(x);
  const t = clamp((y - k) / (tp - k), 0, 1.2);
  const tau = (y - k) / (refTop(x) - k);
  return [x + rake(x, t), Math.max(0, B0 * plan(x) * g(tau))];
}

const NS = 80; // stations
const NT = 22;
export function stationX(i, n = NS) {
  const s = i / n;
  return X_STERN + (X_BOW - X_STERN) * (0.5 - 0.5 * Math.cos(Math.PI * s));
}

function buildGeo(pos, uv, idx) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function buildHullGeometry() {
  const pos = [],
    uv = [],
    idx = [];
  const rows = NT + 1;
  const vid = (side, i, j) => (side > 0 ? 0 : (NS + 1) * rows) + i * rows + j;
  for (const side of [1, -1]) {
    for (let i = 0; i <= NS; i++) {
      const x = stationX(i);
      const k = keelY(x),
        tp = topY(x);
      for (let j = 0; j <= NT; j++) {
        const t = j / NT;
        const y = k + t * (tp - k);
        const [xr, w] = hullAt(x, y);
        pos.push(xr, y, side * w);
        uv.push(xr / 8, y / 4);
      }
    }
  }
  for (const side of [1, -1]) {
    for (let i = 0; i < NS; i++)
      for (let j = 0; j < NT; j++) {
        const a = vid(side, i, j),
          b = vid(side, i + 1, j),
          c = vid(side, i, j + 1),
          d = vid(side, i + 1, j + 1);
        if (side > 0) idx.push(a, b, c, b, d, c);
        else idx.push(a, c, b, b, c, d);
      }
  }
  // keel bottom strip (normal -y)
  for (let i = 0; i < NS; i++) {
    const a = vid(1, i, 0),
      b = vid(1, i + 1, 0),
      c = vid(-1, i, 0),
      d = vid(-1, i + 1, 0);
    idx.push(a, c, b, b, c, d);
  }
  // transom cap (normal -x): strip between sides at station 0
  for (let j = 0; j < NT; j++) {
    const a = vid(1, 0, j),
      b = vid(1, 0, j + 1),
      c = vid(-1, 0, j),
      d = vid(-1, 0, j + 1);
    idx.push(a, b, c, b, d, c);
  }
  return buildGeo(pos, uv, idx);
}

// outward profile strip along the hull. yFn(x)->base y; profile: [dy, off] pairs
export function profileStrip(side, yFn, profile, xa = X_STERN + 0.05, xb = X_BOW - 0.4, n = 90, uvScale = 4) {
  const pos = [],
    uv = [],
    idx = [];
  const m = profile.length;
  let cnt = 0;
  const xs = [];
  for (let i = 0; i <= n; i++) xs.push(xa + ((xb - xa) * i) / n);
  for (const x of xs) {
    const y0 = yFn(x);
    for (let j = 0; j < m; j++) {
      const [dy, off] = profile[j];
      const [xr, w] = hullAt(x, y0 + dy);
      pos.push(xr, y0 + dy, side * (Math.max(w, 0.02) + off));
      uv.push(xr / uvScale, j * 0.3);
    }
    cnt++;
  }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m - 1; j++) {
      const a = i * m + j,
        b = (i + 1) * m + j,
        c = a + 1,
        d = b + 1;
      if (side > 0) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  return buildGeo(pos, uv, idx);
}

export function deckPlate(x0, x1, y, nx = 26, nz = 6) {
  const pos = [],
    uv = [],
    idx = [];
  for (let i = 0; i <= nx; i++) {
    const x = x0 + ((x1 - x0) * i) / nx;
    const w = Math.max(0, hullAt(x, y)[1] - 0.04);
    for (let k = 0; k <= nz * 2; k++) {
      const z = (w * (k - nz)) / nz;
      pos.push(x, y, z);
      uv.push(x / 4, z / 4);
    }
  }
  const cols = nz * 2 + 1;
  for (let i = 0; i < nx; i++)
    for (let k = 0; k < nz * 2; k++) {
      const a = i * cols + k,
        b = (i + 1) * cols + k,
        c = a + 1,
        d = b + 1;
      idx.push(a, c, b, b, c, d);
    }
  return buildGeo(pos, uv, idx);
}

// vertical wall across the ship at x between yA and yB, facing +x (dir=1) or -x (dir=-1)
export function bulkhead(x, yA, yB, dir = 1) {
  const pos = [],
    uv = [],
    idx = [];
  const n = 4;
  for (let j = 0; j <= n; j++) {
    const y = yA + ((yB - yA) * j) / n;
    const w = Math.max(0, hullAt(x, y)[1] - 0.03);
    for (const z of [-w, w]) {
      pos.push(x, y, z);
      uv.push(z / 4, y / 4);
    }
  }
  for (let j = 0; j < n; j++) {
    const a = j * 2,
      b = a + 1,
      c = a + 2,
      d = a + 3;
    if (dir > 0) idx.push(a, c, b, b, c, d);
    else idx.push(a, b, c, b, d, c);
  }
  return buildGeo(pos, uv, idx);
}

export function stemPoints(n = 14) {
  const pts = [];
  const k = keelY(X_BOW - 0.02),
    tp = topY(X_BOW - 0.02);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const y = k + t * (tp - k);
    pts.push(new THREE.Vector3(X_BOW - 0.02 + rake(X_BOW - 0.02, t) * 1.0, y, 0));
  }
  return pts;
}
