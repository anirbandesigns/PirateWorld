import * as THREE from 'three';
import { Batcher, RopeBuilder } from './batch.js';
import { makeMaterials, shared, PORT_X } from './mats.js';
import { buildHullGeometry, profileStrip, deckPlate, bulkhead, topY, hullAt, DECK, X_QB, X_PB, X_FB } from './hull.js';
import { buildRig, makeRopeMaterial, makeFlag, skullFlagTexture, plainFlagTexture, MASTS, cylBetween } from './rig.js';
import { buildDetails, buildLids } from './props.js';
import { BREACHES } from './mats.js';
import { glowTex } from './pumpkins.js';
import { buildCannons } from './cannons.js';
import { createPumpkin } from './pumpkins.js';
import { makeSkeleton, makeCage } from './crew.js';
import { waveHeight } from './waves.js';
import { createFX } from './fx.js';
import { createIslands } from './islands.js';
import { clamp } from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const sm = (t) => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};
const wy = (x, b) => b + 2.3 * Math.pow(sm((-8 - x) / 11), 1.3) + 1.1 * Math.pow(sm((x - 9) / 9), 1.3);

export function createAll(ctx) {
  const { scene, state, ocean } = ctx;
  const M = makeMaterials();
  const root = new THREE.Group();
  scene.add(root);

  // ---------------- hull ----------------
  const hull = new THREE.Mesh(buildHullGeometry(), M.hull);
  hull.castShadow = true;
  hull.receiveShadow = true;
  root.add(hull);

  const B = new Batcher();
  for (const side of [-1, 1]) {
    B.addRaw(profileStrip(side, (x) => wy(x, 0.32), [[0, 0], [0.02, 0.16], [0.38, 0.18], [0.42, 0]]), M.wood);
    B.addRaw(profileStrip(side, (x) => wy(x, 2.3), [[0, 0], [0.02, 0.12], [0.3, 0.13], [0.34, 0]]), M.verd);
    B.addRaw(profileStrip(side, (x) => topY(x) - 0.8, [[0, 0], [0.02, 0.1], [0.2, 0.1], [0.24, 0]]), M.verd);
    B.addRaw(profileStrip(side, (x) => topY(x), [[-0.3, 0], [-0.3, 0.1], [0.02, 0.13], [0.1, 0.02], [0.1, -0.34], [0.03, -0.34]], undefined, undefined, 90), M.wood);
  }
  // decks + bulkheads
  B.addRaw(deckPlate(-6.0, 10.6, DECK.waist), M.deck);
  B.addRaw(deckPlate(-13.0, -6.0, DECK.quarter), M.deck);
  B.addRaw(deckPlate(-19.6, -13.0, DECK.poop), M.deck);
  B.addRaw(deckPlate(10.6, 18.4, DECK.fore, 20, 5), M.deck);
  B.addRaw(deckPlate(-12.0, 11.0, 0.5, 20, 5), M.inner);
  B.addRaw(deckPlate(-12.0, 11.0, 2.45, 20, 5), M.inner);
  B.addRaw(bulkhead(X_QB, DECK.waist, DECK.quarter, 1), M.wood);
  B.addRaw(bulkhead(X_PB, DECK.quarter, DECK.poop, 1), M.wood);
  B.addRaw(bulkhead(X_FB, DECK.waist, DECK.fore, -1), M.wood);
  // deck beams under the castle edges
  for (const [x, y] of [[X_QB, DECK.quarter], [X_PB, DECK.poop], [X_FB, DECK.fore]]) {
    const w = hullAt(x, y)[1];
    B.add(new THREE.BoxGeometry(0.3, 0.2, w * 2), M.wood, x, y - 0.1, 0);
  }

  const anim = {};
  const tips = [];
  const sails = [];
  const ropeB = new RopeBuilder();
  const rigInfo = buildRig(B, M, ropeB, sails, tips);
  buildDetails(B, M, anim, tips);
  buildLids(B, M, anim.lids);
  // ribs / frames visible across the breaches
  for (const [cx, cy, rx, ry, side] of BREACHES) {
    const w = hullAt(cx, cy)[1];
    for (const k of [-0.55, 0, 0.5]) B.add(new THREE.BoxGeometry(0.14, ry * 2.6, 0.12), M.wood, cx + k * rx, cy, side * (w - 0.14), 0, 0, (k * 0.05));
    B.add(new THREE.BoxGeometry(rx * 2.4, 0.1, 0.1), M.wood, cx, cy - ry * 0.3, side * (w - 0.16));
  }
  B.flush(root);
  // green light pouring out of the breaches
  const spills = [];
  for (const [cx, cy, rx, ry, side] of BREACHES) {
    const w = hullAt(cx, cy)[1];
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: new THREE.Color(0.1, 1.0, 0.45), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.45 }));
    sp.position.set(cx, cy - 0.2, side * (w + 0.6));
    sp.scale.set(rx * 4.6, ry * 4.6, 1);
    root.add(sp);
    spills.push(sp);
  }

  // ropes (animated sway)
  const rope = makeRopeMaterial();
  const ropeMesh = new THREE.Mesh(ropeB.build(), rope.mat);
  ropeMesh.castShadow = true;
  ropeMesh.frustumCulled = false;
  root.add(ropeMesh);
  sails.forEach((s) => root.add(s));

  // ---------------- cannons ----------------
  const { cannons, muzzles } = buildCannons(root, M);

  // ---------------- flags ----------------
  const flags = [];
  const jolly = makeFlag({ w: 5.6, h: 3.7, tex: skullFlagTexture(), seed: 3, phase: 0.5, glow: 1.0 });
  jolly.position.set(MASTS.main.x - 0.05, 30.1, 0.05);
  jolly.rotation.y = 0.2;
  const tg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 4.2, 4), M.iron);
  tg.position.set(MASTS.main.x - 0.05, 30.1, 0);
  root.add(tg);
  flags.push(jolly);
  const pen1 = makeFlag({ w: 6.5, h: 0.9, tex: plainFlagTexture([20, 80, 50]), seed: 5, phase: 1.5, glow: 0.22 });
  pen1.position.set(MASTS.fore.x, 28.7, 0);
  pen1.rotation.y = 0.2;
  const pen2 = makeFlag({ w: 5.5, h: 0.8, tex: plainFlagTexture([20, 80, 50]), seed: 6, phase: 2.5, glow: 0.22 });
  pen2.position.set(MASTS.miz.x, 23.4, 0);
  pen2.rotation.y = 0.2;
  const ensign = makeFlag({ w: 3.4, h: 2.2, tex: plainFlagTexture([22, 28, 26]), seed: 8, phase: 0.2, glow: 0.0 });
  ensign.position.set(-20.5, 12.2, 0);
  ensign.rotation.y = 0.2;
  flags.push(pen1, pen2, ensign);
  flags.forEach((f) => root.add(f));

  // ---------------- lights ----------------
  const lights = {};
  const greenLights = [];
  for (const [x, y, z, I, D] of [[-8.5, 1.8, 0, 26, 17], [0, 1.8, 0, 30, 18], [8.0, 1.8, 0, 26, 17], [-17.0, 5.3, 0, 20, 12], [0, -1.8, 0, 36, 22]]) {
    const l = new THREE.PointLight(0x22ff7a, I, D, 2);
    l.position.set(x, y, z);
    l.userData.base = I;
    root.add(l);
    greenLights.push(l);
  }
  const flashLights = [0, 1].map(() => {
    const l = new THREE.PointLight(0x7dffb0, 0, 38, 2);
    root.add(l);
    return l;
  });

  // ---------------- pumpkins ----------------
  const pumpkins = [];
  const addPumpkin = (x, y, z, size, rotY, variant, lightI = 0) => {
    let L = null;
    if (lightI) {
      L = new THREE.PointLight(0xff8424, lightI, 10, 2);
      L.userData.base = lightI;
    }
    const p = createPumpkin(size, variant, L);
    p.group.position.set(x, y, z);
    p.group.rotation.y = rotY;
    if (L) {
      L.position.set(0, 0, size * 0.55);
      p.group.add(L);
    }
    root.add(p.group);
    pumpkins.push(p);
    return p;
  };
  // stern: hanging from the lantern boom
  {
    const p = addPumpkin(-20.6, 8.35, 0, 1.35, -Math.PI / 2, 0, 22);
    p.hang = true;
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.05, 4), M.iron);
    chain.position.set(-20.6, 9.5, 0);
    root.add(chain);
  }
  addPumpkin(-18.7, 8.45, 2.5, 0.72, -Math.PI / 2, 1);
  addPumpkin(-18.7, 8.45, -2.5, 0.72, -Math.PI / 2, 2);
  for (const side of [-1, 1]) addPumpkin(-17.4, 9.2, side * (hullAt(-17.4, 6)[1] + 0.9), 0.78, side > 0 ? 0 : Math.PI, side > 0 ? 1 : 2);
  addPumpkin(MASTS.main.x - 0.05, 8.5, 0.95, 0.85, 0, 0, 16);
  addPumpkin(MASTS.fore.x, 8.0, -0.95, 0.8, Math.PI, 2, 14);
  addPumpkin(0.85, 2.6 + 0.96 * 1.95 + 0.42, -3.4, 0.82, 0.15, 1, 16);
  addPumpkin(-3.8, 2.6 + 0.6 + 0.4, 0.2, 0.8, 0.1, 0, 0);
  addPumpkin(X_QB + 0.5, DECK.quarter + 0.95 + 0.3, 2.3, 0.68, Math.PI / 2, 2, 12);
  for (const side of [-1, 1]) addPumpkin(13.9, 5.8, side * (hullAt(13.9, 5.3)[1] - 0.35), 0.75, side > 0 ? 0 : Math.PI, 1, side > 0 ? 14 : 0);
  // iron brackets for mast pumpkins
  {
    const Bm = new Batcher();
    cylBetween(Bm, M.iron, V(MASTS.main.x, 9.4, 0.3), V(MASTS.main.x - 0.05, 9.2, 0.95), 0.03, 0.03, 4);
    cylBetween(Bm, M.iron, V(MASTS.fore.x, 8.9, -0.3), V(MASTS.fore.x, 8.7, -0.95), 0.03, 0.03, 4);
    cylBetween(Bm, M.iron, V(MASTS.main.x - 0.05, 9.2, 0.95), V(MASTS.main.x - 0.05, 8.95, 0.95), 0.03, 0.03, 4);
    cylBetween(Bm, M.iron, V(MASTS.fore.x, 8.7, -0.95), V(MASTS.fore.x, 8.45, -0.95), 0.03, 0.03, 4);
    Bm.flush(root);
  }

  // ---------------- crew ----------------
  const crew = [];
  const stand = { spine: [0, 0, 0], head: [0, 0, 0], shL: [0.05, 0, 0.1], shR: [0.05, 0, -0.1], elL: [-0.2, 0, 0], elR: [-0.2, 0, 0], hipL: [0, 0, 0.05], hipR: [0, 0, -0.05], knL: [0.04, 0, 0], knR: [0.04, 0, 0] };
  const place = (sk, x, y, z, ry) => {
    sk.root.scale.multiplyScalar(1.12);
    sk.root.position.set(x, y + 0.1, z);
    sk.root.rotation.y = ry;
    root.add(sk.root);
    crew.push(sk);
    return sk;
  };
  const P = (o) => Object.assign({}, stand, o);
  // helmsman
  place(makeSkeleton(M, { hat: 'tricorn', coat: 0x1c2b2e, seed: 1 }).pose(P({ spine: [0.1, 0, 0], head: [0.05, 0, 0], shL: [-1.29, 0, 0.45], shR: [-1.29, 0, -0.45], elL: [-0.35, 0, 0], elR: [-0.35, 0, 0], hipL: [0, 0, 0.12], hipR: [0, 0, -0.12] })), -8.85, DECK.quarter + 0.93, 0, Math.PI / 2);
  // lookout in the main top
  place(makeSkeleton(M, { hat: 'bandana', coat: 0x2a1a16, seed: 2 }).pose(P({ spine: [0.12, 0, 0], head: [-0.1, 0.1, 0], shL: [-1.95, 0, 0.35], elL: [-2.1, 0, 0], shR: [-0.9, 0, -0.35], elR: [-0.5, 0, 0], hipL: [0, 0, 0.14], hipR: [0, 0, -0.14] })), MASTS.main.x + 1.15, MASTS.main.plat + 0.08 + 0.93, 0.5, Math.PI / 2);
  // pointing at the bow
  const pointer = place(makeSkeleton(M, { hat: 'tricorn', coat: 0x15203a, seed: 3 }).pose(P({ spine: [-0.05, 0, 0], head: [-0.05, 0.1, 0], shL: [-1.6, 0, 0.12], elL: [-0.05, 0, 0], shR: [0.35, 0, -0.75], elR: [-1.7, 0, 0], hipL: [-0.5, 0, 0.1], knL: [0.7, 0, 0], hipR: [0.05, 0, -0.1] })), 14.2, DECK.fore + 0.93, -1.35, Math.PI / 2 - 0.12);
  pointer.sway = { spine: 0.01, head: 0.03, arms: 0.0 };
  // seated against barrels
  place(makeSkeleton(M, { hat: 'tricorn', coat: 0x3a1914, seed: 4 }).pose(P({ spine: [-0.3, 0, 0.05], head: [0.65, 0.15, 0.1], shL: [-0.7, 0, 0.2], elL: [-1.2, 0, 0], shR: [-0.3, 0, -0.2], elR: [-0.4, 0, 0], hipL: [-1.5, 0, 0.12], hipR: [-1.55, 0, -0.1], knL: [0.15, 0, 0], knR: [0.3, 0, 0] })), 0.9, DECK.waist + 0.17, -2.2, 0);
  // leaning on the quarterdeck rail
  place(makeSkeleton(M, { hat: 'hood', coat: 0x20281a, seed: 5 }).pose(P({ spine: [0.35, 0, 0], head: [0.1, 0, 0], shL: [-1.2, 0, 0.3], elL: [-0.9, 0, 0], shR: [-1.2, 0, -0.3], elR: [-0.9, 0, 0] })), -9.6, DECK.quarter + 0.93, -3.7, Math.PI);
  // climber on foremast starboard shrouds
  place(makeSkeleton(M, { hat: 'bandana', coat: 0x2a2f33, seed: 6, shirtless: true }).pose(P({ spine: [0.3, 0, 0], head: [-0.3, 0.3, 0], shL: [-2.7, 0, 0.2], elL: [-0.4, 0, 0], shR: [-2.3, 0, -0.2], elR: [-0.6, 0, 0], hipL: [-1.2, 0, 0.12], knL: [1.5, 0, 0], hipR: [0.1, 0, -0.1], knR: [0.1, 0, 0] })), MASTS.fore.x + 0.1, 7.7, 4.2, Math.PI);
  // captain on the poop
  const cap = place(makeSkeleton(M, { hat: 'tricorn', coat: 0x1a1c2c, seed: 7, scale: 1.04 }).pose(P({ spine: [-0.08, 0, 0], head: [-0.15, 0.4, 0], shL: [-2.45, 0.2, 0.15], elL: [-0.2, 0, 0], shR: [0.2, 0, -0.6], elR: [-1.7, 0, 0], hipL: [0, 0, 0.12], hipR: [0, 0, -0.12] })), -16.1, DECK.poop + 0.95, 1.0, -Math.PI / 2 + 0.3);
  // at the capstan
  place(makeSkeleton(M, { hat: 'none', coat: 0x242424, seed: 8 }).pose(P({ spine: [0.3, 0, 0], head: [0.1, 0, 0], shL: [-1.2, 0, 0.1], shR: [-1.2, 0, -0.1], elL: [-0.2, 0, 0], elR: [-0.2, 0, 0], hipL: [-0.4, 0, 0.1], knL: [0.5, 0, 0] })), 8.0, DECK.waist + 0.93, 0.35, -Math.PI / 2 + 0.3);

  // gibbet cage on the bare mizzen yard (starboard arm)
  const gib = makeCage(M);
  gib.pivot.scale.setScalar(1.3);
  gib.pivot.position.set(rigInfo.yards.gibbet.x, 19.1, 5.25);
  root.add(gib.pivot);

  // ---------------- fx / world ----------------
  const fx = createFX({ ...ctx, root, muzzles, tips, M });
  const islands = createIslands(scene);
  state.islands = islands;

  // ---------------- motion ----------------
  const pts = { bow: [15, 0], stern: [-15, 0], port: [0, -4.8], star: [0, 4.8], c: [0, 0], c2: [-6, 0], c3: [6, 0] };
  const sm2 = { heave: 0, pitch: 0, roll: 0, yaw: 0 };
  const tmp = new THREE.Vector3();
  const heel = -0.06;
  const ship = {
    root,
    cannons,
    muzzles,
    fx,
    update(dt, t, st) {
      const h = {};
      for (const k in pts) h[k] = waveHeight(pts[k][0], pts[k][1], t, st.travel);
      const heaveT = (h.c + h.c2 + h.c3 + h.bow + h.stern + h.port + h.star) / 7;
      const pitchT = Math.atan2(h.bow - h.stern, 30) * 1.0;
      const rollT = -Math.atan2(h.star - h.port, 9.6) * 0.9 + heel;
      const k = 1 - Math.exp(-dt * 3.0);
      if (!ship._init) {
        sm2.heave = heaveT; sm2.pitch = pitchT; sm2.roll = rollT;
        ship._init = true;
      }
      sm2.heave += (heaveT * 0.95 - 0.1 - sm2.heave) * k;
      sm2.pitch += (pitchT - sm2.pitch) * k;
      sm2.roll += (rollT - sm2.roll) * (1 - Math.exp(-dt * 2.2));
      sm2.yaw = 0.018 * Math.sin(t * 0.21) + 0.01 * Math.sin(t * 0.53 + 1);
      root.position.set(0, sm2.heave, 0);
      root.rotation.set(sm2.roll, sm2.yaw, sm2.pitch, 'ZYX');
      root.updateMatrixWorld(true);

      shared.time.value = t;
      rope.time.value = t;
      for (const s of sails) s.material.uniforms.uTime.value = t;
      for (const f of flags) f.material.uniforms.uTime.value = t;
      for (const p of pumpkins) p.update(t);
      for (const l of greenLights) l.intensity = l.userData.base * (0.85 + 0.15 * Math.sin(t * 2.3 + l.position.x) + 0.06 * Math.sin(t * 7.1 + l.position.x * 2));
      for (const c of crew) c.update(t);
      spills.forEach((sp, i) => (sp.material.opacity = 0.38 + 0.12 * Math.sin(t * 1.9 + i * 2.1) + 0.05 * Math.sin(t * 7 + i)));
      // gibbet swing
      gib.pivot.rotation.x = 0.16 * Math.sin(t * 1.35) + 0.05 * Math.sin(t * 2.7) - sm2.roll * 0.8;
      gib.pivot.rotation.z = 0.07 * Math.sin(t * 1.1 + 1.0);
      gib.cage.rotation.y = 0.5 * Math.sin(t * 0.5);
      gib.sk.update(t);
      // cannons: scheduled fire + recoil
      for (const c of cannons) {
        const u = c.userData;
        if (u.fireAt >= 0 && t >= u.fireAt) {
          u.fireAt = -1;
          u.t0 = t;
          fx.onFire(c, u.side, t);
        }
        const dtf = t - u.t0;
        let off = 0;
        if (dtf >= 0 && dtf < 2.4) {
          off = dtf < 0.07 ? (dtf / 0.07) * 0.95 : dtf < 0.4 ? 0.95 : 0.95 * (1 - sm((dtf - 0.4) / 1.9));
        }
        c.position.z = u.rest - u.side * off;
      }
      // flash lights decay
      for (const l of flashLights) l.intensity *= Math.exp(-dt * 9);
    },
    fire(side) {
      const t = state.t;
      const list = cannons.filter((c) => c.userData.side === side).sort((a, b) => a.position.x - b.position.x);
      // sweep from stern to bow or bow to stern
      const dir = Math.random() < 0.5 ? 1 : -1;
      list.forEach((c, i) => {
        const idx = dir > 0 ? i : list.length - 1 - i;
        c.userData.fireAt = t + 0.05 + idx * 0.13 + Math.random() * 0.06;
      });
    },
    flashLights,
    sm2,
  };
  fx.attachShip(ship);
  return { ship, fx };
}
