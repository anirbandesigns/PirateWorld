import * as THREE from 'three';
import { hullAt, topY, keelY, X_QB, X_PB, X_FB, DECK, stemPoints } from './hull.js';
import { cylBetween } from './rig.js';
import { mulberry, canvasTexture } from './util.js';
import { PORT_X, PORT_Y } from './mats.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const rnd = mulberry(2024);

// ---------- shared small geometries ----------
export const geo = {
  baluster: new THREE.LatheGeometry([[0.02, 0], [0.05, 0.02], [0.035, 0.12], [0.065, 0.3], [0.03, 0.48], [0.045, 0.6], [0.04, 0.9], [0.0, 0.9]].map(([x, y]) => new THREE.Vector2(x, y)), 6),
  box: new THREE.BoxGeometry(1, 1, 1),
};

// ---------- skull ----------
export function skullParts(S = 1) {
  const bone = [],
    sock = [],
    eye = [],
    teeth = [];
  const m = new THREE.Matrix4();
  const put = (g, list, x, y, z, sx, sy, sz, rx = 0) => {
    const gg = g.clone();
    m.compose(V(x * S, y * S, z * S), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), V(sx * S, sy * S, sz * S));
    gg.applyMatrix4(m);
    list.push(gg);
  };
  const sph = new THREE.SphereGeometry(0.5, 14, 10);
  put(sph, bone, 0, 0.12, -0.04, 0.92, 1.0, 1.08);
  put(sph, bone, 0, -0.3, 0.14, 0.66, 0.5, 0.6);
  put(sph, bone, 0.26, -0.22, 0.28, 0.3, 0.26, 0.26);
  put(sph, bone, -0.26, -0.22, 0.28, 0.3, 0.26, 0.26);
  put(sph, bone, 0, -0.56, 0.1, 0.62, 0.22, 0.62);
  const tb = new THREE.BoxGeometry(0.06, 0.1, 0.05);
  for (let i = -3; i <= 3; i++) {
    put(tb, teeth, i * 0.075, -0.43, 0.38, 1, 1, 1);
    put(tb, teeth, i * 0.07, -0.5, 0.36, 1, 0.9, 1);
  }
  const ss = new THREE.SphereGeometry(0.14, 10, 8);
  put(ss, sock, 0.19, -0.08, 0.36, 1, 1.1, 0.8);
  put(ss, sock, -0.19, -0.08, 0.36, 1, 1.1, 0.8);
  put(new THREE.ConeGeometry(0.06, 0.16, 3), sock, 0, -0.3, 0.5, 1, 1, 0.6, Math.PI);
  const es = new THREE.SphereGeometry(0.075, 8, 6);
  put(es, eye, 0.19, -0.08, 0.33, 1, 1, 0.8);
  put(es, eye, -0.19, -0.08, 0.33, 1, 1, 0.8);
  const merge = (l) => {
    const out = new THREE.BufferGeometry();
    // simple manual merge to avoid import overhead
    let n = 0;
    for (const g of l) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3),
      nor = new Float32Array(n * 3),
      uv = new Float32Array(n * 2);
    const idx = [];
    let o = 0;
    for (const g of l) {
      const c = g.attributes.position.count;
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      uv.set(g.attributes.uv.array, o * 2);
      if (g.index) for (const i of g.index.array) idx.push(i + o);
      else for (let i = 0; i < c; i++) idx.push(i + o);
      o += c;
    }
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    out.setIndex(idx);
    return out;
  };
  return { bone: merge([...bone, ...teeth]), sock: merge(sock), eye: merge(eye) };
}

export const eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 2.4, 0.9) });
export const sockMat = new THREE.MeshBasicMaterial({ color: 0x010202 });

// ---------- windows ----------
function windowTexture() {
  return canvasTexture(128, 160, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#9dffc2');
    g.addColorStop(1, '#46d890');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let i = 0; i < 40; i++) ctx.fillRect(Math.random() * w, Math.random() * h, 3 + Math.random() * 14, 1 + Math.random() * 3);
    ctx.fillStyle = '#05100c';
    ctx.fillRect(w / 2 - 3, 0, 6, h);
    ctx.fillRect(0, h * 0.5 - 3, w, 6);
    ctx.fillRect(0, 0, w, 7); ctx.fillRect(0, h - 7, w, 7); ctx.fillRect(0, 0, 7, h); ctx.fillRect(w - 7, 0, 7, h);
    // missing pane
    ctx.fillStyle = 'rgba(0,0,0,0.0)';
  }, { repeat: false });
}

export function buildDetails(B, M, anim, tips) {
  const winMat = new THREE.MeshBasicMaterial({ map: windowTexture(), color: new THREE.Color(1.1, 1.9, 1.3), side: THREE.DoubleSide });
  const doorMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.9, 0.4), side: THREE.DoubleSide });
  anim.winMat = winMat;

  const winQuad = (cx, cy, cz, w, h, nx = -1, tilt = 0) => {
    const g = new THREE.PlaneGeometry(w, h);
    const m = new THREE.Matrix4().compose(V(cx, cy, cz), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, nx > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 'YXZ')), V(1, 1, 1));
    B.addMatrix(g, winMat, m);
    // frame
    const fr = 0.1;
    for (const [dx, dy, ww, hh] of [[0, h / 2 + fr / 2, w + fr * 2, fr], [0, -h / 2 - fr / 2, w + fr * 2, fr], [w / 2 + fr / 2, 0, fr, h], [-w / 2 - fr / 2, 0, fr, h]]) {
      const bg = new THREE.BoxGeometry(0.12, hh, ww);
      const mm = new THREE.Matrix4().compose(V(cx - 0.02, cy + dy, cz + dx), new THREE.Quaternion(), V(1, 1, 1));
      B.addMatrix(bg, M.verd, mm);
    }
  };

  // ----- transom windows (face -x)
  const xT = (y) => hullAt(-19, y)[0];
  for (const [y0, zs] of [[6.15, [-2.15, -0.72, 0.72, 2.15]], [4.35, [-1.45, 0, 1.45]]]) {
    for (const z of zs) winQuad(xT(y0 + 0.5) - 0.07, y0 + 0.5, z, 1.0, 1.15, -1);
  }
  // transom bands (verdigris) + carved skull
  for (const y of [3.7, 5.65, 7.55]) {
    const [xr, w] = hullAt(-19, y);
    B.add(new THREE.BoxGeometry(0.22, 0.16, w * 2 + 0.3), M.verd, xr - 0.06, y, 0);
  }
  {
    const { bone, sock, eye } = skullParts(0.9);
    const y = 3.95;
    const xr = hullAt(-19, y)[0] - 0.2;
    const rot = -Math.PI / 2;
    B.add(bone, M.bone, xr, y, 0, 0, rot, 0);
    B.add(sock, sockMat, xr, y, 0, 0, rot, 0);
    B.add(eye, eyeMat, xr, y, 0, 0, rot, 0);
  }
  // transom uprights (pilasters)
  for (const z of [-2.9, -1.45, 0, 1.45, 2.9]) {
    const y0 = 3.8,
      y1 = 7.8;
    const a = V(hullAt(-19, y0)[0] - 0.1, y0, z * Math.min(1, hullAt(-19, 6)[1] / 3.0)),
      b = V(hullAt(-19, y1)[0] - 0.1, y1, z * Math.min(1, hullAt(-19, 6)[1] / 3.0));
    if (Math.abs(z) < 2.8) cylBetween(B, M.wood, a, b, 0.08, 0.08, 5);
  }

  // ----- stern gallery (balcony) at y 4.1
  {
    const yb = 4.05;
    const xr = hullAt(-19, yb)[0];
    const sh = new THREE.Shape();
    const wz = 3.0,
      dx = 1.35;
    sh.moveTo(0, -wz);
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * Math.PI;
      sh.lineTo(-Math.sin(a) * dx, -Math.cos(a) * wz);
    }
    sh.lineTo(0, wz);
    sh.lineTo(0, -wz);
    const eg = new THREE.ExtrudeGeometry(sh, { depth: 0.18, bevelEnabled: false, curveSegments: 4 });
    eg.rotateX(Math.PI / 2);
    B.add(eg, M.wood, xr + 0.1, yb + 0.0, 0);
    // corbels
    for (let i = -2; i <= 2; i++) B.add(new THREE.BoxGeometry(0.9, 0.18, 0.14), M.wood, xr - 0.3, yb - 0.35 - (Math.abs(i) === 2 ? 0 : 0.0), i * 1.1, 0, 0, 0.5);
    // balustrade
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * Math.PI;
      pts.push(V(xr + 0.1 - Math.sin(a) * (dx - 0.1), yb + 0.18, -Math.cos(a) * (wz - 0.1)));
    }
    railPath(B, M, pts, 0.85, 0.34);
  }

  // ----- quarter galleries
  for (const side of [-1, 1]) {
    const x0 = -17.4,
      y0 = 4.6;
    const w = hullAt(x0, y0 + 1.2)[1];
    const r = 1.05;
    const cg = new THREE.CylinderGeometry(r, r * 0.9, 3.0, 6, 1, true, -Math.PI / 2, Math.PI);
    // oriented: bulge toward +z; rotate for side
    const base = V(x0, y0 + 1.5, side * (w - 0.15));
    B.add(cg, M.wood, base.x, base.y, base.z, 0, side > 0 ? 0 : Math.PI, 0);
    B.add(new THREE.CylinderGeometry(r * 1.1, r * 1.05, 0.14, 6), M.verd, base.x, y0 - 0.02, base.z, 0, side > 0 ? 0 : Math.PI, 0);
    B.add(new THREE.CylinderGeometry(r * 1.1, r * 1.1, 0.14, 6), M.verd, base.x, y0 + 3.0, base.z);
    B.add(new THREE.ConeGeometry(r * 1.2, 1.1, 6), M.verd, base.x, y0 + 3.65, base.z);
    B.add(new THREE.ConeGeometry(r * 0.9, 1.2, 6), M.wood, base.x, y0 - 0.65, base.z, Math.PI);
    // windows on the three outer faces
    for (let k = -1; k <= 1; k++) {
      const a = (k * Math.PI) / 3;
      const px = base.x + Math.sin(a) * r * 0.87,
        pz = base.z + side * Math.cos(a) * r * 0.87;
      const g = new THREE.PlaneGeometry(0.62, 1.0);
      const m = new THREE.Matrix4().compose(V(px, y0 + 1.5, pz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, side > 0 ? a : Math.PI - a, 0)), V(1, 1, 1));
      B.addMatrix(g, winMat, m);
    }
    // mast-like lantern post with pumpkin mount
    cylBetween(B, M.iron, V(base.x, y0 + 4.2, base.z), V(base.x, y0 + 5.0, base.z), 0.05, 0.03, 5);
  }

  // ----- breaks / bulkheads: door + ladders + rails
  const doorBulk = (x, y0, y1, dir, dw = 0.9) => {
    const xr = x + dir * 0.06;
    const g = new THREE.PlaneGeometry(dw, y1 - y0 - 0.3);
    B.addMatrix(g, doorMat, new THREE.Matrix4().compose(V(xr + dir * 0.02, y0 + (y1 - y0 - 0.3) / 2, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, dir > 0 ? Math.PI / 2 : -Math.PI / 2, 0)), V(1, 1, 1)));
    const fr = 0.14;
    B.add(new THREE.BoxGeometry(0.2, y1 - y0 - 0.1, fr), M.verd, xr + dir * 0.04, y0 + (y1 - y0) / 2 - 0.1, -dw / 2 - fr / 2);
    B.add(new THREE.BoxGeometry(0.2, y1 - y0 - 0.1, fr), M.verd, xr + dir * 0.04, y0 + (y1 - y0) / 2 - 0.1, dw / 2 + fr / 2);
    B.add(new THREE.BoxGeometry(0.2, fr, dw + fr * 2), M.verd, xr + dir * 0.04, y1 - 0.3, 0);
  };
  doorBulk(X_QB, DECK.waist, DECK.quarter, 1, 1.0);
  doorBulk(X_PB, DECK.quarter, DECK.poop, 1, 0.85);
  doorBulk(X_FB, DECK.waist, DECK.fore, -1, 0.8);
  // ladders
  const ladder = (a, b, wd) => {
    cylBetween(B, M.wood, V(a.x, a.y, a.z - wd / 2), V(b.x, b.y, b.z - wd / 2), 0.045, 0.045, 5);
    cylBetween(B, M.wood, V(a.x, a.y, a.z + wd / 2), V(b.x, b.y, b.z + wd / 2), 0.045, 0.045, 5);
    const n = Math.round(a.distanceTo(b) / 0.4);
    for (let i = 1; i < n; i++) {
      const p = a.clone().lerp(b, i / n);
      B.add(new THREE.CylinderGeometry(0.025, 0.025, wd, 5), M.wood, p.x, p.y, p.z, Math.PI / 2, 0, 0);
    }
  };
  for (const z of [-1.9, 1.9]) ladder(V(X_QB + 1.1, DECK.waist, z), V(X_QB + 0.12, DECK.quarter + 0.35, z), 0.7);
  for (const z of [-1.5, 1.5]) ladder(V(X_PB + 1.0, DECK.quarter, z), V(X_PB + 0.12, DECK.poop + 0.35, z), 0.65);
  for (const z of [-2.0, 2.0]) ladder(V(X_FB - 1.0, DECK.waist, z), V(X_FB - 0.12, DECK.fore + 0.35, z), 0.7);
  // break railings
  const rail2 = (x, y, w, gaps) => {
    let z = -w;
    const segs = [];
    for (const [g0, g1] of gaps) {
      segs.push([z, g0]);
      z = g1;
    }
    segs.push([z, w]);
    for (const [a, b] of segs) if (b - a > 0.3) railPath(B, M, [V(x, y, a), V(x, y, b)], 0.85, 0.36);
  };
  rail2(X_QB + 0.3, DECK.quarter, hullAt(X_QB, DECK.quarter)[1] - 0.25, [[-2.5, -1.2], [1.2, 2.5]]);
  rail2(X_PB + 0.3, DECK.poop, hullAt(X_PB, DECK.poop)[1] - 0.25, [[-2.1, -0.9], [0.9, 2.1]]);
  rail2(X_FB - 0.3, DECK.fore, hullAt(X_FB, DECK.fore)[1] - 0.25, [[-2.6, -1.4], [1.4, 2.6]]);
  // side balustrades on castles
  const sideRail = (x0, x1, yLevel) => {
    for (const side of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 16; i++) {
        const x = x0 + ((x1 - x0) * i) / 16;
        const [xr, w] = hullAt(x, topY(x));
        pts.push(V(xr, topY(x) + 0.1, side * (w - 0.2)));
      }
      railPath(B, M, pts, 0.62, 0.42);
    }
  };
  sideRail(-19, -13.4, 0);
  sideRail(-12.4, -6.4, 0);
  sideRail(11, 15.5, 0);

  // ----- hull wales & trim already built by caller; stem + beakhead
  {
    const pts = stemPoints(12);
    const curve = new THREE.CatmullRomCurve3(pts);
    B.add(new THREE.TubeGeometry(curve, 24, 0.22, 6, false), M.wood, 0.0, 0, 0);
    // figurehead skull below the bowsprit
    const { bone, sock, eye } = skullParts(1.35);
    const sx = 19.45,
      sy = 3.0;
    B.add(bone, M.bone, sx, sy, 0, 0.35, Math.PI / 2, 0);
    B.add(sock, sockMat, sx, sy, 0, 0.35, Math.PI / 2, 0);
    B.add(eye, eyeMat, sx, sy, 0, 0.35, Math.PI / 2, 0);
    cylBetween(B, M.verd, V(18.6, 3.4, 0), V(19.3, 2.7, 0), 0.22, 0.15, 6);
    // beakhead platform + knee rails
    B.add(new THREE.BoxGeometry(2.0, 0.14, 1.6), M.wood, 17.3, 5.0, 0, 0, 0, 0.12);
    for (const s of [-1, 1]) cylBetween(B, M.wood, V(14.0, 5.5, s * 0.9), V(19.0, 6.0, s * 0.35), 0.06, 0.05, 5);
  }
  // rudder + stern post
  B.add(new THREE.BoxGeometry(0.35, 5.0, 1.0), M.wood, -20.0, -0.4, 0, 0, 0, 0.08);
  cylBetween(B, M.iron, V(-20.0, 1.6, 0), V(-21.4, 2.5, 0), 0.07, 0.07, 5);

  // ----- cathead + anchors
  const anchors = [];
  for (const side of [-1, 1]) {
    const x = 12.4;
    const w = hullAt(x, 4.7)[1];
    const yb = topY(x) + 0.55;
    cylBetween(B, M.wood, V(x - 1.2, yb, side * (w - 0.6)), V(x + 0.6, yb + 0.05, side * (w + 1.9)), 0.17, 0.2, 6);
    B.add(new THREE.CylinderGeometry(0.2, 0.2, 0.25, 8), M.iron, x + 0.6, yb + 0.05, side * (w + 1.9), Math.PI / 2, 0, 0);
    // anchor hanging by chain
    const ax = x + 0.6,
      az = side * (w + 1.9);
    rope(B, M, V(ax, yb, az), V(ax, yb - 1.1, az));
    anchor(B, M, ax, yb - 1.3, az, side);
  }

  // ----- deck furniture
  // hatch
  {
    const hx = -3.8;
    B.add(new THREE.BoxGeometry(2.2, 0.25, 1.7), M.wood, hx, DECK.waist + 0.13, 0);
    for (let i = -4; i <= 4; i++) B.add(new THREE.BoxGeometry(0.05, 0.06, 1.5), M.iron, hx + i * 0.22, DECK.waist + 0.28, 0);
    for (let i = -3; i <= 3; i++) B.add(new THREE.BoxGeometry(2.0, 0.05, 0.05), M.iron, hx, DECK.waist + 0.3, i * 0.24);
    B.add(new THREE.PlaneGeometry(1.9, 1.5).rotateX(-Math.PI / 2), doorMat, hx, DECK.waist + 0.22, 0);
  }
  // capstan
  {
    const lathe = new THREE.LatheGeometry([[0.0, 0], [0.55, 0], [0.5, 0.15], [0.42, 0.35], [0.38, 0.8], [0.46, 0.95], [0.5, 1.05], [0.0, 1.05]].map(([x, y]) => new THREE.Vector2(x, y)), 14);
    B.add(lathe, M.wood, 7.0, DECK.waist, 0);
    for (let i = 0; i < 4; i++) B.add(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 5), M.wood, 7.0, DECK.waist + 0.88, 0, 0, (i * Math.PI) / 4 + 0.2, Math.PI / 2);
    B.add(new THREE.CylinderGeometry(0.5, 0.5, 0.07, 14), M.iron, 7.0, DECK.waist + 1.06, 0);
  }
  // ship's wheel on the quarterdeck + binnacle
  {
    const wx = -8.3,
      wy = DECK.quarter;
    B.add(new THREE.BoxGeometry(0.5, 1.1, 0.9), M.wood, wx - 0.1, wy + 0.55, 0);
    const wheelY = wy + 1.15;
    B.add(new THREE.TorusGeometry(0.62, 0.05, 6, 20), M.wood, wx, wheelY, 0, 0, Math.PI / 2, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      cylBetween(B, M.wood, V(wx, wheelY, 0), V(wx, wheelY + Math.sin(a) * 0.85, Math.cos(a) * 0.85), 0.035, 0.035, 5);
      B.add(new THREE.SphereGeometry(0.06, 6, 5), M.verd, wx, wheelY + Math.sin(a) * 0.86, Math.cos(a) * 0.86);
    }
    B.add(new THREE.CylinderGeometry(0.11, 0.11, 0.25, 8), M.verd, wx, wheelY, 0, 0, 0, Math.PI / 2);
    // binnacle
    B.add(new THREE.CylinderGeometry(0.22, 0.28, 0.9, 8), M.wood, wx + 1.0, wy + 0.45, 0);
  }
  // barrels cluster (port side) + boat
  const barrel = new THREE.LatheGeometry([[0, 0], [0.33, 0], [0.4, 0.15], [0.45, 0.48], [0.4, 0.82], [0.33, 0.96], [0, 0.96]].map(([x, y]) => new THREE.Vector2(x, y)), 12);
  const putBarrel = (x, z, y = DECK.waist, s = 1) => {
    B.add(barrel, M.wood, x, y, z, 0, rnd() * 6, 0, s);
    for (const h of [0.2, 0.75]) B.add(new THREE.TorusGeometry(0.4 + (h > 0.5 ? 0.02 : 0.05), 0.025, 4, 14), M.iron, x, y + h * s, z, Math.PI / 2, 0, 0, s);
    B.add(new THREE.CylinderGeometry(0.34, 0.34, 0.03, 12), M.wood, x, y + 0.96 * s, z);
  };
  const BARRELS = [[0.3, -3.7], [1.2, -3.85], [0.75, -3.0], [-5.0, 3.6], [-5.1, 2.9]];
  BARRELS.forEach(([x, z]) => putBarrel(x, z));
  putBarrel(0.8, -3.4, DECK.waist + 0.96, 0.95);
  // chests + coils
  B.add(new THREE.BoxGeometry(1.1, 0.6, 0.65), M.wood, 5.4, DECK.waist + 0.3, 3.7, 0, 0.3, 0);
  B.add(new THREE.BoxGeometry(1.15, 0.12, 0.7), M.iron, 5.4, DECK.waist + 0.62, 3.7, 0, 0.3, 0);
  for (const [x, z] of [[-4.6, -3.8], [3.4, 3.9], [11.6, 2.5]]) B.add(new THREE.TorusGeometry(0.4, 0.15, 6, 14), M.rope, x, DECK.waist + 0.15, z, Math.PI / 2, 0, 0);

  // ship's boat
  boat(B, M, 3.4, DECK.waist + 0.45, 0.2);

  // ----- stern lantern pole + railing posts at poop (pumpkin mounts)
  cylBetween(B, M.wood, V(-18.4, 7.8, 0), V(-18.4, 10.6, 0), 0.08, 0.06, 6);
  cylBetween(B, M.iron, V(-18.4, 10.0, 0), V(-20.6, 9.7, 0), 0.04, 0.04, 5);
  // ensign staff
  cylBetween(B, M.wood, V(-19.4, 7.8, 0), V(-20.6, 12.6, 0), 0.07, 0.04, 5);

  // ----- gun ports: frames and lids (static geometry)
  const lids = [];
  for (const side of [-1, 1]) {
    PORT_X.forEach((px, i) => {
      const [xr, w] = hullAt(px, PORT_Y);
      const zf = side * (w + 0.03);
      const fr = 0.1;
      B.add(new THREE.BoxGeometry(1.0 + fr * 2, fr, 0.1), M.verd, xr, PORT_Y + 0.45 + fr / 2, zf);
      B.add(new THREE.BoxGeometry(1.0 + fr * 2, fr, 0.1), M.wood, xr, PORT_Y - 0.45 - fr / 2, zf);
      B.add(new THREE.BoxGeometry(fr, 0.9, 0.1), M.wood, xr - 0.5 - fr / 2, PORT_Y, zf);
      B.add(new THREE.BoxGeometry(fr, 0.9, 0.1), M.wood, xr + 0.5 + fr / 2, PORT_Y, zf);
      lids.push({ side, x: xr, w, i });
    });
  }
  anim.lids = lids;
  return anim;
}

// open lids as small separate batch (static)
export function buildLids(B, M, lids) {
  for (const l of lids) {
    const a = 1.75 + ((l.i * 37) % 7) * 0.07;
    const g = new THREE.BoxGeometry(1.1, 0.07, 0.95);
    g.translate(0, -0.0, 0.0);
    // hinge at top of port, lid extends along -y then rotated outward
    const g2 = new THREE.BoxGeometry(1.1, 0.95, 0.07);
    g2.translate(0, -0.475, 0.0);
    const m = new THREE.Matrix4().compose(V(l.x, PORT_Y + 0.52, l.side * (l.w + 0.11)), new THREE.Quaternion().setFromEuler(new THREE.Euler(-l.side * a, 0, 0)), V(1, 1, 1));
    B.addMatrix(g2, M.wood, m);
    const m2 = new THREE.Matrix4().compose(V(l.x, PORT_Y + 0.52, l.side * (l.w + 0.11)), new THREE.Quaternion().setFromEuler(new THREE.Euler(-l.side * a, 0, 0)), V(1, 1, 1));
    const bar = new THREE.BoxGeometry(0.9, 0.06, 0.09);
    bar.translate(0, -0.3, 0.05 * 0);
    B.addMatrix(bar, M.verd, m2);
  }
}

function rope(B, M, a, b) {
  cylBetween(B, M.iron, a, b, 0.03, 0.03, 4);
}

function anchor(B, M, x, y, z, side) {
  const ring = new THREE.TorusGeometry(0.16, 0.035, 5, 10);
  B.add(ring, M.iron, x, y + 0.05, z, 0, Math.PI / 2, 0);
  cylBetween(B, M.iron, V(x, y, z), V(x, y - 2.3, z), 0.07, 0.09, 6);
  B.add(new THREE.BoxGeometry(0.1, 0.1, 1.5), M.wood, x, y - 0.35, z); // stock
  B.add(new THREE.TorusGeometry(0.85, 0.07, 6, 14, Math.PI), M.iron, x, y - 2.1, z, 0, Math.PI / 2, Math.PI);
  for (const s of [-1, 1]) {
    B.add(new THREE.ConeGeometry(0.2, 0.5, 4), M.iron, x, y - 1.75, z + s * 0.85, 0, 0, s * 0.5 + Math.PI);
  }
}

export function railPath(B, M, pts, h = 0.85, spacing = 0.36) {
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i],
      b = pts[i + 1];
    const top = [a.clone().add(V(0, h, 0)), b.clone().add(V(0, h, 0))];
    cylBetween(B, M.wood, top[0], top[1], 0.06, 0.06, 5);
    cylBetween(B, M.wood, a.clone().add(V(0, 0.1, 0)), b.clone().add(V(0, 0.1, 0)), 0.045, 0.045, 5);
    const len = a.distanceTo(b);
    const cnt = Math.max(1, Math.round(len / spacing));
    for (let k = 0; k < cnt; k++) {
      if (rnd() < 0.07) continue; // broken balusters
      const p = a.clone().lerp(b, (k + 0.5) / cnt);
      B.add(geo.baluster, M.wood, p.x, p.y + 0.1, p.z, 0, 0, 0, 1, (h - 0.1) / 0.9, 1);
    }
  }
  for (const p of [pts[0], pts[n - 1]]) cylBetween(B, M.wood, p, p.clone().add(V(0, h + 0.1, 0)), 0.07, 0.07, 6);
}

function boat(B, M, cx, cy, cz) {
  const L = 6.2,
    Bm = 2.1,
    D = 0.95;
  const NS = 14,
    NT = 5;
  const pos = [],
    uv = [],
    idx = [];
  for (const side of [1, -1])
    for (let i = 0; i <= NS; i++) {
      const s = i / NS;
      const x = (s - 0.5) * L;
      const wFull = Math.pow(Math.max(1 - Math.pow(Math.abs(2 * s - 1), 2.2), 0), 0.6) * (Bm / 2);
      const rise = Math.pow(Math.abs(2 * s - 1), 2.2) * 0.45;
      for (let j = 0; j <= NT; j++) {
        const t = j / NT;
        const w = wFull * (0.18 + 0.82 * Math.sin((t * Math.PI) / 2 * 0.95 + 0.08)) ;
        pos.push(x, t * D + rise * t, side * w);
        uv.push(s * 3, t);
      }
    }
  const rows = NT + 1;
  const vid = (side, i, j) => (side > 0 ? 0 : (NS + 1) * rows) + i * rows + j;
  for (const side of [1, -1])
    for (let i = 0; i < NS; i++)
      for (let j = 0; j < NT; j++) {
        const a = vid(side, i, j),
          b = vid(side, i + 1, j),
          c = vid(side, i, j + 1),
          d = vid(side, i + 1, j + 1);
        if (side > 0) idx.push(a, b, c, b, d, c);
        else idx.push(a, c, b, b, c, d);
      }
  for (let i = 0; i < NS; i++) {
    const a = vid(1, i, 0), b = vid(1, i + 1, 0), c = vid(-1, i, 0), d = vid(-1, i + 1, 0);
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat2 = M.woodDS || (M.woodDS = M.wood.clone());
  mat2.side = THREE.DoubleSide;
  B.add(g, mat2, cx, cy, cz);
  for (const x of [-1.6, -0.3, 1.1]) B.add(new THREE.BoxGeometry(0.28, 0.07, Bm * 0.8), M.wood, cx + x, cy + 0.55, cz);
  B.add(new THREE.BoxGeometry(L * 0.9, 0.08, 0.1), M.verd, cx, cy + D * 0.95, cz + Bm * 0.5 - 0.06);
  B.add(new THREE.BoxGeometry(L * 0.9, 0.08, 0.1), M.verd, cx, cy + D * 0.95, cz - Bm * 0.5 + 0.06);
  for (const x of [-1.2, 1.2]) B.add(new THREE.BoxGeometry(0.2, 0.45, 2.1), M.wood, cx + x * 0.6, cy - 0.5, cz); // chocks
  // oars
  cylBetween(B, M.wood, V(cx - 2.4, cy + 0.9, cz + 0.4), V(cx + 2.6, cy + 0.9, cz + 0.55), 0.04, 0.04, 5);
  cylBetween(B, M.wood, V(cx - 2.0, cy + 0.88, cz - 0.4), V(cx + 2.4, cy + 0.9, cz - 0.55), 0.04, 0.04, 5);
}
