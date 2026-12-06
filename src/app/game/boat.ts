import * as THREE from 'three';

/**
 * Speedboat (M7 v2): planing arcade model. W/S throttle, A/D steer (turn rate falls as speed rises, a little drift), it bobs on the
 * water surface and slows hard if it runs aground. The player's vehicle is pinned to it so camera and world streaming follow.
 */
export class Boat {
  active = false; pos = new THREE.Vector3(); yaw = 0; speed = 0; throttle = 0; slide = 0; roll = 0; aground = false;
  readonly obj = new THREE.Group(); private t = 0; private q = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, 'YXZ'); private wake = new THREE.Mesh(new THREE.ConeGeometry(1.6, 7, 3), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }));
  constructor(scene: THREE.Scene) {
    const white = new THREE.MeshStandardMaterial({ color: 0xf2f4f6, roughness: 0.4 }), blue = new THREE.MeshStandardMaterial({ color: 0x1e5bb8, roughness: 0.4 }), dark = new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.6 }), glass = new THREE.MeshStandardMaterial({ color: 0x35546e, roughness: 0.2, metalness: 0.4 });
    const m = (g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh => { const o = new THREE.Mesh(g, mat); o.position.set(x, y, z); o.castShadow = true; this.obj.add(o); return o; };
    m(new THREE.BoxGeometry(1.9, 0.7, 4.2), white, 0, 0.25, -0.4);
    const bow = m(new THREE.CylinderGeometry(0, 0.95, 1.7, 4), white, 0, 0.25, 2.55); bow.rotation.set(Math.PI / 2, Math.PI / 4, 0); bow.scale.set(1, 1, 0.37);
    m(new THREE.BoxGeometry(1.95, 0.18, 4.3), blue, 0, 0.62, -0.4); m(new THREE.BoxGeometry(1.2, 0.7, 1.4), glass, 0, 1.05, 0.25); m(new THREE.BoxGeometry(0.4, 0.8, 0.5), dark, 0, 0.35, -2.7);
    this.wake.rotation.x = -Math.PI / 2; this.wake.position.set(0, -0.15, -5.5); this.obj.add(this.wake);
    this.obj.visible = false; scene.add(this.obj);
  }
  start(x: number, y: number, z: number, yaw: number): void { this.pos.set(x, y, z); this.yaw = yaw; this.speed = this.throttle = this.slide = this.roll = 0; this.aground = false; this.active = true; this.obj.visible = true; this.sync(); }
  stop(): void { this.active = false; this.obj.visible = false; }
  step(dt: number, inp: { throttleUp: number; steer: number }, waterAt: (x: number, z: number) => number | null): void {
    this.t += dt; this.throttle = Math.max(0, Math.min(1, this.throttle + inp.throttleUp * 0.8 * dt));
    this.speed += (this.throttle * 28 - this.speed) * 0.5 * dt - (inp.throttleUp < 0 ? 5 * dt : 0); this.speed = Math.max(0, this.speed);
    const turn = inp.steer * 1.25 / (1 + this.speed * 0.06) * Math.min(1, this.speed / 3 + 0.15);
    this.yaw -= turn * dt; this.roll += (turn * 0.6 * Math.min(1, this.speed / 10) - this.roll) * Math.min(1, dt * 4);
    const nx = this.pos.x + Math.sin(this.yaw) * this.speed * dt, nz = this.pos.z + Math.cos(this.yaw) * this.speed * dt, wy = waterAt(nx, nz);
    if (wy === null) { this.aground = true; this.speed *= Math.max(0, 1 - 4 * dt); this.throttle = 0; } else { this.aground = false; this.pos.x = nx; this.pos.z = nz; this.pos.y = wy + 0.15 + Math.sin(this.t * 2.1) * 0.06 + Math.min(0.25, this.speed * 0.01); }
    this.wake.visible = this.speed > 4; this.wake.scale.set(1, 0.3 + this.speed / 30, 1); this.sync();
  }
  orient(out: THREE.Quaternion): THREE.Quaternion { this.e.set(-Math.min(0.12, this.speed * 0.006) + Math.sin(this.t * 1.7) * 0.015, this.yaw, this.roll + Math.sin(this.t * 1.3) * 0.02); return out.setFromEuler(this.e); }
  private sync(): void { this.obj.position.copy(this.pos); this.obj.quaternion.copy(this.orient(this.q)); }
}
