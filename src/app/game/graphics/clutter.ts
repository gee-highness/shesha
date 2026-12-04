import * as THREE from 'three';
import type { WorldBuilder } from './world-builder';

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
  constructor(scene: THREE.Scene, private world: WorldBuilder) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.1 });
    for (const k of KINDS) { const im = new THREE.InstancedMesh(GEO[k]!(), mat, CAP); im.count = 0; im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true; scene.add(im); this.meshes.set(k, im); }
  }

  update(px: number, pz: number): void {
    if (Math.hypot(px - this.cx, pz - this.cz) < 35) return;
    this.cx = px; this.cz = pz;
    const counts = new Map<Kind, number>(KINDS.map((k) => [k, 0])); this.placed = 0; this.street = 0; const R = 170;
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
          const im = this.meshes.get(kind)!, n = counts.get(kind)!; if (n >= CAP) continue;
          const y = this.world.groundHeightAt(sx, sz, undefined);
          this.e.set(0, Math.atan2(x - sx, z - sz) + (hash(sx, sz) - 0.5) * 0.2, 0); this.q.setFromEuler(this.e);   // local +z faces the road
          this.v.set(sx, y, sz); this.s.setScalar(0.92 + hash(sz, sx) * 0.2); this.m.compose(this.v, this.q, this.s);
          im.setMatrixAt(n, this.m); counts.set(kind, n + 1); this.placed++;
        }
        carry = (carry + L) % 6;
      }
    }
    for (const [k, im] of this.meshes) { im.count = counts.get(k)!; im.instanceMatrix.needsUpdate = true; }
  }

  /** Props per 100 m of street in the current ring. */
  density(): { props: number; streetM: number; per100: number } { return { props: this.placed, streetM: Math.round(this.street), per100: this.street ? Math.round((this.placed / this.street) * 1000) / 10 : 0 }; }
}
