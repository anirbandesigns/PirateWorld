import * as THREE from 'three';
import { mulberry } from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function createIslands(scene) {
  const group = new THREE.Group();
  const rnd = mulberry(909);
  const rock = new THREE.MeshStandardMaterial({ color: 0x0b1518, roughness: 1, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ color: 0x070d10, roughness: 1, flatShading: true });
  const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.8, 0.25) });
  const greenGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 1.3, 0.7) });

  const noise2 = (x, z) => {
    let s = 0,
      a = 1,
      f = 1;
    for (let i = 0; i < 4; i++) {
      s += a * (Math.sin(x * f * 1.7 + i * 1.3) * Math.cos(z * f * 1.3 - i * 2.1) + Math.sin((x + z) * f * 0.9 + i));
      a *= 0.5;
      f *= 2.1;
    }
    return s * 0.35;
  };
  function island(radius, height, seed, craggy = 0.5) {
    const g = new THREE.CylinderGeometry(radius * 0.15, radius, height, 36, 10, true);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      const k = (y + height / 2) / height;
      const n = noise2(x * 0.02 + seed, z * 0.02 + seed * 2);
      const r = Math.hypot(x, z);
      const a = Math.atan2(z, x);
      const rad = r * (1 + n * 0.28 + craggy * 0.12 * Math.sin(a * 7 + seed));
      p.setX(i, (x / (r || 1)) * rad);
      p.setZ(i, (z / (r || 1)) * rad);
      p.setY(i, y + n * height * 0.14 * (k > 0.2 ? 1 : 0) + Math.sin(a * 5 + seed) * craggy * 4 * k);
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, rock);
    return m;
  }
  function deadTree(h, seed) {
    const r = mulberry(seed);
    const geoms = [];
    const branch = (p0, dir, len, rad, depth) => {
      const pts = [p0.clone()];
      let p = p0.clone(),
        d = dir.clone();
      for (let i = 1; i <= 4; i++) {
        d.add(V((r() - 0.5) * 0.5, (r() - 0.3) * 0.2, (r() - 0.5) * 0.5)).normalize();
        p = p.clone().addScaledVector(d, len / 4);
        pts.push(p);
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      geoms.push(new THREE.TubeGeometry(curve, 6, rad, 4, false));
      if (depth > 0) {
        const nb = 2 + ((r() * 2) | 0);
        for (let i = 0; i < nb; i++) {
          const t = 0.45 + r() * 0.5;
          const q = curve.getPoint(t);
          const nd = d.clone().add(V((r() - 0.5) * 1.6, r() * 0.5 + 0.1, (r() - 0.5) * 1.6)).normalize();
          branch(q, nd, len * (0.55 + r() * 0.2), rad * 0.55, depth - 1);
        }
      }
    };
    branch(V(0, 0, 0), V((r() - 0.5) * 0.5, 1, (r() - 0.5) * 0.5).normalize(), h, 0.55 * h * 0.04 + 0.2, 3);
    const merged = new THREE.BufferGeometry();
    let n = 0;
    for (const g of geoms) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3),
      nor = new Float32Array(n * 3);
    const idx = [];
    let o = 0;
    for (const g of geoms) {
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      for (const i of g.index.array) idx.push(i + o);
      o += g.attributes.position.count;
    }
    merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    merged.setIndex(idx);
    return new THREE.Mesh(merged, dark);
  }
  function ruinedTower(h, r) {
    const g = new THREE.Group();
    const pts = [];
    const body = new THREE.CylinderGeometry(r * 0.85, r, h, 10, 6, true);
    const p = body.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y > h * 0.3) p.setY(i, y - (Math.sin(p.getX(i) * 1.7 + p.getZ(i) * 2.3) * 0.5 + 0.5) * h * 0.22 * ((y - h * 0.3) / (h * 0.2)));
    }
    body.computeVertexNormals();
    g.add(new THREE.Mesh(body, dark));
    // broken crenellations + windows
    for (let i = 0; i < 6; i++) {
      if (i === 2 || i === 4) continue;
      const a = (i / 6) * Math.PI * 2;
      const c = new THREE.Mesh(new THREE.BoxGeometry(r * 0.35, h * 0.1, r * 0.3), dark);
      c.position.set(Math.cos(a) * r * 0.82, h * 0.5 + h * 0.03 * Math.sin(i * 3), Math.sin(a) * r * 0.82);
      c.rotation.y = -a;
      g.add(c);
    }
    for (const [yy, a, gm] of [[0.15, 0.4, glowMat], [0.32, 2.2, greenGlow], [0.1, 4.0, glowMat]]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(r * 0.28, r * 0.5), gm);
      w.position.set(Math.cos(a) * r * 0.93, h * (yy - 0.0) + h * 0.15, Math.sin(a) * r * 0.93);
      w.lookAt(w.position.clone().multiplyScalar(2));
      g.add(w);
    }
    // collapsed wall
    const wall = new THREE.Mesh(new THREE.BoxGeometry(r * 3.2, h * 0.22, r * 0.3), dark);
    wall.position.set(r * 2.4, h * 0.11, r * 0.3);
    wall.rotation.z = 0.08;
    g.add(wall);
    g.rotation.z = 0.03;
    return g;
  }
  function stack(h, w, seed) {
    const g = new THREE.ConeGeometry(w, h, 7, 6, true);
    const p = g.attributes.position;
    const r = mulberry(seed);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const k = (y + h / 2) / h;
      const jit = (r() - 0.5) * w * 0.35 * (1 - k * 0.5);
      p.setX(i, p.getX(i) + jit);
      p.setZ(i, p.getZ(i) + (r() - 0.5) * w * 0.3 * (1 - k * 0.5));
      p.setY(i, y + (r() - 0.4) * h * 0.05);
    }
    g.computeVertexNormals();
    return new THREE.Mesh(g, rock);
  }

  const place = (obj, az, dist, y = 0) => {
    obj.position.set(Math.sin(az) * dist, y, -Math.cos(az) * dist);
    group.add(obj);
  };
  // azimuth measured so that 0 = -z (toward the moon side); sin->x
  // main ruin island, left of the moon from the opening camera
  {
    const isl = island(190, 95, 1, 0.5);
    const tower = ruinedTower(55, 9);
    tower.position.set(30, 75, 10);
    isl.add(tower);
    for (let i = 0; i < 9; i++) {
      const t = deadTree(rr(rnd, 16, 26), 100 + i);
      const a = rnd() * 6.28,
        rad = rnd() * 80 + 20;
      t.position.set(Math.cos(a) * rad + 20, 36 + (1 - rad / 100) * 24, Math.sin(a) * rad * 0.6);
      t.scale.setScalar(1.8);
      isl.add(t);
    }
    isl.position.y = 40;
    place(isl, -0.74, 1450, 0);
    isl.position.y = 40;
  }
  {
    const isl = island(130, 70, 4, 0.8);
    for (let i = 0; i < 5; i++) {
      const t = deadTree(rr(rnd, 14, 22), 200 + i);
      const a = rnd() * 6.28,
        rad = rnd() * 50;
      t.position.set(Math.cos(a) * rad, 30 + (1 - rad / 80) * 12, Math.sin(a) * rad * 0.7);
      t.scale.setScalar(1.6);
      isl.add(t);
    }
    place(isl, 0.5, 1900, 28);
  }
  {
    const isl = island(160, 60, 7, 0.4);
    place(isl, 2.1, 1500, 22);
    const isl2 = island(240, 110, 9, 0.9);
    place(isl2, -2.3, 2000, 50);
  }
  {
    const isl = island(100, 45, 12, 0.6);
    place(isl, 3.6, 1250, 15);
  }
  // sea stacks
  const stacks = [[-0.15, 900, 70, 20], [-0.9, 1100, 90, 26], [0.25, 1050, 55, 16], [0.95, 800, 60, 18], [1.6, 1100, 75, 22], [-1.7, 950, 65, 17], [2.8, 880, 85, 24], [-2.9, 1000, 50, 15], [1.2, 1650, 100, 28], [-0.6, 1700, 80, 22], [-0.34, 1100, 44, 12], [-0.52, 1150, 120, 30]];
  stacks.forEach(([az, d, h, w], i) => {
    const s = stack(h, w, 30 + i);
    place(s, az, d, h / 2 - 6);
  });
  scene.add(group);
  return group;
}
function rr(r, a, b) {
  return a + (b - a) * r();
}
