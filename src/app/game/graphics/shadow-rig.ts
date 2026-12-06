import * as THREE from 'three';
import { CSM } from 'three/examples/jsm/csm/CSM.js';

/**
 * Cascaded sun shadows (HIGH: 3 cascades x 2048, ULTRA: 4 x 2048) out to 600 m: crisp contact shadows at the car, buildings and
 * trees still casting shadows down the street. Lower tiers keep the single car-following sun map. The cascades replace the sun
 * light while active (same colour and intensity), so lighting is unchanged when switching tiers.
 */
export class ShadowRig {
  csm: CSM | null = null;
  private seen = new WeakSet<THREE.Material>(); private scanT = 0;
  constructor(private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, private sun: THREE.DirectionalLight) {}

  setCascades(n: number, mapSize = 2048): void {
    if (this.csm && this.csm.cascades === n) return;
    this.dispose();
    if (n <= 0) { this.sun.visible = true; return; }
    this.csm = new CSM({ camera: this.camera, parent: this.scene, cascades: n, maxFar: 600, mode: 'practical', shadowMapSize: mapSize, shadowBias: -0.0003, lightDirection: new THREE.Vector3(-1, -1, -1).normalize(), lightIntensity: 1, lightNear: 1, lightFar: 2400, lightMargin: 300 });
    this.csm.fade = true;
    for (const l of this.csm.lights) l.shadow.normalBias = 0.3;
    this.sun.visible = false; this.seen = new WeakSet(); this.scanT = 1e9;
  }

  /** Copy the sun each frame and set up any newly streamed materials. */
  update(dtMs: number): void {
    const c = this.csm; if (!c) return;
    c.lightDirection.copy(this.sun.position).normalize().negate();
    for (const l of c.lights) { l.color.copy(this.sun.color); l.intensity = this.sun.intensity; }
    this.scanT += dtMs;
    if (this.scanT > 1500) { this.scanT = 0; this.scan(); }
    c.update();
  }

  private scan(): void {
    const c = this.csm!;
    this.scene.traverse((o) => {
      const mm = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; if (!mm || !(o as THREE.Mesh).isMesh) return;
      for (const m of Array.isArray(mm) ? mm : [mm]) {
        if (this.seen.has(m)) continue; this.seen.add(m);
        const lit = (m as THREE.MeshStandardMaterial).isMeshStandardMaterial || (m as THREE.MeshLambertMaterial).isMeshLambertMaterial || (m as THREE.MeshPhongMaterial).isMeshPhongMaterial;
        if (!lit) continue;
        const prev = m.onBeforeCompile; c.setupMaterial(m); const mine = m.onBeforeCompile;
        m.onBeforeCompile = (sh, r) => { prev?.call(m, sh, r); mine.call(m, sh, r); };
        m.needsUpdate = true;
      }
    });
  }

  aspectChanged(): void { this.csm?.updateFrustums(); }

  dispose(): void {
    if (!this.csm) return;
    this.csm.remove(); this.csm.dispose(); this.csm = null;
    this.scene.traverse((o) => { const mm = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; if (!mm) return; for (const m of Array.isArray(mm) ? mm : [mm]) if (m.defines?.['USE_CSM']) { delete m.defines['USE_CSM']; delete m.defines['CSM_CASCADES']; delete m.defines['CSM_FADE']; m.needsUpdate = true; } });
  }
}
