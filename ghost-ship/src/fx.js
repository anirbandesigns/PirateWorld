import * as THREE from 'three';
import { Particles } from './particles.js';
import { waveHeight } from './waves.js';
import { glowTex } from './pumpkins.js';
import { makeWaterTexture, mulberry, clamp, canvasTexture } from './util.js';
import { MOON_DIR } from './sky.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const R = Math.random;
const rr = (a, b) => a + (b - a) * R();

export function createFX(ctx) {
  const { scene, root, state, ocean, M, tips, muzzles, camera } = ctx;
  const SPEED = state.speed;
  const alpha = new Particles(3200, false);
  const add = new Particles(3600, true);
  alpha.points.renderOrder = 5;
  add.points.renderOrder = 6;
  scene.add(alpha.points, add.points);
  let ship = null;

  // ---------------- cannon fire ----------------
  const balls = [];
  const ballGeo = new THREE.SphereGeometry(0.3, 10, 8);
  const ballMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 3.0, 1.5) });
  const glowMat = () => new THREE.SpriteMaterial({ map: glowTex(), color: new THREE.Color(0.3, 1.6, 0.9), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 });
  for (let i = 0; i < 26; i++) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(ballGeo, ballMat));
    const s = new THREE.Sprite(glowMat());
    s.scale.setScalar(2.2);
    g.add(s);
    g.visible = false;
    scene.add(g);
    balls.push({ g, vel: V(0, 0, 0), alive: false, age: 0 });
  }
  const tmpV = new THREE.Vector3();
  const dirW = new THREE.Vector3();

  function onFire(cannon, side, t) {
    const u = cannon.userData;
    const pos = V(cannon.position.x, cannon.position.y, side * (u.w + 0.3));
    root.localToWorld(pos);
    dirW.set(0, 0.03, side).transformDirection(root.matrixWorld);
    // muzzle flash
    add.spawn({ pos: pos.clone().addScaledVector(dirW, 0.4), vel: dirW.clone().multiplyScalar(3), life: 0.16, s0: 3.2, s1: 7.5, c0: [0.6, 2.2, 1.3, 0.95], c1: [0.1, 0.8, 0.5, 0], kind: 0, scroll: 0.3, fi: 0.01 });
    add.spawn({ pos: pos.clone().addScaledVector(dirW, 0.1), vel: V(0, 0, 0), life: 0.1, s0: 1.8, s1: 2.8, c0: [2.0, 3.0, 2.4, 1], c1: [0.4, 1.4, 1.0, 0], kind: 0, fi: 0.005 });
    for (let i = 0; i < 14; i++) {
      const v = dirW.clone().multiplyScalar(rr(8, 24)).add(V(rr(-4, 4), rr(-2, 5), rr(-4, 4)));
      add.spawn({ pos: pos.clone().addScaledVector(dirW, 0.5), vel: v, life: rr(0.3, 0.7), s0: rr(0.25, 0.5), s1: 0.02, c0: [0.6, 2.4, 1.4, 1], c1: [0.1, 0.8, 0.4, 0], kind: 2, drag: 1.5, grav: 3, fi: 0.01, scroll: 0.2 });
    }
    // glowing green-grey smoke
    for (let i = 0; i < 20; i++) {
      const v = dirW.clone().multiplyScalar(rr(1.5, 10)).add(V(rr(-1.2, 1.2), rr(0.2, 2.0), rr(-1.2, 1.2)));
      alpha.spawn({
        pos: pos.clone().addScaledVector(dirW, rr(0.2, 1.6)).add(V(rr(-0.3, 0.3), rr(-0.2, 0.3), rr(-0.3, 0.3))),
        vel: v, life: rr(2.6, 5.0), s0: rr(1.0, 1.8), s1: rr(5.0, 9.0), c0: [0.55, 1.5, 1.05, 0.62], c1: [0.07, 0.17, 0.15, 0.0], kind: 1, drag: 1.4, grav: -0.35, spin: rr(-0.4, 0.4), scroll: 0.45, fi: 0.04,
      });
    }
    // lingering low smoke at the hull
    for (let i = 0; i < 5; i++) {
      alpha.spawn({ pos: pos.clone().addScaledVector(dirW, rr(0.0, 0.8)), vel: V(rr(-0.5, 0.5), rr(0.3, 1.2), rr(-0.5, 0.5)), life: rr(3, 5.5), s0: 1.5, s1: 6.5, c0: [0.35, 0.95, 0.7, 0.4], c1: [0.05, 0.12, 0.1, 0], kind: 1, drag: 0.8, grav: -0.2, scroll: 0.5, fi: 0.1 });
    }
    // light flash
    const L = ship.flashLights[(Math.random() * 2) | 0];
    L.position.copy(cannon.position).add(V(0, 0.2, side * 1.5));
    L.intensity = 90;
    // cannonball
    const b = balls.find((x) => !x.alive);
    if (b) {
      b.alive = true;
      b.age = 0;
      b.g.visible = true;
      b.g.position.copy(pos);
      b.vel.copy(dirW).multiplyScalar(rr(40, 52)).add(V(rr(-3, 3), rr(3, 9), rr(-2, 2)));
      state.shake = Math.max(state.shake || 0, 0.25);
    }
  }

  function updateBalls(dt, t) {
    for (const b of balls) {
      if (!b.alive) continue;
      b.age += dt;
      b.vel.y -= 9.8 * dt;
      b.g.position.addScaledVector(b.vel, dt);
      const p = b.g.position;
      // trail
      for (let k = 0; k < 2; k++)
        add.spawn({ pos: p.clone().addScaledVector(b.vel, -dt * k * 0.5), vel: V(rr(-0.4, 0.4), rr(-0.4, 0.4), rr(-0.4, 0.4)), life: rr(0.45, 0.8), s0: 0.65, s1: 0.05, c0: [0.3, 1.8, 1.0, 0.8], c1: [0.05, 0.5, 0.35, 0], kind: 0, scroll: 0.0, fi: 0.01 });
      const h = waveHeight(p.x, p.z, t, state.travel);
      if (p.y < h && b.age > 0.15) {
        b.alive = false;
        b.g.visible = false;
        splash(p.x, h, p.z, t);
      } else if (b.age > 7) {
        b.alive = false;
        b.g.visible = false;
      }
    }
  }

  function splash(x, y, z, t) {
    ocean.addRing(x + state.travel, z, t, 1);
    for (let i = 0; i < 45; i++) {
      const a = R() * 6.28,
        sp = rr(1, 5);
      add.spawn({ pos: V(x, y + 0.1, z), vel: V(Math.cos(a) * sp, rr(5, 13), Math.sin(a) * sp), life: rr(0.7, 1.5), s0: rr(0.3, 0.7), s1: 0.1, c0: [0.7, 1.9, 1.4, 0.9], c1: [0.2, 0.7, 0.55, 0], kind: 0, grav: 11, scroll: 1, fi: 0.01 });
    }
    for (let i = 0; i < 10; i++) {
      alpha.spawn({ pos: V(x + rr(-0.5, 0.5), y + 0.3, z + rr(-0.5, 0.5)), vel: V(rr(-1.5, 1.5), rr(2, 6), rr(-1.5, 1.5)), life: rr(1.2, 2.2), s0: 1.2, s1: rr(4, 7), c0: [0.5, 0.95, 0.85, 0.5], c1: [0.2, 0.45, 0.4, 0], kind: 1, grav: 2, drag: 0.8, scroll: 1, fi: 0.03 });
    }
  }

  // ---------------- wisps ----------------
  const wisps = [];
  const wispCols = [[0.25, 1.5, 1.0], [0.2, 1.2, 1.6], [0.5, 1.7, 0.7]];
  for (let i = 0; i < 10; i++) {
    const c = wispCols[i % 3];
    const g = new THREE.Group();
    const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: new THREE.Color(c[0] * 1.8, c[1] * 1.8, c[2] * 1.8), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    core.scale.setScalar(1.0);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: new THREE.Color(c[0] * 0.7, c[1] * 0.7, c[2] * 0.7), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 }));
    halo.scale.setScalar(4.6);
    g.add(halo, core);
    scene.add(g);
    const side = i % 2 ? 1 : -1;
    wisps.push({ g, core, halo, x: rr(-150, 160), z: side * rr(14, 90), ph: R() * 50, col: c, emit: 0, sp: rr(0.6, 1.4) });
  }
  function updateWisps(dt, t) {
    for (const w of wisps) {
      w.x -= SPEED * dt;
      w.ph += dt;
      const wx = w.x + Math.sin(w.ph * 0.37 * w.sp) * 6,
        wz = w.z + Math.cos(w.ph * 0.29 * w.sp) * 7;
      if (w.x < -190) {
        w.x = rr(150, 200);
        w.z = (R() < 0.5 ? 1 : -1) * rr(13, 110);
      }
      const h = waveHeight(wx, wz, t, state.travel);
      const y = h + 1.5 + Math.sin(w.ph * 1.3) * 0.5;
      w.g.position.set(wx, y, wz);
      const fl = 0.8 + 0.25 * Math.sin(t * 7 + w.ph * 3) + 0.1 * Math.sin(t * 17 + w.ph);
      w.core.scale.setScalar(0.9 * fl);
      w.halo.scale.setScalar(4.2 * (0.9 + 0.2 * Math.sin(t * 2 + w.ph)));
      w.emit += dt * 28;
      while (w.emit > 1) {
        w.emit -= 1;
        add.spawn({ pos: V(wx + rr(-0.1, 0.1), y + rr(-0.1, 0.1), wz + rr(-0.1, 0.1)), vel: V(rr(-0.2, 0.2), rr(0.1, 0.5), rr(-0.2, 0.2)), life: rr(1.4, 2.2), s0: 0.55, s1: 0.05, c0: [w.col[0], w.col[1], w.col[2], 0.55], c1: [w.col[0] * 0.2, w.col[1] * 0.4, w.col[2] * 0.5, 0], kind: 0, scroll: 1, fi: 0.02 });
      }
    }
  }

  // ---------------- St Elmo's fire ----------------
  const elmo = [];
  tips.forEach((tp, i) => {
    const grp = new THREE.Group();
    const big = tp.kind === 'mast';
    const mat = (sc, col, op) => new THREE.SpriteMaterial({ map: glowTex(), color: col, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: op });
    const a = new THREE.Sprite(mat(1, new THREE.Color(0.5, 1.7, 1.5), 1));
    const b = new THREE.Sprite(mat(1, new THREE.Color(0.2, 1.0, 0.7), 0.7));
    a.scale.setScalar(big ? 0.9 : 0.65);
    b.scale.setScalar(big ? 3.0 : 2.2);
    grp.add(b, a);
    grp.position.copy(tp.pos);
    root.add(grp);
    elmo.push({ grp, a, b, big, ph: R() * 100, acc: 0, pos: tp.pos });
  });
  function updateElmo(dt, t) {
    for (const e of elmo) {
      const f = 0.65 + 0.35 * Math.sin(t * 11 + e.ph) * Math.sin(t * 7.3 + e.ph * 1.7) + 0.15 * Math.sin(t * 31 + e.ph * 2);
      e.a.scale.setScalar((e.big ? 0.9 : 0.65) * (0.6 + 0.6 * f));
      e.b.scale.setScalar((e.big ? 3.0 : 2.2) * (0.7 + 0.5 * f));
      e.b.material.opacity = 0.35 + 0.45 * f;
      e.acc += dt * 5;
      while (e.acc > 1) {
        e.acc -= 1;
        tmpV.copy(e.pos);
        root.localToWorld(tmpV);
        add.spawn({ pos: tmpV.clone().add(V(rr(-0.1, 0.1), 0, rr(-0.1, 0.1))), vel: V(rr(-0.3, 0.3), rr(0.5, 1.4), rr(-0.3, 0.3)), life: rr(0.4, 0.8), s0: 0.35, s1: 0.03, c0: [0.5, 1.6, 1.4, 0.8], c1: [0.1, 0.6, 0.6, 0], kind: 2, scroll: 0.3, fi: 0.01 });
      }
    }
  }

  // ---------------- bow spray, wake mist ----------------
  let sprayAcc = 0,
    mistAcc = 0;
  function updateSpray(dt, t) {
    sprayAcc += dt * 70;
    const bowH = waveHeight(19, 0, t, state.travel);
    while (sprayAcc > 1) {
      sprayAcc -= 1;
      const s = R() < 0.5 ? 1 : -1;
      const p = V(rr(17.2, 19.6), bowH + rr(-0.1, 0.4), s * rr(0.1, 1.0));
      const v = V(rr(-6, -1), rr(2.5, 6.5), s * rr(1.5, 4.5));
      alpha.spawn({ pos: p, vel: v, life: rr(0.9, 1.7), s0: 0.45, s1: rr(1.2, 2.4), c0: [0.55, 0.95, 0.85, 0.32], c1: [0.2, 0.5, 0.45, 0], kind: 0, grav: 5, drag: 0.4, scroll: 0.7, fi: 0.03 });
      if (R() < 0.5) add.spawn({ pos: p, vel: v.clone().multiplyScalar(1.3), life: rr(0.5, 1.0), s0: 0.22, s1: 0.04, c0: [0.5, 1.8, 1.3, 0.8], c1: [0.1, 0.6, 0.5, 0], kind: 2, grav: 9, scroll: 0.7, fi: 0.01 });
    }
    // ghostly mist rising off the wake
    mistAcc += dt * 9;
    while (mistAcc > 1) {
      mistAcc -= 1;
      const x = rr(-30, -18);
      const z = rr(-4, 4);
      const h = waveHeight(x, z, t, state.travel);
      alpha.spawn({ pos: V(x, h + 0.3, z), vel: V(rr(-0.5, 0.5), rr(0.2, 0.7), rr(-0.8, 0.8)), life: rr(3.5, 6), s0: 3, s1: 10, c0: [0.15, 0.6, 0.45, 0.10], c1: [0.05, 0.2, 0.2, 0], kind: 1, scroll: 1, fi: 0.8 });
    }
  }

  // ---------------- debris ----------------
  const debris = [];
  const woodMat = new THREE.MeshStandardMaterial({ map: M.wood.map, color: 0x9aa59c, roughness: 0.9 });
  const ironM = M.iron;
  function mkBarrel() {
    const g = new THREE.Group();
    const lath = new THREE.LatheGeometry([[0, 0], [0.33, 0], [0.4, 0.15], [0.45, 0.48], [0.4, 0.82], [0.33, 0.96], [0, 0.96]].map(([x, y]) => new THREE.Vector2(x, y - 0.48)), 12);
    const m = new THREE.Mesh(lath, woodMat);
    m.castShadow = true;
    g.add(m);
    for (const y of [-0.28, 0.28]) {
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.025, 4, 14), ironM);
      h.rotation.x = Math.PI / 2;
      h.position.y = y;
      g.add(h);
    }
    g.rotation.z = Math.PI / 2; // lying
    const w = new THREE.Group();
    w.add(g);
    return w;
  }
  function mkCoffin() {
    const pts = [[-1.1, -0.2], [-0.55, -0.28], [0.5, -0.44], [1.1, 0], [0.5, 0.44], [-0.55, 0.28], [-1.1, 0.2]];
    const sh = new THREE.Shape();
    pts.forEach(([x, z], i) => (i ? sh.lineTo(x, z) : sh.moveTo(x, z)));
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.45, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2 });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, -0.2, 0);
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: M.wood.map, color: 0x6a746c, roughness: 0.7, emissive: 0x03281a }));
    mesh.castShadow = true;
    const g = new THREE.Group();
    g.add(mesh);
    const cross1 = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 0.09), M.bone);
    cross1.position.set(0.1, 0.33, 0);
    const cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.04, 0.5), M.bone);
    cross2.position.set(0.35, 0.33, 0);
    g.add(cross1, cross2);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: new THREE.Color(0.15, 0.9, 0.5), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.5 }));
    s.scale.setScalar(3.5);
    s.position.y = 0.3;
    g.add(s);
    return g;
  }
  function mkPlank() {
    const g = new THREE.Group();
    const L = rr(2.4, 4.2);
    const m = new THREE.Mesh(new THREE.BoxGeometry(L, 0.08, rr(0.28, 0.4)), woodMat);
    m.castShadow = true;
    g.add(m);
    if (R() < 0.5) {
      const m2 = new THREE.Mesh(new THREE.BoxGeometry(L * 0.5, 0.08, 0.3), woodMat);
      m2.position.set(L * 0.1, 0.02, 0.5);
      m2.rotation.y = 0.4;
      g.add(m2);
    }
    return g;
  }
  function mkSpar() {
    const g = new THREE.Group();
    const L = rr(4, 7);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, L, 7), woodMat);
    m.rotation.z = Math.PI / 2;
    m.castShadow = true;
    g.add(m);
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 4, 8), M.rope);
    r.rotation.y = Math.PI / 2;
    r.position.x = L * 0.25;
    g.add(r);
    return g;
  }
  const makers = [mkCoffin, mkBarrel, mkPlank, mkSpar, mkCoffin, mkBarrel, mkPlank, mkBarrel, mkSpar, mkPlank, mkCoffin, mkBarrel, mkPlank, mkSpar, mkBarrel, mkPlank];
  makers.forEach((mk, i) => {
    const g = mk();
    scene.add(g);
    const near = i < 8;
    debris.push({ g, x: near ? rr(-80, 90) : rr(-170, 170), z: (R() < 0.5 ? 1 : -1) * (near ? rr(13, 55) : rr(20, 130)), yaw: R() * 6.28, spin: rr(-0.08, 0.08), ph: R() * 10, sub: mk === mkCoffin ? 0.0 : mk === mkBarrel ? 0.05 : -0.02, vx: rr(-0.6, 0.6), vz: rr(-0.3, 0.3) });
  });
  function updateDebris(dt, t) {
    for (const d of debris) {
      d.x += (-SPEED + d.vx) * dt;
      d.z += d.vz * dt;
      d.yaw += d.spin * dt;
      if (d.x < -190) {
        d.x = rr(150, 200);
        d.z = (R() < 0.5 ? 1 : -1) * rr(13, 80);
      }
      const h = waveHeight(d.x, d.z, t, state.travel);
      const hx = waveHeight(d.x + 0.8, d.z, t, state.travel) - waveHeight(d.x - 0.8, d.z, t, state.travel);
      const hz = waveHeight(d.x, d.z + 0.8, t, state.travel) - waveHeight(d.x, d.z - 0.8, t, state.travel);
      d.g.position.set(d.x, h + d.sub + Math.sin(t * 1.3 + d.ph) * 0.03, d.z);
      d.g.rotation.set(hz * 0.5, d.yaw, -hx * 0.5, 'YXZ');
    }
  }

  // ---------------- fog banks ----------------
  const fogNoise = makeWaterTexture(256);
  const fogMat = (idx) =>
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uNoise: { value: fogNoise }, uTime: { value: 0 }, uTravel: { value: 0 }, uMoonDir: { value: MOON_DIR }, uIdx: { value: idx } },
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform sampler2D uNoise; uniform float uTime, uTravel, uIdx; uniform vec3 uMoonDir;
        varying vec3 vW;
        void main(){
          vec2 w = vW.xz + vec2(uTravel, 0.0) + vec2(uTime*0.6, uTime*0.25)*(0.6 + uIdx*0.15);
          float n1 = texture2D(uNoise, w*0.0021 + uIdx*0.37).a;
          float n2 = texture2D(uNoise, w*0.0063 - uIdx*0.21).a;
          float n3 = texture2D(uNoise, w*0.016 + uTime*0.002).a;
          float d = smoothstep(0.50, 0.64, n1*0.75 + n2*0.25) * (0.55 + 0.45*smoothstep(0.35,0.7,n3));
          vec3 toCam = cameraPosition - vW;
          float dist = length(toCam);
          vec2 q = vec2((vW.x - 3.0)/46.0, vW.z/20.0);
          float clear = smoothstep(1.0, 1.7, length(q));
          float nearFade = smoothstep(12.0, 60.0, dist);
          float farFade = 1.0 - smoothstep(1200.0, 3200.0, dist);
          // thinner at grazing angles looks like banks, thicker looking down
          vec3 V = toCam/dist;
          float a = d*clear*nearFade*farFade*0.38;
          float mu = max(dot(-V, vec3(uMoonDir.x,0.0,uMoonDir.z)/length(uMoonDir.xz)), 0.0);
          vec3 col = vec3(0.06,0.17,0.2) + vec3(0.22,0.4,0.46)*pow(mu,3.0)*0.7 + vec3(0.02,0.1,0.06)*smoothstep(0.55,0.8,n3);
          gl_FragColor = vec4(col, a);
        }`,
    });
  const fogPlanes = [];
  [2.9, 3.8, 5.0, 6.4, 8.2].forEach((y, i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), fogMat(i));
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    m.renderOrder = 3 + i * 0.1;
    m.frustumCulled = false;
    scene.add(m);
    fogPlanes.push(m);
  });

  // ---------------- bats ----------------
  const BATS = 16;
  const batGeo = (() => {
    const pos = [],
      aw = [],
      idx = [];
    const add3 = (x, y, z, w) => {
      pos.push(x, y, z);
      aw.push(w);
      return pos.length / 3 - 1;
    };
    // body
    const b0 = add3(0, 0.03, 0.2, 0), b1 = add3(-0.06, 0, 0, 0), b2 = add3(0.06, 0, 0, 0), b3 = add3(0, 0.06, 0, 0), b4 = add3(0, -0.03, -0.18, 0), b5 = add3(-0.035, 0.13, 0.12, 0), b6 = add3(0.035, 0.13, 0.12, 0);
    idx.push(b0, b1, b3, b0, b3, b2, b1, b4, b3, b3, b4, b2, b0, b2, b1, b1, b2, b4, b3, b5, b0, b3, b0, b6);
    // wings
    for (const s of [-1, 1]) {
      const sh = add3(s * 0.05, 0.04, 0.05, 0),
        el = add3(s * 0.38, 0.06, 0.12, 0.45),
        tip = add3(s * 0.78, 0.0, 0.26, 1),
        f1 = add3(s * 0.64, 0.0, -0.14, 0.85),
        f2 = add3(s * 0.46, 0.0, -0.2, 0.55),
        f3 = add3(s * 0.26, 0.0, -0.17, 0.3),
        rear = add3(s * 0.05, 0.0, -0.1, 0);
      const quad = [sh, el, tip, f1, f2, f3, rear];
      const tri = (a, b, c) => (s > 0 ? idx.push(a, b, c, a, c, b) : idx.push(a, c, b, a, b, c));
      tri(sh, el, f3); tri(el, f2, f3); tri(el, tip, f1); tri(el, f1, f2); tri(sh, f3, rear);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aWing', new THREE.Float32BufferAttribute(aw, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  })();
  const phaseAttr = new THREE.InstancedBufferAttribute(new Float32Array(BATS), 1);
  batGeo.setAttribute('aPhase', phaseAttr);
  const batMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uMoonDir: { value: MOON_DIR } },
    vertexShader: /* glsl */ `
      uniform float uTime; attribute float aWing; attribute float aPhase; varying vec3 vN; varying vec3 vWP;
      void main(){
        vec3 p = position;
        float fl = sin(uTime*(13.0 + aPhase*0.7) + aPhase*6.0);
        p.y += aWing*(fl*0.28) + aWing*aWing*0.12*sin(uTime*13.0 + aPhase*6.0 - 1.0);
        p.x *= 1.0 - 0.18*(1.0 - cos(fl*0.9))*aWing;
        vec4 wp = modelMatrix*instanceMatrix*vec4(p,1.0);
        vN = normalize(mat3(modelMatrix*instanceMatrix)*normal);
        vWP = wp.xyz;
        gl_Position = projectionMatrix*viewMatrix*wp;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float; uniform vec3 uMoonDir; varying vec3 vN; varying vec3 vWP;
      void main(){
        vec3 V = normalize(cameraPosition - vWP);
        float rim = pow(1.0 - abs(dot(normalize(vN),V)), 3.0);
        float l = abs(dot(normalize(vN), uMoonDir));
        gl_FragColor = vec4(vec3(0.006,0.008,0.012) + vec3(0.10,0.17,0.2)*(rim*0.7 + l*0.25), 1.0);
      }`,
  });
  const bats = new THREE.InstancedMesh(batGeo, batMat, BATS);
  bats.frustumCulled = false;
  root.add(bats);
  const batData = [];
  const centers = [V(-1.5, 28, 0), V(9, 24, 0), V(-10.8, 19, 0), V(-1.5, 16, 0), V(4, 20, 0), V(-6, 24, 0)];
  for (let i = 0; i < BATS; i++) {
    phaseAttr.array[i] = R() * 10;
    batData.push({ c: centers[i % centers.length], r: rr(2.5, 9), w: rr(0.5, 1.3) * (R() < 0.5 ? 1 : -1), ph: R() * 50, hy: rr(1, 4), s: rr(0.8, 1.4), f: [rr(0.7, 2.1), rr(1.1, 3.1), rr(0.3, 1.0)] });
  }
  phaseAttr.needsUpdate = true;
  const mm = new THREE.Matrix4(),
    qq = new THREE.Quaternion(),
    pa = new THREE.Vector3(),
    pb = new THREE.Vector3(),
    zz = new THREE.Vector3(),
    xx = new THREE.Vector3(),
    yy = new THREE.Vector3(),
    upV = new THREE.Vector3(0, 1, 0);
  const batPos = (b, t, out) => {
    const a = b.ph + t * b.w;
    out.set(
      b.c.x + Math.cos(a) * b.r + Math.sin(t * b.f[0] + b.ph) * 1.8 + Math.sin(t * b.f[1] * 2.3) * 0.7,
      b.c.y + Math.sin(t * b.f[2] + b.ph) * b.hy + Math.sin(t * b.f[1] * 3.1 + b.ph) * 0.8,
      b.c.z + Math.sin(a) * b.r * 0.8 + Math.cos(t * b.f[1] + b.ph * 2) * 1.8,
    );
    return out;
  };
  function updateBats(t) {
    batMat.uniforms.uTime.value = t;
    for (let i = 0; i < BATS; i++) {
      const b = batData[i];
      batPos(b, t, pa);
      batPos(b, t + 0.06, pb);
      zz.subVectors(pb, pa).normalize();
      xx.crossVectors(upV, zz).normalize();
      yy.crossVectors(zz, xx);
      // bank
      const bank = Math.sin(t * 2.1 + b.ph) * 0.5;
      mm.makeBasis(xx, yy, zz);
      qq.setFromRotationMatrix(mm);
      qq.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), bank));
      mm.compose(pa, qq, new THREE.Vector3(b.s, b.s, b.s));
      bats.setMatrixAt(i, mm);
    }
    bats.instanceMatrix.needsUpdate = true;
  }

  // ---------------- update ----------------
  return {
    alpha,
    add,
    attachShip(s) {
      ship = s;
    },
    onFire,
    update(dt, t) {
      const scroll = -SPEED;
      updateBalls(dt, t);
      updateWisps(dt, t);
      updateElmo(dt, t);
      updateSpray(dt, t);
      updateDebris(dt, t);
      updateBats(t);
      alpha.update(dt, scroll);
      add.update(dt, scroll);
      for (const p of fogPlanes) {
        p.material.uniforms.uTime.value = t;
        p.material.uniforms.uTravel.value = state.travel;
      }
    },
  };
}
