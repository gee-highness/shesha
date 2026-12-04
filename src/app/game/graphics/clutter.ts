import * as THREE from 'three';
import type { WorldBuilder } from './world-builder';
import type { CarBody } from '../physics/collision';

type Kind = 'bin' | 'bollard' | 'bench' | 'stall' | 'shelter' | 'crates' | 'post' | 'rock';
const CAP = 520;

function merge(parts: [THREE.BufferGeometry, number][]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = []; let o = 0; const c = new THREE.Color();
  for (const [g0, hex] of parts) { const g = g0.index ? g0 : g0; c.setHex(hex); const p = g.attributes['position'], n = g.attributes['normal'];
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(c.r, c.g, c.b); }
    for (const i of g.index ? g.index.array : Array.from({ length: p.count }, (_, k) => k)) idx.push(i + o); o += p.count; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); out.setIndex(idx); return out;
}
const B = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const GEO: Record<Exclude<Kind, "rock">, () => THREE.BufferGeometry> & Partial<Record<"rock", () => THREE.BufferGeometry>> = {
  bin: () => merge([[new THREE.CylinderGeometry(0.27, 0.23, 0.9, 10).translate(0, 0.45, 0), 0x3f6f4a], [new THREE.CylinderGeometry(0.29, 0.29, 0.06, 10).translate(0, 0.93, 0), 0x2a4a33]]),
  bollard: () => merge([[new THREE.CylinderGeometry(0.09, 0.09, 0.85, 8).translate(0, 0.42, 0), 0xe8c020], [new THREE.CylinderGeometry(0.092, 0.092, 0.14, 8).translate(0, 0.62, 0), 0x181818]]),
  bench: () => merge([[B(1.7, 0.07, 0.45, 0, 0.45, 0), 0x8a5a2c], [B(1.7, 0.4, 0.06, 0, 0.72, -0.22), 0x8a5a2c], [B(0.08, 0.45, 0.4, -0.75, 0.22, 0), 0x333333], [B(0.08, 0.45, 0.4, 0.75, 0.22, 0), 0x333333]]),
  stall: () => merge([[B(1.8, 0.07, 0.9, 0, 0.85, 0), 0x9c7a4a], [B(0.07, 0.85, 0.07, -0.8, 0.42, 0.38), 0x5b4630], [B(0.07, 0.85, 0.07, 0.8, 0.42, 0.38), 0x5b4630], [B(0.07, 0.85, 0.07, -0.8, 0.42, -0.38), 0x5b4630], [B(0.07, 0.85, 0.07, 0.8, 0.42, -0.38), 0x5b4630],
    [new THREE.CylinderGeometry(0.02, 0.02, 2.2, 5).translate(0, 1.1, -0.45), 0x444444], [new THREE.ConeGeometry(1.5, 0.55, 8).translate(0, 2.2, -0.2), 0xd94a3a], [B(0.9, 0.25, 0.5, -0.4, 1.0, 0), 0xe0a030], [B(0.5, 0.2, 0.4, 0.45, 0.98, 0), 0x6a9a3a]]),
  shelter: () => merge([[B(3.0, 0.1, 1.3, 0, 2.3, 0), 0x2f6a9a], [B(0.08, 2.3, 0.08, -1.4, 1.15, 0.55), 0x555555], [B(0.08, 2.3, 0.08, 1.4, 1.15, 0.55), 0x555555], [B(3.0, 1.3, 0.05, 0, 1.4, -0.6), 0x9ab8c8], [B(2.2, 0.06, 0.4, 0, 0.45, -0.35), 0x777777]]),
  crates: () => merge([[B(0.6, 0.4, 0.4, 0, 0.2, 0), 0xb8863a], [B(0.6, 0.4, 0.4, 0.05, 0.6, 0), 0xa87830], [B(0.5, 0.35, 0.4, 0.7, 0.18, 0.05), 0xc8963e]]),
  post: () => merge([[new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6).translate(0, 1.1, 0), 0x666666], [B(0.5, 0.5, 0.04, 0, 2.0, 0), 0x2a62b0]]),
};
GEO.rock = () => { const g = new THREE.IcosahedronGeometry(0.6, 1), p = g.attributes['position']; for (let i = 0; i < p.count; i++) { const k = 0.78 + 0.4 * hash(Math.round(p.getX(i) * 40), Math.round(p.getY(i) * 40 + p.getZ(i) * 17)); p.setXYZ(i, p.getX(i) * k * 1.2, p.getY(i) * k * 0.7, p.getZ(i) * k); } g.computeVertexNormals(); return merge([[g.translate(0, 0.25, 0), 0x8a8478]]); };
const KINDS = Object.keys(GEO) as Kind[];
const hash = (a: number, b: number) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };

/**
 * Street clutter (M3 v1): bins, bollards, benches, hawker stalls, bus shelters, crates and sign posts along the pavements within ~170 m
 * of the player, deterministic per place, denser in town. Instanced (one draw call per kind). `density()` reports props per 100 m of
 * street for the "empty street" metric.
 */
export class Clutter {
  private meshes = new Map<Kind, THREE.InstancedMesh>(); private cx = 1e9; private cz = 1e9; private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private v = new THREE.Vector3(); private s = new THREE.Vector3(1, 1, 1);
  private placed = 0; private street = 0;
  /** Static props placed in the current ring (for collision) and the ones already knocked loose (hidden from the static set). */
  private list: { kind: Kind; x: number; z: number; y: number; yaw: number; s: number; key: string }[] = []; private knocked = new Set<string>();
  private bodies: { kind: Kind; x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number; tilt: number; wy: number; wt: number; s: number; rest: number }[] = [];
  private dyn = new Map<Kind, THREE.InstancedMesh>(); private DCAP = 48; static readonly LIGHT: Kind[] = ['bin', 'bollard', 'bench', 'crates', 'post', 'stall'];
  /** A light prop near (x, z), for tests. */
  sample(x: number, z: number): { x: number; z: number; kind: string } | null { let b = null as null | { x: number; z: number; kind: string }, bd = 1e9; for (const p of this.list) if (Clutter.LIGHT.includes(p.kind)) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; b = { x: p.x, z: p.z, kind: p.kind }; } } return b; }
  get knockedCount(): number { return this.knocked.size; } get looseCount(): number { return this.bodies.length; }
  constructor(scene: THREE.Scene, private world: WorldBuilder) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.1 });
    for (const k of KINDS) { const im = new THREE.InstancedMesh(GEO[k]!(), mat, CAP); im.count = 0; im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true; scene.add(im); this.meshes.set(k, im); }
    for (const k of Clutter.LIGHT) { const im = new THREE.InstancedMesh(GEO[k]!(), mat, this.DCAP); im.count = 0; im.frustumCulled = false; im.castShadow = true; scene.add(im); this.dyn.set(k, im); }
  }

  update(px: number, pz: number): void {
    if (Math.hypot(px - this.cx, pz - this.cz) < 35) return;
    this.cx = px; this.cz = pz;
    const counts = new Map<Kind, number>(KINDS.map((k) => [k, 0])); this.placed = 0; this.street = 0; this.list.length = 0; const R = 170;
    for (const wi of this.world.waysNear(px, pz, R)) {
      const w = this.world.roadWays[wi]; if (w.c < 1 || w.c > 6 || w.u || w.dz || w.p.length < 4) continue;
      let carry = 0;
      for (let i = 0; i + 3 < w.p.length; i += 2) {
        const x0 = w.p[i] / 10, z0 = w.p[i + 1] / 10, x1 = w.p[i + 2] / 10, z1 = w.p[i + 3] / 10, L = Math.hypot(x1 - x0, z1 - z0); if (L < 1) continue;
        const tx = (x1 - x0) / L, tz = (z1 - z0) / L;
        if (Math.hypot(x0 - px, z0 - pz) < R) this.street += L;
        for (let d = 4 - carry; d < L; d += 6) {
          const x = x0 + tx * d, z = z0 + tz * d; if (Math.hypot(x - px, z - pz) > R) continue;
          const rr = hash(x * 0.7, z * 1.9);
          if (rr < 0.3 && L > 8) { const sd = rr < 0.15 ? 1 : -1, ro = w.w / 2 + 3 + hash(z, x) * 11, rx = x - tz * ro * sd, rz = z + tx * ro * sd;
            const rn = counts.get('rock')!;
            if (rn < CAP && this.world.classifySurfaceAt(rx, rz) !== 8 && !this.world.onPavement(rx, rz) && !this.world.roadAt(rx, rz)) {
              this.e.set((hash(rx, rz) - 0.5) * 0.4, hash(rz, rx) * 6.28, (hash(rx + 1, rz) - 0.5) * 0.4); this.q.setFromEuler(this.e);
              this.v.set(rx, this.world.groundHeightAt(rx, rz, undefined) - 0.1, rz); this.s.setScalar(0.5 + hash(rx * 2, rz * 2) * 1.3); this.m.compose(this.v, this.q, this.s);
              this.meshes.get('rock')!.setMatrixAt(rn, this.m); counts.set('rock', rn + 1); } }
          const side = hash(x, z) < 0.5 ? 1 : -1, off = w.w / 2 + (w.c <= 2 ? 1.5 : 1.15), sx = x - tz * off * side, sz = z + tx * off * side;
          if (!this.world.onPavement(sx, sz) || this.world.roadAt(sx, sz)) continue;
          const urban = this.world.classifySurfaceAt(sx, sz) === 8, r = hash(sx * 1.7, sz * 1.3);
          if (r > (urban ? 0.62 : 0.22)) continue;   // denser in town
          const kind: Kind = r < 0.1 ? 'bin' : r < 0.22 ? 'bollard' : r < 0.3 ? 'bench' : r < 0.4 ? (urban ? 'stall' : 'crates') : r < 0.45 ? 'shelter' : r < 0.55 ? 'post' : 'crates';
          const key = kind + ':' + Math.round(sx * 2) + ',' + Math.round(sz * 2); if (this.knocked.has(key)) continue;
          const im = this.meshes.get(kind)!, n = counts.get(kind)!; if (n >= CAP) continue;
          const y = this.world.groundHeightAt(sx, sz, undefined);
          this.e.set(0, Math.atan2(x - sx, z - sz) + (hash(sx, sz) - 0.5) * 0.2, 0); this.q.setFromEuler(this.e);   // local +z faces the road
          this.v.set(sx, y, sz); this.s.setScalar(0.92 + hash(sz, sx) * 0.2); this.m.compose(this.v, this.q, this.s);
          im.setMatrixAt(n, this.m); counts.set(kind, n + 1); this.placed++; this.list.push({ kind, x: sx, z: sz, y, yaw: this.e.y, s: this.s.x, key });
        }
        carry = (carry + L) % 6;
      }
    }
    for (const [k, im] of this.meshes) { im.count = counts.get(k)!; im.instanceMatrix.needsUpdate = true; }
  }

  /**
   * Prop physics: cars (oriented boxes) and a walking player knock light props (bins, bollards, benches, crates, signs, stalls) loose.
   * A loose prop is a small rigid body (gravity, ground bounce, friction, spin) drawn from its own instanced set until the cap recycles it.
   */
  physics(dt: number, bodies: CarBody[], foot: { x: number; z: number; vx: number; vz: number } | null): void {
    let changed = false;
    if (this.list.length) for (const p of this.list) {
      let hit: { vx: number; vz: number; k: number } | null = null;
      for (const b of bodies) {
        const sp = Math.hypot(b.vx, b.vz); if (sp < 1.2) continue; const dx = p.x - b.x, dz = p.z - b.z; if (dx * dx + dz * dz > 64) continue;
        const f = dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw), r = dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw);
        if (Math.abs(f) < b.hl + 0.35 && Math.abs(r) < b.hw + 0.35) { hit = { vx: b.vx, vz: b.vz, k: 1.15 }; break; }
      }
      if (!hit && foot && Math.hypot(foot.vx, foot.vz) > 3.5 && Math.hypot(p.x - foot.x, p.z - foot.z) < 0.7) hit = { vx: foot.vx, vz: foot.vz, k: 0.6 };
      if (!hit || !Clutter.LIGHT.includes(p.kind) || this.knocked.has(p.key)) continue;
      this.knocked.add(p.key); changed = true;
      if (this.bodies.length >= this.DCAP * 2) this.bodies.shift();
      const sp = Math.hypot(hit.vx, hit.vz);
      this.bodies.push({ kind: p.kind, x: p.x, y: p.y + 0.3, z: p.z, vx: hit.vx * hit.k + (Math.random() - 0.5) * 2, vy: 1.5 + sp * 0.18, vz: hit.vz * hit.k + (Math.random() - 0.5) * 2, yaw: p.yaw, tilt: 0, wy: (Math.random() - 0.5) * sp * 0.6, wt: (1 + Math.random()) * Math.min(8, sp * 0.5), s: p.s, rest: 0 });
    }
    if (changed) this.cx = 1e9;   // rebuild the static set without the loose props next update
    const counts = new Map<Kind, number>();
    for (const b of this.bodies) {
      if (b.rest < 6) {
        b.vy -= 9.81 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.yaw += b.wy * dt; b.tilt += b.wt * dt;
        const gy = this.world.groundHeightAt(b.x, b.z, undefined) + 0.12 * b.s;
        if (b.y < gy) { b.y = gy; if (b.vy < -0.6) { b.vy *= -0.3; b.wt *= 0.6; } else b.vy = 0; const f = Math.exp(-2.6 * dt); b.vx *= f; b.vz *= f; b.wy *= f; b.wt *= Math.exp(-3 * dt); }
        if (Math.hypot(b.vx, b.vz) < 0.2 && Math.abs(b.vy) < 0.3) b.rest += dt; else b.rest = 0;
        if (b.rest > 0.4) { const target = Math.round(b.tilt / (Math.PI / 2)) * (Math.PI / 2); b.tilt += (target - b.tilt) * Math.min(1, dt * 6); }
      }
      const im = this.dyn.get(b.kind); if (!im) continue; const n = counts.get(b.kind) ?? 0; if (n >= this.DCAP) continue;
      this.e.set(b.tilt, b.yaw, 0, 'YXZ'); this.q.setFromEuler(this.e); this.v.set(b.x, b.y, b.z); this.s.setScalar(b.s); this.m.compose(this.v, this.q, this.s); im.setMatrixAt(n, this.m); counts.set(b.kind, n + 1);
    }
    for (const [k, im] of this.dyn) { im.count = counts.get(k) ?? 0; im.instanceMatrix.needsUpdate = true; }
  }

  /** Props per 100 m of street in the current ring. */
  density(): { props: number; streetM: number; per100: number } { return { props: this.placed, streetM: Math.round(this.street), per100: this.street ? Math.round((this.placed / this.street) * 1000) / 10 : 0 }; }
}
