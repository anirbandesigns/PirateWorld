import * as THREE from 'three';
import { createSky, MOON_DIR } from './sky.js';
import { createOcean } from './ocean.js';
import { createPost } from './post.js';
import { waveHeight } from './waves.js';
import { clamp } from './util.js';

const SPEED = 7.5; // ship speed through the water (m/s)

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x0a2a33, 0.00035);
const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.4, 9000);

// ---- sky + environment
const sky = createSky();
scene.add(sky.mesh);
{
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(sky.mesh.geometry, sky.mat));
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(envScene, 0, 0.1, 1000).texture;
  scene.environmentIntensity = 0.8;
  pm.dispose();
}

// ---- lights
const moonLight = new THREE.DirectionalLight(0xa9c8ff, 2.4);
moonLight.castShadow = true;
moonLight.shadow.mapSize.set(2048, 2048);
const sc = moonLight.shadow.camera;
sc.left = -44; sc.right = 44; sc.top = 44; sc.bottom = -44; sc.near = 10; sc.far = 220;
moonLight.shadow.bias = -0.0004;
moonLight.shadow.normalBias = 0.06;
moonLight.shadow.radius = 3;
scene.add(moonLight, moonLight.target);
scene.add(new THREE.HemisphereLight(0x3a7090, 0x0a1e26, 1.7));
const rimLight = new THREE.DirectionalLight(0x6aa8c8, 1.15);
rimLight.position.set(0.5, 0.35, 0.85);
scene.add(rimLight, rimLight.target);

// ---- ocean
const pr = renderer.getPixelRatio();
const ocean = createOcean(Math.round(window.innerWidth * pr * 0.6), Math.round(window.innerHeight * pr * 0.6));
scene.add(ocean.mesh);

const post = createPost(renderer, scene, camera, window.innerWidth, window.innerHeight);
post.grade.uniforms.uRes.value.set(window.innerWidth * pr, window.innerHeight * pr);
{
  // clear reflection target before first use
  const rt = ocean.mesh.getRenderTarget();
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 1);
  renderer.clear(true, true, true);
  renderer.setRenderTarget(null);
}

// ---- world state
const state = { t: 0, travel: 0, speed: SPEED, ship: null, fx: null };

// ---- camera rig
const cam = { az: 0.28, el: 0.06, dist: 58, tx: 0, ty: 14.5, tz: 0, lastInput: -100, vAz: 0 };
const camPos = new THREE.Vector3();
function autoTargets(t) {
  const k = smoothstepJS(0, 14, t);
  const o = { dist: 58, el: 0.06, tx: 0, ty: 14.5 };
  const a = rawTargets(t);
  return { dist: o.dist + (a.dist - o.dist) * k, el: o.el + (a.el - o.el) * k, tx: o.tx + (a.tx - o.tx) * k, ty: o.ty + (a.ty - o.ty) * k };
}
function smoothstepJS(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function rawTargets(t) {
  return {
    dist: 62 + 17 * Math.sin(t * 0.105 + 0.6) + 9 * Math.sin(t * 0.27 + 1.0),
    el: 0.2 + 0.14 * Math.sin(t * 0.081 + 0.4) + 0.05 * Math.sin(t * 0.21 + 2.0),
    tx: 3.5 * Math.sin(t * 0.063),
    ty: 8.5 + 2.2 * Math.sin(t * 0.12 + 1.0),
  };
}
function updateCamera(dt) {
  const idle = !cam.lock && state.t - cam.lastInput > 4.5;
  const a = autoTargets(state.t);
  if (idle) {
    const k = 1 - Math.exp(-dt * 0.7);
    cam.az += 0.043 * dt * Math.min(1, (state.t - cam.lastInput - 4.5) * 0.5);
    cam.dist += (a.dist - cam.dist) * k;
    cam.el += (a.el - cam.el) * k;
  }
  const k2 = 1 - Math.exp(-dt * 1.5);
  if (!cam.lock) {
    cam.tx += (a.tx - cam.tx) * k2;
    cam.ty += (a.ty - cam.ty) * k2;
  }
  const ce = Math.cos(cam.el);
  camPos.set(cam.tx + Math.sin(cam.az) * ce * cam.dist, cam.ty + Math.sin(cam.el) * cam.dist, cam.tz + Math.cos(cam.az) * ce * cam.dist);
  const wh = waveHeight(camPos.x, camPos.z, state.t, state.travel);
  camPos.y = Math.max(camPos.y, wh + 3.0);
  camera.position.copy(camPos);
  camera.lookAt(cam.tx, cam.ty, cam.tz);
}

// ---- interaction
const el = renderer.domElement;
const pointers = new Map();
let downInfo = null;
let pinchD = 0;
el.addEventListener('contextmenu', (e) => e.preventDefault());
el.addEventListener('pointerdown', (e) => {
  el.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  cam.lastInput = state.t;
  if (pointers.size === 1) downInfo = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };
  if (pointers.size === 2) {
    const [p, q] = [...pointers.values()];
    pinchD = Math.hypot(p.x - q.x, p.y - q.y);
    downInfo = null;
  }
});
el.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x,
    dy = e.clientY - p.y;
  p.x = e.clientX;
  p.y = e.clientY;
  cam.lastInput = state.t;
  if (pointers.size === 1) {
    cam.az -= dx * 0.005;
    cam.el = clamp(cam.el + dy * 0.004, 0.02, 1.35);
    if (downInfo) downInfo.moved += Math.abs(dx) + Math.abs(dy);
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchD > 0) cam.dist = clamp(cam.dist * (pinchD / d), 12, 150);
    pinchD = d;
  }
});
const endPtr = (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  cam.lastInput = state.t;
  if (downInfo && pointers.size === 0 && downInfo.moved < 8 && performance.now() - downInfo.t < 450) fireFacing();
  if (pointers.size === 0) downInfo = null;
};
el.addEventListener('pointerup', endPtr);
el.addEventListener('pointercancel', endPtr);
el.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    cam.dist = clamp(cam.dist * Math.exp(e.deltaY * 0.0012), 12, 150);
    cam.lastInput = state.t;
  },
  { passive: false },
);

function fireFacing() {
  if (!state.ship) return;
  const local = state.ship.root.worldToLocal(camera.position.clone());
  state.ship.fire(local.z > 0 ? 1 : -1);
}

// ---- resize
function resize() {
  const w = window.innerWidth,
    h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  post.resize(w, h);
  const rt = ocean.mesh.getRenderTarget();
  rt.setSize(Math.round(w * curPR * 0.6), Math.round(h * curPR * 0.6));
}
window.addEventListener('resize', resize);

// ---- main update
const lightDir = MOON_DIR.clone();
function update(dt) {
  state.t += dt;
  state.travel += SPEED * dt;
  const t = state.t;
  sky.mat.uniforms.uTime.value = t;
  ocean.uniforms.uTime.value = t;
  ocean.uniforms.uTravel.value = state.travel;
  if (state.ship) state.ship.update(dt, t, state);
  if (state.fx) state.fx.update(dt, t, state);
  updateCamera(dt);
  // ocean mesh centered between ship and camera for vertex density where it matters
  ocean.mesh.position.set(camera.position.x * 0.4, 0, camera.position.z * 0.4);
  ocean.mesh.updateMatrixWorld(true);
  // moonlight follows the ship so the shadow frustum stays on the hull
  moonLight.position.set(lightDir.x * 110, lightDir.y * 110 + 8, lightDir.z * 110);
  moonLight.target.position.set(0, 6, 0);
  moonLight.target.updateMatrixWorld();
  // cool fill follows the viewer so the hull always reads
  rimLight.position.set(camera.position.x, 0, camera.position.z).normalize().multiplyScalar(40).setY(46);
  rimLight.target.position.set(0, 6, 0);
  rimLight.target.updateMatrixWorld();
  post.grade.uniforms.uTime.value = t;
}

function render() {
  renderer.shadowMap.needsUpdate = true;
  post.composer.render();
}

// auto / idle broadsides
let nextAuto = 10;
async function boot() {
  try {
    const shipMod = await import('./shipAssembly.js');
    const parts = shipMod.createAll({ renderer, scene, camera, ocean, state, post });
    state.ship = parts.ship;
    state.fx = parts.fx;
  } catch (e) {
    console.error(e);
  }
  start();
}

// adaptive resolution: keep the framerate smooth without touching the look on fast GPUs
const maxPR = renderer.getPixelRatio();
let curPR = maxPR,
  ema = 16,
  lastAdapt = 0,
  fastFor = 0;
function adapt(dt) {
  if (window.__noAdapt) return;
  ema += (dt * 1000 - ema) * 0.05;
  lastAdapt += dt;
  if (lastAdapt < 2.5 || dt === 0) return;
  let next = curPR;
  if (ema > 24 && curPR > 0.8) next = Math.max(0.8, curPR * 0.88);
  else if (ema < 13) {
    fastFor += lastAdapt;
    if (fastFor > 6 && curPR < maxPR) next = Math.min(maxPR, curPR * 1.12);
  } else fastFor = 0;
  lastAdapt = 0;
  if (Math.abs(next - curPR) > 0.01) {
    curPR = next;
    fastFor = 0;
    renderer.setPixelRatio(curPR);
    post.composer.setPixelRatio(curPR);
    post.grade.uniforms.uRes.value.set(window.innerWidth * curPR, window.innerHeight * curPR);
    post.composer.setSize(window.innerWidth, window.innerHeight);
    renderer.setSize(window.innerWidth, window.innerHeight);
    ocean.mesh.getRenderTarget().setSize(Math.round(window.innerWidth * curPR * 0.6), Math.round(window.innerHeight * curPR * 0.6));
  }
}

let last = -1;
function frame(now) {
  requestAnimationFrame(frame);
  const s = now / 1000;
  let dt = last < 0 ? 0 : s - last;
  last = s;
  dt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
  adapt(dt);
  update(dt);
  if (state.t - cam.lastInput > 7 && state.t > nextAuto && state.ship) {
    state.ship.fire(Math.random() < 0.5 ? 1 : -1);
    nextAuto = state.t + 24 + Math.random() * 20;
  }
  render();
}
function start() {
  requestAnimationFrame(frame);
}

// test hooks (no visible UI)
window.__ghost = {
  state,
  cam,
  step(sec, h = 1 / 30) {
    for (let t = 0; t < sec; t += h) update(h);
  },
  render,
  fire: (side) => state.ship && state.ship.fire(side),
  setCam(o) {
    Object.assign(cam, o);
    cam.lastInput = state.t;
  },
  fireFacing,
  renderer,
  scene,
};
boot();
