import * as THREE from 'three';
import { LAMP } from './lamp-light';

/**
 * Rivers and dams: glossy dielectric surface (reflections come from the sky environment and the sun's specular), silty
 * Eswatini-river colour, animated wind ripples from two scrolling noise octaves in world space (no textures, no UVs needed),
 * rain rings when it pours. Shared by every water body.
 */
let shared: THREE.MeshStandardMaterial | null = null;
export function waterMaterial(): THREE.MeshStandardMaterial {
  if (shared) return shared;
  const m = new THREE.MeshStandardMaterial({ color: 0x2c4a44, roughness: 0.04, metalness: 0.0, transparent: true, opacity: 0.94, envMapIntensity: 1.2 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms['uWT'] = LAMP.uWTime; sh.uniforms['uWR'] = LAMP.uRain;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWW; uniform float uWT, uWR;
      float wh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float wn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wh(i), wh(i + vec2(1, 0)), f.x), mix(wh(i + vec2(0, 1)), wh(i + vec2(1, 1)), f.x), f.y); }
      float wf(vec2 p){ return wn(p) * 0.55 + wn(p * 2.3 + 7.0) * 0.3 + wn(p * 5.1 + 3.0) * 0.15; }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec2 p = vWW.xz; float e = 0.15;
        vec2 a = p * 0.35 + vec2(uWT * 0.18, uWT * 0.07), b = p * 0.9 - vec2(uWT * 0.11, -uWT * 0.16);
        float h0 = wf(a) + wf(b) * 0.5, hx = wf(a + vec2(e, 0.0)) + wf(b + vec2(e, 0.0)) * 0.5, hz = wf(a + vec2(0.0, e)) + wf(b + vec2(0.0, e)) * 0.5;
        float amp = 0.55 + uWR * 0.9;
        vec3 nW = normalize(vec3(-(hx - h0) / e * amp * 0.35, 1.0, -(hz - h0) / e * amp * 0.35));
        normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float dist = length(vViewPosition); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.8, 0.9, 1.0) * 0.7, smoothstep(30.0, 300.0, dist)); }`);
  };
  m.customProgramCacheKey = () => 'water2';
  shared = m; return m;
}
