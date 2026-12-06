import * as THREE from 'three';
import type { WorldBuilder } from './world-builder';
import { PedAvatars } from './ped-avatars';
import type { CarBody } from '../physics/collision';

interface Ped { pts: number[]; cum: number[]; len: number; s: number; dir: number; speed: number; off: number; side: number; phase: number; dodge: number; active: boolean; y: number; sw: number; bob: number; x: number; z: number; yaw: number;
  /** knockdown: seconds left lying down (0 = upright), flight velocity, height above ground, fall angle (0..pi/2) and its direction */
  down: number; vx: number; vy: number; vz: number; h: number; fall: number; fallDir: number; spin: number; }

/** Pedestrians strolling the kerbside pavements near the player. Three instanced meshes (torso+head, two legs) = 3 draw calls. */
export class Pedestrians {
  private peds: Ped[] = [];
  private torso: THREE.InstancedMesh; private legL: THREE.InstancedMesh; private legR: THREE.InstancedMesh;
  private timer = 0; private count: number;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private v = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1);
  private static SHIRTS = [0xd9534f, 0x3b6ea5, 0xf0c05a, 0x4f9d69, 0xeeeeee, 0x8a4fa5, 0xe08a3c, 0x222222];

  private avatars: PedAvatars;
  constructor(scene: THREE.Scene, private world: WorldBuilder, count = 48) {
    this.count = count;
    this.avatars = new PedAvatars(scene, /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? 4 : 8); void this.avatars.load();
    const body = new THREE.BoxGeometry(0.42, 0.62, 0.26).translate(0, 1.18, 0);
    const head = new THREE.SphereGeometry(0.13, 7, 6).translate(0, 1.64, 0);
    const torsoGeo = mergeSimple([body, head]);
    const leg = new THREE.BoxGeometry(0.17, 0.86, 0.2).translate(0, -0.43, 0); // pivots at the hip
    const mat = new THREE.MeshStandardMaterial({ vertexColors: false, roughness: 0.85 });
    this.torso = new THREE.InstancedMesh(torsoGeo, mat, count);
    this.legL = new THREE.InstancedMesh(leg, new THREE.MeshStandardMaterial({ color: 0x2b3340, roughness: 0.9 }), count);
    this.legR = new THREE.InstancedMesh(leg, this.legL.material, count);
    for (const im of [this.torso, this.legL, this.legR]) { im.frustumCulled = false; im.count = 0; scene.add(im); }
    for (let i = 0; i < count; i++) this.torso.setColorAt(i, new THREE.Color(Pedestrians.SHIRTS[i % Pedestrians.SHIRTS.length]));
    for (let i = 0; i < count; i++) this.peds.push({ pts: [], cum: [], len: 0, s: 0, dir: 1, speed: 1.3, off: 3, side: 1, phase: Math.random() * 6, dodge: 0, active: false, y: 0, sw: 0, bob: 0, x: 0, z: 0, yaw: 0, down: 0, vx: 0, vy: 0, vz: 0, h: 0, fall: 0, fallDir: 0, spin: 0 });
  }

  /** Debug: active pedestrian positions. */
  debug(): number[][] { return this.peds.filter((p) => p.active).map((p) => [Math.round(p.x), Math.round(p.z), Math.round(p.yaw * 100) / 100]); }

  /** Standing people (for aim lock-on). */
  targets(): { x: number; z: number }[] { return this.peds.filter((q) => q.active && q.down <= 0).map((q) => ({ x: q.x, z: q.z })); }
  setCount(f: number): void { this.count = Math.max(0, Math.floor(this.peds.length * f)); }

  private spawn(p: Ped, px: number, pz: number): boolean {
    const near = this.world.waysNear(px, pz, 170);
    for (let tries = 0; tries < 12 && near.length; tries++) {
      const way = this.world.roadWays[near[Math.floor(Math.random() * near.length)]];
      if (way.c < 1 || way.c > 6 || way.u || way.dz || way.p.length < 6) continue;
      const pts: number[] = []; for (let i = 0; i < way.p.length; i += 2) pts.push(way.p[i] / 10, way.p[i + 1] / 10);
      const cum = [0]; for (let i = 2; i < pts.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
      const len = cum[cum.length - 1]; if (len < 15) continue;
      const s = Math.random() * len, off = way.w / 2 + (way.c <= 2 ? 1.5 : 1.15), side = Math.random() < 0.5 ? 1 : -1;
      const [x, z] = this.at(pts, cum, s, off * side); const d = Math.hypot(x - px, z - pz);
      if (d < 25 || d > 160 || !this.world.onPavement(x, z)) continue;
      Object.assign(p, { x, z, pts, cum, len, s, dir: Math.random() < 0.5 ? 1 : -1, speed: 1.1 + Math.random() * 0.7, off, side, dodge: 0, active: true, down: 0, h: 0, fall: 0 });
      return true;
    }
    return false;
  }

  private at(pts: number[], cum: number[], s: number, lat: number): [number, number, number, number] {
    let i = 1; while (i < cum.length - 1 && cum[i] < s) i++;
    const ax = pts[(i - 1) * 2], az = pts[(i - 1) * 2 + 1], bx = pts[i * 2], bz = pts[i * 2 + 1], seg = cum[i] - cum[i - 1] || 1, t = Math.max(0, Math.min(1, (s - cum[i - 1]) / seg));
    const tx = (bx - ax) / seg, tz = (bz - az) / seg;
    return [ax + (bx - ax) * t - tz * lat, az + (bz - az) * t + tx * lat, tx, tz];
  }

  /** People knocked down so far (debug / wanted level later). */
  public hits = 0;
  private static R = 0.3; private static MASS = 75;

  /**
   * Circle (person) vs oriented box (car). Returns the push-out normal (box -> person) and depth, or null.
   */
  private static touch(c: CarBody, x: number, z: number): { nx: number; nz: number; pen: number } | null {
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), rx = fz, rz = -fx, dx = x - c.x, dz = z - c.z;
    const u = dx * fx + dz * fz, v = dx * rx + dz * rz, R = Pedestrians.R;
    if (Math.abs(u) > c.hl + R || Math.abs(v) > c.hw + R) return null;
    const cu = Math.max(-c.hl, Math.min(c.hl, u)), cv = Math.max(-c.hw, Math.min(c.hw, v)), qu = u - cu, qv = v - cv, d = Math.hypot(qu, qv);
    if (d > 1e-4) { if (d >= R) return null; return { nx: (qu * fx + qv * rx) / d, nz: (qu * fz + qv * rz) / d, pen: R - d }; }
    const eu = c.hl - Math.abs(u), ev = c.hw - Math.abs(v);   // centre inside the box: leave by the nearest face
    return eu < ev ? { nx: fx * Math.sign(u || 1), nz: fz * Math.sign(u || 1), pen: eu + R } : { nx: rx * Math.sign(v || 1), nz: rz * Math.sign(v || 1), pen: ev + R };
  }

  /**
   * Cars vs people. A car moving into a person faster than a stroll knocks them down (thrown along the car's motion, tumbling),
   * slower it just shoves them aside. Returns the impulse (N s) the people put back into each car, keyed by body id.
   */
  private collide(cars: CarBody[]): Map<number, { jx: number; jz: number }> {
    const out = new Map<number, { jx: number; jz: number }>();
    for (const p of this.peds) {
      if (!p.active || p.h > 0.05) continue;
      for (const c of cars) {
        if (Math.abs(p.x - c.x) > c.hl + 1 || Math.abs(p.z - c.z) > c.hl + 1) continue;
        const t = Pedestrians.touch(c, p.x, p.z); if (!t) continue;
        const rvx = c.vx + c.w * (p.z - c.z) - p.vx, rvz = c.vz - c.w * (p.x - c.x) - p.vz;   // car surface velocity at the person, relative
        const vn = -(rvx * t.nx + rvz * t.nz);                                                // closing speed (car moving into the person)
        p.x += t.nx * t.pen; p.z += t.nz * t.pen;
        if (vn > 2.2) {
          const sp = Math.hypot(c.vx, c.vz), k = 1.15;                                        // thrown a little faster than the car, mostly forward
          p.vx = c.vx * k + t.nx * vn * 0.35; p.vz = c.vz * k + t.nz * vn * 0.35; p.vy = Math.min(7, 1.2 + sp * 0.28);
          p.down = 5 + Math.random() * 3; p.fallDir = Math.atan2(p.vx, p.vz); p.spin = (Math.random() - 0.5) * 6; p.h = 0.06; p.dodge = 0; this.hits++;
          const j = Pedestrians.MASS * vn * 1.1, prev = out.get(c.id) ?? { jx: 0, jz: 0 };
          out.set(c.id, { jx: prev.jx + t.nx * j, jz: prev.jz + t.nz * j });
        }
      }
    }
    return out;
  }

  /** A bullet along the ray (origin o, unit dir d, max range): the first upright person within 0.4 m of it is knocked down. Returns the hit distance or -1. */
  shoot(ox: number, oz: number, dx: number, dz: number, range: number): number {
    let best: Ped | null = null, bt = range;
    for (const p of this.peds) {
      if (!p.active || p.down > 0) continue;
      const rx = p.x - ox, rz = p.z - oz, t = rx * dx + rz * dz; if (t < 0 || t > bt) continue;
      if (Math.hypot(rx - dx * t, rz - dz * t) < 0.4) { best = p; bt = t; }
    }
    if (!best) return -1;
    best.vx = dx * 1.5; best.vz = dz * 1.5; best.vy = 1; best.down = 8 + Math.random() * 4; best.fallDir = Math.atan2(dx, dz); best.spin = (Math.random() - 0.5) * 3; best.h = 0.06; best.dodge = 0; this.shot++;
    return bt;
  }
  public shot = 0;
  /** People within r of a point who are upright (witnesses). */
  witnesses(x: number, z: number, r: number): number { let n = 0; for (const p of this.peds) if (p.active && p.down <= 0 && Math.hypot(p.x - x, p.z - z) < r) n++; return n; }
  /** Everyone within r scatters (runs away from the point). */
  panic(x: number, z: number, r: number): void { for (const p of this.peds) if (p.active && p.down <= 0 && Math.hypot(p.x - x, p.z - z) < r) { p.speed = 3.6; const t = this.at(p.pts, p.cum, p.s, 0); p.dir = ((p.x - x) * t[2] + (p.z - z) * t[3]) >= 0 ? 1 : -1; p.dodge = 0.5; } }

  /** Airborne / lying-down person: ballistic flight, ground friction, then stand back up and walk on. */
  private tumble(p: Ped, dt: number): void {
    const g = this.world.groundHeightAt(p.x, p.z, 1e3);
    if (p.down > 0) {
      p.vy -= 9.81 * dt; p.h += p.vy * dt; p.x += p.vx * dt; p.z += p.vz * dt; p.yaw += p.spin * dt * (p.h > 0 ? 1 : 0.1);
      if (p.h <= 0) { p.h = 0; p.vy = p.vy < -2 ? -p.vy * 0.25 : 0; const f = Math.max(0, 1 - dt * 4.5); p.vx *= f; p.vz *= f; p.spin *= f; }
      p.fall = Math.min(Math.PI / 2, p.fall + dt * 5);
      if (p.h === 0 && Math.hypot(p.vx, p.vz) < 0.3) p.down = Math.max(0, p.down - dt);
    } else p.fall = Math.max(0, p.fall - dt * 2.5);   // getting up
    p.y = g + p.h;
    if (p.down <= 0 && p.fall <= 0) {    // back on their feet: rejoin the nearest point of their pavement
      p.down = 0; p.vx = p.vz = p.vy = 0; p.h = 0; p.fall = 0;
      let best = 1e9, bs = p.s; for (let s = 0; s <= p.len; s += 1) { const [x, z] = this.at(p.pts, p.cum, s, p.off * p.side), d = (x - p.x) ** 2 + (z - p.z) ** 2; if (d < best) { best = d; bs = s; } }
      if (best > 30 * 30) p.active = false; p.s = bs; p.dodge = 0.6;
    }
  }

  /** Call every frame with the player's car position, velocity (m/s), and every car body (player first) for collisions. Returns impulses per car id. */
  update(dt: number, px: number, pz: number, vx: number, vz: number, cars: CarBody[] = []): Map<number, { jx: number; jz: number }> {
    const hitOut = this.collide(cars);
    this.timer += dt; const spawnNow = this.timer > 0.25; if (spawnNow) this.timer = 0;
    const speed = Math.hypot(vx, vz); let n = 0, spawned = 0; const near: { id: number; x: number; y: number; z: number; yaw: number; phase: number; amount: number; d: number }[] = [];
    const slots = Math.min(this.count, this.peds.length);
    for (let i = 0; i < slots; i++) {
      const p = this.peds[i];
      if (p.active) { const d = Math.hypot(p.x - px, p.z - pz); if (d > 190) p.active = false; }
      if (!p.active) { if (spawnNow && spawned < 2 && this.spawn(p, px, pz)) spawned++; else continue; }
      if (p.down > 0 || p.h > 0 || p.fall > 0) { this.tumble(p, dt); if (p.fall > 0 || p.h > 0) continue; }
      // dodge: step away from the road when a fast car is close
      const dx = p.x - px, dz = p.z - pz, d = Math.hypot(dx, dz);
      const threat = speed > 4 && d < 14 && (dx * vx + dz * vz) < 0 ? 1 : 0;
      p.dodge += ((threat ? 1.4 : 0) - p.dodge) * Math.min(1, dt * 3);
      if (p.speed > 2.0) p.speed = Math.max(1.3, p.speed - dt * 0.12);   // panic fades over ~20 s
      p.s += p.dir * p.speed * (1 + p.dodge * 1.4) * dt;
      if (p.s < 0 || p.s > p.len) { p.dir = -p.dir; p.s = Math.max(0, Math.min(p.len, p.s)); }
      const [x, z, tx, tz] = this.at(p.pts, p.cum, p.s, (p.off + p.dodge) * p.side);
      p.x = x; p.z = z; p.yaw = Math.atan2(tx * p.dir, tz * p.dir);
      const y = this.world.groundHeightAt(x, z, 1e3);
      p.phase += dt * p.speed * (1 + p.dodge) * 5.2; const sw = Math.sin(p.phase), bob = Math.abs(Math.cos(p.phase)) * 0.035;
      if (d < 45) near.push({ id: i, x, y, z, yaw: p.yaw, phase: p.phase, amount: Math.min(1, 0.75 + p.dodge * 0.4), d });
      p.y = y; p.sw = sw; p.bob = bob;
    }
    // V-Me characters for the nearest people (animated), the baked V-Me crowd for the rest
    near.sort((a, b) => a.d - b.d); const drawn = this.avatars.place(near.slice(0, this.avatars.size));
    if (this.avatars.ready && !this.avatars.crowd.length) this.avatars.buildCrowd(this.peds.length);
    const crowd = this.avatars.crowd;
    if (crowd.length) {
      for (const im of [this.torso, this.legL, this.legR]) im.count = 0;
      const cn = crowd.map(() => 0);
      for (let i = 0; i < slots; i++) {
        const p = this.peds[i]; if (!p.active || drawn.has(i)) continue; const ss = Math.sin(p.phase), k = (i % (crowd.length / PedAvatars.CROWD_POSES)) * PedAvatars.CROWD_POSES + (p.fall > 0 || p.speed < 0.2 || Math.abs(ss) < 0.3 ? 0 : ss > 0 ? 1 : 2);
        this.q.setFromEuler(this.e.set(0, p.yaw, 0));
        if (p.fall > 0) this.q.premultiply(new THREE.Quaternion().setFromAxisAngle(this.v.set(Math.cos(p.fallDir), 0, -Math.sin(p.fallDir)), p.fall));
        crowd[k].setMatrixAt(cn[k]++, this.m.compose(this.v.set(p.x, p.y + (p.fall > 0 ? 0.12 : p.bob * 0.6), p.z), this.q, this.one));
      }
      crowd.forEach((im, k) => { im.count = cn[k]; im.instanceMatrix.needsUpdate = true; });
      return hitOut;
    }
    for (let i = 0; i < slots; i++) {
      const p = this.peds[i]; if (!p.active || drawn.has(i)) continue; const { x, z, sw, bob } = p, y = p.y;
      if (p.fall > 0) {   // knocked down: whole figure pivots at the feet, falling along its flight direction
        this.q.setFromAxisAngle(this.v.set(Math.cos(p.fallDir), 0, -Math.sin(p.fallDir)), p.fall).multiply(new THREE.Quaternion().setFromEuler(this.e.set(0, p.yaw, 0)));
        this.torso.setMatrixAt(n, this.m.compose(this.v.set(x, y + 0.12, z), this.q, this.one));
        const hip = this.v.set(0, 0.86, 0).applyQuaternion(this.q).add(new THREE.Vector3(x, y + 0.12, z));
        this.legL.setMatrixAt(n, this.m.compose(hip, this.q, this.one)); this.legR.setMatrixAt(n, this.m.compose(hip, this.q, this.one));
        n++; continue;
      }
      this.q.setFromEuler(this.e.set(0, p.yaw, 0));
      this.torso.setMatrixAt(n, this.m.compose(this.v.set(x, y + bob, z), this.q, this.one));
      const hip = (side: number) => this.m.compose(this.v.set(x + Math.cos(p.yaw) * 0.11 * side, y + 0.86 + bob, z - Math.sin(p.yaw) * 0.11 * side), new THREE.Quaternion().setFromEuler(this.e.set(sw * 0.7 * -side, p.yaw, 0, 'YXZ')), this.one);
      this.legL.setMatrixAt(n, hip(1)); this.legR.setMatrixAt(n, hip(-1));
      n++;
    }
    for (const im of [this.torso, this.legL, this.legR]) { im.count = n; im.instanceMatrix.needsUpdate = true; }
    if (this.torso.instanceColor) this.torso.instanceColor.needsUpdate = true;
    return hitOut;
  }
}

function mergeSimple(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const parts = gs.map((g) => g.toNonIndexed()); let n = 0; for (const g of parts) n += g.attributes['position'].count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0;
  for (const g of parts) { pos.set(g.attributes['position'].array as Float32Array, o * 3); nor.set(g.attributes['normal'].array as Float32Array, o * 3); o += g.attributes['position'].count; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); return out;
}
