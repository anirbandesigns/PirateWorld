// Shared wave definition for GPU (ocean shader) and CPU (buoyancy / floating objects)
// [direction angle, wavelength, amplitude, steepness]
export const WAVES = [
  [0.32, 64, 1.1, 0.5],
  [0.78, 41, 0.64, 0.55],
  [-0.28, 27, 0.4, 0.6],
  [1.2, 18, 0.27, 0.6],
  [0.05, 12, 0.18, 0.65],
  [-0.72, 8.2, 0.105, 0.75],
  [0.95, 5.6, 0.065, 0.8],
  [-1.25, 3.7, 0.04, 0.85],
];
const G = 9.8;
export const WAVE_P = WAVES.map(([a, l, A, Q]) => {
  const k = (2 * Math.PI) / l;
  return { dx: Math.cos(a), dz: Math.sin(a), k, A, Q, w: Math.sqrt(G * k), l };
});

const f = (n) => n.toFixed(5);
export const WAVE_GLSL = /* glsl */ `
const int NW = ${WAVE_P.length};
const vec4 WA[NW] = vec4[NW](${WAVE_P.map((w) => `vec4(${f(w.dx)},${f(w.dz)},${f(w.k)},${f(w.A)})`).join(',')});
const vec3 WB[NW] = vec3[NW](${WAVE_P.map((w) => `vec3(${f(w.w)},${f(w.Q)},${f(w.l)})`).join(',')});
// returns displacement; nrm = analytic normal, fold = fold amount (whitecap driver)
vec3 gerstner(vec2 p, float t, float dist, out vec3 nrm, out float fold){
  vec3 d = vec3(0.0);
  float sxx=0.0, szz=0.0, sxz=0.0, gx=0.0, gz=0.0;
  for(int i=0;i<NW;i++){
    vec4 a = WA[i]; vec3 b = WB[i];
    float fade = 1.0 - smoothstep(b.z*14.0, b.z*34.0, dist);
    float amp = a.w*fade;
    float th = a.z*dot(a.xy,p) - b.x*t;
    float s = sin(th), c = cos(th);
    float qa = b.y*amp;
    d.x += qa*c*a.x; d.z += qa*c*a.y; d.y += amp*s;
    float qk = qa*a.z;
    sxx += qk*a.x*a.x*s; szz += qk*a.y*a.y*s; sxz += qk*a.x*a.y*s;
    gx += amp*a.z*a.x*c; gz += amp*a.z*a.y*c;
  }
  vec3 tx = vec3(1.0 - sxx, gx, -sxz);
  vec3 tz = vec3(-sxz, gz, 1.0 - szz);
  nrm = normalize(cross(tz, tx));
  fold = 1.0 - ((1.0 - sxx)*(1.0 - szz) - sxz*sxz);
  return d;
}
`;

// CPU: surface height at a world-space (x,z); travel = ship distance along +x
export function waveHeight(x, z, t, travel) {
  // fixed point iteration to find source point whose displaced position is (x,z)
  let px = x + travel,
    pz = z;
  for (let it = 0; it < 2; it++) {
    let dx = 0,
      dz = 0;
    for (const w of WAVE_P) {
      const th = w.k * (w.dx * px + w.dz * pz) - w.w * t;
      const c = Math.cos(th) * w.Q * w.A;
      dx += c * w.dx;
      dz += c * w.dz;
    }
    px = x + travel - dx;
    pz = z - dz;
  }
  let y = 0;
  for (const w of WAVE_P) y += w.A * Math.sin(w.k * (w.dx * px + w.dz * pz) - w.w * t);
  return y;
}
