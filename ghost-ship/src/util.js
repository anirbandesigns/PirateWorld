import * as THREE from 'three';

export function mulberry(seed) {
  let a = seed | 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function canvasTexture(w, h, draw, { repeat = true, srgb = true, aniso = 8 } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

// Tileable fractal value noise -> Float32Array in [0,1]
export function tileNoise(size, octaves, seed, baseFreq = 4, gain = 0.5) {
  const rnd = mulberry(seed);
  const out = new Float32Array(size * size);
  let amp = 1,
    total = 0;
  for (let o = 0; o < octaves; o++) {
    const f = baseFreq * (1 << o);
    const grid = new Float32Array(f * f);
    for (let i = 0; i < grid.length; i++) grid[i] = rnd();
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * f;
      const y0 = Math.floor(fy),
        ty = fy - y0,
        sy = ty * ty * (3 - 2 * ty);
      const y1 = (y0 + 1) % f;
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * f;
        const x0 = Math.floor(fx),
          tx = fx - x0,
          sx = tx * tx * (3 - 2 * tx);
        const x1 = (x0 + 1) % f;
        const a = grid[y0 * f + x0],
          b = grid[y0 * f + x1],
          c = grid[y1 * f + x0],
          d = grid[y1 * f + x1];
        out[y * size + x] += amp * ((a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy);
      }
    }
    total += amp;
    amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

// RGBA texture: rg = height slope (normal xz), b = ridged detail, a = fbm height
export function makeWaterTexture(size = 512) {
  const h = tileNoise(size, 6, 11, 4, 0.55);
  const h2 = tileNoise(size, 5, 23, 8, 0.5);
  const data = new Uint8Array(size * size * 4);
  const at = (arr, x, y) => arr[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = at(h, x + 1, y) - at(h, x - 1, y);
      const dy = at(h, x, y + 1) - at(h, x, y - 1);
      const i = (y * size + x) * 4;
      data[i] = clamp(128 + dx * 900, 0, 255);
      data[i + 1] = clamp(128 + dy * 900, 0, 255);
      const r = 1 - Math.abs(h2[y * size + x] * 2 - 1);
      data[i + 2] = clamp(r * r * 255, 0, 255);
      data[i + 3] = clamp(h[y * size + x] * 255, 0, 255);
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

export function soft(radius = 64, stops) {
  return canvasTexture(
    radius * 2,
    radius * 2,
    (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      for (const [o, c] of stops) g.addColorStop(o, c);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
    { repeat: false },
  );
}

export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
