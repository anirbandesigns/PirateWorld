import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse; uniform float uTime; uniform vec2 uRes;
    varying vec2 vUv;
    float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
    void main(){
      vec2 uv = vUv;
      vec2 cc = uv - 0.5;
      // very subtle chromatic fringe toward the edges
      float ca = dot(cc,cc)*0.0035;
      vec3 c;
      c.r = texture2D(tDiffuse, uv + cc*ca).r;
      c.g = texture2D(tDiffuse, uv).g;
      c.b = texture2D(tDiffuse, uv - cc*ca).b;
      // teal-green night grade with warm accents
      float l = dot(c, vec3(0.2126,0.7152,0.0722));
      vec3 shadowT = vec3(0.80,1.02,1.04);
      vec3 highT   = vec3(1.04,1.02,0.98);
      c *= mix(shadowT, highT, smoothstep(0.08,0.65,l));
      c = mix(vec3(l), c, 1.12);
      // lift orange a touch
      float orange = smoothstep(0.02,0.22, c.r - c.b) * smoothstep(0.1,0.5,c.r);
      c += vec3(0.05,0.018,-0.01)*orange;
      // gentle contrast
      c = mix(c, c*c*(3.0-2.0*c), 0.22);
      // vignette
      vec2 vv = cc*vec2(uRes.x/uRes.y*0.62, 1.0);
      float vig = smoothstep(0.95, 0.25, length(vv)*1.35);
      c *= mix(0.45, 1.0, vig);
      // film grain + dither
      float g = hash(gl_FragCoord.xy + fract(uTime*7.31)*vec2(113.0,57.0)) - 0.5;
      float lum = dot(c, vec3(0.3333));
      c += g*(0.035 + 0.02*(1.0-lum));
      gl_FragColor = vec4(max(c,0.0), 1.0);
    }`,
};

export function createPost(renderer, scene, camera, w, h) {
  const pr = renderer.getPixelRatio();
  const rt = new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(pr);
  composer.setSize(w, h);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.42, 0.6, 0.78);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  // clear every target before first use
  const targets = [composer.renderTarget1, composer.renderTarget2, bloom.renderTargetBright, ...bloom.renderTargetsHorizontal, ...bloom.renderTargetsVertical];
  const clear = () => {
    const prev = renderer.getRenderTarget();
    for (const t of targets) {
      renderer.setRenderTarget(t);
      renderer.setClearColor(0x000000, 1);
      renderer.clear(true, true, true);
    }
    renderer.setRenderTarget(prev);
  };
  clear();
  return {
    composer,
    bloom,
    grade,
    clear,
    resize(w, h) {
      composer.setSize(w, h);
      const p = renderer.getPixelRatio();
      grade.uniforms.uRes.value.set(w * p, h * p);
    },
  };
}
