import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { LUTPass } from 'three/examples/jsm/postprocessing/LUTPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/** A colour grade, applied in display space through a 3D LUT. */
export interface Grade { sat: number; contrast: number; temp: number; tint: number; shadows: [number, number, number]; highs: [number, number, number]; lift: number }
export const GRADES: Record<'noon' | 'golden' | 'blue' | 'night' | 'overcast' | 'neo', Grade> = {
  noon: { sat: 1.08, contrast: 1.06, temp: 0.0, tint: 0, shadows: [0.0, 0.004, 0.012], highs: [0.01, 0.005, -0.01], lift: 0 },
  golden: { sat: 1.14, contrast: 1.08, temp: 0.06, tint: 0.01, shadows: [0.0, 0.006, 0.02], highs: [0.04, 0.015, -0.03], lift: 0.004 },
  blue: { sat: 1.0, contrast: 1.04, temp: -0.03, tint: 0.01, shadows: [0.0, 0.006, 0.025], highs: [0.02, 0.0, 0.0], lift: 0.006 },
  night: { sat: 0.92, contrast: 1.1, temp: -0.02, tint: 0, shadows: [0.0, 0.008, 0.02], highs: [0.035, 0.02, -0.02], lift: 0.008 },   // sodium highlights, cool shade
  overcast: { sat: 0.9, contrast: 1.02, temp: -0.015, tint: 0, shadows: [0.0, 0.004, 0.01], highs: [0.0, 0.0, 0.005], lift: 0.01 },
  neo: { sat: 1.22, contrast: 1.12, temp: -0.02, tint: 0.03, shadows: [0.02, 0.0, 0.05], highs: [0.03, 0.0, 0.04], lift: 0.004 },
};
export function mixGrade(a: Grade, b: Grade, t: number): Grade {
  const m = (x: number, y: number) => x + (y - x) * t, m3 = (x: number[], y: number[]) => [m(x[0], y[0]), m(x[1], y[1]), m(x[2], y[2])] as [number, number, number];
  return { sat: m(a.sat, b.sat), contrast: m(a.contrast, b.contrast), temp: m(a.temp, b.temp), tint: m(a.tint, b.tint), shadows: m3(a.shadows, b.shadows), highs: m3(a.highs, b.highs), lift: m(a.lift, b.lift) };
}

/** Bake a grade into a 3D LUT (display-referred sRGB in -> out). */
export function bakeLUT(g: Grade, size = 24, tex?: THREE.Data3DTexture): THREE.Data3DTexture {
  const data = (tex?.image.data as Uint8Array | undefined) ?? new Uint8Array(size * size * size * 4);
  for (let b = 0; b < size; b++) for (let gg = 0; gg < size; gg++) for (let r = 0; r < size; r++) {
    let x = r / (size - 1), y = gg / (size - 1), z = b / (size - 1);
    const l = 0.2126 * x + 0.7152 * y + 0.0722 * z;
    x = l + (x - l) * g.sat; y = l + (y - l) * g.sat; z = l + (z - l) * g.sat;                                   // saturation
    const s = (v: number) => { v = Math.min(1, Math.max(0, v)); const c = (v - 0.5) * g.contrast + 0.5; return Math.min(1, Math.max(0, c)); };   // contrast pivot at mid grey
    x = s(x); y = s(y); z = s(z);
    const sh = Math.pow(1 - l, 2), hi = Math.pow(l, 2);                                                         // split toning
    x += g.shadows[0] * sh + g.highs[0] * hi + g.temp + g.lift; y += g.shadows[1] * sh + g.highs[1] * hi + g.tint * 0.5 + g.lift; z += g.shadows[2] * sh + g.highs[2] * hi - g.temp + g.lift;
    const i = (r + gg * size + b * size * size) * 4;
    data[i] = Math.round(Math.min(1, Math.max(0, x)) * 255); data[i + 1] = Math.round(Math.min(1, Math.max(0, y)) * 255); data[i + 2] = Math.round(Math.min(1, Math.max(0, z)) * 255); data[i + 3] = 255;
  }
  if (!tex) { tex = new THREE.Data3DTexture(data, size, size, size); tex.format = THREE.RGBAFormat; tex.type = THREE.UnsignedByteType; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.wrapS = tex.wrapT = tex.wrapR = THREE.ClampToEdgeWrapping; tex.unpackAlignment = 1; }
  tex.needsUpdate = true; return tex;
}

export type PostTier = 'LOW' | 'MED' | 'HIGH' | 'ULTRA';

/**
 * The post stack per quality tier. LOW: none (tone mapping in the materials). MED: bloom + tone map + LUT grade. HIGH: + GTAO ambient
 * occlusion at half resolution (normals from depth, no extra scene pass) + SMAA. ULTRA: GTAO at full resolution.
 */
export class PostStack {
  composer: EffectComposer | null = null;
  private ao?: GTAOPass; private bloom?: UnrealBloomPass; private lut?: LUTPass; private lutTex = bakeLUT(GRADES.noon);
  private gradeKey = '';
  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera) {}

  setTier(tier: PostTier): void {
    this.composer?.dispose(); this.composer = null; this.ao = undefined; this.lut = undefined; this.bloom = undefined;
    if (tier === 'LOW') return;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const depth = new THREE.DepthTexture(size.x, size.y); depth.type = THREE.UnsignedIntType;
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType });
    const c = new EffectComposer(this.renderer, rt);
    // The scene always renders into renderTarget2 (the composer starts each frame reading it, and every tier has an even number of
    // swapping passes). Only that buffer carries the depth texture the AO pass reads; full-screen passes never touch it.
    c.renderTarget2.depthTexture = depth;
    c.addPass(new RenderPass(this.scene, this.camera));
    if (tier === 'HIGH' || tier === 'ULTRA') {
      const ao = new GTAOPass(this.scene, this.camera, size.x, size.y, { depthTexture: depth });
      ao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.6, thickness: 4, scale: 1, samples: tier === 'ULTRA' ? 16 : 8, distanceFallOff: 1, screenSpaceRadius: false });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: tier === 'ULTRA' ? 16 : 8 });
      ao.blendIntensity = 0.85;
      if (tier === 'HIGH') { const base = ao.setSize.bind(ao); ao.setSize = (w: number, h: number) => base(Math.ceil(w / 2), Math.ceil(h / 2)); ao.setSize(size.x, size.y); }
      c.addPass(ao); this.ao = ao;
    }
    // physically scaled bloom on the HDR buffer: only what is truly brighter than the exposed white glows (sun glints, lamps, neon)
    const bl = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.12, 0.5, 3); c.addPass(bl); this.bloom = bl;
    c.addPass(new OutputPass());
    this.lut = new LUTPass({ lut: this.lutTex, intensity: 1 }); c.addPass(this.lut);
    if (tier === 'HIGH' || tier === 'ULTRA') c.addPass(new SMAAPass());
    this.composer = c;
    const swaps = c.passes.filter((p) => p.needsSwap).length; if (swaps % 2) console.warn('[post] odd swap count: AO depth would alternate', swaps);
  }

  setSize(w: number, h: number): void { this.composer?.setSize(w, h); }
  /** Keep the bloom threshold at ~1.3x display white whatever the eye adaptation is doing. */
  setExposure(e: number): void { if (this.bloom) this.bloom.threshold = 2.2 / Math.max(0.05, e); }

  /** Pick the grade for the sun height / weather / theme; re-bakes the LUT only when it changes noticeably. */
  setGrade(sunY: number, gloom: number, neo: boolean): void {
    const golden = 1 - THREE.MathUtils.smoothstep(sunY, 0.08, 0.35), blue = 1 - THREE.MathUtils.smoothstep(sunY, -0.12, 0.02), night = 1 - THREE.MathUtils.smoothstep(sunY, -0.25, -0.1);
    let g = mixGrade(GRADES.noon, GRADES.golden, golden); g = mixGrade(g, GRADES.blue, blue); g = mixGrade(g, GRADES.night, night); g = mixGrade(g, GRADES.overcast, gloom * 0.8);
    if (neo) g = mixGrade(g, GRADES.neo, 0.7);
    const key = `${g.sat.toFixed(2)}|${g.temp.toFixed(3)}|${g.contrast.toFixed(2)}|${g.highs[0].toFixed(3)}`;
    if (key === this.gradeKey) return; this.gradeKey = key; bakeLUT(g, 24, this.lutTex);
  }

  render(): boolean { if (!this.composer) return false; this.composer.render(); return true; }
}
