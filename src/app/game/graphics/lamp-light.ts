import * as THREE from 'three';

/**
 * World emitters: up to 24 coloured point lights fed to every world material as shader uniforms (position + radius, colour + strength).
 * Far cheaper than real lights. Slots are fixed by kind so static and dynamic updaters never fight:
 *   0-9 street lamps · 10-11 traffic signals · 12-15 shop signs / lit windows · 16-19 AI car headlights · 20-21 cop strobes · 22 player tail glow
 */
export const SLOT = { LAMP: 0, LAMPS: 10, SIGNAL: 10, SIGNALS: 2, SHOP: 12, SHOPS: 4, CAR: 16, CARS: 4, COP: 20, PLAYER: 22, TOTAL: 24 };
export const LAMP = {
  uLamp: { value: Array.from({ length: SLOT.TOTAL }, () => new THREE.Vector4(0, -9999, 0, 0)) },
  uLampCol: { value: Array.from({ length: SLOT.TOTAL }, () => new THREE.Vector4(1, 1, 1, 0)) },
  uLampOn: { value: 0 },
  uLampN: { value: SLOT.TOTAL },
  /** surface wetness 0..1 (lingers after rain), rain intensity 0..1 (ripples), time (s) */
  uWet: { value: 0 }, uRain: { value: 0 }, uWTime: { value: 0 },
};
export function setEmitter(i: number, x: number, y: number, z: number, radius: number, r: number, g: number, b: number, strength: number): void {
  LAMP.uLamp.value[i].set(x, y, z, radius); LAMP.uLampCol.value[i].set(r, g, b, strength);
}
export function clearEmitter(i: number): void { LAMP.uLamp.value[i].set(0, -9999, 0, 0); }

const DECL = `uniform vec4 uLamp[${SLOT.TOTAL}]; uniform vec4 uLampCol[${SLOT.TOTAL}]; uniform float uLampOn; uniform int uLampN; varying vec3 vLW; varying vec3 vLN;
uniform float uWet, uRain, uWTime;
float wHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y); }
// expanding rain-drop rings in a 0.5 m grid, returns a world xz normal offset
vec2 wRipple(vec2 p, float t){ vec2 acc = vec2(0.0);
  for (int k = 0; k < 2; k++) { vec2 q = p * 2.0 + float(k) * 0.37, c = floor(q), f = fract(q) - 0.5; float h = wHash(c + float(k) * 7.0);
    float ph = fract(t * 1.3 + h); vec2 o = f - (vec2(wHash(c + 3.1), wHash(c + 5.7)) - 0.5) * 0.6; float d = length(o);
    float ring = sin((d - ph * 0.45) * 60.0) * smoothstep(0.05, 0.0, abs(d - ph * 0.45)) * (1.0 - ph); acc += o / max(d, 1e-3) * ring; }
  return acc; }`;
// rain: porous surfaces darken, everything gets glossier, flat ground collects puddles (mirror) with rain-drop rings
const WET = /* glsl */ `
  float wUp = clamp(normalize(vLN).y, 0.0, 1.0), wFlat = smoothstep(0.86, 0.97, wUp);
  float wPud = smoothstep(0.52, 0.72, wNoise(vLW.xz * 0.11) * 0.7 + wNoise(vLW.xz * 0.43) * 0.3) * wFlat * smoothstep(0.25, 0.8, uWet);
  diffuseColor.rgb *= 1.0 - uWet * (0.34 + 0.12 * wUp) * (1.0 - wPud * 0.5);
  roughnessFactor = mix(roughnessFactor, mix(0.3, 0.03, wPud), uWet * (0.35 + 0.65 * wUp));`;
const RIPPLE = /* glsl */ `
  if (uRain > 0.01 && uWet > 0.2) { float wUp2 = clamp(normalize(vLN).y, 0.0, 1.0);
    float wP = smoothstep(0.52, 0.72, wNoise(vLW.xz * 0.11) * 0.7 + wNoise(vLW.xz * 0.43) * 0.3) * smoothstep(0.86, 0.97, wUp2);
    if (wP > 0.01) { vec2 rp = wRipple(vLW.xz, uWTime) * 0.35 * uRain * wP; normal = normalize(normal + (viewMatrix * vec4(rp.x, 0.0, rp.y, 0.0)).xyz); } }`;
const FRAG = /* glsl */ `
  if (uLampOn > 0.01) {
    vec3 lampAcc = vec3(0.0); vec3 lN = normalize(vLN);
    for (int i = 0; i < ${SLOT.TOTAL}; i++) {
      if (i >= uLampN) break;
      float R = uLamp[i].w; if (R <= 0.0) continue;
      vec3 dv = uLamp[i].xyz - vLW; float dist = length(dv); if (dist > R) continue;
      float att = 1.0 - dist / R; att *= att;
      float lam = clamp(dot(lN, dv / dist) * 0.8 + 0.28, 0.0, 1.0);          // wrapped lambert so walls and ground both catch the light
      lampAcc += uLampCol[i].rgb * (uLampCol[i].a * att * lam);
    }
    reflectedLight.directDiffuse += diffuseColor.rgb * lampAcc * uLampOn * 2.0;
  }`;

/** Road wear: repaired patches, hairline cracks, oil stains and aggregate variation, in world space (only for materials flagged `userData.wear`). */
const WEAR = `{
  vec2 wp = vLW.xz; float wv = wNoise(wp * 0.35) * 0.6 + wNoise(wp * 1.7) * 0.4;
  float wPatch = smoothstep(0.64, 0.7, wNoise(wp * 0.07 + 3.0)), wCr = abs(wNoise(wp * 2.3) - 0.5), wCrack = (1.0 - smoothstep(0.0, 0.02, wCr)) * smoothstep(0.35, 0.6, wNoise(wp * 0.21));
  float wOil = smoothstep(0.7, 0.79, wNoise(wp * 0.9 + 13.0)) * smoothstep(0.4, 0.6, wNoise(wp * 0.05));
  diffuseColor.rgb *= (0.9 + 0.2 * wv) * (1.0 - 0.22 * wPatch) * (1.0 - 0.55 * wCrack) * (1.0 - 0.38 * wOil);
}`;

/** Make a standard material receive the emitters. Safe to call on materials that already patch their shader. */
export function addLampLight(m: THREE.Material): void {
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey, prevSrc = String(prev);
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r); sh.uniforms['uLamp'] = LAMP.uLamp; sh.uniforms['uLampCol'] = LAMP.uLampCol; sh.uniforms['uLampOn'] = LAMP.uLampOn; sh.uniforms['uLampN'] = LAMP.uLampN; sh.uniforms['uWet'] = LAMP.uWet; sh.uniforms['uRain'] = LAMP.uRain; sh.uniforms['uWTime'] = LAMP.uWTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vLW; varying vec3 vLN;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLW = (modelMatrix * vec4(transformed, 1.0)).xyz; vLN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${DECL}`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${FRAG}`)
      .replace('#include <color_fragment>', m.userData['wear'] ? `#include <color_fragment>\n${WEAR}` : '#include <color_fragment>')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${WET}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${RIPPLE}`);
  };
  m.customProgramCacheKey = () => (prevKey ? prevKey.call(m) : prevSrc) + '|lamp3' + (m.userData['wear'] ? 'w' : '');
}
