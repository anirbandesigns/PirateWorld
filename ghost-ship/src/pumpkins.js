import * as THREE from 'three';
import { canvasTexture, mulberry } from './util.js';

function skinTexture() {
  const rnd = mulberry(31);
  return canvasTexture(512, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#6b2c07'); g.addColorStop(0.2, '#c8601a'); g.addColorStop(0.5, '#e87a1f'); g.addColorStop(0.8, '#c05516'); g.addColorStop(1, '#5a2406');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 12; i++) {
      const x = (i / 12) * w;
      const gr = ctx.createLinearGradient(x - 14, 0, x + 14, 0);
      gr.addColorStop(0, 'rgba(60,20,0,0)'); gr.addColorStop(0.5, 'rgba(50,15,0,0.55)'); gr.addColorStop(1, 'rgba(60,20,0,0)');
      ctx.fillStyle = gr; ctx.fillRect(x - 14, 0, 28, h);
    }
    for (let i = 0; i < 900; i++) { ctx.fillStyle = `rgba(${rnd() < 0.5 ? '40,12,0' : '255,170,60'},${rnd() * 0.12})`; ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 6, 1 + rnd() * 2); }
  });
}
function faceTexture(variant) {
  return canvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    const cx = w * 0.25, cy = h * 0.52;
    const g = ctx.createLinearGradient(0, cy - 60, 0, cy + 60);
    g.addColorStop(0, '#ffe27a'); g.addColorStop(1, '#ff8a20');
    ctx.fillStyle = g;
    const tri = (x1, y1, x2, y2, x3, y3) => { ctx.beginPath(); ctx.moveTo(cx + x1, cy + y1); ctx.lineTo(cx + x2, cy + y2); ctx.lineTo(cx + x3, cy + y3); ctx.closePath(); ctx.fill(); };
    const s = 1;
    if (variant === 0) {
      tri(-48, -28, -14, -34, -30, -64); tri(14, -34, 48, -28, 30, -64); tri(0, -12, -9, 4, 9, 4);
      ctx.beginPath(); ctx.moveTo(cx - 56, cy + 14);
      for (let i = 0; i <= 8; i++) ctx.lineTo(cx - 56 + i * 14, cy + 14 + (i % 2 ? 26 : 0) + Math.sin(i) * 3);
      for (let i = 8; i >= 0; i--) ctx.lineTo(cx - 56 + i * 14, cy + 36 + (i % 2 ? 24 : 6));
      ctx.closePath(); ctx.fill();
    } else if (variant === 1) {
      ctx.beginPath(); ctx.ellipse(cx - 28, cy - 36, 15, 21, -0.4, 0, 6.3); ctx.ellipse(cx + 28, cy - 36, 15, 21, 0.4, 0, 6.3); ctx.fill();
      tri(0, -14, -10, 6, 10, 6);
      ctx.beginPath(); ctx.moveTo(cx - 62, cy + 14); ctx.quadraticCurveTo(cx, cy + 82, cx + 62, cy + 14); ctx.quadraticCurveTo(cx, cy + 48, cx - 62, cy + 14); ctx.fill();
    } else {
      tri(-50, -24, -12, -40, -22, -62); tri(12, -40, 50, -24, 22, -62); tri(0, -10, -12, 8, 12, 8);
      ctx.beginPath(); ctx.moveTo(cx - 60, cy + 20); ctx.lineTo(cx - 36, cy + 8); ctx.lineTo(cx - 12, cy + 26); ctx.lineTo(cx + 12, cy + 8); ctx.lineTo(cx + 36, cy + 26); ctx.lineTo(cx + 60, cy + 14); ctx.lineTo(cx + 44, cy + 56); ctx.lineTo(cx, cy + 66); ctx.lineTo(cx - 44, cy + 56); ctx.closePath(); ctx.fill();
    }
  });
}

let skin, faces;
const geoCache = new Map();
function pumpkinGeo() {
  if (geoCache.has('p')) return geoCache.get('p');
  const g = new THREE.SphereGeometry(0.5, 40, 26);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const phi = Math.atan2(z, -x);
    const rib = 1 + 0.075 * Math.cos(phi * 10);
    const pole = Math.abs(y) / 0.5;
    const dimple = pole > 0.92 ? 1 - (pole - 0.92) * 2.4 * (y > 0 ? 1 : 0.6) : 1;
    p.setXYZ(i, x * rib, y * 0.84 * (pole > 0.92 ? dimple : 1), z * rib);
  }
  g.computeVertexNormals();
  geoCache.set('p', g);
  return g;
}

export function createPumpkin(size = 1, variant = 0, light = null) {
  skin = skin || skinTexture();
  faces = faces || [faceTexture(0), faceTexture(1), faceTexture(2)];
  const mat = new THREE.MeshStandardMaterial({ map: skin, roughness: 0.6, emissive: 0xffffff, emissiveMap: faces[variant % 3], emissiveIntensity: 1.5, color: 0xffa060 });
  const g = new THREE.Group();
  const body = new THREE.Mesh(pumpkinGeo(), mat);
  body.castShadow = true;
  body.scale.setScalar(size);
  g.add(body);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.085, 0.2, 6), new THREE.MeshStandardMaterial({ color: 0x3e4a1c, roughness: 0.9 }));
  stem.position.set(0.02, 0.43 * size, 0);
  stem.rotation.z = 0.25;
  stem.scale.setScalar(size);
  g.add(stem);
  // inner glow sprite (additive) for the face
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: new THREE.Color(1.0, 0.62, 0.2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.7 }));
  glow.scale.setScalar(size * 2.0);
  glow.position.set(0, 0, 0.1 * size);
  g.add(glow);
  g.rotation.y = 0;
  const phase = Math.random() * 100;
  const L = light;
  return {
    group: g,
    mat,
    glow,
    phase,
    light: L,
    update(t) {
      const f = 0.82 + 0.18 * Math.sin(t * 9.0 + phase) * Math.sin(t * 5.3 + phase * 1.7) + 0.1 * Math.sin(t * 23.0 + phase * 3);
      mat.emissiveIntensity = 1.5 * f;
      glow.material.opacity = 0.3 * f;
      if (L) L.intensity = L.userData.base * f;
    },
  };
}

let _gt;
export function glowTex() {
  if (_gt) return _gt;
  _gt = canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.45)'); g.addColorStop(0.6, 'rgba(255,255,255,0.1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }, { repeat: false });
  return _gt;
}
