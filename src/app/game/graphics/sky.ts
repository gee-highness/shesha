import * as THREE from 'three';
import { Sky as PSky } from 'three/examples/jsm/objects/Sky.js';

/** One stylized palette per sun elevation; drives the sky dome, sun, ambient, rim light and fog together. */
export interface SkyPalette { zenith: THREE.Color; horizon: THREE.Color; sun: THREE.Color; sunI: number; day: number }
const STOPS: { e: number; z: number[]; h: number[]; s: number[]; i: number }[] = [
  { e: -0.28, z: [0.012, 0.016, 0.06], h: [0.03, 0.04, 0.13], s: [0.45, 0.55, 1.0], i: 0.08 },
  { e: -0.07, z: [0.05, 0.05, 0.2], h: [0.4, 0.17, 0.34], s: [1.0, 0.42, 0.32], i: 0.3 },
  { e: 0.05, z: [0.2, 0.2, 0.52], h: [1.0, 0.5, 0.3], s: [1.0, 0.56, 0.3], i: 1.3 },
  { e: 0.22, z: [0.2, 0.42, 0.86], h: [0.99, 0.78, 0.62], s: [1.0, 0.82, 0.6], i: 2.3 },
  { e: 0.6, z: [0.13, 0.4, 0.92], h: [0.6, 0.82, 0.99], s: [1.0, 0.96, 0.88], i: 3.0 },
];
const mix3 = (a: number[], b: number[], t: number, out: THREE.Color): void => { out.setRGB(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t); };

export function skyPalette(sunY: number, gloom: number, neo: boolean, out: SkyPalette): SkyPalette {
  const e = THREE.MathUtils.clamp(sunY, STOPS[0].e, STOPS[STOPS.length - 1].e);
  let i = 0; while (i < STOPS.length - 2 && e > STOPS[i + 1].e) i++;
  const a = STOPS[i], b = STOPS[i + 1], t = THREE.MathUtils.smoothstep(e, a.e, b.e);
  mix3(a.z, b.z, t, out.zenith); mix3(a.h, b.h, t, out.horizon); mix3(a.s, b.s, t, out.sun); out.sunI = a.i + (b.i - a.i) * t;
  out.day = THREE.MathUtils.smoothstep(sunY, -0.12, 0.3);
  if (gloom < 1) { const g = new THREE.Color(0.33, 0.36, 0.44).multiplyScalar(0.25 + 0.75 * out.day); out.zenith.lerp(g, 1 - gloom); out.horizon.lerp(g.multiplyScalar(1.25), (1 - gloom) * 0.9); }
  if (neo) { out.zenith.multiply(new THREE.Color(0.8, 0.88, 1.28)); out.horizon.lerp(new THREE.Color(0.62, 0.8, 1.0), 0.25 * (0.4 + out.day * 0.6)); out.sun.lerp(new THREE.Color(1, 0.86, 0.95), 0.25); }
  return out;
}

/**
 * Physically based sky dome: Preetham Rayleigh/Mie scattering with sun disc and lit, aerial-perspective clouds (three's Sky shader),
 * plus a night layer (stars, moon), overcast greying and lightning. The same dome (small copy) is baked to the environment map, so
 * the sky is the scene's only ambient light.
 */
export class Sky {
  readonly uniforms: Record<string, THREE.IUniform>;
  readonly mesh: THREE.Mesh; readonly envMesh: THREE.Mesh;
  constructor(scene: THREE.Scene) {
    const sh = PSky.SkyShader as unknown as { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string };
    this.uniforms = { ...THREE.UniformsUtils.clone(sh.uniforms), uNight: { value: 0 }, uGloom: { value: 0 }, uFlash: { value: 0 }, uMoonDir: { value: new THREE.Vector3(0, 1, 0) }, uT: { value: 0 } };
    const night = /* glsl */ `
      // night layer: faint airglow, stars (twinkling, fade near the horizon), moon disc + halo
      { vec3 d = direction; float hz = smoothstep(0.0, 0.25, d.y);
        texColor += vec3(0.0016, 0.0024, 0.0058) * uNight * (0.6 + 0.4 * hz);
        float twi = smoothstep(-0.2, 0.0, vSunDirection.y) * (1.0 - smoothstep(0.0, 0.12, vSunDirection.y));   // civil twilight glow the single-scatter model misses
        texColor += mix(vec3(0.05, 0.06, 0.11), vec3(0.16, 0.08, 0.05), pow(max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(vSunDirection.x, 0.0, vSunDirection.z))), 0.0), 2.0)) * twi * (1.0 - 0.6 * hz) * (1.0 - uGloom);
        vec2 sp = vec2(atan(d.z, d.x) * 90.0, d.y * 90.0); vec2 cell = floor(sp);
        float h = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453), tw = 0.6 + 0.4 * sin(uT * 2.3 + h * 40.0);
        float star = step(0.9965, h) * smoothstep(0.42, 0.0, length(fract(sp) - 0.5)) * tw;
        texColor += vec3(0.9, 0.93, 1.0) * star * 0.35 * uNight * hz * (1.0 - uGloom);
        float mm = dot(d, normalize(uMoonDir));
        texColor += vec3(0.85, 0.9, 1.0) * (smoothstep(0.99955, 0.9998, mm) * 1.2 + pow(max(mm, 0.0), 60.0) * 0.03) * uNight * (1.0 - smoothstep(0.3, 0.6, uGloom)); }
      // overcast: the whole dome turns a flat grey of lower brightness
      { float l = dot(texColor, vec3(0.2126, 0.7152, 0.0722)); texColor = mix(texColor, vec3(0.92, 0.95, 1.0) * l * 0.45, uGloom); }
      // below the horizon the environment sees the ground, not more sky: dim, warm bounce (keeps undersides and shade believable)
      texColor = mix(texColor, texColor * vec3(0.2, 0.17, 0.14), smoothstep(0.0, -0.06, direction.y));
      texColor += vec3(0.8, 0.85, 1.0) * uFlash;
      gl_FragColor = vec4( texColor, 1.0 );`;
    const frag = sh.fragmentShader.replace('uniform float time;', 'uniform float time; uniform float uNight, uGloom, uFlash, uT; uniform vec3 uMoonDir;').replace('gl_FragColor = vec4( texColor, 1.0 );', night);
    const mat = new THREE.ShaderMaterial({ name: 'PhysSky', uniforms: this.uniforms, vertexShader: sh.vertexShader, fragmentShader: frag, side: THREE.BackSide, depthWrite: false, fog: false });
    const u = this.uniforms; u['turbidity'].value = 4; u['rayleigh'].value = 1.2; u['mieCoefficient'].value = 0.005; u['mieDirectionalG'].value = 0.8; u['cloudScale'].value = 0.00022; u['cloudSpeed'].value = 0.00003;
    const geo = new THREE.SphereGeometry(1, 48, 24);
    this.mesh = new THREE.Mesh(geo, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 100; this.mesh.scale.setScalar(3800); scene.add(this.mesh);
    this.envMesh = new THREE.Mesh(geo, mat); this.envMesh.frustumCulled = false; this.envMesh.scale.setScalar(50);
  }
  /** `cover` 0..1 cloud coverage, `gloom` 0..1 overcast, `turbidity` haze (2 clear .. 10 smoky). */
  update(camPos: THREE.Vector3, sunDir: THREE.Vector3, moonDir: THREE.Vector3, night: number, t: number, cover: number, gloom: number, flash: number, turbidity = 4): void {
    this.mesh.position.copy(camPos);
    const u = this.uniforms; u['sunPosition'].value.copy(sunDir); u['uMoonDir'].value.copy(moonDir); u['uNight'].value = night; u['time'].value = t; u['uT'].value = t;
    u['cloudCoverage'].value = cover; u['cloudDensity'].value = 0.35 + gloom * 0.6; u['cloudElevation'].value = 0.5; u['turbidity'].value = turbidity;
    u['uGloom'].value = gloom * 0.85; u['uFlash'].value = flash;
  }
}
