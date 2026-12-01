import * as THREE from 'three';

export const MOON_DIR = new THREE.Vector3(-0.4, 0.2, -0.9).normalize();
export const MOON_R = 0.078; // angular radius (rad) - huge, low moon

export const SKY_COMMON = /* glsl */ `
uniform vec3 uMoonDir;
vec3 skyBase(vec3 d){
  float e = d.y;
  vec3 H = vec3(0.016,0.066,0.082);
  vec3 M = vec3(0.005,0.027,0.050);
  vec3 Z = vec3(0.0015,0.006,0.024);
  float t = max(e,0.0);
  vec3 c = mix(H, M, smoothstep(0.0,0.24,t));
  c = mix(c, Z, smoothstep(0.12,0.9,t));
  float mu = max(dot(d,uMoonDir),0.0);
  c += vec3(0.20,0.37,0.44) * (pow(mu,5.0)*0.05 + pow(mu,34.0)*0.11 + pow(mu,300.0)*0.20);
  return c;
}
`;

const NOISE = /* glsl */ `
float h11(float p){ p = fract(p*.1031); p *= p+33.33; p *= p+p; return fract(p); }
float h21(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 h22(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3 += dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float h31(vec3 p3){ p3 = fract(p3*.1031); p3 += dot(p3,p3.zyx+31.32); return fract((p3.x+p3.y)*p3.z); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float vn3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  float a=h31(i), b=h31(i+vec3(1,0,0)), c=h31(i+vec3(0,1,0)), d=h31(i+vec3(1,1,0));
  float e=h31(i+vec3(0,0,1)), g=h31(i+vec3(1,0,1)), h=h31(i+vec3(0,1,1)), k=h31(i+vec3(1,1,1));
  return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y), mix(mix(e,g,f.x),mix(h,k,f.x),f.y), f.z); }
float fbm3(vec3 p){ float a=.5, s=0.; for(int i=0;i<4;i++){ s+=a*vn3(p); p=p*2.03+vec3(17.1,9.7,4.3); a*=.5; } return s; }
float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+vec2(17.1,9.7); a*=.5; } return s; }
`;

const vert = /* glsl */ `
varying vec3 vDir;
void main(){
  vDir = position;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position.z = gl_Position.w * 0.99999;
}`;

const frag = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform float uTime;
uniform float uMoonR;
${SKY_COMMON}
${NOISE}

float starLayer(vec3 d, float scale, float dens, float sz){
  vec3 p = d*scale; vec3 ip = floor(p); vec3 fp = fract(p) - 0.5;
  if (h31(ip) > dens) return 0.0;
  vec3 off = (vec3(h31(ip+1.7),h31(ip+3.1),h31(ip+5.3)) - 0.5) * 0.55;
  float dd = length(fp - off);
  float mag = h31(ip+9.1);
  float tw = 0.75 + 0.25*sin(uTime*(1.5+mag*3.0) + mag*40.0);
  return exp(-dd*dd/(sz*sz)) * (0.35 + 0.65*mag*mag) * tw;
}

float crater(vec2 uv, float sc){
  vec2 p = uv*sc; vec2 ip = floor(p); vec2 fp = fract(p);
  float v = 0.0;
  for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++){
    vec2 g = vec2(float(i),float(j));
    vec2 cell = ip+g;
    float rr = h21(cell+7.3);
    if (rr < 0.45) continue;
    vec2 c = g + h22(cell) - fp;
    float rad = 0.25 + 0.3*rr;
    float dd = length(c)/rad;
    v += exp(-pow(dd-1.0,2.0)*22.0)*0.14 - smoothstep(1.0,0.2,dd)*0.16*step(dd,1.0);
  }
  return v;
}

void main(){
  vec3 d = normalize(vDir);
  float e = d.y;
  vec3 col = skyBase(d);
  float mu = dot(d, uMoonDir);

  // moon local frame
  vec3 mr = normalize(cross(vec3(0.,1.,0.), uMoonDir));
  vec3 mup = cross(uMoonDir, mr);
  vec2 ml = vec2(dot(d,mr), dot(d,mup));
  float radial = acos(clamp(mu,-1.,1.));

  // ----- cloud fields -----
  float tm = uTime*0.012;
  vec2 cuv = d.xz/(max(e,0.0)+0.24)*0.9;
  vec2 wv = vec2(fbm(cuv*0.8+tm), fbm(cuv*0.8+9.0-tm))*0.9;
  float f  = fbm(cuv*vec2(1.2,2.2)+wv+vec2(tm*2.0,0.0));
  vec2 mo = normalize(uMoonDir.xz)*0.07;
  float f2 = fbm((cuv+mo)*vec2(1.2,2.2)+wv+vec2(tm*2.0,0.0));
  float dens = smoothstep(0.50,0.80,f)*smoothstep(0.0,0.10,e)*0.75;
  float edge = clamp((f - f2)*7.0 + 0.0, 0.0, 1.0)*smoothstep(0.50,0.62,f);
  float prox = pow(max(mu,0.0), 3.0);
  // dark banks on the horizon
  vec2 hz2 = normalize(d.xz + 1e-5);
  float bankTop = 0.04 + 0.09*fbm3(vec3(hz2*1.6, 3.0)) + 0.03*fbm3(vec3(hz2*5.0,1.0));
  float gaps = smoothstep(0.30,0.52,fbm3(vec3(hz2*2.0, 7.0+tm*4.0)));
  float puff = fbm3(vec3(hz2*14.0, e*50.0 + tm*6.0));
  float bank = (1.0 - smoothstep(bankTop-0.035, bankTop+0.01*puff, e + (puff-0.5)*0.03)) * gaps;
  float bankRim = bank * smoothstep(0.55, 0.9, 1.0 - (e/bankTop)) ;
  float bankEdge = bank * (1.0 - smoothstep(0.0, 0.035, bankTop - e));

  // stars (behind clouds, faded near horizon and moon)
  float st = starLayer(d,60.0,0.32,0.085) + starLayer(d,120.0,0.26,0.095) + starLayer(d,240.0,0.22,0.11)*0.8;
  st *= smoothstep(0.02,0.25,e) * (1.0 - smoothstep(0.0,0.55,pow(max(mu,0.),8.0)*2.0));
  vec3 starCol = mix(vec3(0.7,0.85,1.0), vec3(1.0,0.95,0.85), h31(floor(d*130.0)));
  col += starCol * st * 1.0 * (1.0 - dens) * (1.0 - bank);

  // moon disc
  float disc = 0.0;
  vec3 moonCol = vec3(0.0);
  if (mu > 0.0 && radial < uMoonR*1.05) {
    vec2 uv = ml / sin(uMoonR);
    float r = length(uv);
    vec3 n = vec3(uv, sqrt(max(1.0 - r*r, 0.0)));
    vec2 q = n.xy*0.95 + vec2(0.3,-0.2);
    float mar = fbm(q*1.9 + 3.0)*0.75 + fbm(q*5.0 + 11.0)*0.25;
    float maria = smoothstep(0.46, 0.56, mar);
    float cr = crater(n.xy, 5.0) + crater(n.xy+4.1, 11.0)*0.8 + crater(n.xy+9.7, 24.0)*0.6;
    float hi = fbm(n.xy*18.0)*0.12;
    vec3 base = mix(vec3(0.93,0.97,1.0), vec3(0.28,0.36,0.46), maria*0.92);
    base *= 1.0 + cr + hi - 0.06;
    float limb = 0.55 + 0.45*pow(n.z, 0.35);
    moonCol = base * limb * 1.35;
    disc = smoothstep(1.0, 0.985, r);
  }
  float moonVis = (1.0 - dens*0.55) * (1.0 - bank*0.95);
  col = mix(col, moonCol, disc*moonVis);

  // halo + localized rays (never wash out the frame)
  float halo = exp(-max(radial-uMoonR,0.0)*13.0)*0.30 + exp(-radial*3.2)*0.05;
  float ring = exp(-pow((radial-0.40)/0.035,2.0))*0.05;
  float ang = atan(ml.y, ml.x);
  float rays = pow(clamp(sin(ang*9.0 + fbm(vec2(ang*3.0,1.0))*6.0)*0.5+0.5, 0.0, 1.0), 5.0)
             * (0.5 + 0.5*sin(ang*23.0 + 2.0));
  float rayFall = exp(-max(radial-uMoonR*0.8,0.0)*7.5);
  vec3 haloCol = vec3(0.30,0.58,0.66);
  col += haloCol*(halo + ring)*(1.0 - disc)*(0.55 + 0.45*(1.0-dens)) * step(0.0,mu);
  col += vec3(0.35,0.60,0.68)*rays*rayFall*0.10*step(0.0,mu)*(1.0-dens*0.8)*(1.0-bank);

  // thin silver-edged clouds
  vec3 cBody = vec3(0.010,0.026,0.036)*(0.7 + 0.8*prox) + vec3(0.07,0.14,0.17)*pow(max(mu,0.0),10.0)*0.7;
  vec3 silver = vec3(0.62,0.82,0.92)*(0.10 + 1.1*prox);
  vec3 cCol = cBody + silver*edge;
  col = mix(col, cCol, dens);

  // dark banks
  vec3 bCol = vec3(0.006,0.018,0.030) + vec3(0.02,0.06,0.07)*(1.0-puff)*0.5;
  bCol += vec3(0.45,0.7,0.8)*bankEdge*(0.03+0.5*prox)*(0.4+puff);
  col = mix(col, bCol, bank*0.96);

  gl_FragColor = vec4(col, 1.0);
}`;

export function createSky() {
  const mat = new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uTime: { value: 0 },
      uMoonDir: { value: MOON_DIR },
      uMoonR: { value: MOON_R },
    },
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(100, 64, 40), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
  return { mesh, mat };
}
