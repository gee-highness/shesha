import * as THREE from 'three';

/**
 * Vehicle damage (M7 v1): health from impacts, real crush deformation of the model's vertices around the impact point (the geometry is
 * cloned on the first hit so shared meshes stay clean), engine power loss, smoke below 50 %, fire below 20 % and a wreck at 0.
 */
export class CarDamage {
  health = 100;
  private meshes: { mesh: THREE.Mesh; orig: Float32Array; norm: Float32Array }[] = [];
  private holder: THREE.Object3D | null = null;
  private v = new THREE.Vector3();

  attach(holder: THREE.Object3D | null): void { this.holder = holder; this.meshes = []; this.health = 100; }

  /** Engine power multiplier: full above 60 % health, a limping 40 % at the end. */
  get power(): number { return this.health > 60 ? 1 : 0.4 + 0.6 * (this.health / 60); }
  get wrecked(): boolean { return this.health <= 0; }

  private prepare(): void {
    if (this.meshes.length || !this.holder) return;
    this.holder.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh || !m.geometry.attributes['position']) return;
      if ((m.userData['wheel'] as boolean) || /wheel|tyre|tire|rim/i.test(m.name)) return;
      m.geometry = m.geometry.clone(); const p = m.geometry.attributes['position'] as THREE.BufferAttribute, n = m.geometry.attributes['normal'];
      this.meshes.push({ mesh: m, orig: (p.array as Float32Array).slice(), norm: n ? (n.array as Float32Array).slice() : new Float32Array(0) });
    });
  }

  /**
   * Hit at `local` (car space, metres) with closing speed `impact` (m/s): push vertices within ~1.3 m inward and add crumple noise.
   * Returns the health lost.
   */
  hit(local: THREE.Vector3, impact: number): number {
    const lost = Math.min(60, Math.pow(Math.max(0, impact - 1.5), 1.35) * 0.95); if (lost <= 0) return 0;
    this.health = Math.max(0, this.health - lost);
    this.prepare(); if (!this.holder) return lost;
    const depth = Math.min(0.55, impact * 0.035), R = 0.9 + Math.min(0.9, impact * 0.05), inv = new THREE.Matrix4(), toCar = new THREE.Matrix4();
    for (const e of this.meshes) {
      const p = e.mesh.geometry.attributes['position'] as THREE.BufferAttribute, a = p.array as Float32Array;
      e.mesh.updateWorldMatrix(true, false);
      // mesh space -> holder space (the car's frame, offset by the holder's own height)
      toCar.copy(this.holder.matrixWorld).invert().multiply(e.mesh.matrixWorld); inv.copy(toCar).invert();
      let touched = false;
      for (let i = 0; i < a.length; i += 3) {
        this.v.set(a[i], a[i + 1], a[i + 2]).applyMatrix4(toCar);
        const d = Math.hypot(this.v.x - local.x, this.v.y - (local.y + 0.4), this.v.z - local.z); if (d > R) continue;
        const f = (1 - d / R) * (1 - d / R) * depth, n = 0.6 + 0.8 * Math.abs(Math.sin(i * 12.9898 + this.v.x * 78.2));
        // push towards the car's middle (the way the crush travels), mostly horizontal
        const dx = -local.x, dz = -local.z, dl = Math.hypot(dx, dz) || 1;
        this.v.x += (dx / dl) * f * n; this.v.z += (dz / dl) * f * n; this.v.y -= f * 0.25 * n;
        this.v.applyMatrix4(inv); a[i] = this.v.x; a[i + 1] = this.v.y; a[i + 2] = this.v.z; touched = true;
      }
      if (touched) { p.needsUpdate = true; e.mesh.frustumCulled = false; }
    }
    return lost;
  }

  repair(): void {
    this.health = 100;
    for (const e of this.meshes) { const p = e.mesh.geometry.attributes['position'] as THREE.BufferAttribute; (p.array as Float32Array).set(e.orig); p.needsUpdate = true; }
  }
}
