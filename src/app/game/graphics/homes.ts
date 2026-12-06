import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { WorldBuilder } from './world-builder';

/**
 * Player homes, one unique house per town, built the V-Me way (apartment-builder.ts): a data table per house (footprint, rooms, walls,
 * doors, roof, palette) turned into walls with real door / window openings, floors, ceilings, roofs, animated doors and furnished rooms.
 * Everything is a box merged per colour (about ten draw calls a house). Walls, furniture and the locked front door are colliders; the
 * floor is a walkable slab with a stoop. The roof and ceiling are cut away while the player is inside. Owning a house unlocks the door,
 * and walking in heals (see Homes.update's return value).
 * Local frame: x across the front, z towards the back, y up; the front door is in the z = 0 wall and faces -z.
 */
type Room = { k: 'living' | 'kitchen' | 'bed' | 'bath' | 'hall' | 'study' | 'dining' | 'pantry' | 'veranda'; x: number; z: number; w: number; d: number };
type Door = { ax: 'x' | 'z'; at: number; c: number; w: number; t?: 'front' | 'arch' };
interface Spec {
  id: string; town: string; name: string; W: number; D: number; ext: string; int: string; floor: string; roof: 'gable' | 'flat' | 'mono' | 'thatch'; roofCol: string; trim: string;
  rooms: Room[]; walls: [('x' | 'z'), number, number, number][]; doors: Door[]; porch?: number; pool?: boolean; fireplace?: boolean; fence?: boolean;
}
/** Wall run notation: ['x', z, x0, x1] runs along x at depth z; ['z', x, z0, z1] runs along z at x. */
export const HOME_SPECS: Spec[] = [
  { id: 'manzini', town: 'manzini', name: 'Townhouse, Manzini', W: 10, D: 9, ext: '#a8553a', int: '#efe6d8', floor: '#b98a5e', roof: 'flat', roofCol: '#6b6f73', trim: '#f2efe8',
    rooms: [{ k: 'living', x: 0, z: 0, w: 6, d: 5 }, { k: 'kitchen', x: 0, z: 5, w: 6, d: 4 }, { k: 'hall', x: 6, z: 0, w: 4, d: 2 }, { k: 'bed', x: 6, z: 2, w: 4, d: 3.5 }, { k: 'bath', x: 6, z: 5.5, w: 2, d: 3.5 }, { k: 'bed', x: 8, z: 5.5, w: 2, d: 3.5 }],
    walls: [['z', 6, 0, 9], ['x', 2, 6, 10], ['x', 5.5, 6, 10], ['z', 8, 5.5, 9], ['x', 5, 0, 6]], doors: [{ ax: 'x', at: 0, c: 3, w: 1.1, t: 'front' }, { ax: 'z', at: 6, c: 1, w: 1 }, { ax: 'x', at: 2, c: 8, w: 0.9 }, { ax: 'x', at: 5.5, c: 7, w: 0.9 }, { ax: 'x', at: 5.5, c: 9, w: 0.9 }, { ax: 'x', at: 5, c: 3, w: 2.6, t: 'arch' }, { ax: 'z', at: 6, c: 4.5, w: 0.9 }] },
  { id: 'matsapha', town: 'matsapha', name: "Worker's cottage, Matsapha", W: 7, D: 6, ext: '#e6d9b0', int: '#f4efe4', floor: '#9a8470', roof: 'gable', roofCol: '#7c8288', trim: '#ffffff',
    rooms: [{ k: 'living', x: 0, z: 0, w: 4, d: 3.2 }, { k: 'kitchen', x: 0, z: 3.2, w: 4, d: 2.8 }, { k: 'bed', x: 4, z: 0, w: 3, d: 3.6 }, { k: 'bath', x: 4, z: 3.6, w: 3, d: 2.4 }],
    walls: [['z', 4, 0, 6], ['x', 3.2, 0, 4], ['x', 3.6, 4, 7]], doors: [{ ax: 'x', at: 0, c: 2, w: 1, t: 'front' }, { ax: 'x', at: 3.2, c: 2, w: 2.2, t: 'arch' }, { ax: 'z', at: 4, c: 1.8, w: 0.9 }, { ax: 'x', at: 3.6, c: 5.5, w: 0.8 }] },
  { id: 'kwaluseni', town: 'kwaluseni', name: 'Family house, Kwaluseni', W: 11, D: 8, ext: '#e8c15a', int: '#f6efe0', floor: '#c9a77a', roof: 'gable', roofCol: '#b4533a', trim: '#fff4dc',
    rooms: [{ k: 'living', x: 0, z: 0, w: 5, d: 4 }, { k: 'kitchen', x: 0, z: 4, w: 5, d: 4 }, { k: 'hall', x: 5, z: 0, w: 1.6, d: 8 }, { k: 'bed', x: 6.6, z: 0, w: 4.4, d: 3 }, { k: 'bed', x: 6.6, z: 3, w: 4.4, d: 2.6 }, { k: 'bath', x: 6.6, z: 5.6, w: 2, d: 2.4 }, { k: 'bed', x: 8.6, z: 5.6, w: 2.4, d: 2.4 }],
    walls: [['z', 5, 0, 8], ['z', 6.6, 0, 8], ['x', 3, 6.6, 11], ['x', 5.6, 6.6, 11], ['z', 8.6, 5.6, 8], ['x', 4, 0, 5]], doors: [{ ax: 'x', at: 0, c: 2.5, w: 1.1, t: 'front' }, { ax: 'z', at: 5, c: 2, w: 1 }, { ax: 'x', at: 4, c: 2.5, w: 2.4, t: 'arch' }, { ax: 'z', at: 6.6, c: 1.5, w: 0.9 }, { ax: 'z', at: 6.6, c: 4.3, w: 0.9 }, { ax: 'z', at: 6.6, c: 6.6, w: 0.8 }, { ax: 'z', at: 6.6, c: 7.2, w: 0.01 }, { ax: 'x', at: 5.6, c: 9.6, w: 0.01 }], fence: true },
  { id: 'malkerns', town: 'malkerns', name: 'Farmhouse, Malkerns', W: 12, D: 9, ext: '#b9b09a', int: '#f1e9d6', floor: '#8a6a4a', roof: 'gable', roofCol: '#4f6a4a', trim: '#f7f2e6', porch: 2.4, fireplace: true,
    rooms: [{ k: 'living', x: 0, z: 0, w: 6, d: 5 }, { k: 'dining', x: 0, z: 5, w: 6, d: 4 }, { k: 'kitchen', x: 6, z: 5, w: 3.5, d: 4 }, { k: 'pantry', x: 9.5, z: 5, w: 2.5, d: 4 }, { k: 'bed', x: 6, z: 0, w: 3, d: 5 }, { k: 'bed', x: 9, z: 0, w: 3, d: 3 }, { k: 'bath', x: 9, z: 3, w: 3, d: 2 }],
    walls: [['z', 6, 0, 5], ['x', 5, 6, 12], ['x', 5, 0, 6], ['z', 9, 0, 5], ['z', 9.5, 5, 9], ['x', 3, 9, 12], ['z', 6, 5, 9]], doors: [{ ax: 'x', at: 0, c: 3, w: 1.2, t: 'front' }, { ax: 'z', at: 6, c: 2.5, w: 1 }, { ax: 'x', at: 5, c: 3, w: 2.6, t: 'arch' }, { ax: 'x', at: 5, c: 7.5, w: 0.9 }, { ax: 'x', at: 5, c: 10.5, w: 0.9 }, { ax: 'z', at: 6, c: 7, w: 2.4, t: 'arch' }, { ax: 'z', at: 9.5, c: 7, w: 0.9 }] },
  { id: 'ezulwini', town: 'ezulwini', name: 'Pool villa, Ezulwini', W: 13, D: 10, ext: '#f3f0ea', int: '#fbf8f2', floor: '#d9d3c7', roof: 'flat', roofCol: '#4a4d52', trim: '#2b2f36', pool: true,
    rooms: [{ k: 'living', x: 0, z: 0, w: 7, d: 5.5 }, { k: 'kitchen', x: 0, z: 5.5, w: 4.5, d: 4.5 }, { k: 'dining', x: 4.5, z: 5.5, w: 2.5, d: 4.5 }, { k: 'study', x: 7, z: 0, w: 3, d: 3.5 }, { k: 'bath', x: 10, z: 0, w: 3, d: 3.5 }, { k: 'bed', x: 7, z: 3.5, w: 3, d: 3.2 }, { k: 'bed', x: 10, z: 3.5, w: 3, d: 3.2 }, { k: 'bed', x: 7, z: 6.7, w: 3.5, d: 3.3 }, { k: 'bath', x: 10.5, z: 6.7, w: 2.5, d: 3.3 }],
    walls: [['z', 7, 0, 10], ['x', 3.5, 7, 13], ['x', 6.7, 7, 13], ['z', 10, 0, 3.5], ['z', 10.5, 6.7, 10], ['x', 5.5, 0, 7], ['z', 4.5, 5.5, 10]], doors: [{ ax: 'x', at: 0, c: 3.5, w: 1.3, t: 'front' }, { ax: 'x', at: 5.5, c: 3.5, w: 3, t: 'arch' }, { ax: 'z', at: 7, c: 2, w: 0.9 }, { ax: 'z', at: 7, c: 5, w: 0.9 }, { ax: 'z', at: 7, c: 8.5, w: 0.9 }, { ax: 'z', at: 10, c: 2, w: 0.9 }, { ax: 'z', at: 10.5, c: 8.3, w: 0.9 }, { ax: 'z', at: 4.5, c: 7.5, w: 1.6, t: 'arch' }, { ax: 'x', at: 6.7, c: 11.5, w: 0.9 }] },
  { id: 'mbabane', town: 'mbabane', name: 'Hillside house, Mbabane', W: 10, D: 8, ext: '#3d3a38', int: '#ece8e0', floor: '#a9835c', roof: 'mono', roofCol: '#2c2f33', trim: '#c9a46a', porch: 2.2,
    rooms: [{ k: 'living', x: 0, z: 0, w: 6, d: 4.5 }, { k: 'kitchen', x: 0, z: 4.5, w: 6, d: 3.5 }, { k: 'study', x: 6, z: 0, w: 4, d: 2.5 }, { k: 'bed', x: 6, z: 2.5, w: 4, d: 3 }, { k: 'bath', x: 6, z: 5.5, w: 2, d: 2.5 }, { k: 'bed', x: 8, z: 5.5, w: 2, d: 2.5 }],
    walls: [['z', 6, 0, 8], ['x', 4.5, 0, 6], ['x', 2.5, 6, 10], ['x', 5.5, 6, 10], ['z', 8, 5.5, 8]], doors: [{ ax: 'x', at: 0, c: 3, w: 1.1, t: 'front' }, { ax: 'x', at: 4.5, c: 3, w: 2.6, t: 'arch' }, { ax: 'z', at: 6, c: 1.5, w: 1.2, t: 'arch' }, { ax: 'z', at: 6, c: 4, w: 0.9 }, { ax: 'z', at: 6, c: 6.8, w: 0.9 }, { ax: 'x', at: 5.5, c: 7, w: 0.9 }] },
  { id: 'mantenga', town: 'mantenga', name: 'Thatched lodge, Mantenga', W: 11, D: 8, ext: '#8a6445', int: '#e8d9bf', floor: '#7a5a3c', roof: 'thatch', roofCol: '#b59a52', trim: '#5b3e26', porch: 2.2, fireplace: true,
    rooms: [{ k: 'living', x: 0, z: 0, w: 6, d: 5 }, { k: 'kitchen', x: 0, z: 5, w: 4, d: 3 }, { k: 'dining', x: 4, z: 5, w: 2, d: 3 }, { k: 'bed', x: 6, z: 0, w: 5, d: 3.5 }, { k: 'bath', x: 6, z: 3.5, w: 2.5, d: 4.5 }, { k: 'bed', x: 8.5, z: 3.5, w: 2.5, d: 4.5 }],
    walls: [['z', 6, 0, 8], ['x', 3.5, 6, 11], ['z', 8.5, 3.5, 8], ['x', 5, 0, 6]], doors: [{ ax: 'x', at: 0, c: 3, w: 1.2, t: 'front' }, { ax: 'z', at: 6, c: 2.5, w: 1.6, t: 'arch' }, { ax: 'z', at: 6, c: 6.5, w: 0.9 }, { ax: 'z', at: 8.5, c: 5, w: 0.9 }, { ax: 'x', at: 5, c: 3, w: 2.4, t: 'arch' }, { ax: 'z', at: 6, c: 4.5, w: 0.01 }] },
];
/** Lobamba is a Swazi homestead: three round huts (rondavels) around a yard, a fence ring, each unique in use. */
const HUTS = [{ x: 4, z: 5, r: 3.4, k: 'bed' as const }, { x: 12, z: 4, r: 2.8, k: 'living' as const }, { x: 8, z: 11, r: 2.5, k: 'kitchen' as const }];
export const HOME_IDS = [...HOME_SPECS.map((s) => s.id), 'lobamba'];
export const HOME_NAMES: Record<string, string> = { ...Object.fromEntries(HOME_SPECS.map((s) => [s.id, s.name])), lobamba: 'Homestead, Lobamba' };

const WH = 2.6, T = 0.2;
class Mesher {
  private by = new Map<string, THREE.BufferGeometry[]>(); private glass: THREE.BufferGeometry[] = [];
  box(col: string, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0, rx = 0, rz = 0, glass = false): void {
    const g = new THREE.BoxGeometry(w, h, d); if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'))); g.translate(x, y, z);
    if (glass) { this.glass.push(g); return; }
    const c = new THREE.Color(col), n = g.attributes['position'].count, cs = new Float32Array(n * 3); for (let i = 0; i < n; i++) { cs[i * 3] = c.r; cs[i * 3 + 1] = c.g; cs[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(cs, 3)); g.deleteAttribute('uv'); const k = 'm'; let l = this.by.get(k); if (!l) { l = []; this.by.set(k, l); } l.push(g);
  }
  cyl(col: string, x: number, y: number, z: number, r0: number, r1: number, h: number, seg = 12): void {
    const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1, false); g.translate(x, y, z); const c = new THREE.Color(col), n = g.attributes['position'].count, cs = new Float32Array(n * 3); for (let i = 0; i < n; i++) { cs[i * 3] = c.r; cs[i * 3 + 1] = c.g; cs[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(cs, 3)); g.deleteAttribute('uv'); let l = this.by.get('m'); if (!l) { l = []; this.by.set('m', l); } l.push(g);
  }
  mesh(): THREE.Group {
    const out = new THREE.Group(); const l = this.by.get('m');
    if (l?.length) { const m = new THREE.Mesh(mergeGeometries(l.map((q) => (q.index ? q.toNonIndexed() : q)), false)!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide })); m.castShadow = true; m.receiveShadow = true; out.add(m); }
    if (this.glass.length) out.add(new THREE.Mesh(mergeGeometries(this.glass.map((q) => (q.index ? q.toNonIndexed() : q)), false)!, new THREE.MeshStandardMaterial({ color: 0x9fd0e6, transparent: true, opacity: 0.28, roughness: 0.1, metalness: 0.2 })));
    return out;
  }
}

interface Placed { id: string; x: number; z: number; y: number; yaw: number; W: number; D: number; group: THREE.Group; roof: THREE.Group; doors: { pivot: THREE.Group; open: number; cx: number; cz: number; front: boolean }[]; lock: number[]; sign: THREE.Object3D; light: THREE.PointLight; door: [number, number]; round: boolean; rooms: Room[] }

export class Homes {
  readonly placed = new Map<string, Placed>();
  private inside: string | null = null;
  constructor(private scene: THREE.Scene, private w: WorldBuilder) {
    const sn = (w.meta.snaps ?? {}) as Record<string, [number, number]>;
    for (const s of HOME_SPECS) { const t = sn[s.town]; if (t) this.build(s, t[0], t[1]); }
    if (sn['lobamba']) this.buildHomestead(sn['lobamba'][0], sn['lobamba'][1]);
  }

  // ------------------------------------------------------------------ placement
  private spot(cx: number, cz: number, W: number, D: number, depthFront: number): { x: number; z: number; yaw: number; y: number } | null {
    const w = this.w;
    for (const [slope, minRoad] of [[1.0, 9], [2.2, 7], [3.5, 6]]) for (let r = 60; r <= 420; r += 22) for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2 + r * 0.37, x = cx + Math.cos(ang) * r, z = cz + Math.sin(ang) * r;
      if (Math.hypot(x - (cx + 38), z - (cz + 22)) < 28) continue;                                  // landmark plot
      const rd = w.nearestRoadSegment(x, z, 6); if (!rd || rd.dist < minRoad || rd.dist > 70) continue;
      // front (-z local) faces the road: local -z axis = direction to the road
      let fx = rd.px - x, fz = rd.pz - z; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
      const yaw = Math.atan2(-fx, -fz);                                                              // group.rotation.y such that local -z points at (fx,fz)
      const L = (lx: number, lz: number): [number, number] => [x + Math.cos(yaw) * lx + Math.sin(yaw) * lz, z - Math.sin(yaw) * lx + Math.cos(yaw) * lz];
      let ok = true, hmin = 1e9, hmax = -1e9;
      for (let i = -3; i <= Math.ceil(W / 3) + 3 && ok; i++) for (let j = -Math.ceil(depthFront / 3) - 1; j <= Math.ceil(D / 3) + 3 && ok; j++) {
        const [px, pz] = L(i * 3 - 1.5 + 1.5, j * 3); const inside = i * 3 >= -1 && i * 3 <= W + 1 && j * 3 >= -depthFront - 1 && j * 3 <= D + 1;
        if (w.inRoadVolume(px, pz, 1.2) || w.nearBuildingPublic(px, pz)) ok = false;
        if (inside) { const h = w.calculateRawTerrainHeight(px, pz); hmin = Math.min(hmin, h); hmax = Math.max(hmax, h); }
      }
      if (!ok || hmax - hmin > slope) continue;
      const [dx, dz] = L(W / 2, -2); const wx = w.groundHeightAt(dx, dz);
      return { x, z, yaw, y: Math.max(hmax, wx) + 0.12 };
    }
    return null;
  }
  private toWorld(p: { x: number; z: number; yaw: number }, lx: number, lz: number): [number, number] { return [p.x + Math.cos(p.yaw) * lx + Math.sin(p.yaw) * lz, p.z - Math.sin(p.yaw) * lx + Math.cos(p.yaw) * lz]; }
  private rect(p: { x: number; z: number; yaw: number }, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, roof = false): number {
    const c = this.w.collision, pts = [...this.toWorld(p, x0, z0), ...this.toWorld(p, x1, z0), ...this.toWorld(p, x1, z1), ...this.toWorld(p, x0, z1)];
    c.addPolygon(pts, y0, y1, roof, true); return c.lastPoly();
  }

  // ------------------------------------------------------------------ rectangular houses
  private build(s: Spec, cx: number, cz: number): void {
    const por = s.porch ?? 0, p = this.spot(cx, cz, s.W, s.D, por + 4); if (!p) { console.warn('home: no plot for', s.id); return; }
    const M = new Mesher(), R = new Mesher(), g = new THREE.Group(), roofG = new THREE.Group(), W = s.W, D = s.D, fy = p.y;
    const doors: Placed['doors'] = []; const lock: number[] = [];
    // foundation + floors
    M.box('#8d8a84', W / 2, -0.6 + 0.05, D / 2 + por / 2 * 0, W + 0.6, 1.3, D + 0.6);
    for (const r of s.rooms) M.box(r.k === 'bath' || r.k === 'kitchen' ? '#dfe5e8' : s.floor, r.x + r.w / 2, 0.01, r.z + r.d / 2, r.w, 0.04, r.d);
    this.rect(p, 0, 0, W, D, fy - 0.2, fy, true);
    // walls
    const exterior: [('x' | 'z'), number, number, number, number][] = [['x', 0, 0, W, -1], ['x', D, 0, W, 1], ['z', 0, 0, D, -1], ['z', W, 0, D, 1]];
    const wins: { ax: 'x' | 'z'; at: number; c: number }[] = [];
    for (const [ax, at, a, b, out] of exterior) for (let c = a + 1.6; c < b - 1; c += 3.1) if (!s.doors.some((d) => d.ax === ax && d.at === at && Math.abs(d.c - c) < d.w / 2 + 0.9) && !s.walls.some((q) => q[0] !== ax && Math.abs(q[1] - c) < 0.9 && q[2] <= at + 0.1 && q[3] >= at - 0.1)) wins.push({ ax, at, c });
    const wall = (ax: 'x' | 'z', at: number, a: number, b: number, out: number): void => {
      const ds = s.doors.filter((d) => d.ax === ax && Math.abs(d.at - at) < 0.01 && d.c - d.w / 2 > a - 0.01 && d.c + d.w / 2 < b + 0.01 && d.w > 0.05).sort((u, v) => u.c - v.c);
      const ws = wins.filter((q) => q.ax === ax && q.at === at);
      type Op = { c: number; w: number; y0: number; y1: number; t: 'door' | 'win' }; const ops: Op[] = [...ds.map((d) => ({ c: d.c, w: d.w, y0: 0, y1: 2.1, t: 'door' as const })), ...ws.map((q) => ({ c: q.c, w: 1.5, y0: 0.9, y1: 2.0, t: 'win' as const }))].sort((u, v) => u.c - v.c);
      const put = (col: string, u0: number, u1: number, y0: number, y1: number, off: number, th: number): void => {
        if (u1 - u0 < 0.01 || y1 - y0 < 0.01) return;
        if (ax === 'x') M.box(col, (u0 + u1) / 2, (y0 + y1) / 2, at + off, u1 - u0, y1 - y0, th); else M.box(col, at + off, (y0 + y1) / 2, (u0 + u1) / 2, th, y1 - y0, u1 - u0);
      };
      const slab = (u0: number, u1: number, y0: number, y1: number): void => {
        if (out !== 0) { put(s.ext, u0, u1, y0, y1, out * T / 4, T / 2); put(s.int, u0, u1, y0, y1, -out * T / 4, T / 2); } else put(s.int, u0, u1, y0, y1, 0, T);
      };
      let cur = a;
      for (const o of ops) {
        slab(cur, o.c - o.w / 2, 0, WH); slab(o.c - o.w / 2, o.c + o.w / 2, o.y1, WH); if (o.y0 > 0) slab(o.c - o.w / 2, o.c + o.w / 2, 0, o.y0); cur = o.c + o.w / 2;
        if (o.t === 'win') {   // frame, glass, sill
          put(s.trim, o.c - o.w / 2, o.c + o.w / 2, o.y0 - 0.05, o.y0, 0, T + 0.12); put(s.trim, o.c - o.w / 2, o.c + o.w / 2, o.y1, o.y1 + 0.05, 0, T + 0.04);
          if (ax === 'x') M.box('', o.c, (o.y0 + o.y1) / 2, at, o.w, o.y1 - o.y0, 0.04, 0, 0, 0, true); else M.box('', at, (o.y0 + o.y1) / 2, o.c, 0.04, o.y1 - o.y0, o.w, 0, 0, 0, true);
          put(s.trim, o.c - 0.02, o.c + 0.02, o.y0, o.y1, 0, 0.06);
        } else {   // door: frame + a leaf that swings
          put(s.trim, o.c - o.w / 2 - 0.06, o.c - o.w / 2, 0, o.y1, 0, T + 0.1); put(s.trim, o.c + o.w / 2, o.c + o.w / 2 + 0.06, 0, o.y1, 0, T + 0.1);
          const front = ds.find((d) => d.c === o.c)?.t === 'front', arch = ds.find((d) => d.c === o.c)?.t === 'arch';
          if (arch) { put(s.trim, o.c - o.w / 2, o.c + o.w / 2, 2.1, 2.16, 0, T + 0.06); continue; }
          const pivot = new THREE.Group(), lw = o.w - 0.04, leaf = new THREE.Mesh(new THREE.BoxGeometry(ax === 'x' ? lw : 0.05, 2.05, ax === 'x' ? 0.05 : lw), new THREE.MeshStandardMaterial({ color: front ? 0x5a3a24 : 0xd9c8a8, roughness: 0.7 }));
          if (ax === 'x') { leaf.position.set(lw / 2, 1.025, 0); pivot.position.set(o.c - o.w / 2 + 0.02, 0, at); } else { leaf.position.set(0, 1.025, lw / 2); pivot.position.set(at, 0, o.c - o.w / 2 + 0.02); }
          pivot.add(leaf); g.add(pivot); doors.push({ pivot, open: 0, cx: ax === 'x' ? o.c : at, cz: ax === 'x' ? at : o.c, front });
          (pivot.userData as Record<string, unknown>)['ax'] = ax; (pivot.userData as Record<string, unknown>)['front'] = front;
          if (front) { const a0 = ax === 'x' ? o.c - o.w / 2 : at - 0.1, b0 = ax === 'x' ? o.c + o.w / 2 : at + 0.1; void a0; void b0; lock.push(this.rect(p, o.c - o.w / 2, at - 0.12, o.c + o.w / 2, at + 0.12, fy - 0.2, fy + WH)); }
        }
      }
      slab(cur, b, 0, WH);
      // colliders: solid wall pieces between door openings (windows stay solid)
      let c0 = a; const solid = (u0: number, u1: number): void => { if (u1 - u0 < 0.02) return; if (ax === 'x') this.rect(p, u0, at - T / 2, u1, at + T / 2, fy - 0.2, fy + WH); else this.rect(p, at - T / 2, u0, at + T / 2, u1, fy - 0.2, fy + WH); };
      for (const d of ds) { solid(c0, d.c - d.w / 2); c0 = d.c + d.w / 2; } solid(c0, b);
    };
    for (const [ax, at, a, b, out] of exterior) wall(ax, at, a, b, out);
    for (const [ax, at, a, b] of s.walls) wall(ax, at, a, b, 0);
    // porch (veranda): slab, posts, rail, roof extension, steps
    if (por) {
      M.box(s.floor, W / 2, 0.0, -por / 2, W, 0.08, por); this.rect(p, 0, -por, W, 0, fy - 0.2, fy, true);
      for (const x of [0.15, W / 2, W - 0.15]) { M.box(s.trim, x, 1.3, -por + 0.12, 0.14, 2.6, 0.14); this.w.collision.addCircle(...this.toWorld(p, x, -por + 0.12), 0.1, fy - 0.2, fy + 2.6, true); }
      R.box(s.roofCol, W / 2, WH + 0.1, -por / 2, W + 0.4, 0.1, por + 0.4);
    }
    // stoop down to the ground in front of the door (walkable treads)
    const door = s.doors.find((d) => d.t === 'front')!;
    let gMin = 1e9; for (let k = 0; k < 8; k++) gMin = Math.min(gMin, this.w.groundHeightAt(...this.toWorld(p, door.c, -por - 0.5 - k * 0.5)));
    const n = Math.min(14, Math.max(1, Math.ceil((fy - gMin) / 0.25) + 1));   // risers <= 25 cm; the lowest tread sits at or below the ground
    for (let i = 0; i < n; i++) { const top = fy - 0.25 * i, z0 = -por - 0.45 * (i + 1); M.box('#9a968d', door.c, top - 0.7, z0 + 0.225, 1.8, 1.4, 0.45); this.rect(p, door.c - 0.9, z0, door.c + 0.9, z0 + 0.45, top - 1.5, top, true); }
    // ceiling + roof (hidden when inside)
    R.box(s.int, W / 2, WH + 0.02, D / 2, W + 0.2, 0.08, D + 0.2);
    this.roof(R, s, W, D);
    // interior
    const rnd = (i: number): number => { const t = Math.sin((i + 1) * 12.9898 + s.id.length * 78.233) * 43758.5453; return t - Math.floor(t); };
    s.rooms.forEach((r, i) => this.furnish(M, p, fy, r, rnd(i), s));
    if (s.fireplace) { const q = s.rooms.find((r) => r.k === 'living')!; M.box('#6e6a63', q.x + q.w - 0.3, 1.0, q.z + q.d / 2, 0.5, 2.0, 1.8); M.box('#1a1512', q.x + q.w - 0.52, 0.5, q.z + q.d / 2, 0.1, 0.7, 0.9); M.box('#6e6a63', q.x + q.w - 0.3, 2.9, q.z + q.d / 2, 0.4, 0.4, 0.4); this.rect(p, q.x + q.w - 0.55, q.z + q.d / 2 - 0.9, q.x + q.w, q.z + q.d / 2 + 0.9, fy, fy + WH); }
    if (s.pool) this.pool(M, p, fy, W, D);
    if (s.fence) this.fence(M, p, fy, W, D);
    // for-sale board
    const sign = new THREE.Group(); const board = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.6, 0.05), new THREE.MeshStandardMaterial({ color: 0xc0392b })); board.position.y = 1.5; const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.8, 0.08), new THREE.MeshStandardMaterial({ color: 0x4a3a2a })); post.position.y = 0.9; sign.add(board, post); sign.position.set(door.c + 2.2, 0, -por - 3.2); g.add(sign);
    g.add(M.mesh()); roofG.add(R.mesh()); g.add(roofG);
    const light = new THREE.PointLight(0xffe2b0, 0, 9, 2); light.position.set(W / 2, 2.2, D / 2); light.visible = false; g.add(light);
    g.position.set(p.x, fy, p.z); g.rotation.y = p.yaw; this.scene.add(g); g.name = 'home-' + s.id;
    const [dx, dz] = this.toWorld(p, door.c, -por - 0.45 * n - 1.2);
    this.placed.set(s.id, { id: s.id, x: p.x, z: p.z, y: fy, yaw: p.yaw, W, D, group: g, roof: roofG, doors, lock, sign, light, door: [dx, dz], round: false, rooms: s.rooms });
  }

  private roof(R: Mesher, s: Spec, W: number, D: number): void {
    const ov = 0.5, col = s.roofCol;
    if (s.roof === 'flat') { R.box(col, W / 2, WH + 0.2, D / 2, W + 0.4, 0.25, D + 0.4); R.box(s.trim, W / 2, WH + 0.45, -0.1, W + 0.4, 0.3, 0.12); R.box(s.trim, W / 2, WH + 0.45, D + 0.1, W + 0.4, 0.3, 0.12); R.box(s.trim, -0.1, WH + 0.45, D / 2, 0.12, 0.3, D + 0.4); R.box(s.trim, W + 0.1, WH + 0.45, D / 2, 0.12, 0.3, D + 0.4); return; }
    if (s.roof === 'mono') { const rise = 1.1, L = Math.hypot(D + 2 * ov, rise), a = Math.atan2(rise, D + 2 * ov); R.box(col, W / 2, WH + 0.2 + rise / 2, D / 2, W + 2 * ov, 0.14, L, 0, -a, 0); return; }
    const rise = D * (s.roof === 'thatch' ? 0.42 : 0.28), half = D / 2 + ov, L = Math.hypot(half, rise), a = Math.atan2(rise, half), th = s.roof === 'thatch' ? 0.32 : 0.1;
    for (const sg of [-1, 1]) R.box(col, W / 2, WH + rise / 2 + 0.05, D / 2 + sg * half / 2, W + 2 * ov, th, L, 0, sg * a, 0);
    // gable ends
    for (const x of [0.02, W - 0.02]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([x, WH, 0, x, WH, D, x, WH + rise, D / 2], 3)); g.computeVertexNormals(); const c = new THREE.Color(s.ext), cs = new Float32Array(9); for (let i = 0; i < 3; i++) { cs[i * 3] = c.r; cs[i * 3 + 1] = c.g; cs[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(cs, 3)); (R as unknown as { by: Map<string, THREE.BufferGeometry[]> }).by.get('m')!.push(g); }
  }

  // ------------------------------------------------------------------ furniture (V-Me style room kits)
  private furnish(M: Mesher, p: { x: number; z: number; yaw: number }, fy: number, r: Room, v: number, s: Spec): void {
    const cx = r.x + r.w / 2, cz = r.z + r.d / 2, col = (a: string[]): string => a[Math.floor(v * a.length) % a.length];
    const solid = (x: number, z: number, w: number, d: number, h = 1): void => { this.rect(p, x - w / 2, z - d / 2, x + w / 2, z + d / 2, fy, fy + h); };
    const lamp = (x: number, z: number): void => { M.box('#fff2cc', x, WH - 0.05, z, 0.5, 0.06, 0.5); };
    lamp(cx, cz);
    switch (r.k) {
      case 'bed': { const bx = cx, bz = r.z + r.d - 1.15, bc = col(['#6a7fa6', '#a65f5f', '#5f8f6e', '#8a6aa6', '#c9a64a']);
        M.box('#6b4a32', bx, 0.25, bz, 1.7, 0.4, 2.1); M.box(bc, bx, 0.52, bz, 1.6, 0.16, 2.0); M.box('#f4f1ea', bx - 0.4, 0.66, bz + 0.8, 0.55, 0.14, 0.35); M.box('#f4f1ea', bx + 0.4, 0.66, bz + 0.8, 0.55, 0.14, 0.35); M.box('#5a3d27', bx, 0.8, r.z + r.d - 0.1, 1.8, 1.0, 0.08);
        M.box('#6b4a32', bx - 1.1, 0.3, bz + 0.85, 0.4, 0.6, 0.4); M.box('#6b4a32', bx + 1.1, 0.3, bz + 0.85, 0.4, 0.6, 0.4); solid(bx, bz, 1.8, 2.2, 0.7);
        M.box('#7a5a3c', r.x + 0.4, 1.0, r.z + 0.5 + (r.w > r.d ? 0.2 : 0), 0.7, 2.0, 0.55); solid(r.x + 0.4, r.z + 0.7, 0.7, 0.6, 2); M.box(col(['#9a4a3a', '#3a6a8a', '#5a8a4a']), cx, 0.02, cz - 0.4, 1.8, 0.03, 1.2); break; }
      case 'living': { const sx = cx, sz = r.z + r.d - 0.7, sc = col(['#4a5568', '#8a5a3c', '#5a6a4a', '#7a4a5a']);
        M.box(sc, sx, 0.3, sz, 2.2, 0.55, 0.9); M.box(sc, sx, 0.75, sz + 0.38, 2.2, 0.5, 0.18); M.box(sc, sx - 1.2, 0.45, sz, 0.2, 0.7, 0.9); M.box(sc, sx + 1.2, 0.45, sz, 0.2, 0.7, 0.9); solid(sx, sz, 2.6, 0.95, 0.8);
        M.box('#6b4a32', sx, 0.22, sz - 1.4, 1.1, 0.4, 0.6); solid(sx, sz - 1.4, 1.1, 0.6, 0.45); M.box(col(['#b0583c', '#2f5d8a', '#c9a64a']), sx, 0.02, sz - 1.2, 2.6, 0.03, 1.8);
        M.box('#3a2a1c', cx, 0.28, r.z + 0.6, 1.5, 0.5, 0.45); solid(cx, r.z + 0.6, 1.5, 0.45, 0.55); M.box('#101214', cx, 1.0, r.z + 0.48, 1.3, 0.75, 0.06); M.box('#2d5a8a', cx, 1.0, r.z + 0.51, 1.2, 0.65, 0.01);
        M.box('#6b4a32', r.x + 0.3, 0.9, cz, 0.4, 1.8, 1.6); solid(r.x + 0.3, cz, 0.4, 1.6, 1.8); M.box('#2f6a3c', r.x + 0.8, 0.5, r.z + r.d - 0.5, 0.4, 1.0, 0.4); break; }
      case 'kitchen': { const z = r.z + r.d - 0.35, wd = Math.min(r.w - 1.4, 4.2);
        M.box('#e8e4dc', cx - 0.4, 0.45, z, wd, 0.9, 0.6); M.box('#4a4540', cx - 0.4, 0.92, z, wd, 0.05, 0.62); M.box('#d0d4d8', cx - 0.4 - wd / 4, 0.95, z, 0.6, 0.04, 0.4); M.box('#2a2a2e', cx - 0.4 + wd / 4, 0.95, z, 0.6, 0.03, 0.4); solid(cx - 0.4, z, wd, 0.6, 0.95);
        M.box('#e8e4dc', cx - 0.4, 1.9, z + 0.12, wd, 0.7, 0.35); M.box('#f4f4f4', cx + wd / 2 + 0.2, 0.95, z, 0.7, 1.9, 0.7); solid(cx + wd / 2 + 0.2, z, 0.7, 0.7, 1.9);
        if (r.d > 3 && r.w > 3.5) { M.box('#7a5a3c', cx, 0.38, cz - 0.2, 1.5, 0.05, 0.9); for (const [dx, dz] of [[-0.65, -0.35], [0.65, -0.35], [-0.65, 0.35], [0.65, 0.35]]) M.box('#5a3d27', cx + dx, 0.19, cz - 0.2 + dz, 0.06, 0.38, 0.06); M.box('#7a5a3c', cx, 0.7, cz - 0.2, 1.5, 0.06, 0.9); solid(cx, cz - 0.2, 1.5, 0.9, 0.78); } break; }
      case 'dining': { M.box('#6b4a32', cx, 0.72, cz, 1.8, 0.07, 1.0); for (const [dx, dz] of [[-0.85, -0.45], [0.85, -0.45], [-0.85, 0.45], [0.85, 0.45]]) M.box('#4a3322', cx + dx, 0.36, cz + dz, 0.07, 0.72, 0.07);
        for (const dx of [-0.5, 0.5]) for (const sg of [-1, 1]) { M.box('#8a6a4a', cx + dx, 0.45, cz + sg * 0.78, 0.42, 0.06, 0.42); M.box('#8a6a4a', cx + dx, 0.75, cz + sg * 0.96, 0.42, 0.55, 0.05); } solid(cx, cz, 1.9, 1.1, 0.8); M.box('#f2efe8', cx, 0.77, cz, 0.5, 0.01, 0.9); break; }
      case 'bath': { const z = r.z + r.d - 0.45; M.box('#f4f4f4', r.x + 0.5, 0.2, z, 0.45, 0.4, 0.65); M.box('#f4f4f4', r.x + 0.5, 0.55, z + 0.28, 0.45, 0.5, 0.18); solid(r.x + 0.5, z, 0.5, 0.7, 0.5);
        M.box('#f4f4f4', r.x + r.w - 0.55, 0.8, z + 0.2, 0.5, 0.1, 0.4); M.box('#f4f4f4', r.x + r.w - 0.55, 0.4, z + 0.28, 0.12, 0.8, 0.12); solid(r.x + r.w - 0.55, z + 0.15, 0.5, 0.4, 0.9); M.box('#bcd4e0', cx, 1.5, r.z + 0.06, 0.6, 0.8, 0.02);
        if (r.w >= 2.4) { M.box('#e9eef0', cx, 0.28, r.z + 0.5, 1.6, 0.55, 0.75); M.box('#aee0f0', cx, 0.5, r.z + 0.5, 1.4, 0.04, 0.6); solid(cx, r.z + 0.5, 1.6, 0.75, 0.6); } else { M.box('#e9eef0', cx, 0.04, r.z + 0.6, 0.85, 0.07, 0.85); M.box('#9fd0e6', r.x + 0.1, 1.0, r.z + 0.6, 0.04, 2.0, 0.85); solid(cx, r.z + 0.6, 0.9, 0.9, 2); } break; }
      case 'study': { M.box('#5a3d27', cx, 0.75, r.z + r.d - 0.45, 1.5, 0.06, 0.7); M.box('#4a3322', cx - 0.65, 0.37, r.z + r.d - 0.45, 0.06, 0.74, 0.65); M.box('#4a3322', cx + 0.65, 0.37, r.z + r.d - 0.45, 0.06, 0.74, 0.65); solid(cx, r.z + r.d - 0.45, 1.5, 0.7, 0.8);
        M.box('#222831', cx, 0.95, r.z + r.d - 0.2, 0.55, 0.35, 0.04); M.box('#2a2a2e', cx, 0.5, r.z + r.d - 1.15, 0.5, 0.08, 0.5); M.box('#2a2a2e', cx, 0.85, r.z + r.d - 1.35, 0.5, 0.7, 0.07);
        M.box('#6b4a32', r.x + 0.25, 1.0, cz, 0.35, 2.0, 1.6); solid(r.x + 0.25, cz, 0.35, 1.6, 2); for (let i = 0; i < 4; i++) M.box(['#9a3a3a', '#3a5a9a', '#c9a64a', '#3a7a4a'][i], r.x + 0.28, 0.45 + i * 0.45, cz, 0.28, 0.3, 1.4); break; }
      case 'hall': M.box('#6b4a32', r.x + r.w - 0.3, 0.45, r.z + r.d / 2, 0.35, 0.9, Math.min(1.2, r.d - 0.4)); M.box('#3a2a1c', r.x + 0.4, 1.0, r.z + r.d - 0.12, 0.8, 0.04, 0.2); for (const x of [0.2, 0.4, 0.6]) M.box('#2a2a2a', r.x + x, 1.55, r.z + r.d - 0.1, 0.04, 0.1, 0.1); M.box('#a0392b', cx, 0.02, cz, Math.max(1, r.w - 0.8), 0.03, Math.min(1.3, r.d - 0.4)); break;
      case 'pantry': for (let i = 0; i < 4; i++) { M.box('#7a5a3c', r.x + r.w - 0.3, 0.4 + i * 0.5, cz, 0.4, 0.05, r.d - 0.6); for (let j = 0; j < 4; j++) M.box(['#c9a64a', '#a65f3a', '#6a8a4a', '#d9d3c7'][(i + j) % 4], r.x + r.w - 0.3, 0.55 + i * 0.5, r.z + 0.5 + j * (r.d - 1) / 3, 0.22, 0.24, 0.22); } solid(r.x + r.w - 0.3, cz, 0.4, r.d - 0.6, 2); break;
      default: break;
    }
    void s;
  }
  private pool(M: Mesher, p: { x: number; z: number; yaw: number }, fy: number, W: number, D: number): void {
    const x0 = 1.5, z0 = D + 3.5, pw = 7, pd = 3.6;
    M.box('#d7d2c4', x0 + pw / 2, -0.04, z0 + pd / 2, pw + 1.6, 0.1, pd + 1.6); M.box('#2d7fae', x0 + pw / 2, -0.07, z0 + pd / 2, pw, 0.06, pd);
    for (const [bx, bz, bw, bd] of [[x0 + pw / 2, z0 - 0.15, pw + 0.3, 0.3], [x0 + pw / 2, z0 + pd + 0.15, pw + 0.3, 0.3], [x0 - 0.15, z0 + pd / 2, 0.3, pd], [x0 + pw + 0.15, z0 + pd / 2, 0.3, pd]]) M.box('#e8e4dc', bx, 0.1, bz, bw, 0.3, bd);
    M.box('#d9a64a', x0 + 1, 0.3, z0 + pd + 1.4, 0.7, 0.1, 1.9); M.box('#d9a64a', x0 + 2.2, 0.3, z0 + pd + 1.4, 0.7, 0.1, 1.9);
    this.rect(p, x0 - 0.3, z0 - 0.3, x0 + pw + 0.3, z0 + pd + 0.3, fy - 2, fy + 0.2); void W;
  }
  private fence(M: Mesher, p: { x: number; z: number; yaw: number }, fy: number, W: number, D: number): void {
    const x0 = -2.5, x1 = W + 2.5, z0 = -5.5, z1 = D + 3;
    for (const [ax, at, a, b] of [['x', z0, x0, x1], ['x', z1, x0, x1], ['z', x0, z0, z1], ['z', x1, z0, z1]] as const) {
      const n = Math.ceil((b - a) / 2.2);
      for (let i = 0; i <= n; i++) { const u = a + ((b - a) * i) / n; M.box('#7a5a3c', ax === 'x' ? u : at, 0.6, ax === 'x' ? at : u, 0.12, 1.2, 0.12); }
      if (ax === 'x') { M.box('#8a6a4a', (a + b) / 2, 0.95, at, b - a, 0.08, 0.05); M.box('#8a6a4a', (a + b) / 2, 0.5, at, b - a, 0.08, 0.05); } else { M.box('#8a6a4a', at, 0.95, (a + b) / 2, 0.05, 0.08, b - a); M.box('#8a6a4a', at, 0.5, (a + b) / 2, 0.05, 0.08, b - a); }
    }
    void p; void fy;
  }

  // ------------------------------------------------------------------ Lobamba homestead (rondavels)
  private buildHomestead(cx: number, cz: number): void {
    const p0 = this.spot(cx, cz, 16, 15, 4); if (!p0) { console.warn('home: no plot for lobamba'); return; }
    const p = { ...p0, yaw: p0.yaw + Math.PI };   // huts' doors face local +z: turn the plot so that side faces the road
    const M = new Mesher(), R = new Mesher(), g = new THREE.Group(), roofG = new THREE.Group(), fy = p.y, doors: Placed['doors'] = [], lock: number[] = [];
    M.box('#c9b48a', 8, -0.05, 7.5, 18, 0.1, 17);                                                                  // swept yard
    this.rect(p, -1, -1, 17, 14.5, fy - 0.2, fy, true);
    HUTS.forEach((h, i) => {
      const N = 14, rin = h.r - 0.18;
      M.cyl(i === 0 ? '#9a6a3c' : '#b07a48', h.x, 0.05, h.z, h.r + 0.05, h.r + 0.05, 0.1, 18);
      for (let k = 0; k < N; k++) {
        const a0 = (k / N) * Math.PI * 2 + Math.PI / 2, a1 = ((k + 1) / N) * Math.PI * 2 + Math.PI / 2, am = (a0 + a1) / 2, isDoor = k === 0;
        const mx = h.x + Math.cos(am) * (h.r - 0.09), mz = h.z + Math.sin(am) * (h.r - 0.09), segL = 2 * h.r * Math.sin(Math.PI / N) + 0.02;
        const col = i === 0 ? '#b5785a' : i === 1 ? '#c58b62' : '#a8693f';
        if (isDoor) { M.box(col, mx, 2.3, mz, segL, 0.6, 0.2, -am + Math.PI / 2); M.box('#4a3322', mx, 0.9, mz, 0.1, 1.8, 0.28, -am + Math.PI / 2); continue; }
        M.box(col, mx, 1.4, mz, segL, 2.8, 0.2, -am + Math.PI / 2);
        const q = [h.x + Math.cos(a0) * h.r, h.z + Math.sin(a0) * h.r, h.x + Math.cos(a1) * h.r, h.z + Math.sin(a1) * h.r, h.x + Math.cos(a1) * rin, h.z + Math.sin(a1) * rin, h.x + Math.cos(a0) * rin, h.z + Math.sin(a0) * rin];
        const pts: number[] = []; for (let t = 0; t < 4; t++) pts.push(...this.toWorld(p, q[t * 2], q[t * 2 + 1])); this.w.collision.addPolygon(pts, fy - 0.2, fy + 2.8, false, true);
      }
      // thatch cone (hidden when inside)
      const cone = new THREE.Mesh(new THREE.ConeGeometry(h.r + 0.55, 2.0, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0xb59a52, roughness: 1, side: THREE.DoubleSide })); cone.position.set(h.x, 2.8 + 1.0, h.z); cone.castShadow = true; roofG.add(cone);
      // door leaf (hinged, faces +z side of hut at angle pi/2 => local (h.x, h.z + r))
      const pivot = new THREE.Group(), leaf = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.8, 0.05), new THREE.MeshStandardMaterial({ color: 0x5a3a24 })); leaf.position.set(0.45, 0.9, 0); pivot.position.set(h.x - 0.45, 0, h.z + h.r - 0.1); pivot.add(leaf); g.add(pivot);
      doors.push({ pivot, open: 0, cx: h.x, cz: h.z + h.r - 0.1, front: i === 0 });
      if (i === 0) lock.push(this.rect(p, h.x - 0.55, h.z + h.r - 0.3, h.x + 0.55, h.z + h.r + 0.1, fy - 0.2, fy + 2.8));
      // furnishings: mats, bed, fire, pots
      const bx = h.x, bz = h.z - 0.2;
      if (h.k === 'bed') { M.box('#6b4a32', bx - 0.9, 0.25, bz - 1.2, 1.4, 0.3, 2.0); M.box('#a65f5f', bx - 0.9, 0.45, bz - 1.2, 1.3, 0.12, 1.9); M.box('#f4f1ea', bx - 0.9, 0.58, bz - 2.0, 0.6, 0.12, 0.35); this.rect(p, bx - 1.6, bz - 2.2, bx - 0.2, bz - 0.2, fy, fy + 0.5); M.box('#7a5a3c', bx + 1.2, 0.9, bz - 0.9, 0.5, 1.8, 0.9); this.rect(p, bx + 0.95, bz - 1.35, bx + 1.45, bz - 0.45, fy, fy + 1.8); M.box('#2f5d8a', bx, 0.03, bz, 1.6, 0.03, 1.6, 0.4); }
      if (h.k === 'living') { M.cyl('#4a3a2c', bx, 0.12, bz, 0.5, 0.5, 0.2, 10); M.cyl('#d9632a', bx, 0.28, bz, 0.12, 0.28, 0.2, 8); this.w.collision.addCircle(...this.toWorld(p, bx, bz), 0.55, fy, fy + 0.5, true); for (const a of [0.5, 2.1, 3.7, 5.3]) M.box('#7a5a3c', bx + Math.cos(a) * 1.3, 0.12, bz + Math.sin(a) * 1.3, 0.55, 0.22, 0.55, a); M.box('#b0583c', bx, 0.02, bz, 2.6, 0.03, 2.6, 0.7); }
      if (h.k === 'kitchen') { for (const [dx, dz, c] of [[-0.9, -0.7, '#7a3a28'], [-0.4, -1.1, '#6a3020'], [0.8, -0.9, '#8a4a30']] as const) M.cyl(c, bx + dx, 0.3, bz + dz, 0.3, 0.38, 0.6, 10); M.box('#7a5a3c', bx + 0.9, 0.4, bz + 0.5, 0.9, 0.8, 0.6); this.rect(p, bx + 0.4, bz + 0.15, bx + 1.4, bz + 0.85, fy, fy + 0.8); M.cyl('#3a3a3a', bx - 0.6, 0.22, bz + 0.5, 0.4, 0.4, 0.3, 10); }
    });
    // reed fence ring + cattle kraal gate
    const fr = 11.5, fcx = 8, fcz = 7;
    for (let k = 0; k < 40; k++) { const a = (k / 40) * Math.PI * 2; if (Math.abs(((a + Math.PI * 2) % (Math.PI * 2)) - Math.PI / 2) < 0.2) continue; M.box('#a58a52', fcx + Math.cos(a) * fr, 0.7, fcz + Math.sin(a) * fr * 0.9, 0.7, 1.4, 0.12, -a + Math.PI / 2); }
    const sign = new THREE.Group(); const board = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.6, 0.05), new THREE.MeshStandardMaterial({ color: 0xc0392b })); board.position.y = 1.5; const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.8, 0.08), new THREE.MeshStandardMaterial({ color: 0x4a3a2a })); post.position.y = 0.9; sign.add(board, post); sign.position.set(4, 0, 14.2); g.add(sign);
    g.add(M.mesh()); roofG.add(R.mesh()); g.add(roofG);
    const light = new THREE.PointLight(0xffc27a, 0, 8, 2); light.position.set(4, 2, 5); light.visible = false; g.add(light);
    // a homestead has its door facing +z; rotate the plot so +z faces the road
    g.position.set(p.x, fy, p.z); g.rotation.y = p.yaw; g.name = 'home-lobamba'; this.scene.add(g);
    this.placed.set('lobamba', { id: 'lobamba', x: p.x, z: p.z, y: fy, yaw: p.yaw, W: 16, D: 15, group: g, roof: roofG, doors, lock, sign, light, door: this.toWorld(p, 4, 7), round: true, rooms: [] });
  }

  // ------------------------------------------------------------------ per frame
  /** Where the front door is (for the phone's "mark on map" / respawn). */
  doorPos(id: string): { x: number; z: number } | null { const h = this.placed.get(id); return h ? { x: h.door[0], z: h.door[1] } : null; }
  homeAt(x: number, z: number, pad = 0.2): string | null {
    for (const h of this.placed.values()) {
      const dx = x - h.x, dz = z - h.z, lx = dx * Math.cos(h.yaw) - dz * Math.sin(h.yaw), lz = dx * Math.sin(h.yaw) + dz * Math.cos(h.yaw);
      if (h.round) { if (Math.hypot(x - h.x, z - h.z) < 14) { for (const t of HUTS) { const [wx, wz] = this.toWorld(h, t.x, t.z); if (Math.hypot(x - wx, z - wz) < t.r - 0.2) return h.id; } } continue; }
      if (lx > -pad && lx < h.W + pad && lz > -pad && lz < h.D + pad) return h.id;
    }
    return null;
  }
  /** Animate doors, lock / unlock, cut away the roof, light the room. Returns a home id on the frame the player walks into a home they own. */
  update(dt: number, foot: { x: number; z: number } | null, owned: string[]): string | null {
    if (!this.placed.size) return null;
    const near = foot ? this.homeAt(foot.x, foot.z) : null; let entered: string | null = null;
    for (const h of this.placed.values()) {
      const own = owned.includes('home-' + h.id), fx = foot?.x ?? 1e9, fz = foot?.z ?? 1e9;
      if (Math.hypot(fx - h.x, fz - h.z) > 80) continue;
      h.sign.visible = !own;
      for (const idx of h.lock) this.w.collision.setPolyActive(idx, !own, h.y - 0.2, h.y + WH);
      h.roof.visible = near !== h.id;
      h.light.visible = near === h.id; h.light.intensity = near === h.id ? 14 : 0;
      for (const d of h.doors) {
        const [wx, wz] = this.toWorld(h, d.cx, d.cz), close = foot ? Math.hypot(foot.x - wx, foot.z - wz) < 1.9 : false, want = close && (!d.front || own) ? 1 : 0;
        d.open += (want - d.open) * Math.min(1, dt * 6); const ax = (d.pivot.userData as Record<string, unknown>)['ax'];
        d.pivot.rotation.y = (ax === 'z' ? 1 : -1) * d.open * 1.7 * (h.round ? -1 : 1);
      }
    }
    if (near !== this.inside) { this.inside = near; if (near && owned.includes('home-' + near)) entered = near; }
    return entered;
  }
}
