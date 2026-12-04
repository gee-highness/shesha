import * as THREE from 'three';
import type { WorldBuilder } from './world-builder';
import type { RoadGraph } from '../road-graph';
import type { CarBody } from '../physics/collision';
import { makeCar } from './car-gen';

export type Crime = 'carjack' | 'runover' | 'shots' | 'shot-person' | 'ram-police' | 'shot-police';
const CRIME_STARS: Record<Crime, number> = { carjack: 1, runover: 1, shots: 1, 'shot-person': 2, 'ram-police': 1, 'shot-police': 3 };

interface Unit { obj: THREE.Group; bar: THREE.Mesh[]; x: number; y: number; z: number; yaw: number; speed: number; pts: number[]; i: number; repath: number; stun: number; active: boolean; hp: number; fireT: number; stuck: number; sx: number; sz: number }
export interface Target { x: number; z: number; vx: number; vz: number; onFoot: boolean }

const MAX_UNITS = 6, VMAX = [0, 16, 22, 27, 31, 35];

/**
 * Wanted level + police pursuit (M5 v1).
 * - Crimes raise heat only when somebody sees them (a pedestrian within 40 m or a unit within 90 m) — GTA VI-style witnesses.
 * - Units (Royal Eswatini Police cars) spawn on roads out of sight, route over the OSM road graph, then close in directly and ram.
 *   They are solid boxes for the player's car (ids 4000+), lose speed when rammed and are knocked out after enough hits.
 * - Escape: break line of sight (no unit within the search radius) for long enough at the current stars; stars fall one at a time.
 * - Busted: on foot with a unit stopped beside you, or your car pinned at a standstill, for a few seconds.
 */
export class Police {
  stars = 0; /** seconds out of sight (search phase) */ lost = 0; seen = false; busted = 0; bustT = 0;
  onEvent?: (e: 'stars' | 'busted' | 'escaped', n: number) => void;
  /** Officers shooting at a player on foot (damage per hit, called by the unit that fired). */
  onShot?: (dmg: number, x: number, z: number) => void;
  private units: Unit[] = []; private spawnT = 0; private repathK = 0; private flash = 0;
  private lastKnown = { x: 0, z: 0 }; private lastCrime: Partial<Record<Crime, number>> = {};
  private red = new THREE.MeshBasicMaterial({ color: 0xff2020 }); private blue = new THREE.MeshBasicMaterial({ color: 0x2050ff }); private off = new THREE.MeshBasicMaterial({ color: 0x222222 });

  /** Police helicopter (4+ stars): circles the player, sweeps a searchlight, and keeps the player 'seen' within 160 m. */
  private heli = new THREE.Group(); private rotor = new THREE.Group(); private hx = 0; private hz = 0; private hAng = 0; private heliOn = false; private heliSees = false;
  get helicopter(): boolean { return this.heliOn; }
  private buildHeli(): void {
    const dark = new THREE.MeshStandardMaterial({ color: 0x20262e, roughness: 0.6 }), white = new THREE.MeshStandardMaterial({ color: 0xe8ecf0, roughness: 0.5 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.9, 5), white); body.position.y = 0; this.heli.add(body);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.2, 1.6), new THREE.MeshStandardMaterial({ color: 0x4a6a88, roughness: 0.2, metalness: 0.4 })); glass.position.set(0, 0.2, 2.4); this.heli.add(glass);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 5.5), dark); tail.position.set(0, 0.3, -5); this.heli.add(tail);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.6, 0.9), dark); fin.position.set(0, 1.0, -7.4); this.heli.add(fin);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.6, 6), dark); mast.position.y = 1.2; this.heli.add(mast);
    for (const r of [0, Math.PI / 2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(11, 0.05, 0.28), dark); b.rotation.y = r; this.rotor.add(b); }
    this.rotor.position.y = 1.55; this.heli.add(this.rotor);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(9, 1, 20, 1, true).translate(0, -0.5, 0), new THREE.MeshBasicMaterial({ color: 0xfff2c0, transparent: true, opacity: 0.16, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    beam.name = 'beam'; beam.position.y = -0.8; this.heli.add(beam);
    this.heli.visible = false; this.scene.add(this.heli);
  }
  private flyHeli(dt: number, t: Target): void {
    const want = this.stars >= 4;
    if (want && !this.heliOn) { this.heliOn = true; this.hAng = Math.random() * 6.28; this.hx = t.x + Math.cos(this.hAng) * 400; this.hz = t.z + Math.sin(this.hAng) * 400; this.heli.visible = true; }
    if (!want && this.heliOn) { this.hx += 40 * dt; this.hz += 40 * dt; if (Math.hypot(this.hx - t.x, this.hz - t.z) > 500) { this.heliOn = false; this.heli.visible = false; } }
    if (!this.heliOn) return;
    this.hAng += dt * 0.35; const tx = want ? t.x + Math.cos(this.hAng) * 55 : this.hx, tz = want ? t.z + Math.sin(this.hAng) * 55 : this.hz;
    const dx = tx - this.hx, dz = tz - this.hz, d = Math.hypot(dx, dz) || 1, sp = Math.min(45, d * 1.2) * (want ? 1 : 0); this.hx += (dx / d) * sp * dt; this.hz += (dz / d) * sp * dt;
    const gy = this.world.groundHeightAt(this.hx, this.hz, undefined), alt = gy + 55; this.heli.position.set(this.hx, alt, this.hz);
    this.heli.rotation.y = Math.atan2(dx, dz); this.rotor.rotation.y += dt * 40;
    const beam = this.heli.getObjectByName('beam')!, ty = this.world.groundHeightAt(t.x, t.z, undefined);
    const h = alt - 0.8 - ty; beam.scale.set(1, Math.max(5, h), 1);
    this.heli.updateMatrixWorld(); const loc = new THREE.Vector3(t.x, ty, t.z); this.heli.worldToLocal(loc);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), loc.sub(beam.position).normalize());
    if (want && Math.hypot(this.hx - t.x, this.hz - t.z) < 160) this.heliSees = true;
  }

  constructor(private scene: THREE.Scene, private world: WorldBuilder, private graph: () => RoadGraph | undefined) {
    this.buildHeli();
    for (let i = 0; i < MAX_UNITS + 4; i++) {
      const obj = makeCar('police', [0.96, 0.96, 0.95]); obj.visible = false; scene.add(obj);
      const size = (obj.userData['size'] as { L: number; W: number; H?: number } | undefined) ?? { L: 4.6, W: 1.8 };
      const bar: THREE.Mesh[] = [];
      for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.22), this.off); m.position.set(s * 0.25, (size.H ?? 1.45) + 0.06, -0.1); obj.add(m); bar.push(m); }
      this.units.push({ obj, bar, x: 0, y: 0, z: 0, yaw: 0, speed: 0, pts: [], i: 0, repath: 0, stun: 0, active: false, hp: 100, fireT: 1, stuck: 0, sx: 0, sz: 0 });
    }
  }

  /** Report a crime at (x, z). `witnessed` = somebody saw it (the caller checks pedestrians; nearby units always see). */
  crime(c: Crime, x: number, z: number, witnessed: boolean): void {
    if (this.flash - (this.lastCrime[c] ?? -99) < 4) return;   // one report per kind of crime every few seconds
    const unitSees = this.units.some((u) => u.active && Math.hypot(u.x - x, u.z - z) < 90);
    if (!witnessed && !unitSees) return;
    const before = this.stars;
    this.stars = Math.min(5, Math.max(this.stars, 0) + CRIME_STARS[c] * (before === 0 ? 1 : 0.5));
    this.stars = Math.ceil(this.stars - 0.01);
    this.lastKnown = { x, z }; this.lost = 0; this.lastCrime[c] = this.flash;
    if (this.stars !== before) this.onEvent?.('stars', this.stars);
  }

  clear(): void { this.heliOn = false; this.heli.visible = false; this.stars = 0; this.lost = 0; this.bustT = 0; for (const u of this.units) { u.active = false; u.obj.visible = false; } }

  /** How long out of sight clears a star. */
  private get escapeTime(): number { return 10 + this.stars * 4; }
  private get searchR(): number { return 70 + this.stars * 25; }

  update(dt: number, t: Target): void {
    this.flash += dt; this.heliSees = false; this.flyHeli(dt, t);
    if (this.stars <= 0) { for (const u of this.units) if (u.active && Math.hypot(u.x - t.x, u.z - t.z) > 250) { u.active = false; u.obj.visible = false; } this.drive(dt, t, false); return; }
    // search: is the player seen by any unit?
    let nearest = 1e9; for (const u of this.units) if (u.active && u.stun <= 0) nearest = Math.min(nearest, Math.hypot(u.x - t.x, u.z - t.z));
    this.seen = nearest < this.searchR || this.heliSees;
    if (this.seen) { this.lost = 0; this.lastKnown = { x: t.x, z: t.z }; }
    else {
      this.lost += dt;
      if (this.lost > this.escapeTime) { this.stars--; this.lost = 0; this.onEvent?.(this.stars ? 'stars' : 'escaped', this.stars); if (!this.stars) return; }
    }
    // spawn units up to the heat level
    const want = Math.min(MAX_UNITS, [0, 1, 2, 3, 4, 6][this.stars]);
    this.spawnT -= dt; this.blockT -= dt; if (this.blockT <= 0) { this.blockT = 22; if (this.stars >= 3) this.roadblock(t); }
    if (this.spawnT <= 0 && this.units.filter((u) => u.active && u.stun < 1e8).length < want) { this.spawnT = 4; this.spawn(t); }
    this.drive(dt, t, true);
    // busted
    const pinned = this.units.some((u) => u.active && u.stun <= 0 && Math.hypot(u.x - t.x, u.z - t.z) < (t.onFoot ? 7.5 : 8) && u.speed < 3) && Math.hypot(t.vx, t.vz) < (t.onFoot ? 2.5 : 0.6);
    this.bustT = pinned ? this.bustT + dt : Math.max(0, this.bustT - dt * 2);
    if (this.bustT > (t.onFoot ? 2.5 : 4)) { this.busted++; this.onEvent?.('busted', this.stars); this.clear(); }
  }

  private blockT = 12; roadblocks = 0;
  /** Roadblock (3+ stars, player in a car): two police cars parked across the road ~200 m ahead; they stay as solid obstacles. */
  private roadblock(t: Target): void {
    const sp = Math.hypot(t.vx, t.vz); if (t.onFoot || sp < 8) return;
    const hx = t.vx / sp, hz = t.vz / sp, gx = t.x + hx * Math.min(260, Math.max(170, sp * 7)), gz = t.z + hz * Math.min(260, Math.max(170, sp * 7));
    let best: { x: number; z: number; yaw: number; d: number } | null = null;
    for (const wi of this.world.waysNear(gx, gz, 90)) { const w = this.world.roadWays[wi]; if (w.u || w.c > 6 || w.p.length < 4) continue;
      for (let k = 0; k + 1 < w.p.length / 2; k++) { const x = w.p[k * 2] / 10, z = w.p[k * 2 + 1] / 10, d = Math.hypot(x - gx, z - gz), x1 = w.p[k * 2 + 2] / 10, z1 = w.p[k * 2 + 3] / 10;
        if ((!best || d < best.d) && Math.hypot(x1 - x, z1 - z) > 3 && Math.hypot(x - t.x, z - t.z) > 120) best = { x, z, yaw: Math.atan2(x1 - x, z1 - z), d }; } }
    if (!best || best.d > 90) return;
    const free = this.units.filter((q) => !q.active); if (free.length < 2) return;
    [-1, 1].forEach((side, n) => { const u = free[n], px = Math.cos(best!.yaw), pz = -Math.sin(best!.yaw);
      u.x = best!.x + px * side * 2.3; u.z = best!.z + pz * side * 2.3; u.y = this.world.groundHeightAt(u.x, u.z); u.yaw = best!.yaw + Math.PI / 2 + side * 0.25; u.speed = 0; u.pts = []; u.i = 0; u.stun = 1e9; u.hp = 0; u.stuck = 0; u.sx = u.x; u.sz = u.z;
      u.active = true; u.obj.visible = true; u.obj.position.set(u.x, u.y, u.z); u.obj.rotation.set(0, u.yaw, 0); });
    this.roadblocks++;
  }

  private spawn(t: Target): void {
    const u = this.units.find((q) => !q.active); if (!u) return;
    const ways = this.world.waysNear(t.x, t.z, 380);
    for (let tries = 0; tries < 30 && ways.length; tries++) {
      const w = this.world.roadWays[ways[Math.floor(Math.random() * ways.length)]]; if (w.u || w.c > 6) continue;
      const k = Math.floor(Math.random() * (w.p.length / 2)), x = w.p[k * 2] / 10, z = w.p[k * 2 + 1] / 10, d = Math.hypot(x - t.x, z - t.z);
      if (d < 140 || d > 380) continue;
      u.x = x; u.z = z; u.y = this.world.groundHeightAt(x, z); u.yaw = Math.atan2(t.x - x, t.z - z); u.speed = 8; u.pts = []; u.i = 0; u.repath = 0; u.stun = 0; u.hp = 100; u.stuck = 0; u.sx = x; u.sz = z;
      u.active = true; u.obj.visible = true; return;
    }
  }

  private drive(dt: number, t: Target, chase: boolean): void {
    const g = this.graph(), on = Math.floor(this.flash * 4) % 2 === 0;
    this.repathK = (this.repathK + 1) % MAX_UNITS;
    this.units.forEach((u, k) => {
      if (!u.active) return;
      u.bar[0].material = chase ? (on ? this.red : this.off) : this.off; u.bar[1].material = chase ? (on ? this.off : this.blue) : this.off;
      if (u.stun >= 1e8) { if (Math.hypot(u.x - t.x, u.z - t.z) > 380) { u.active = false; u.obj.visible = false; } return; }   // wrecked / roadblock: stays put as an obstacle
      if (u.stun > 0) { u.stun -= dt; u.speed = Math.max(0, u.speed - 12 * dt); }
      const gx = chase ? (this.seen ? t.x : this.lastKnown.x) : u.x + Math.sin(u.yaw) * 50, gz = chase ? (this.seen ? t.z : this.lastKnown.z) : u.z + Math.cos(u.yaw) * 50;
      const d = Math.hypot(gx - u.x, gz - u.z);
      // far away: follow the road graph (re-routed in turn, one unit per frame, every ~2 s); close: drive straight at the target
      u.repath -= dt;
      const n = u.pts.length / 2, endMoved = n ? Math.hypot(u.pts[n * 2 - 2] - gx, u.pts[n * 2 - 1] - gz) > 40 : true, spent = !n || u.i >= n - 1;
      if (g && chase && d > 45 && u.repath <= 0 && k === this.repathK && (endMoved || spent)) {
        const ax0 = u.x + Math.sin(u.yaw) * 15, az0 = u.z + Math.cos(u.yaw) * 15;   // route on from just ahead: keep going, never U-turn for a re-route
        const r1 = g.route(ax0, az0, gx, gz), r2 = g.route(u.x, u.z, gx, gz), r = !r1 ? r2 : !r2 ? r1 : r1.length <= r2.length * 1.3 ? r1 : r2;
        u.pts = r && r.length < d * 2 + 150 ? r.pts : []; u.repath = 3;   // an absurd detour (one-way loops): cut straight across instead
        // join the new route at its nearest point (not its first node, which may be behind): no U-turns on every re-route
        let bi = 0, bd = 1e18; for (let j = 0; j < u.pts.length / 2; j++) { const dd = (u.pts[j * 2] - u.x) ** 2 + (u.pts[j * 2 + 1] - u.z) ** 2; if (dd < bd) { bd = dd; bi = j; } } u.i = bi; }
      let ax = gx, az = gz;
      if (d > 45 && u.pts.length >= 4) {
        while (u.i + 1 < u.pts.length / 2 && Math.hypot(u.pts[u.i * 2] - u.x, u.pts[u.i * 2 + 1] - u.z) < Math.max(12, u.speed * 0.9)) u.i++;
        ax = u.pts[u.i * 2]; az = u.pts[u.i * 2 + 1];
      } else if (chase && !t.onFoot) { ax += t.vx * 0.6; az += t.vz * 0.6; }   // lead a moving car a little (ram)
      // from 2 stars, officers shoot at a player on foot (3+ stars: at a car too) when close and the unit is not stunned
      if (chase && this.seen && u.stun <= 0 && this.stars >= (t.onFoot ? 2 : 3) && d < 45) { u.fireT -= dt; if (u.fireT <= 0) { u.fireT = 1.1 + Math.random() * 0.8; if (Math.random() < 0.4) this.onShot?.(t.onFoot ? 7 + this.stars : 3, u.x, u.z); else this.onShot?.(0, u.x, u.z); } }
      const want = Math.atan2(ax - u.x, az - u.z);
      let dy = want - u.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      const turn = Math.min(2.2, 0.4 + u.speed * 0.12);
      u.yaw += Math.max(-turn * dt, Math.min(turn * dt, dy));
      const vmax = chase ? VMAX[this.stars] : 12;
      let vt = vmax * Math.max(0.25, 1 - Math.abs(dy) / 1.6);
      if (chase && t.onFoot) vt = Math.min(vt, Math.max(0, (d - 5) * 0.9));   // pull up beside a person on foot
      if (u.stun <= 0) u.speed += Math.max(-10 * dt, Math.min(6 * dt, vt - u.speed));
      const ox = u.x, oz = u.z;
      u.x += Math.sin(u.yaw) * u.speed * dt; u.z += Math.cos(u.yaw) * u.speed * dt;
      const p = { x: u.x, z: u.z };
      if (this.world.collision.pushCircle(p, 1.1, u.y)) { u.x = p.x; u.z = p.z; u.speed *= 0.97; }
      for (const o of this.units) if (o !== u && o.active) { const dx = u.x - o.x, dz = u.z - o.z, dd = Math.hypot(dx, dz); if (dd < 4 && dd > 1e-3) { u.x += (dx / dd) * (4 - dd) * 0.5; u.z += (dz / dd) * (4 - dd) * 0.5; } }
      const h = this.world.groundHeightAt(u.x, u.z, u.y + 1.2); u.y += Math.max(-0.5, Math.min(0.5, h - u.y));
      if (Math.hypot(u.x - ox, u.z - oz) > 5) { u.x = ox; u.z = oz; }
      u.obj.position.set(u.x, u.y, u.z); u.obj.rotation.set(0, u.yaw, 0);
      // wedged (in a wall, a dead end, an unroutable lane) for 5 s away from the player: drop out; a fresh unit spawns elsewhere
      u.stuck += dt; if (u.stuck > 5) { const moved = Math.hypot(u.x - u.sx, u.z - u.sz); u.stuck = 0; u.sx = u.x; u.sz = u.z; if (moved < 12 && d > 30 && u.stun < 1e8) { u.active = false; u.obj.visible = false; this.spawnT = Math.min(this.spawnT, 1); } }
    });
  }

  /** Units as oriented boxes for the player's collision solver. */
  bodies(): CarBody[] {
    const out: CarBody[] = [];
    this.units.forEach((u, i) => { if (!u.active) return; const z = (u.obj.userData['size'] as { L: number; W: number } | undefined) ?? { L: 4.6, W: 1.8 }; out.push({ id: 4000 + i, x: u.x, z: u.z, yaw: u.yaw, hl: z.L / 2, hw: z.W / 2, vx: Math.sin(u.yaw) * u.speed, vz: Math.cos(u.yaw) * u.speed, w: 0, mass: 1700 }); });
    return out;
  }
  /** Rammed / shot: slow down; enough damage knocks the unit out of the chase. Returns true if it was a police car. */
  hit(id: number, impact: number): void {
    const u = this.units[id - 4000]; if (!u?.active) return;
    u.speed = Math.max(0, u.speed - impact * 0.5); u.stun = Math.max(u.stun, Math.min(2.5, impact * 0.12)); u.hp -= impact * 3;
    if (u.hp <= 0) { u.stun = 1e9; u.speed = 0; for (const b of u.bar) b.material = this.off; }
  }
  /** A ray against the units (for gunfire). Returns [id, distance] or null. */
  ray(ox: number, oz: number, dx: number, dz: number, range: number): [number, number] | null {
    let best: [number, number] | null = null;
    this.units.forEach((u, i) => { if (!u.active) return; const rx = u.x - ox, rz = u.z - oz, t = rx * dx + rz * dz; if (t < 0 || t > range) return; if (Math.hypot(rx - dx * t, rz - dz * t) < 1.1 && (!best || t < best[1])) best = [4000 + i, t]; });
    return best;
  }
  /** Siren loudness 0..1 for the audio (nearest chasing unit). */
  siren(x: number, z: number): number { if (!this.stars) return 0; let n = 1e9; for (const u of this.units) if (u.active && u.stun < 1e8) n = Math.min(n, Math.hypot(u.x - x, u.z - z)); return Math.max(0, 1 - n / 260); }
  /** Positions of units with their lights on (chasing). */
  sirenPositions(): { x: number; z: number }[] { return this.stars ? this.units.filter((u) => u.active && u.stun < 1e8).map((u) => ({ x: u.x, z: u.z })) : []; }
  /** Doppler pitch ratio of the nearest siren for a listener at (x, z) moving at (vx, vz). */
  doppler(x: number, z: number, vx: number, vz: number): number {
    let best: Unit | null = null, bd = 1e9; for (const u of this.units) if (u.active && u.stun < 1e8) { const d = Math.hypot(u.x - x, u.z - z); if (d < bd) { bd = d; best = u; } }
    if (!best || bd < 1) return 1;
    const nx = (best.x - x) / bd, nz = (best.z - z) / bd;   // listener -> source
    const vsA = -(best.speed * (Math.sin(best.yaw) * nx + Math.cos(best.yaw) * nz)), vlT = vx * nx + vz * nz;   // source approaching speed, listener speed toward source
    return Math.max(0.8, Math.min(1.25, (343 + vlT) / (343 - vsA)));
  }
  /** Live (not wrecked) units, for aim lock-on. */
  targets(): { x: number; z: number }[] { return this.units.filter((u) => u.active && u.stun < 1e8).map((u) => ({ x: u.x, z: u.z })); }
  get activeUnits(): number { return this.units.filter((u) => u.active).length; }
}
