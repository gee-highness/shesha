import * as THREE from 'three';
import type { WorldBuilder } from './world-builder';
import type { CarBody } from '../physics/collision';

/** Goods train on the longest real rail line: locomotive + wagons, shuttles end to end. Solid for cars (ids 9000+), horn near crossings. */
const WAGONS = 6, WL = 13, GAP = 1.2, SPEED = 14;
export class Train {
  readonly group = new THREE.Group();
  private pts: number[] = []; private cum: number[] = []; private len = 0; private s = 40; private dir = 1;
  private cars: THREE.Group[] = []; private bodiesOut: CarBody[] = [];
  public horn = false;
  /** Boom barriers at the level crossings the train passes: lower (with a flashing red lamp) while a car is within 55 m. */
  private gates: { x: number; z: number; arms: THREE.Group[]; lamps: THREE.Mesh[]; t: number; closed: boolean; polys: { i: number; y0: number; y1: number }[]; blocking: boolean }[] = [];
  private buildGates(scene: THREE.Scene): void {
    const seen: number[][] = []; const white = new THREE.MeshStandardMaterial({ color: 0xf2f2f2 }), red = new THREE.MeshStandardMaterial({ color: 0xc0392b });
    for (const [x, z, ang, rw] of this.w.levelCrossings) {
      if (seen.some((q) => Math.hypot(q[0] - x, q[1] - z) < 14)) continue; seen.push([x, z]);
      let d = 1e9; for (let i = 0; i < this.pts.length; i += 2) d = Math.min(d, Math.hypot(this.pts[i] - x, this.pts[i + 1] - z)); if (d > 25) continue;   // only crossings on the train's own line
      const tx = Math.sin(ang), tz = Math.cos(ang), nx = -tz, nz = tx, arms: THREE.Group[] = [], lamps: THREE.Mesh[] = [], polys: { i: number; y0: number; y1: number }[] = [];
      for (const side of [-1, 1]) {
        const L = rw / 2 + 0.6, px = x + tx * 5.2 * side + nx * (rw / 2 + 1.3), pz = z + tz * 5.2 * side + nz * (rw / 2 + 1.3), g = new THREE.Group();
        // hinged at the post; the arm points across the road (towards -n) when down
        for (let k = 0; k < 4; k++) { const seg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, L / 4), k % 2 ? red : white); seg.position.set(0, 0, (-(k + 0.5) * L) / 4); g.add(seg); }
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0x000000 })); lamp.position.set(0, 0.2, -L); g.add(lamp);
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.0, 0.14), white); post.position.set(px, this.w.groundHeightAt(px, pz) + 0.5, pz); scene.add(post); this.w.collision.addCircle(px, pz, 0.14);
        g.position.set(px, this.w.groundHeightAt(px, pz) + 1.0, pz); g.rotation.y = Math.atan2(-nx, -nz); g.userData['up'] = 1;
        { // the lowered boom is solid: a thin slab from the post across the carriageway, switched on only while down
          const y0 = this.w.groundHeightAt(px, pz) + 0.3, ex = px - nx * L, ez = pz - nz * L, hw = 0.12;
          if (this.w.collision.addPolygon([px + tx * hw, pz + tz * hw, ex + tx * hw, ez + tz * hw, ex - tx * hw, ez - tz * hw, px - tx * hw, pz - tz * hw], y0, y0 + 1.2, false, true)) { const i = this.w.collision.lastPoly(); this.w.collision.setPolyActive(i, false, y0, y0 + 1.2); polys.push({ i, y0, y1: y0 + 1.2 }); }
        } g.rotation.x = 1.35; scene.add(g); arms.push(g); lamps.push(lamp);
      }
      this.gates.push({ x, z, arms, lamps, t: 0, closed: false, polys, blocking: false });
    }
  }
  constructor(scene: THREE.Scene, private w: WorldBuilder, rails: { p: number[] }[]) {
    const b = w.meta.bounds, inside = (x: number, z: number) => x > b[0] && x < b[1] && z > b[2] && z < b[3];
    let best: number[] | null = null, bl = 0;
    for (const r of rails) { const p = r.p; let L = 0, ok = 0; for (let i = 0; i + 3 < p.length; i += 2) { L += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) / 10; if (inside(p[i] / 10, p[i + 1] / 10)) ok++; } if (ok > p.length / 4 && L > bl) { bl = L; best = p; } }
    if (!best || bl < 500) return;
    for (let i = 0; i < best.length; i += 2) { const x = best[i] / 10, z = best[i + 1] / 10; if (!inside(x, z) && this.pts.length) break; if (inside(x, z)) this.pts.push(x, z); }
    this.cum = [0]; for (let i = 2; i < this.pts.length; i += 2) this.cum.push(this.cum[this.cum.length - 1] + Math.hypot(this.pts[i] - this.pts[i - 2], this.pts[i + 1] - this.pts[i - 1]));
    this.len = this.cum[this.cum.length - 1]; if (this.len < 500) { this.pts = []; return; }
    const M = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, metalness: 0.3 });
    const mk = (L: number, h: number, col: number, loco: boolean): THREE.Group => {
      const g = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(2.8, h, L), M(col)); body.position.y = 1.2 + h / 2; body.castShadow = true; g.add(body);
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.5, L), M(0x222222)); base.position.y = 0.75; g.add(base);
      if (loco) { const cab = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.2, 3.2), M(0x1d3f7a)); cab.position.set(0, 1.2 + h + 0.6, L / 2 - 2.2); g.add(cab); const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.1), new THREE.MeshStandardMaterial({ color: 0xfff2c0, emissive: 0xfff2c0, emissiveIntensity: 2 })); lamp.position.set(0, 2.6, L / 2 + 0.05); g.add(lamp); }
      return g;
    };
    this.cars.push(mk(17, 2.2, 0xc0392b, true));
    for (let i = 0; i < WAGONS; i++) this.cars.push(mk(WL, 2.6, [0x6b4a2a, 0x3d5a80, 0x8d8d8d][i % 3], false));
    for (const c of this.cars) { this.group.add(c); this.bodiesOut.push({ id: 9000 + this.bodiesOut.length, x: 0, z: 0, yaw: 0, hl: (c === this.cars[0] ? 17 : WL) / 2, hw: 1.5, vx: 0, vz: 0, w: 0, mass: 4e5 }); }
    scene.add(this.group);
    this.buildGates(scene);
  }
  get ready(): boolean { return this.pts.length > 0; }
  /** x,z,heading at arc length s along the line. */
  private at(s: number): [number, number, number] {
    let i = 0; while (i + 1 < this.cum.length - 1 && this.cum[i + 1] < s) i++;
    const x0 = this.pts[i * 2], z0 = this.pts[i * 2 + 1], x1 = this.pts[i * 2 + 2], z1 = this.pts[i * 2 + 3], L = Math.hypot(x1 - x0, z1 - z0) || 1, t = Math.min(1, Math.max(0, (s - this.cum[i]) / L));
    return [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, Math.atan2(x1 - x0, z1 - z0)];
  }
  update(dt: number, px: number, pz: number): void {
    if (!this.ready) return;
    this.s += this.dir * SPEED * dt; if (this.s > this.len - 130) this.dir = -1; else if (this.s < 130) this.dir = 1;
    let off = 0, near = 1e9;
    this.cars.forEach((c, k) => {
      const L = k === 0 ? 17 : WL, centre = this.s - this.dir * (off + L / 2); off += L + GAP;
      const [x, z, yaw] = this.at(Math.min(this.len - 1, Math.max(1, centre))), a = this.dir > 0 ? yaw : yaw + Math.PI;
      const y = this.w.groundHeightAt(x, z, undefined);
      c.position.set(x, y, z); c.rotation.y = a + (k === 0 ? 0 : 0);
      if (k === 0 && this.dir < 0) c.rotation.y = a;
      const bd = this.bodiesOut[k]; bd.x = x; bd.z = z; bd.yaw = a; bd.vx = Math.sin(a) * SPEED; bd.vz = Math.cos(a) * SPEED;
      near = Math.min(near, Math.hypot(x - px, z - pz));
    });
    this.group.visible = near < 900 || true;
    this.horn = near < 120; this.nearest_ = near;
    let bell = 1e9;
    for (const g of this.gates) {
      if (Math.hypot(g.x - px, g.z - pz) > 500) continue;
      const closed = this.bodiesOut.some((b) => Math.hypot(b.x - g.x, b.z - g.z) < 55); g.closed = closed; g.t += dt;
      { const down = (g.arms[0]?.userData['up'] as number) < 0.5 && closed; if (down !== g.blocking) { g.blocking = down; for (const p of g.polys) this.w.collision.setPolyActive(p.i, down, p.y0, p.y1); } }
      if (closed) bell = Math.min(bell, Math.hypot(g.x - px, g.z - pz));
      for (let i = 0; i < g.arms.length; i++) {
        const a = g.arms[i], up = (a.userData['up'] as number) + ((closed ? 0 : 1) - (a.userData['up'] as number)) * Math.min(1, dt * 1.4); a.userData['up'] = up; a.rotation.x = up * 1.35;
        const on = closed && Math.floor(g.t * 2 + i) % 2 === 0, m = g.lamps[i].material as THREE.MeshStandardMaterial; m.emissive.setHex(on ? 0xff2010 : 0x000000); m.emissiveIntensity = on ? 3 : 0;
      }
    }
    this.bellDist = bell;
  }
  /** Distance to the nearest closed crossing (bell audio), 1e9 when none. */
  bellDist = 1e9;
  /** Distance from the player to the closest car as of the last update. */
  nearest_ = 1e9;
  /** Distance a car at (x,z) heading (hx,hz) may still travel before a lowered boom barrier (traffic AI stops there), or null. */
  stopDistance(x: number, z: number, hx: number, hz: number): number | null {
    let best: number | null = null;
    for (const g of this.gates) {
      if (!g.closed) continue; const rx = g.x - x, rz = g.z - z, ahead = rx * hx + rz * hz, side = Math.abs(-rx * hz + rz * hx);
      if (ahead > 0 && ahead < 45 && side < 7 && (best === null || ahead - 7 < best)) best = ahead - 7;
    }
    return best;
  }
  bodies(): CarBody[] { return this.ready ? this.bodiesOut : []; }
  /** Distance from the player to the nearest car, for tests. */
  nearest(px: number, pz: number): number { return this.bodiesOut.reduce((m, b) => Math.min(m, Math.hypot(b.x - px, b.z - pz)), 1e9); }
}
