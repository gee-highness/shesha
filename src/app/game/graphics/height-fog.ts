import * as THREE from 'three';

/**
 * Height + distance fog for every fogged material (patched into three's fog shader chunks once).
 * Density falls off exponentially with altitude, integrated analytically along each view ray, so valleys hold mist, hilltops stay
 * clear and the far city fades into haze (atmospheric perspective). Uses a linear `THREE.Fog` as the carrier:
 *   fog.near = density at ground level (1/m), fog.far = height falloff (1/m), fog.color = in-scattered light (set per frame from the sun).
 */
let installed = false;
export function installHeightFog(groundY = 0): void {
  if (installed) return; installed = true;
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogWorld;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\n vFogWorld = transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz);\n#endif';
  C.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor; varying vec3 vFogWorld; uniform float fogNear; uniform float fogFar;\n#endif';
  C.fog_fragment = `#ifdef USE_FOG
  {
    vec3 ray = vFogWorld - cameraPosition; float dist = length(ray);
    float k = max(fogFar, 1e-5), dy = ray.y, base = fogNear * exp(-k * max(cameraPosition.y - ${groundY.toFixed(1)}, -400.0));   // density is quoted at the town's ground level
    float od = base * dist * (abs(k * dy) > 1e-3 ? (1.0 - exp(-k * dy)) / (k * dy) : 1.0);
    float fogFactor = 1.0 - exp(-od);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, clamp(fogFactor, 0.0, 1.0));
  }
#endif`;
}

/** Make (or reuse) the fog carrier object on a scene. */
export function heightFog(scene: THREE.Scene): THREE.Fog {
  if (!(scene.fog instanceof THREE.Fog)) scene.fog = new THREE.Fog(0xcdd8dc, 0.0004, 0.0018);
  return scene.fog;
}
