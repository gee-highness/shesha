import {makeQuantum, makeCoach} from './vehicles-sa';
import { makeCar, PAINTS, CarKind } from './car-gen';
import * as THREE from 'three';
import { AssetLibrary } from './asset-library';
import type { WorldBuilder } from './world-builder';
import { type CarBody, type CarHit, boxContact, carImpulse, yawInertia } from '../physics/collision';
import type { TrafficSignals } from './traffic-signals';
import type { RoadGraph } from '../road-graph';

interface Crash { x: number; z: number; yaw: number; vx: number; vz: number; w: number; t: number }
interface Agent { pin?: number; lat?: number; latT?: number; slowT?: number; ovLead?: Agent; ovCount?: number; crash?: Crash; routed?: boolean; turn?: Float32Array; wT?: number; lift?: number; dzs: number[]; cruise: number; obj: THREE.Group; pts: number[]; seg: number; s: number; speed: number; w: number; cum: number[]; len: number; }

/** Ambient traffic that drives the real OSM road geometry, on the left (Eswatini). */
export class RoadTraffic {
  private agents: Agent[] = []; private upV = new THREE.Vector3(0, 1, 0); private xV = new THREE.Vector3(1, 0, 0); private qT = new THREE.Quaternion();
  private candidates: number[] = [];
  private timer = 0;
  private readonly N = 44;
  /** Road graph for whole trips through junctions (set by the scene once navigation has built it). */
  public graph?: () => RoadGraph | undefined;
  private density = 0.6; public hour = 12;
  /**
   * Traffic volume by clock time, shaped like a real weekday in Manzini: near-empty small hours, a sharp school/work peak 06:30-08:30,
   * steady daytime trade, a longer home-time peak 16:00-18:30, thinning through the evening.
   */
  public setHour(h: number): void {
    this.hour = h; const bell = (c: number, w: number): number => Math.exp(-((h - c) * (h - c)) / (2 * w * w));
    const day = Math.max(0, Math.min(1, (h - 4.5) / 2)) * Math.max(0, Math.min(1, (22.5 - h) / 3));
    this.density = Math.max(0.06, Math.min(1, 0.06 + 0.42 * day + 0.6 * bell(7.4, 0.75) + 0.58 * bell(17.2, 1.0) + 0.1 * bell(13, 0.8)));
  }
  /** How many agents are on the road right now (minibus taxis come first in the list, so they dominate quiet hours as in real life). */
  private get active(): number { return Math.max(4, Math.round(this.agents.length * this.density)); }
  public signals?: TrafficSignals;
  /** Extra stop lines (lowered level-crossing booms): distance to stop at, or null. */
  public extraStop?: (x: number, z: number, hx: number, hz: number) => number | null;
  /** Every far-away vehicle is one instance of a two-box silhouette (body + cabin, vertex-coloured): one draw call for the lot. */
  private prox!: THREE.InstancedMesh; private proxM = new THREE.Matrix4(); private proxS = new THREE.Vector3(); private proxN = 0;
  private static silhouette(): THREE.BufferGeometry {
    const a = new THREE.BoxGeometry(1.8, 0.7, 4.3).translate(0, 0.62, 0).toNonIndexed(), b = new THREE.BoxGeometry(1.5, 0.5, 2.1).translate(0, 1.2, -0.15).toNonIndexed();
    const na = a.attributes['position'].count, nb = b.attributes['position'].count, pos = new Float32Array((na + nb) * 3), nor = new Float32Array((na + nb) * 3), col = new Float32Array((na + nb) * 3);
    pos.set(a.attributes['position'].array); pos.set(b.attributes['position'].array, na * 3); nor.set(a.attributes['normal'].array); nor.set(b.attributes['normal'].array, na * 3);
    col.fill(1, 0, na * 3); for (let i = na; i < na + nb; i++) { col[i * 3] = 0.12; col[i * 3 + 1] = 0.14; col[i * 3 + 2] = 0.17; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
  }

  constructor(private scene: THREE.Scene, private world: WorldBuilder) {
    world.roadWays.forEach((w, i) => { if (w.c <= 4 && w.p.length >= 6) this.candidates.push(i); });
    this.populate();
  }

  /** Minibus taxis (most common in towns) and long-distance coaches share the same lanes as the car models. */
  private addPublicTransport(): void {
    const stripes = [0x1e5bb8, 0x0e8a4a, 0xd7261e, 0xf2a900, 0x6a2c91];
    for (let i = 0; i < 9; i++) {
      const coach = i >= 7, g = coach ? makeCoach(stripes[i % 5]) : makeQuantum(stripes[i % 5]);
      { const old = g.userData['proxy'] as THREE.Object3D | undefined; if (old) { old.removeFromParent(); g.userData['proxy'] = undefined; } g.userData['pc'] = new THREE.Color(0xe8e8e8); g.userData['ps'] = coach ? [1.4, 2.4, 2.8] : [1.08, 1.5, 1.2]; }
      this.scene.add(g); g.visible = false;
      this.agents.push({ dzs: [], cruise: coach ? 17 : 13, obj: g, pts: [], seg: 0, s: 0, speed: 0, w: 6, cum: [], len: 0 });
    }
  }

  private async populate(): Promise<void> {
    this.addPublicTransport();
    this.prox = new THREE.InstancedMesh(RoadTraffic.silhouette(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3 }), this.N + 9); this.prox.name = 'traffic-far'; this.prox.frustumCulled = false; this.prox.count = 0; this.scene.add(this.prox);
    // the real street mix: white/silver sedans, hatches, bakkies and SUVs (generated bodies, ~1.5k triangles, one material)
    const MIX: CarKind[] = ['sedan', 'bakkie', 'hatch', 'suv', 'taxi', 'hothatch', 'bakkie1', 'sedan', 'lux', 'hatch', 'coupe', 'cruiser', 'bakkie', 'kombi', 'sport', 'box', 'sedan', 'police', 'suv', 'hatch', 'dropside', 'sedan', 'ambulance', 'garbage', 'hatch', 'fire'];
    for (let i = 0; i < this.N; i++) {
      const kind = MIX[i % MIX.length], col = kind === 'taxi' ? [0.95, 0.76, 0.08] : kind === 'police' || kind === 'ambulance' ? [0.96, 0.96, 0.95] : kind === 'fire' ? [0.8, 0.08, 0.06] : kind === 'garbage' ? [0.1, 0.45, 0.2] : PAINTS[(i * 7 + 3) % PAINTS.length];
      const g = makeCar(kind, col); g.visible = false;
      g.userData['kind'] = kind; g.userData['pc'] = new THREE.Color(col[0], col[1], col[2]); g.userData['ps'] = [1, 1, 1];
      this.scene.add(g);
      this.agents.push({ dzs: [], cruise: 12, obj: g, pts: [], seg: 0, s: 0, speed: 0, w: 6, cum: [], len: 0 });
    }
  }

  /** A whole trip through the road graph: start out of sight near the player, drive to somewhere 0.7-2.6 km away, turning at junctions. */
  private routeSpawn(a: Agent, px: number, pz: number): boolean {
    const g = this.graph?.(); if (!g) return false;
    for (let tries = 0; tries < 4; tries++) {
      const s = g.randomNode(px, pz, 170, 620), e = g.randomNode(px, pz, 700, 2600); if (s < 0 || e < 0 || s === e) continue;
      const [sx, sz] = g.nodeXZ(s), [ex, ez] = g.nodeXZ(e); const r = g.route(sx, sz, ex, ez); if (!r || r.length < 250 || r.pts.length < 6) continue;
      const pts = r.pts, n = pts.length / 2, turn = new Float32Array(n);
      for (let i = 1; i + 1 < n; i++) { const ax = pts[i * 2] - pts[i * 2 - 2], az = pts[i * 2 + 1] - pts[i * 2 - 1], bx = pts[i * 2 + 2] - pts[i * 2], bz = pts[i * 2 + 3] - pts[i * 2 + 1]; turn[i] = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)); }
      a.pts = pts as number[]; a.cum = r.cum as number[]; a.len = r.length; a.seg = 0; a.s = 2; a.dzs = []; a.routed = true; a.turn = turn; a.wT = 0;
      const way = this.world.roadAt(pts[0], pts[1]); a.w = way?.w ?? 6; a.lift = this.world.roadLift(way?.c ?? 4);
      a.cruise = ((way?.c ?? 4) <= 2 ? 15 : 9) + Math.random() * 5; a.speed = a.cruise * 0.8; a.obj.visible = true; a.obj.position.set(pts[0], this.world.groundHeightAt(pts[0], pts[1]), pts[1]);
      return true;
    }
    return false;
  }

  private respawn(a: Agent, px: number, pz: number): void {
    a.crash = undefined;
    if (this.routeSpawn(a, px, pz)) return; a.routed = false;
    for (let tries = 0; tries < 40; tries++) {
      const wi = this.candidates[Math.floor(Math.random() * this.candidates.length)];
      const way = this.world.roadWays[wi];
      const p = way.p; const k = Math.floor(Math.random() * (p.length / 2));
      const x = p[k * 2] / 10, z = p[k * 2 + 1] / 10; const d = Math.hypot(x - px, z - pz);
      if (d < 160 || d > 650) continue;
      let pts: number[] = [];
      for (let i = 0; i < p.length; i += 2) pts.push(p[i] / 10, p[i + 1] / 10);
      let rev = false;
      if (!way.o && Math.random() < 0.5) { const r: number[] = []; for (let i = pts.length - 2; i >= 0; i -= 2) r.push(pts[i], pts[i + 1]); pts = r; rev = true; }
      const cum = [0]; for (let i = 2; i < pts.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
      const len = cum[cum.length - 1]; if (len < 40) continue;
      let dzs = way.dz ? way.dz.map((v) => v / 10) : pts.map(() => 0);
      if (rev) dzs = dzs.slice().reverse();
      a.pts = pts; a.cum = cum; a.len = len; a.w = way.w; a.seg = 0; a.dzs = dzs; a.lift = this.world.roadLift(way.c);
      // start at the picked vertex's distance (reverse-aware nearest vertex)
      let best = 0, bd = 1e9; for (let i = 0; i < pts.length; i += 2) { const dd = Math.hypot(pts[i] - x, pts[i + 1] - z); if (dd < bd) { bd = dd; best = i / 2; } }
      a.s = cum[best] * 0.98; a.cruise = (way.c <= 2 ? 15 : 9) + Math.random() * 6; if (way.ms) a.cruise = Math.min(a.cruise, (way.ms * 0.95) / 3.6); a.speed = a.cruise;
      a.obj.visible = true; return;
    }
  }

  /** Headlight emitters for the nearest visible cars: position a few metres ahead of the bonnet. */
  nearestCars(px: number, pz: number, k: number): { x: number; y: number; z: number }[] {
    const o: { d: number; x: number; y: number; z: number }[] = [];
    for (const a of this.agents) { const hd = a.obj.userData['hd'] as [number, number] | undefined; if (!a.obj.visible || !hd) continue; const d = Math.hypot(a.obj.position.x - px, a.obj.position.z - pz); if (d < 90) o.push({ d, x: a.obj.position.x + hd[0] * 4.5, y: a.obj.position.y + 0.8, z: a.obj.position.z + hd[1] * 4.5 }); }
    return o.sort((p, q) => p.d - q.d).slice(0, k);
  }
  /** Emergency vehicles with sirens on (set each frame): nearby traffic slows to a crawl. */
  sirens: { x: number; z: number }[] = [];
  /** Carjack: the nearest traffic car within `maxD` leaves the simulation (respawns out of sight); returns where it stood. */
  take(px: number, pz: number, maxD: number): { x: number; y: number; z: number; yaw: number; kind: string } | null {
    let best = -1, bd = maxD;
    this.agents.forEach((a, i) => { if (!a.obj.visible) return; const b = this.body(a, i), d = Math.hypot(b.x - px, b.z - pz) - b.hw; if (d < bd) { bd = d; best = i; } });
    if (best < 0) return null;
    const a = this.agents[best], b = this.body(a, best), out = { x: b.x, y: a.obj.position.y, z: b.z, yaw: b.yaw, kind: (a.obj.userData['kind'] as string) ?? '' };
    a.obj.visible = false; this.respawn(a, px, pz); return out;
  }
  /** A collision shoved this car: lose speed in proportion to the hit. */
  hit(id: number, impact: number): void { const a = this.agents[id]; if (a && !a.crash) a.speed = Math.max(0, a.speed - impact * 0.6); }

  // ---------------- real crashes: a car that is hit leaves its lane and becomes a free rigid body until it comes to rest
  private dims(a: Agent): { hl: number; hw: number; mass: number } {
    const z = a.obj.userData['size'] as { L: number; W: number } | undefined, L = z?.L ?? 4.5, W = z?.W ?? 1.8;
    return { hl: L / 2, hw: W / 2, mass: L > 9 ? 12000 : Math.max(950, Math.min(4500, 1150 + (L - 4.2) * 520 + (W - 1.75) * 900)) };
  }
  private body(a: Agent, id: number): CarBody {
    const d = this.dims(a), c = a.crash;
    if (c) return { id, x: c.x, z: c.z, yaw: c.yaw, hl: d.hl, hw: d.hw, vx: c.vx, vz: c.vz, w: c.w, mass: d.mass };
    const hd = (a.obj.userData['hd'] as [number, number] | undefined) ?? [0, 1];
    return { id, x: a.obj.position.x, z: a.obj.position.z, yaw: Math.atan2(hd[0], hd[1]), hl: d.hl, hw: d.hw, vx: hd[0] * a.speed, vz: hd[1] * a.speed, w: 0, mass: d.mass };
  }
  /** Every visible traffic car as an oriented box for the player's collision solver. */
  bodies(): CarBody[] { const out: CarBody[] = []; this.agents.forEach((a, id) => { if (a.obj.visible && (a.pts.length || a.crash)) out.push(this.body(a, id)); }); return out; }
  /** Apply an impulse from a collision: the car is knocked out of its lane and slides / spins on its tyres. */
  applyHit(h: CarHit): void {
    const a = this.agents[h.id]; if (!a) return;
    const b = this.body(a, h.id);
    if (!a.crash) a.crash = { x: b.x, z: b.z, yaw: b.yaw, vx: b.vx, vz: b.vz, w: 0, t: 0 };
    const c = a.crash; c.x += h.sx; c.z += h.sz; c.vx += h.jx / b.mass; c.vz += h.jz / b.mass; c.w += ((h.pz - b.z) * h.jx - (h.px - b.x) * h.jz) / yawInertia(b); c.t = 0;
  }
  private crashStep(a: Agent, id: number, dt: number, px: number, pz: number): void {
    const c = a.crash!, d = this.dims(a); c.t += dt;
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), rx = fz, rz = -fx;
    let vf = c.vx * fx + c.vz * fz, vl = c.vx * rx + c.vz * rz;
    const step = (v: number, dec: number) => (Math.abs(v) <= dec ? 0 : v - Math.sign(v) * dec);
    vl = step(vl, 7.5 * dt);                                     // tyres scrubbing sideways (~0.75 g)
    vf = step(vf, (c.t > 0.4 ? 5.5 : 1.5) * dt);                 // the startled driver gets on the brakes
    c.vx = fx * vf + rx * vl; c.vz = fz * vf + rz * vl;
    c.w = step(c.w, (2.2 + Math.abs(vl) * 0.25) * dt) * Math.exp(-0.6 * dt);
    c.x += c.vx * dt; c.z += c.vz * dt; c.yaw += c.w * dt;
    const y = this.world.groundHeightAt(c.x, c.z, a.obj.position.y + 1) + (a.lift ?? 0.1) * 0;
    const me: CarBody = { id, x: c.x, z: c.z, yaw: c.yaw, hl: d.hl, hw: d.hw, vx: c.vx, vz: c.vz, w: c.w, mass: d.mass };
    this.world.collision.pushBody(me, y);                        // walls, poles, buildings
    for (let j = 0; j < this.agents.length; j++) {               // chain reactions with the rest of the traffic
      const o = this.agents[j]; if (o === a || !o.obj.visible || !(o.pts.length || o.crash)) continue;
      if (Math.abs(o.obj.position.x - me.x) > 8 || Math.abs(o.obj.position.z - me.z) > 8) continue;
      const ob = this.body(o, j), ct = boxContact(me, ob); if (!ct) continue;
      const bx = ob.vx, bz = ob.vz, bw = ob.w; carImpulse(me, ob, ct, 0.15, 0.45);
      me.x += ct.nx * ct.pen * 0.5; me.z += ct.nz * ct.pen * 0.5;
      if (Math.hypot(ob.vx - bx, ob.vz - bz) + Math.abs(ob.w - bw) > 0.05) { if (!o.crash) o.crash = { x: ob.x, z: ob.z, yaw: ob.yaw, vx: bx, vz: bz, w: 0, t: 0 }; const oc = o.crash; oc.vx = ob.vx; oc.vz = ob.vz; oc.w = ob.w; oc.x -= ct.nx * ct.pen * 0.5; oc.z -= ct.nz * ct.pen * 0.5; }
    }
    c.x = me.x; c.z = me.z; c.vx = me.vx; c.vz = me.vz; c.w = me.w;
    a.obj.position.set(c.x, y + (a.lift ?? 0.1), c.z); a.obj.quaternion.setFromAxisAngle(this.upV, c.yaw);
    a.obj.userData['hd'] = [Math.sin(c.yaw), Math.cos(c.yaw)]; a.speed = Math.max(0, vf);
    // back on its way once it has stopped and nobody is watching (or it slid far out of the world's way)
    const still = Math.hypot(c.vx, c.vz) < 0.3 && Math.abs(c.w) < 0.1, far = Math.hypot(c.x - px, c.z - pz);
    if ((still && c.t > 6 && far > 45) || far > 700 || c.t > 90) this.respawn(a, px, pz);
  }

  pair: Agent[] = []; pairInfo() { const [A, B] = this.pair; return A && B ? { Aspd: +A.speed.toFixed(1), Bspd: +B.speed.toFixed(1), gap: +(A.s - B.s).toFixed(1), slowT: +(B.slowT ?? 0).toFixed(1), w: +B.w.toFixed(1), lat: B.lat, latT: B.latT, Bseg: B.seg, Aseg: A.seg, cr: +B.cruise.toFixed(1), tn: B.turn ? +B.turn[Math.min(B.seg + 1, B.turn.length - 1)].toFixed(2) : null, Bpts: B.pts === A.pts } : null; }
  overtakes = 0;
  /** Test hook: make the n nearest routed cars crawl so followers are forced to overtake. */
  debugSlow(px: number, pz: number, _n: number): number {
    const l = this.agents.filter((a) => a.routed && a.pts.length && a.obj.visible && !a.crash).sort((a, b) => Math.hypot(a.obj.position.x - px, a.obj.position.z - pz) - Math.hypot(b.obj.position.x - px, b.obj.position.z - pz));
    const A = l[0], B = l[1]; if (!A || !B) return 0;
    A.cruise = 3; A.pin = 3; A.speed = 3; A.w = Math.max(A.w, 8);                       // crawling leader on a wide road
    B.pts = A.pts; B.cum = A.cum; B.len = A.len; B.dzs = A.dzs; B.turn = A.turn; B.seg = A.seg; B.s = Math.max(0, A.s - 14); B.speed = 12; B.cruise = 16; B.pin = undefined; B.w = A.w; B.lat = 0; B.latT = 0; B.slowT = 0;
    this.pair = [A, B]; return A.w;
  }
  debugLat(): number[] { return this.agents.filter((a) => a.latT).map((a) => +(a.lat ?? 0).toFixed(2)); }
  /** True when no oncoming or crossing car occupies the passing lane ahead of `a` (scale shortens the look-ahead when already out). */
  private laneClear(a: Agent, hd: [number, number], scale = 1): boolean {
    const look = (45 + a.speed * 4) * scale;
    for (const o of this.agents) {
      if (o === a || !o.obj.visible || !o.pts.length) continue;
      const ox = o.obj.position.x - a.obj.position.x, oz = o.obj.position.z - a.obj.position.z, ah = ox * hd[0] + oz * hd[1];
      if (ah < -8 || ah > look + o.speed * 3) continue;
      const oh = o.obj.userData['hd'] as [number, number] | undefined; if (!oh) continue;
      const lat = -ox * hd[1] + oz * hd[0];
      if (oh[0] * hd[0] + oh[1] * hd[1] < 0.3 && Math.abs(lat) < 5.5 + (ah < 0 ? 0 : 0)) return false;   // oncoming (or crossing) in the way
      if (o !== a.ovLead && Math.abs(lat - 3) < 2.2 && ah > -6 && ah < 25) return false;               // someone already out there
    }
    return true;
  }

  update(dt: number, px: number, pz: number): void {
    this.timer += dt; this.proxN = 0;
    const up = this.upV;
    const act = this.active;
    for (let ai = 0; ai < this.agents.length; ai++) {
      const a = this.agents[ai];
      if (ai >= act) { // off the road at this hour: finish out of sight, then stay parked in the pool
        if (a.pts.length && Math.hypot(a.obj.position.x - px, a.obj.position.z - pz) > 260) { a.pts = []; a.obj.visible = false; }
        if (!a.pts.length) { a.obj.visible = false; continue; }
      }
      if (!a.pts.length) { if (this.timer > 0.2) this.respawn(a, px, pz); continue; }
      if (a.crash) { this.crashStep(a, ai, dt, px, pz); continue; }
      // yield: brake for the player (or anything) ahead in our lane, else return to cruising speed
      const hx = a.obj.position.x - px, hz = a.obj.position.z - pz;
      const hd = a.obj.userData['hd'] as [number, number] | undefined;
      let blocked = false;
      if (hd) { const ahead = -(hx * hd[0] + hz * hd[1]), side = Math.abs(-hx * hd[1] + hz * hd[0]); blocked = ahead > 0 && ahead < 14 + a.speed * 0.8 && side < 2.4; }
      let want = a.pin ?? a.cruise, leader: Agent | null = null;
      if (hd) { // follow the vehicle ahead: keep a 2 s gap, match its speed, queue nose-to-tail at a stop
        for (const o of this.agents) {
          if (o === a || !o.obj.visible || !o.pts.length) continue; const ox = o.obj.position.x - a.obj.position.x, oz = o.obj.position.z - a.obj.position.z;
          const ah = ox * hd[0] + oz * hd[1]; if (ah <= 0 || ah > 12 + a.speed * 2.2) continue; if (Math.abs(-ox * hd[1] + oz * hd[0]) > 1.9) continue;
          const oh = o.obj.userData['hd'] as [number, number] | undefined; if (oh && oh[0] * hd[0] + oh[1] * hd[1] < 0.3) continue;   // oncoming or crossing traffic is not a leader
          want = Math.min(want, Math.max(0, o.speed + (ah - 7 - a.speed * 0.9) * 0.7)); leader = o;
        }
      }
      // overtaking: stuck behind a slow car on a road wide enough for it, nothing oncoming -> pull out, pass, tuck back in
      if (a.routed && hd) {
        if (!a.latT) {
          a.slowT = leader && leader.speed < a.cruise * 0.8 && a.speed > 0.8 && a.w >= 5.5 && !(a.turn && a.turn[Math.min(a.seg + 1, a.turn.length - 1)] > 0.4) ? (a.slowT ?? 0) + dt : Math.max(0, (a.slowT ?? 0) - dt);
          if (leader && (a.slowT ?? 0) > 3 && this.laneClear(a, hd)) { a.latT = 3.1; a.ovLead = leader; a.slowT = 0; this.overtakes++; }
        } else {
          const ol = a.ovLead; let done = !ol || !ol.pts.length;
          if (ol) { const ox = ol.obj.position.x - a.obj.position.x, oz = ol.obj.position.z - a.obj.position.z; if (ox * hd[0] + oz * hd[1] < -9) done = true; }
          if (done || !this.laneClear(a, hd, 0.6)) { a.latT = 0; a.ovLead = undefined; } else want = Math.max(want, Math.min(a.cruise * 1.2, (ol?.speed ?? 0) + 6));
        }
        const dl = (a.latT ?? 0) - (a.lat ?? 0); a.lat = (a.lat ?? 0) + Math.sign(dl) * Math.min(Math.abs(dl), 1.6 * dt);
      }
      if (a.routed && a.turn) { // slow for the bend or junction turn coming up (comfortable ~2.5 m/s2 lateral)
        const nx = Math.min(a.seg + 1, a.turn.length - 1), dn = a.cum[nx] - a.s, ang = a.turn[nx];
        if (ang > 0.25 && dn < 8 + a.speed * 1.6) want = Math.min(want, Math.max(3.2, 13.5 - ang * 7.5));
      }
      if (hd && this.extraStop) { const sd = this.extraStop(a.obj.position.x, a.obj.position.z, hd[0], hd[1]); if (sd !== null) want = Math.min(want, Math.sqrt(2 * 3.5 * Math.max(0, sd))); }
      if (hd && this.signals) { const sd = this.signals.stopDistance(a.obj.position.x, a.obj.position.z, hd[0], hd[1], a.speed); if (sd !== null) want = Math.min(want, Math.sqrt(2 * 3.5 * Math.max(0, sd - 2.5))); }
      for (const sr of this.sirens) if (Math.hypot(sr.x - a.obj.position.x, sr.z - a.obj.position.z) < 55) { want = Math.min(want, 2.5); break; }   // pull over / crawl for emergency vehicles
      a.speed = blocked ? Math.max(0, a.speed - 14 * dt) : a.speed > want ? Math.max(want, a.speed - 7 * dt) : Math.min(want, a.speed + 4 * dt);
      a.s += a.speed * dt;
      if (a.s >= a.len - 1 || Math.hypot(a.obj.position.x - px, a.obj.position.z - pz) > 800) { this.respawn(a, px, pz); continue; }
      let i = a.seg; while (i + 1 < a.cum.length - 1 && a.cum[i + 1] < a.s) i++; while (i > 0 && a.cum[i] > a.s) i--; a.seg = i;
      const x0 = a.pts[i * 2], z0 = a.pts[i * 2 + 1], x1 = a.pts[i * 2 + 2], z1 = a.pts[i * 2 + 3];
      const L = Math.hypot(x1 - x0, z1 - z0) || 1, t = (a.s - a.cum[i]) / L, dx = (x1 - x0) / L, dz = (z1 - z0) / L;
      if (a.routed) { a.wT = (a.wT ?? 0) - dt; if (a.wT <= 0) { a.wT = 0.7 + Math.random() * 0.4; const wy = this.world.roadAt(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t); if (wy) { a.w += (wy.w - a.w) * 0.6; a.lift = this.world.roadLift(wy.c); const lim = wy.ms ? (wy.ms * 0.95) / 3.6 : wy.c <= 2 ? 18 : wy.c <= 4 ? 13 : 9; a.cruise += (Math.min(lim, (wy.c <= 2 ? 15 : 9) + (ai % 7)) - a.cruise) * 0.5; } } }
      const off = Math.min(a.w / 4, 2.2) - (a.lat ?? 0); // keep left; overtaking pulls out to the right
      const x = x0 + (x1 - x0) * t + dz * off, z = z0 + (z1 - z0) * t - dx * off;
      // designed road profile (world.roadSurface reads way.y); the height hint keeps cars on their own layer at overpasses
      const yH = Math.hypot(a.obj.position.x - x, a.obj.position.z - z) > 6 ? undefined : a.obj.position.y + 1.2;
      const tg = (px: number, pz: number) => this.world.groundHeightAt(px, pz, yH);
      const h = tg(x, z), hf = tg(x + dx * 1.6, z + dz * 1.6), hb = tg(x - dx * 1.6, z - dz * 1.6);
      a.obj.position.set(x, h, z); a.obj.userData['hd'] = [dx, dz];
      a.obj.quaternion.setFromAxisAngle(up, Math.atan2(dx, dz)).multiply(this.qT.setFromAxisAngle(this.xV, -Math.atan2(hf - hb, 3.2)));
      const dp = Math.hypot(x - px, z - pz), near = dp < 75, car = a.obj.userData['car'] as THREE.Object3D | undefined, proxy = a.obj.userData['proxy'] as THREE.Object3D | undefined;
      if (car) car.visible = near; if (proxy) proxy.visible = false;
      if (!near && dp < 330 && this.prox && this.proxN < this.prox.instanceMatrix.count) { const ps = a.obj.userData['ps'] as number[]; this.prox.setMatrixAt(this.proxN, this.proxM.compose(a.obj.position, a.obj.quaternion, this.proxS.set(ps[0], ps[1], ps[2]))); this.prox.setColorAt(this.proxN++, a.obj.userData['pc'] as THREE.Color); }          // full model only up close, silhouette to 330 m, then nothing
      if (near) { const sp = ((a.obj.userData['spin'] as number) || 0) + (a.speed / (((a.obj.userData['size'] as { wr: number } | undefined)?.wr) ?? 0.33)) * dt; a.obj.userData['spin'] = sp; for (const w of (a.obj.userData['wheels'] as THREE.Object3D[]) ?? []) w.rotation.x = sp; }
    }
    if (this.prox) { this.prox.count = this.proxN; this.prox.instanceMatrix.needsUpdate = true; if (this.prox.instanceColor) this.prox.instanceColor.needsUpdate = true; }
  }
}
