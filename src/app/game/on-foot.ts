import * as THREE from 'three';
import type { WorldBuilder } from './graphics/world-builder';
import type { CarBody } from './physics/collision';
import { PedAvatars, type Look } from './graphics/ped-avatars';

export interface FootInput { fwd: number; turn: number; strafe: number; sprint: boolean; jump: boolean; crouch?: boolean }

const R = 0.32, WALK = 1.6, RUN = 5.2, TURN = 3.2, GRAV = 22, JUMP_V = 5.2, STEP_UP = 0.55;

/**
 * The player on foot: a 0.32 m capsule that walks / sprints / jumps over the streamed ground, is pushed out of buildings, trees,
 * poles and cars, and is drawn as one of the V-Me characters with the pedestrians' walk cycle (a plain capsule until it loads).
 * Movement is relative to the body (W forward, A/D turn, Q/E-style strafe on pad stick); the chase camera follows `quat`.
 */
export class OnFoot {
  active = false;
  readonly pos = new THREE.Vector3(); readonly quat = new THREE.Quaternion();
  hijacks = 0; crouching = false; swimming = false; health = 100; stamina = 100; downT = 0; private peakY = 0; yaw = 0; vy = 0; speed = 0; grounded = true; private phase = 0; private vx = 0; private vz = 0;
  private avatar: PedAvatars; private stand: THREE.Mesh; private yAxis = new THREE.Vector3(0, 1, 0);

  constructor(private scene: THREE.Scene, private world: WorldBuilder) {
    this.avatar = new PedAvatars(scene, 1);
    void this.avatar.load();
    this.stand = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 1.2, 4, 10), new THREE.MeshStandardMaterial({ color: 0x3b5f8a, roughness: 0.7 }));
    this.stand.castShadow = true; this.stand.visible = false; scene.add(this.stand);
  }

  /** Step out at (x, z) facing `yaw`. */
  enter(x: number, y: number, z: number, yaw: number): void {
    this.active = true; this.wasted = false; this.downT = 0; this.yaw = yaw; this.vy = 0; this.vx = this.vz = 0; this.speed = 0;
    this.pos.set(x, this.world.groundHeightAt(x, z, y + 1), z);
    this.world.collision.pushCircle(this.pos, R, this.pos.y);
    this.quat.setFromAxisAngle(this.yAxis, yaw); this.peakY = this.pos.y;
  }

  /** Character creator: change the player's look (applied once the avatar models have loaded). */
  setLook(look: Look): void { const go = (): void => { if (this.avatar.ready) this.avatar.setLook(0, look); else setTimeout(go, 400); }; go(); }
  leave(): void { this.active = false; this.stand.visible = false; this.avatar.place([]); }

  /** Fixed-step movement. `cars` = every car box (the player's parked car included). */
  step(dt: number, inp: FootInput, cars: CarBody[]): void {
    if (!this.active) return;
    if (this.downT > 0) { this.downT -= dt; inp = { fwd: 0, turn: 0, strafe: 0, sprint: false, jump: false }; }   // knocked flat: get up first
    if (this.climbT > 0) {   // mantling: up first, then over the edge
      this.climbT -= dt; const u = 1 - Math.max(0, this.climbT) / 0.75, up = Math.min(1, u / 0.6), fw = Math.max(0, (u - 0.5) / 0.5);
      this.pos.set(this.climbFrom.x + (this.climbTo.x - this.climbFrom.x) * fw, this.climbFrom.y + (this.climbTo.y - this.climbFrom.y) * up, this.climbFrom.z + (this.climbTo.z - this.climbFrom.z) * fw);
      this.peakY = this.pos.y; this.speed = 0; this.phase += dt * 4; this.quat.setFromAxisAngle(this.yAxis, this.yaw); if (this.climbT <= 0) { this.pos.copy(this.climbTo); this.climbs++; } return;
    }
    this.crouching = !!inp.crouch && !this.swimming;
    const sprint = inp.sprint && !this.crouching && !this.swimming && this.stamina > 2 && inp.fwd > 0.1;
    this.stamina = Math.max(0, Math.min(100, this.stamina + (sprint ? -9 : 14) * dt));   // ~11 s of sprinting, refills in ~7 s
    if (this.health < 50) this.health = Math.min(50, this.health + 1.5 * dt);           // GTA-style regen to half
    this.yaw -= inp.turn * TURN * dt;
    const want = (sprint ? RUN : this.swimming ? 1.9 : this.crouching ? WALK * 0.55 : WALK) * Math.max(-0.6, Math.min(1, inp.fwd)), side = WALK * inp.strafe;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const tx = fx * want - fz * side, tz = fz * want + fx * side;
    const k = 1 - Math.exp(-(this.grounded ? 12 : 1.5) * dt);   // grippy on the ground, little air control
    this.vx += (tx - this.vx) * k; this.vz += (tz - this.vz) * k;
    const ox = this.pos.x, oz = this.pos.z, oy = this.pos.y;
    this.pos.x += this.vx * dt; this.pos.z += this.vz * dt;
    // water: deeper than 1.1 m = swim at the surface (no fall damage, slower, stamina drains while sprinting is impossible)
    { const wy = this.world.waterAt(this.pos.x, this.pos.z), th = this.world.calculateRawTerrainHeight(this.pos.x, this.pos.z);
      const was = this.swimming, w = this.world, px = this.pos.x, pz = this.pos.z;
      // lakes and rivers have no modelled bed: swim anywhere that is water at least ~1.5 m from the bank (or deeper than 1.1 m)
      this.swimming = wy !== null && (wy - th > 1.1 || (w.waterAt(px + 1.5, pz) !== null && w.waterAt(px - 1.5, pz) !== null && w.waterAt(px, pz + 1.5) !== null && w.waterAt(px, pz - 1.5) !== null));
      if (this.swimming) { this.pos.y = THREE.MathUtils.damp(this.pos.y, (wy as number) - 0.12, 8, dt); this.vy = 0; this.grounded = false; this.peakY = this.pos.y;
        this.world.collision.pushCircle(this.pos, R, this.pos.y); this.speed = Math.hypot(this.pos.x - ox, this.pos.z - oz) / Math.max(1e-4, dt); this.phase += this.speed * dt * 3; this.quat.setFromAxisAngle(this.yAxis, this.yaw); return; }
      if (was) { this.grounded = false; this.peakY = this.pos.y; } }
    // ground: walk up kerbs and steps, fall off ledges
    let g = this.world.groundHeightAt(this.pos.x, this.pos.z, oy + STEP_UP);
    if (g > oy + STEP_UP && this.grounded) {   // a wall-high step: blocked, unless it is a ledge we can mantle (jump while walking at it)
      const ax = this.pos.x + fx * 0.5, az = this.pos.z + fz * 0.5, top = this.world.groundHeightAt(ax, az, oy + 2.3);
      if (inp.jump && inp.fwd > 0.2 && top - oy <= 2.1 && top > oy + STEP_UP) { this.climbT = 0.75; this.climbFrom.set(ox, oy, oz); this.climbTo.set(ax, top, az); this.vx = this.vz = 0; this.vy = 0; this.grounded = true; this.pos.set(ox, oy, oz); return; }
      this.pos.x = ox; this.pos.z = oz; g = this.world.groundHeightAt(ox, oz, oy + STEP_UP);
    }   // a wall-high step: blocked
    if (inp.jump && this.grounded) {
      if (this.leanWall && inp.fwd > 0.3 && !this.crouching) { this.vy = 10.5; this.vx = fx * 3.2; this.vz = fz * 3.2; this.vaults++; }   // vault a fence / low wall
      else this.vy = JUMP_V;
      this.grounded = false;
    }
    this.vy -= GRAV * dt; this.pos.y += this.vy * dt;
    if (!this.grounded) this.peakY = Math.max(this.peakY, this.pos.y);
    if (this.pos.y <= g) {
      if (!this.grounded) { const drop = this.peakY - g; if (drop > 3.5) { this.hurt((drop - 3.5) * 14); this.downT = Math.min(3, 0.6 + drop * 0.15); } }   // fall damage past ~3.5 m
      this.pos.y = g; this.vy = 0; this.grounded = true; this.peakY = g;
    } else if (this.pos.y > g + 0.08) { if (this.grounded) this.peakY = this.pos.y; this.grounded = false; }
    const hitW = this.world.collision.pushCircle(this.pos, R, this.pos.y);
    this.leanWall = hitW || this.world.collision.pushCircle({ x: this.pos.x, z: this.pos.z }, R + 0.2, this.pos.y);   // touching or within 20 cm
    this.inCover = this.leanWall && this.crouching;   // crouch against a wall/prop = cover (incoming fire -65%)
    for (const c of cars) if (OnFoot.pushBox(this.pos, R, c)) {
      const sp = Math.hypot(c.vx, c.vz);
      if (sp > 3 && this.downT <= 0) { this.hurt(sp * 4.5); this.downT = 2.5; this.vx = c.vx * 0.8; this.vz = c.vz * 0.8; this.vy = Math.min(6, sp * 0.3); this.grounded = false; }   // run over: thrown along the car's path
    }
    this.speed = Math.hypot(this.pos.x - ox, this.pos.z - oz) / Math.max(1e-4, dt);
    this.phase += this.speed * dt * (this.speed > 3 ? 2.3 : 3.6);
    this.quat.setFromAxisAngle(this.yAxis, this.yaw);
  }

  /** Take damage; at 0 the player "wastes" and respawns (handled by the app via `wasted`). */
  hurt(n: number): void { if (this.inCover) n *= 0.35; this.health = Math.max(0, this.health - n); if (!this.health) this.wasted = true; }
  wasted = false;
  /** Mantle / vault state and counters. */
  inCover = false; private tumble = 0; climbT = 0; climbs = 0; vaults = 0; private leanWall = false; private climbFrom = new THREE.Vector3(); private climbTo = new THREE.Vector3();

  /** Circle out of an oriented car box. */
  static pushBox(p: { x: number; z: number }, r: number, c: CarBody): boolean {
    const s = Math.sin(c.yaw), co = Math.cos(c.yaw), dx = p.x - c.x, dz = p.z - c.z;
    const lx = dx * co - dz * s, lz = dx * s + dz * co;   // local: z along the car
    const qx = Math.max(-c.hw, Math.min(c.hw, lx)), qz = Math.max(-c.hl, Math.min(c.hl, lz));
    let nx = lx - qx, nz = lz - qz, d = Math.hypot(nx, nz);
    if (d >= r) return false;
    if (d < 1e-5) {   // centre inside: leave by the nearest side
      const ex = c.hw - Math.abs(lx), ez = c.hl - Math.abs(lz);
      if (ex < ez) { nx = Math.sign(lx) || 1; nz = 0; d = -ex; } else { nx = 0; nz = Math.sign(lz) || 1; d = -ez; }
    } else { nx /= d; nz /= d; }
    const push = r - d, wx = nx * co + nz * s, wz = -nx * s + nz * co;
    p.x += wx * push; p.z += wz * push; return true;
  }

  /** Draw the character (call once per frame). */
  draw(): void {
    if (!this.active) return;
    const amount = Math.min(1, this.speed / 1.4);
    if (this.downT > 0) {   // ragdoll-lite: tumble while airborne/sliding, lie flat, then push up to standing over the last 0.7 s
      const air = !this.grounded, slide = Math.hypot(this.vx, this.vz);
      if (air || slide > 1) this.tumble += (6 + slide) * 0.016; else this.tumble *= 0.85;
      const up = Math.min(1, this.downT / 0.7), pitch = Math.PI / 2 * up + Math.sin(this.tumble) * 0.5 * up, roll = Math.cos(this.tumble * 0.7) * 0.6 * up;
      // the V-Me body itself tumbles (pivot at the feet); the capsule is only a stand-in until the model has loaded
      const sh = this.avatar.place([{ id: 0, x: this.pos.x, y: this.pos.y + 0.12 * up, z: this.pos.z, yaw: this.yaw, phase: 0, amount: 0, rx: -pitch, rz: roll }]);
      this.stand.visible = !sh.has(0); this.stand.position.set(this.pos.x, this.pos.y + 0.3 + 0.56 * (1 - up), this.pos.z); this.stand.rotation.set(pitch, this.yaw, roll, 'YXZ'); return;
    }
    if (this.swimming) {   // face-down at the surface, slow leg kick
      const sh = this.avatar.place([{ id: 0, x: this.pos.x, y: this.pos.y - 0.1, z: this.pos.z, yaw: this.yaw, phase: this.phase, amount: 0.4, rx: -Math.PI / 2 }]);
      this.stand.visible = !sh.has(0); this.stand.position.set(this.pos.x, this.pos.y + 0.05, this.pos.z); this.stand.rotation.set(Math.PI / 2, this.yaw, 0, 'YXZ'); return;
    }
    const shown = this.avatar.place([{ id: 0, x: this.pos.x, y: this.pos.y, z: this.pos.z, yaw: this.yaw, phase: this.phase, amount }]);
    this.stand.visible = !shown.has(0);
    if (this.stand.visible) { this.stand.position.set(this.pos.x, this.pos.y + 0.86, this.pos.z); this.stand.rotation.set(this.grounded ? 0 : 0.2, this.yaw, 0, 'YXZ'); }
  }
}
