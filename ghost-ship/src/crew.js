import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { skullParts, sockMat } from './props.js';
import { mulberry } from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const crewEye = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.12, 1.5, 0.55) });
const cache = {};

function limbGeo(len, r0, r1, key) {
  if (cache[key]) return cache[key];
  const c = new THREE.CylinderGeometry(r0, r1, len, 6, 1);
  c.translate(0, -len / 2, 0);
  const j0 = new THREE.SphereGeometry(r0 * 1.55, 7, 5);
  const j1 = new THREE.SphereGeometry(r1 * 1.5, 7, 5);
  j1.translate(0, -len, 0);
  return (cache[key] = mergeGeometries([c, j0, j1]));
}
function handGeo() {
  if (cache.hand) return cache.hand;
  const l = [new THREE.BoxGeometry(0.055, 0.07, 0.025).translate(0, -0.04, 0)];
  for (let i = -1.5; i <= 1.5; i++) l.push(new THREE.CylinderGeometry(0.006, 0.005, 0.07, 3).translate(i * 0.014, -0.11, 0));
  l.push(new THREE.CylinderGeometry(0.007, 0.006, 0.05, 3).translate(0.034, -0.07, 0.01).rotateZ(-0.6));
  return (cache.hand = mergeGeometries(l));
}
function torsoGeo() {
  if (cache.torso) return cache.torso;
  const l = [];
  l.push(new THREE.CylinderGeometry(0.022, 0.026, 0.58, 6).translate(0, 0.29, -0.07));
  for (let k = 0; k < 6; k++) {
    const y = 0.17 + k * 0.066;
    const rad = 0.125 + 0.03 * Math.sin((k / 5) * Math.PI) - k * 0.002;
    const t = new THREE.TorusGeometry(rad, 0.0085, 4, 14, Math.PI * 1.55);
    t.rotateZ(-0.275 * Math.PI);
    t.rotateX(Math.PI / 2);
    t.scale(1, 1, 0.78);
    t.translate(0, y, 0);
    l.push(t);
  }
  l.push(new THREE.BoxGeometry(0.03, 0.34, 0.014).translate(0, 0.33, 0.1));
  // clavicles + neck
  l.push(new THREE.CylinderGeometry(0.014, 0.014, 0.42, 5).rotateZ(Math.PI / 2).translate(0, 0.52, 0));
  l.push(new THREE.CylinderGeometry(0.02, 0.024, 0.12, 6).translate(0, 0.58, 0));
  // pelvis
  l.push(new THREE.BoxGeometry(0.27, 0.1, 0.14).translate(0, -0.02, 0));
  l.push(new THREE.SphereGeometry(0.05, 6, 5).translate(0.1, -0.05, 0));
  l.push(new THREE.SphereGeometry(0.05, 6, 5).translate(-0.1, -0.05, 0));
  return (cache.torso = mergeGeometries(l));
}
function footGeo() {
  if (cache.foot) return cache.foot;
  return (cache.foot = mergeGeometries([new THREE.BoxGeometry(0.075, 0.05, 0.21).translate(0, -0.03, 0.06), new THREE.BoxGeometry(0.07, 0.05, 0.07).translate(0, -0.02, -0.04)]));
}
function coatGeo(seed, len = 0.62) {
  const rnd = mulberry(seed);
  const g = new THREE.CylinderGeometry(0.2, 0.27, len, 14, 4, true, 0.4, Math.PI * 2 - 0.8);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const bottom = y < -len / 2 + 0.01;
    if (bottom) p.setY(i, y - rnd() * 0.17);
    p.setX(i, p.getX(i) * (1 + (rnd() - 0.5) * 0.04));
  }
  g.translate(0, 0.38, 0);
  g.computeVertexNormals();
  return g;
}
function hatGeo(kind, rnd) {
  const l = [];
  if (kind === 'tricorn') {
    const crown = new THREE.CylinderGeometry(0.115, 0.135, 0.13, 10);
    crown.translate(0, 0.07, 0);
    l.push(crown);
    const brim = new THREE.CylinderGeometry(0.30, 0.30, 0.018, 3, 1);
    brim.rotateY(Math.PI / 6);
    l.push(brim.translate(0, 0.01, 0));
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
      const flap = new THREE.BoxGeometry(0.34, 0.015, 0.13);
      flap.translate(0, 0, 0.0);
      flap.rotateX(-0.55);
      flap.translate(0, 0.07, 0.1);
      flap.rotateY(a);
      l.push(flap);
    }
  } else if (kind === 'bandana') {
    const band = new THREE.CylinderGeometry(0.128, 0.138, 0.07, 12, 1, true);
    l.push(band.translate(0, 0.03, 0));
    const knot = new THREE.SphereGeometry(0.035, 6, 5);
    l.push(knot.translate(0, 0.02, -0.13));
    for (const s of [-1, 1]) {
      const tail = new THREE.PlaneGeometry(0.04, 0.2, 1, 4);
      tail.translate(0, -0.1, 0);
      tail.rotateZ(s * 0.35);
      tail.rotateX(0.35);
      tail.translate(0, 0.02, -0.15);
      l.push(tail);
    }
    l.push(new THREE.SphereGeometry(0.125, 10, 6, 0, Math.PI * 2, 0, 0.6).translate(0, 0.03, 0));
  } else if (kind === 'hood') {
    const h = new THREE.SphereGeometry(0.17, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.65);
    h.translate(0, 0.0, -0.03);
    l.push(h);
  }
  const m = l.length ? mergeGeometries(l.map((g) => (g.index ? g : (g.setIndex([...Array(g.attributes.position.count).keys()]), g)))) : null;
  return m;
}

export function makeSkeleton(M, opts = {}) {
  const { hat = 'tricorn', coat = 0x1d2a2c, scale = 1, seed = 1, shirtless = false, eyes = true, head = 0 } = opts;
  const rnd = mulberry(seed * 13 + 5);
  const root = new THREE.Group();
  const boneMat = M.bone;
  const mk = (g, mat = boneMat) => {
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };
  const spine = new THREE.Group();
  spine.position.y = 0.06;
  spine.add(mk(torsoGeo()));
  root.add(spine);

  const headG = new THREE.Group();
  headG.position.set(0, 0.66, 0.015);
  const sp = skullParts(0.25);
  const hm = mk(sp.bone);
  hm.position.y = 0.1;
  const sm = new THREE.Mesh(sp.sock, sockMat);
  sm.position.y = 0.1;
  headG.add(hm, sm);
  if (eyes) {
    const em = new THREE.Mesh(sp.eye, crewEye);
    em.position.y = 0.1;
    headG.add(em);
  }
  spine.add(headG);
  if (hat !== 'none') {
    const hg = hatGeo(hat, rnd);
    if (hg) {
      const hmat = hat === 'bandana' ? (opts.bandana || M.clothRed) : M.black;
      const hmesh = mk(hg, hat === 'tricorn' ? M.black : hmat);
      hmesh.position.set(0, 0.2 + (hat === 'tricorn' ? 0.02 : 0.0), -0.01);
      hmesh.rotation.x = hat === 'tricorn' ? 0.12 : 0.0;
      headG.add(hmesh);
      headG.userData.hat = hmesh;
    }
  }
  if (!shirtless) {
    const cmat = new THREE.MeshStandardMaterial({ color: coat, roughness: 1, side: THREE.DoubleSide, emissive: 0x020806 });
    const cm = mk(coatGeo(seed * 7 + 3), cmat);
    cm.position.y = 0.0;
    spine.add(cm);
    // collar / shoulder rags
    for (const s of [-1, 1]) {
      const rag = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.2, 1, 3), cmat);
      rag.position.set(s * 0.17, 0.5, 0);
      rag.rotation.set(0.0, 0, s * 0.5);
      spine.add(rag);
    }
    // tail rags (tattered)
    for (let i = 0; i < 3; i++) {
      const tail = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.34 + rnd() * 0.2, 1, 3), cmat);
      tail.position.set((i - 1) * 0.1, 0.1, -0.2);
      tail.rotation.x = 0.1 + rnd() * 0.15;
      spine.add(tail);
    }
  }
  const mkArm = (s) => {
    const sh = new THREE.Group();
    sh.position.set(s * 0.21, 0.52, 0);
    sh.add(mk(limbGeo(0.3, 0.02, 0.017, 'ua')));
    const el = new THREE.Group();
    el.position.y = -0.3;
    el.add(mk(limbGeo(0.27, 0.017, 0.014, 'fa')));
    const hand = mk(handGeo());
    hand.position.y = -0.27;
    el.add(hand);
    sh.add(el);
    spine.add(sh);
    return { sh, el };
  };
  const mkLeg = (s) => {
    const hip = new THREE.Group();
    hip.position.set(s * 0.09, -0.04, 0);
    hip.add(mk(limbGeo(0.42, 0.028, 0.022, 'th')));
    const kn = new THREE.Group();
    kn.position.y = -0.42;
    kn.add(mk(limbGeo(0.4, 0.021, 0.017, 'sh')));
    const foot = mk(footGeo());
    foot.position.y = -0.4;
    kn.add(foot);
    hip.add(kn);
    root.add(hip);
    return { hip, kn };
  };
  const L = mkArm(-1),
    R = mkArm(1);
  const LL = mkLeg(-1),
    RL = mkLeg(1);
  root.scale.setScalar(scale);
  const parts = { spine, head: headG, shL: L.sh, elL: L.el, shR: R.sh, elR: R.el, hipL: LL.hip, knL: LL.kn, hipR: RL.hip, knR: RL.kn };
  const api = {
    root,
    parts,
    phase: rnd() * 10,
    base: {},
    pose(p) {
      const set = (o, v) => v && o.rotation.set(v[0] || 0, v[1] || 0, v[2] || 0);
      set(spine, p.spine);
      set(headG, p.head);
      set(L.sh, p.shL);
      set(L.el, p.elL);
      set(R.sh, p.shR);
      set(R.el, p.elR);
      set(LL.hip, p.hipL);
      set(LL.kn, p.knL);
      set(RL.hip, p.hipR);
      set(RL.kn, p.knR);
      if (p.rootRot) root.rotation.set(...p.rootRot);
      for (const k of Object.keys(parts)) api.base[k] = parts[k].rotation.clone();
      return api;
    },
    sway: { spine: 0.02, head: 0.05, arms: 0.02 },
    update(t) {
      const ph = api.phase;
      const b = api.base;
      spine.rotation.x = b.spine.x + Math.sin(t * 0.9 + ph) * api.sway.spine;
      spine.rotation.z = b.spine.z + Math.sin(t * 0.6 + ph * 2) * api.sway.spine * 0.7;
      headG.rotation.y = b.head.y + Math.sin(t * 0.4 + ph) * api.sway.head;
      headG.rotation.x = b.head.x + Math.sin(t * 0.7 + ph * 3) * api.sway.head * 0.4;
      for (const k of ['shL', 'shR']) parts[k].rotation.x = b[k].x + Math.sin(t * 1.1 + ph + (k === 'shL' ? 0 : 1.2)) * api.sway.arms;
    },
  };
  return api;
}

// ----- gibbet cage -----
export function makeCage(M) {
  const pivot = new THREE.Group();
  const cage = new THREE.Group();
  const iron = M.iron;
  const H = 1.9,
    R = 0.46;
  const parts = [];
  const bars = 10;
  for (let i = 0; i < bars; i++) {
    const a = (i / bars) * Math.PI * 2;
    const g = new THREE.CylinderGeometry(0.018, 0.018, H, 4);
    g.translate(Math.cos(a) * R, 0, Math.sin(a) * R);
    parts.push(g);
  }
  for (const [y, rr] of [[-H / 2, R], [-H / 4, R * 1.08], [0, R * 1.1], [H / 4, R * 1.08], [H / 2, R]]) {
    const t = new THREE.TorusGeometry(rr, 0.03, 4, 18);
    t.rotateX(Math.PI / 2);
    t.translate(0, y, 0);
    parts.push(t);
  }
  const dome = new THREE.SphereGeometry(R * 0.98, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.translate(0, H / 2, 0);
  const dwire = new THREE.WireframeGeometry(dome);
  const cgeo = mergeGeometries(parts.map((g) => g));
  const cm = new THREE.Mesh(cgeo, iron);
  cm.castShadow = true;
  cage.add(cm);
  const top = new THREE.Mesh(new THREE.ConeGeometry(R * 0.25, 0.3, 6), iron);
  top.position.y = H / 2 + 0.1;
  cage.add(top);
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.9, 0.06, 12), iron);
  floor.position.y = -H / 2;
  cage.add(floor);
  const sk = makeSkeleton(M, { hat: 'none', coat: 0x22262a, scale: 0.9, seed: 91 });
  sk.pose({ spine: [0.25, 0, 0.1], head: [0.7, 0.2, 0.2], shL: [-0.5, 0, -0.5], elL: [-1.0, 0, 0], shR: [-0.2, 0, 0.9], elR: [-0.4, 0, 0], hipL: [-0.5, 0, -0.1], knL: [0.7, 0, 0], hipR: [-0.2, 0, 0.15], knR: [0.3, 0, 0] });
  sk.root.position.set(0.0, -H / 2 + 0.75, 0);
  cage.add(sk.root);
  cage.position.y = -2.4;
  pivot.add(cage);
  // chain
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 5), iron);
  chain.position.y = -1.2;
  pivot.add(chain);
  pivot.userData.sk = sk;
  return { pivot, cage, sk };
}
