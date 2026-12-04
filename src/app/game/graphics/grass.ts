import * as THREE from 'three';
import type { WorldBuilder } from './world-builder';

const TILE = 12;
/** Ground classes that grow grass (bushveld, highveld grass, valley pasture, cane edges, wetland). */
const GRASSY: Record<number, [number, number]> = { 1: [0.62, 0.9], 2: [0.45, 1.0], 3: [0.2, 1.1], 4: [0.35, 0.8], 12: [0.15, 1.2] };   // [dryness, height scale]

/**
 * GPU-instanced grass blades around the camera: one draw call, wind-animated in the vertex shader, lit by the scene (sun, sky,
 * shadows, fog). Tiles of 12 m around the camera are (re)filled as the camera moves, one tile per frame, from the ground-class raster,
 * skipping roads, pavements and building plots. Blades shrink to nothing at the ring edge, so there is no pop.
 */
export class Grass {
  readonly mesh: THREE.Mesh;
  private geo: THREE.InstancedBufferGeometry; private off: THREE.InstancedBufferAttribute; private per: number; private ring: number;
  private slots = new Map<string, number>(); private free: number[] = []; private queue: [number, number][] = [];
  private uni = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uRange: { value: 40 }, uWind: { value: 1 } };
  private cx = 1e9; private cz = 1e9;

  /** `density` blades per tile, `ring` tiles from the centre (ring 3 = 7x7 tiles). density 0 disables. */
  constructor(scene: THREE.Scene, private world: WorldBuilder, density = 520, ring = 3) {
    this.per = density; this.ring = ring; const n = (2 * ring + 1) ** 2;
    // one blade: 7 verts, tapering strip (x = width, y = height 0..1)
    const bp = [-0.5, 0, 0, 0.5, 0, 0, -0.38, 0.35, 0, 0.38, 0.35, 0, -0.22, 0.7, 0, 0.22, 0.7, 0, 0, 1, 0];
    const blade = new THREE.InstancedBufferGeometry();
    blade.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
    blade.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(21).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    blade.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
    this.off = new THREE.InstancedBufferAttribute(new Float32Array(n * density * 4), 4); this.off.setUsage(THREE.DynamicDrawUsage);
    blade.setAttribute('aOff', this.off);   // x, y, z, packed (rand + 10 * dryness-class code)
    blade.instanceCount = n * density; this.geo = blade;
    for (let i = 0; i < n; i++) this.free.push(i);
    for (let i = 0; i < this.off.array.length; i += 4) this.off.array[i + 1] = -1e5;   // empty slots hidden far below
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide });
    const u = this.uni;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 aOff; uniform float uTime, uRange, uWind; uniform vec3 uCam; varying vec3 vGrassCol; varying float vGrassY;
        float gh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);\n#ifdef USE_TANGENT\nvec3 objectTangent = vec3(1.0, 0.0, 0.0);\n#endif')
        .replace('#include <begin_vertex>', `
          float r = fract(aOff.w), code = floor(aOff.w);
          float dry = code / 10.0, hs = 0.55 + 0.7 * gh(aOff.xz);
          float d = distance(aOff.xz, uCam.xz), fade = 1.0 - smoothstep(uRange * 0.7, uRange, d);
          float h = (0.28 + 0.42 * r) * hs * fade, w = 0.11 * (0.7 + 0.6 * gh(aOff.zx));
          float yaw = r * 6.2832, c = cos(yaw), s = sin(yaw);
          vec3 transformed = vec3(position.x * w * c, position.y * h, position.x * w * s);
          float t = position.y * position.y;
          float sway = sin(uTime * 1.7 + aOff.x * 0.35 + aOff.z * 0.21) * 0.6 + sin(uTime * 3.1 + aOff.x * 1.3) * 0.25;
          transformed.xz += vec2(0.8, 0.45) * sway * t * h * 0.35 * uWind + vec2(c, s) * t * h * 0.25 * (r - 0.5);
          transformed += aOff.xyz;
          vGrassY = position.y;
          vGrassCol = mix(vec3(0.34, 0.42, 0.14), vec3(0.64, 0.56, 0.3), clamp(dry + (gh(aOff.xz * 1.7) - 0.5) * 0.35, 0.0, 1.0));`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGrassCol; varying float vGrassY;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vGrassCol * (0.6 + 0.55 * vGrassY);');   // darker at the root (self-shadowing)
    };
    mat.customProgramCacheKey = () => 'grass1';
    this.mesh = new THREE.Mesh(blade, mat); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.visible = density > 0;
    scene.add(this.mesh);
  }

  /** Quality: density per tile and ring. Rebuilds from scratch. */
  setDetail(density: number, ring: number): void {
    if (density === this.per && ring === this.ring) return;
    const parent = this.mesh.parent; if (!parent) return;
    parent.remove(this.mesh); this.geo.dispose();
    const g = new Grass(parent as THREE.Scene, this.world, density, ring);
    Object.assign(this, { mesh: g.mesh, geo: g.geo, off: g.off, per: density, ring, slots: g.slots, free: g.free, queue: [], uni: g.uni, cx: 1e9, cz: 1e9 });
  }

  update(dt: number, cam: THREE.Vector3, windKmh: number): void {
    if (!this.per) return;
    this.uni.uTime.value += dt; this.uni.uCam.value.copy(cam); this.uni.uWind.value = 0.4 + windKmh / 25; this.uni.uRange.value = this.ring * TILE + TILE * 0.5;
    const tx = Math.floor(cam.x / TILE), tz = Math.floor(cam.z / TILE);
    if (tx !== this.cx || tz !== this.cz) {
      this.cx = tx; this.cz = tz; const R = this.ring;
      for (const [k, slot] of this.slots) { const [a, b] = k.split(',').map(Number); if (Math.abs(a - tx) > R || Math.abs(b - tz) > R) { this.slots.delete(k); this.free.push(slot); this.clear(slot); } }
      const want: [number, number][] = [];
      for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) if (!this.slots.has(`${tx + a},${tz + b}`)) want.push([tx + a, tz + b]);
      want.sort((p, q) => Math.hypot(p[0] - tx, p[1] - tz) - Math.hypot(q[0] - tx, q[1] - tz)); this.queue = want;
    }
    for (let k = 0; k < 2 && this.queue.length; k++) { const [a, b] = this.queue.shift()!; const slot = this.free.pop(); if (slot === undefined) break; this.slots.set(`${a},${b}`, slot); this.fill(slot, a, b); }
  }

  private clear(slot: number): void {
    const arr = this.off.array as Float32Array, o = slot * this.per * 4;
    for (let i = 0; i < this.per; i++) arr[o + i * 4 + 1] = -1e5;
    this.off.addUpdateRange(o, this.per * 4); this.off.needsUpdate = true;
  }

  private fill(slot: number, a: number, b: number): void {
    const arr = this.off.array as Float32Array, o = slot * this.per * 4, w = this.world;
    let seed = (a * 73856093) ^ (b * 19349663); const rnd = () => { seed = (seed * 1664525 + 1013904223) | 0; return ((seed >>> 0) % 100000) / 100000; };
    let lastCell = '', cls = 0, ok = false;
    for (let i = 0; i < this.per; i++) {
      const x = (a + rnd()) * TILE, z = (b + rnd()) * TILE, r = rnd();
      const cell = `${Math.floor(x / 3)},${Math.floor(z / 3)}`;   // classify on a 3 m grid (cheap) - clumps follow it naturally
      if (cell !== lastCell) { lastCell = cell; cls = w.classifySurfaceAt(x, z); ok = !!GRASSY[cls] && !w.onPavement(x, z) && !w.nearBuildingPublic(x, z); }
      const j = o + i * 4;
      if (!ok || rnd() > GRASSY[cls][1] * 0.85) { arr[j + 1] = -1e5; continue; }
      arr[j] = x; arr[j + 1] = w.calculateRawTerrainHeight(x, z) - 0.02; arr[j + 2] = z; arr[j + 3] = Math.min(0.999, r) + Math.round(GRASSY[cls][0] * 10);
    }
    this.off.addUpdateRange(o, this.per * 4); this.off.needsUpdate = true;
  }
}
