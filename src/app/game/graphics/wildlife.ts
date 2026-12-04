import * as THREE from 'three';
import type { WorldBuilder } from './world-builder';
import type { CarBody } from '../physics/collision';

interface Animal { x: number; z: number; y: number; yaw: number; speed: number; turnT: number; dead: number; kind: 0 | 1; home: number; active: boolean; flee: number; hp: number }
const N = 28, BIRDS = 26;

/** Merge boxes into one geometry (cheap procedural animals; instanced = 2 draw calls for every cow and goat). */
function animalGeo(scale: number, headLen: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, l: number, x: number, y: number, z: number) => parts.push(new THREE.BoxGeometry(w, h, l).translate(x, y, z));
  box(0.55 * scale, 0.6 * scale, 1.25 * scale, 0, 0.85 * scale, 0);                              // body
  box(0.28 * scale, 0.3 * scale, headLen * scale, 0, 1.05 * scale, 0.75 * scale);                 // head and neck
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.12 * scale, 0.6 * scale, 0.12 * scale, sx * 0.2 * scale, 0.3 * scale, sz * 0.46 * scale);   // legs
  let n = 0; for (const g of parts) n += g.attributes['position'].count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), idx: number[] = []; let o = 0;
  for (const g of parts) { pos.set(g.attributes['position'].array as Float32Array, o * 3); nor.set(g.attributes['normal'].array as Float32Array, o * 3); for (const i of g.index!.array) idx.push(i + o); o += g.attributes['position'].count; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setIndex(idx); return out;
}

/**
 * Wildlife (M6 v1): cattle and goats grazing on grassy ground around the player (they scatter from fast cars and runners, and can be
 * killed by the player's car), plus flocks of birds circling in daylight. Everything is instanced.
 */
export class Wildlife {
  private an: Animal[] = []; private cows: THREE.InstancedMesh; private goats: THREE.InstancedMesh; private birds: THREE.InstancedMesh;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private v = new THREE.Vector3(); private sc = new THREE.Vector3(1, 1, 1);
  private t = 0; private spawnT = 0; kills = 0; private day = 1;
  constructor(scene: THREE.Scene, private world: WorldBuilder) {
    this.cows = new THREE.InstancedMesh(animalGeo(1.15, 0.5), new THREE.MeshStandardMaterial({ color: 0xd9d2c5, roughness: 0.9 }), N);
    this.goats = new THREE.InstancedMesh(animalGeo(0.6, 0.4), new THREE.MeshStandardMaterial({ color: 0x8b6a4a, roughness: 0.95 }), N);
    const bird = new THREE.BufferGeometry(); bird.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.3, -0.7, 0.05, 0, 0, 0, -0.25, 0, 0, 0.3, 0, 0, -0.25, 0.7, 0.05, 0], 3)); bird.computeVertexNormals();
    this.birds = new THREE.InstancedMesh(bird, new THREE.MeshBasicMaterial({ color: 0x1c1c1c, side: THREE.DoubleSide, fog: true }), BIRDS);
    for (const im of [this.cows, this.goats, this.birds]) { im.frustumCulled = false; im.count = 0; scene.add(im); }
    this.cows.castShadow = this.goats.castShadow = true;
    for (let i = 0; i < N; i++) this.an.push({ x: 0, z: 0, y: 0, yaw: 0, speed: 0, turnT: 0, dead: 0, kind: 0, home: 0, active: false, flee: 0, hp: 1 });
  }

  setHour(h: number): void { this.day = h > 6 && h < 17.5 ? 1 : 0; }

  private spawn(a: Animal, px: number, pz: number): boolean {
    for (let k = 0; k < 14; k++) {
      const an = Math.random() * 6.283, r = 70 + Math.random() * 120, x = px + Math.cos(an) * r, z = pz + Math.sin(an) * r;
      const c = this.world.classifySurfaceAt(x, z); if (c !== 1 && c !== 2 && c !== 3) continue;
      if (this.world.onPavement(x, z) || this.world.nearBuildingPublic(x, z) || this.world.roadAt(x, z)) continue;
      // herds: neighbours share the kind of the cell
      const hk = Math.abs(Math.floor(x / 160) * 31 + Math.floor(z / 160) * 17) % 3;
      Object.assign(a, { x, z, y: this.world.groundHeightAt(x, z), yaw: Math.random() * 6.283, speed: 0, turnT: Math.random() * 4, dead: 0, kind: hk === 0 ? 0 : 1, home: 0, active: true, flee: 0, hp: 1 });
      return true;
    }
    return false;
  }

  /** `cars` includes the player's car (id -1); `runner` = a player on foot moving fast. */
  update(dt: number, px: number, pz: number, cars: CarBody[], runner: { x: number; z: number; v: number } | null): number {
    this.t += dt; this.spawnT -= dt; let killed = 0;
    for (const a of this.an) {
      if (!a.active) { if (this.spawnT <= 0) { this.spawnT = 0.4; this.spawn(a, px, pz); } continue; }
      if (Math.hypot(a.x - px, a.z - pz) > 230) { a.active = false; continue; }
      if (a.dead > 0) { a.dead -= dt; if (a.dead <= 0) a.active = false; continue; }
      // threats: fast cars within 25 m, a sprinting player within 10 m
      let fx = 0, fz = 0, scare = false;
      for (const c of cars) { const dx = a.x - c.x, dz = a.z - c.z, d = Math.hypot(dx, dz), sp = Math.hypot(c.vx, c.vz);
        if (sp > 5 && d < 28) { scare = true; fx += dx / (d || 1); fz += dz / (d || 1); }
        // road-kill: the box of the car (with 0.35 m body radius)
        if (sp > 4) { const s = Math.sin(c.yaw), co = Math.cos(c.yaw), u = dx * s + dz * co, v = dx * co - dz * s; if (Math.abs(u) < c.hl + 0.4 && Math.abs(v) < c.hw + 0.35) { a.dead = 25; a.speed = 0; killed++; this.kills++; a.yaw = c.yaw; } } }
      if (runner && runner.v > 3.5 && Math.hypot(a.x - runner.x, a.z - runner.z) < 10) { scare = true; fx += a.x - runner.x; fz += a.z - runner.z; }
      if (a.dead > 0) continue;
      if (scare) { a.flee = 3; a.yaw = Math.atan2(fx, fz); }
      a.flee = Math.max(0, a.flee - dt);
      a.turnT -= dt; if (a.turnT <= 0) { a.turnT = 3 + Math.random() * 6; if (!a.flee) { a.yaw += (Math.random() - 0.5) * 2.2; a.speed = Math.random() < 0.55 ? 0 : 0.5 + Math.random() * 0.4; } }
      const sp = a.flee ? (a.kind ? 6 : 5) : a.speed;
      const nx = a.x + Math.sin(a.yaw) * sp * dt, nz = a.z + Math.cos(a.yaw) * sp * dt;
      if (sp > 0) { const c = this.world.classifySurfaceAt(nx, nz); if (!this.world.roadAt(nx, nz) && !this.world.onPavement(nx, nz) && !this.world.nearBuildingPublic(nx, nz) && c !== 12 && this.world.waterAt(nx, nz) === null) { a.x = nx; a.z = nz; } else { a.yaw += 2.4; a.turnT = 0.5; } }
      a.y = THREE.MathUtils.damp(a.y, this.world.groundHeightAt(a.x, a.z), 10, dt);
    }
    let nc = 0, ng = 0;
    for (const a of this.an) {
      if (!a.active) continue;
      const lying = a.dead > 0, bob = !lying && (a.speed > 0.1 || a.flee) ? Math.sin(this.t * (a.flee ? 14 : 5) + a.x) * 0.03 : 0;
      this.e.set(lying ? Math.PI / 2 : 0, a.yaw, 0, 'YXZ'); this.q.setFromEuler(this.e); this.v.set(a.x, a.y + bob + (lying ? 0.35 : 0), a.z);
      this.m.compose(this.v, this.q, this.sc);
      if (a.kind === 0) this.cows.setMatrixAt(nc++, this.m); else this.goats.setMatrixAt(ng++, this.m);
    }
    this.cows.count = nc; this.goats.count = ng; this.cows.instanceMatrix.needsUpdate = this.goats.instanceMatrix.needsUpdate = true;
    // birds: slow circles 60-140 m up around the camera while the sun is up
    const nb = this.day ? BIRDS : 0;
    for (let i = 0; i < nb; i++) {
      const ph = i * 2.399, r = 50 + (i % 7) * 22, sp = 0.12 + (i % 5) * 0.02, a = this.t * sp + ph, flap = Math.sin(this.t * (9 + (i % 4)) + i) * 0.6;
      this.v.set(px + Math.cos(a) * r, 55 + (i % 6) * 14 + Math.sin(this.t * 0.3 + i) * 4, pz + Math.sin(a) * r);
      this.e.set(0, -a, flap * 0.5, 'YXZ'); this.q.setFromEuler(this.e); this.sc.set(1.4, 1 + flap * 0.4, 1.4);
      this.m.compose(this.v, this.q, this.sc); this.birds.setMatrixAt(i, this.m);
    }
    this.sc.set(1, 1, 1); this.birds.count = nb; this.birds.instanceMatrix.needsUpdate = true;
    return killed;
  }
  /** Debug: positions of live animals. */
  positions(): number[][] { return this.an.filter((a) => a.active && !a.dead).map((a) => [a.x, a.z]); }
  debug(): { cows: number; goats: number; kills: number } { return { cows: this.cows.count, goats: this.goats.count, kills: this.kills }; }
}
