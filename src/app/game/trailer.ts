import * as THREE from 'three';

/**
 * Towed trailer (physics v2): single-axle kinematic hitch model. The trailer axle follows the hitch, so it swings wide in turns, wags
 * at speed with a twitchy steering input and jackknifes in reverse (clamped where the drawbar meets the cab). The car feels the extra
 * mass (`towMassKg`) when accelerating and braking.
 */
export class Trailer {
  active = false; yaw = 0; angle = 0; readonly mass = 700; readonly pos = new THREE.Vector3();
  readonly obj = new THREE.Group(); private d = 3.1; private hitchBack = 0.4;
  private _f = new THREE.Vector3(); private q = new THREE.Quaternion();
  constructor(scene: THREE.Scene) {
    const body = new THREE.MeshStandardMaterial({ color: 0x8a97a6, roughness: 0.6, metalness: 0.2 }), dark = new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.7 }), wood = new THREE.MeshStandardMaterial({ color: 0xa8854f, roughness: 0.8 });
    const m = (g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh => { const o = new THREE.Mesh(g, mat); o.position.set(x, y, z); o.castShadow = true; this.obj.add(o); return o; };
    m(new THREE.BoxGeometry(1.8, 0.12, 3.2), body, 0, 0.55, -this.d + 0.3); m(new THREE.BoxGeometry(1.7, 0.5, 0.08), wood, 0, 0.85, -this.d - 1.25); m(new THREE.BoxGeometry(1.7, 0.5, 0.08), wood, 0, 0.85, -this.d + 1.85);
    for (const s of [-1, 1]) { m(new THREE.BoxGeometry(0.08, 0.5, 3.2), wood, s * 0.86, 0.85, -this.d + 0.3); const w = m(new THREE.CylinderGeometry(0.33, 0.33, 0.2, 14), dark, s * 0.95, 0.33, -this.d); w.rotation.z = Math.PI / 2; }
    m(new THREE.BoxGeometry(0.1, 0.1, this.d - 0.4), dark, 0, 0.5, -this.d / 2 + 0.25);   // drawbar
    this.obj.visible = false; scene.add(this.obj);
  }
  attach(carPos: THREE.Vector3, carYaw: number, rearZ: number): void { this.active = true; this.hitchBack = rearZ; this.yaw = carYaw; this.angle = 0; this.obj.visible = true; this.update(carPos, carYaw, new THREE.Vector3(), 0); }
  detach(): void { this.active = false; this.obj.visible = false; }
  /** Advance the trailer. `carYaw` is the car's heading (atan2(x, z)), `vel` its velocity, `rearZ` already set at attach. */
  update(carPos: THREE.Vector3, carYaw: number, vel: THREE.Vector3, dt: number): void {
    if (!this.active) return;
    const hx = carPos.x - Math.sin(carYaw) * this.hitchBack, hz = carPos.z - Math.cos(carYaw) * this.hitchBack;
    const sub = Math.max(1, Math.ceil(dt / 0.01)), h = dt / sub;
    for (let i = 0; i < sub; i++) {
      // hitch velocity = car velocity + yaw-rate part (approximated by the car's own velocity: the lever arm is short)
      const vhx = vel.x, vhz = vel.z, rate = (vhx * Math.cos(this.yaw) - vhz * Math.sin(this.yaw)) / this.d;
      this.yaw += rate * h;
    }
    let rel = Math.atan2(Math.sin(carYaw - this.yaw), Math.cos(carYaw - this.yaw));
    if (Math.abs(rel) > 1.45) { rel = Math.sign(rel) * 1.45; this.yaw = carYaw - rel; }   // jackknife stop
    this.angle = rel;
    this.pos.set(hx - Math.sin(this.yaw) * this.d, carPos.y, hz - Math.cos(this.yaw) * this.d);
    this.obj.position.set(hx, carPos.y - 0.15, hz); this.obj.quaternion.setFromAxisAngle(this._f.set(0, 1, 0), this.yaw);
  }
}
