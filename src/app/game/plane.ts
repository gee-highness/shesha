import * as THREE from 'three';

export interface FlightInput { throttleUp: number; pitch: number; roll: number }
/**
 * Light aircraft (M7 v2): arcade flight model. Throttle sets a target airspeed, pull-up / push-down pitch, banking turns the nose.
 * Take off by rolling past ~38 m/s and pulling up; land gently (low sink rate, nose level) or crash and be towed back to the airport.
 * The player's vehicle is pinned to this body so the chase camera, streaming and world focus follow the plane for free.
 */
export class Plane {
  active = false; crashed = 0;
  pos = new THREE.Vector3(); yaw = 0; pitch = 0; roll = 0; speed = 0; throttle = 0; vy = 0; onGround = true;
  readonly obj = new THREE.Group(); private prop = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.08), new THREE.MeshStandardMaterial({ color: 0x222222 }));
  private q = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(scene: THREE.Scene) {
    const white = new THREE.MeshStandardMaterial({ color: 0xf1f3f5, roughness: 0.5 }), red = new THREE.MeshStandardMaterial({ color: 0xc8312a, roughness: 0.5 }), dark = new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.7 }), glass = new THREE.MeshStandardMaterial({ color: 0x35546e, roughness: 0.2, metalness: 0.4 });
    const m = (g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh => { const o = new THREE.Mesh(g, mat); o.position.set(x, y, z); o.castShadow = true; this.obj.add(o); return o; };
    const fus = m(new THREE.CylinderGeometry(0.55, 0.32, 6.2, 12), white, 0, 0, 0); fus.rotation.x = Math.PI / 2;
    m(new THREE.BoxGeometry(11, 0.14, 1.5), white, 0, 0.35, 0.4); m(new THREE.BoxGeometry(3.6, 0.1, 1.0), white, 0, 0.2, -2.9); m(new THREE.BoxGeometry(0.1, 1.4, 1.1), red, 0, 0.8, -2.9);
    m(new THREE.BoxGeometry(11.02, 0.16, 0.4), red, 0, 0.35, 0.95);   // wing stripe
    m(new THREE.BoxGeometry(0.9, 0.5, 1.4), glass, 0, 0.5, 0.7);
    m(new THREE.CylinderGeometry(0.12, 0.12, 0.7, 6), dark, 0, -0.75, 1.2); m(new THREE.CylinderGeometry(0.1, 0.1, 0.5, 6), dark, 0, -0.75, -1.8);
    for (const [x, z] of [[0, 1.2], [-0.6, 0.2], [0.6, 0.2]]) { const w = m(new THREE.CylinderGeometry(0.28, 0.28, 0.14, 12), dark, x * 0.01 + (x ? x : 0), -1.1, z); w.rotation.z = Math.PI / 2; }
    this.prop.position.set(0, 0, 3.15); this.obj.add(this.prop);
    this.obj.visible = false; scene.add(this.obj);
  }

  /** Put the plane on the ground facing `yaw` at (x, y, z) and start a flight. */
  start(x: number, y: number, z: number, yaw: number): void { this.pos.set(x, y + 1.15, z); this.yaw = yaw; this.pitch = this.roll = this.speed = this.throttle = this.vy = 0; this.onGround = true; this.active = true; this.crashed = 0; this.obj.visible = true; this.sync(); }
  stop(): void { this.active = false; this.obj.visible = false; }

  /** Advance the flight; `ground(x, z)` is the terrain height. Returns 'crash' on impact. */
  step(dt: number, inp: FlightInput, ground: (x: number, z: number) => number): 'crash' | null {
    this.throttle = Math.max(0, Math.min(1, this.throttle + inp.throttleUp * 0.45 * dt));
    const target = this.throttle * 66, g = 9.81, sp = this.speed;
    this.speed += (target - sp) * (this.onGround ? 0.35 : 0.22) * dt - (this.onGround ? 0 : Math.sin(this.pitch) * g * dt) - (this.onGround && target < sp ? 4 * dt : 0);
    this.speed = Math.max(0, this.speed);
    const auth = Math.min(1, Math.max(0, (this.speed - 18) / 22));   // control authority grows with airspeed
    if (this.onGround) {
      this.yaw -= inp.roll * 0.7 * Math.min(1, this.speed / 8) * dt; this.roll = 0;
      this.pitch += ((inp.pitch > 0 && this.speed > 36 ? inp.pitch * 0.35 : 0) - this.pitch) * Math.min(1, dt * 3);
      this.vy = 0;
      if (this.pitch > 0.12 && this.speed > 36) { this.onGround = false; this.vy = 3; }
    } else {
      this.pitch += (inp.pitch * 0.9 * auth - 0.04 * (1 - auth)) * dt; this.pitch = Math.max(-0.9, Math.min(0.9, this.pitch));
      this.roll += (inp.roll * 1.6 * auth - this.roll * 0.35 * (inp.roll ? 0 : 1)) * dt; this.roll = Math.max(-1.1, Math.min(1.1, this.roll));
      this.yaw -= Math.tan(this.roll) * g / Math.max(25, this.speed) * dt;
      const lift = Math.min(1, this.speed / 34);   // below ~34 m/s the wings stop holding the plane up
      this.vy += (-g * (1 - lift) + Math.max(0, lift - 0.5) * Math.sin(this.pitch) * 14 - this.vy * 0.5 * lift) * dt;
    }
    const cp = Math.cos(this.pitch), vx = Math.sin(this.yaw) * cp * this.speed, vz = Math.cos(this.yaw) * cp * this.speed;
    this.pos.x += vx * dt; this.pos.z += vz * dt; this.pos.y += (this.onGround ? 0 : Math.sin(this.pitch) * this.speed + this.vy) * dt;
    const gy = ground(this.pos.x, this.pos.z) + 1.15; let res: 'crash' | null = null;
    if (!this.onGround && this.pos.y <= gy) {
      const sink = Math.sin(this.pitch) * this.speed + this.vy;
      if (sink < -7 || this.pitch < -0.3 || Math.abs(this.roll) > 0.45) { this.crashed = 3; res = 'crash'; }
      else { this.onGround = true; this.pos.y = gy; this.pitch = 0; this.roll = 0; this.vy = 0; }
    } else if (this.onGround) this.pos.y += (gy - this.pos.y) * Math.min(1, dt * 12);
    this.prop.rotation.z += dt * (6 + this.throttle * 60); this.sync();
    return res;
  }

  /** The aircraft's orientation as a quaternion (nose = +z, roll right = positive). */
  orient(out: THREE.Quaternion): THREE.Quaternion { this.e.set(-this.pitch, this.yaw, this.roll); return out.setFromEuler(this.e); }
  private sync(): void { this.obj.position.copy(this.pos); this.obj.quaternion.copy(this.orient(this.q)); }
}
