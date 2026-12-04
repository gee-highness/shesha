import * as THREE from 'three';

/** One objective. `at` = a named place (world meta snaps) or [x, z]. `t` = time limit in seconds for this step. */
export type Step =
  | { kind: 'goto'; text: string; at: string | [number, number]; r?: number; inCar?: boolean; onFoot?: boolean; t?: number }
  | { kind: 'carjack'; text: string; t?: number }
  | { kind: 'wanted'; text: string; n: number; t?: number }
  | { kind: 'clear'; text: string; t?: number };
export interface MissionDef { id: string; name: string; giver: string; start: string | [number, number]; brief: string; steps: Step[]; reward: number; after?: string }

/** Act I (Manzini): a short chain that teaches driving, carjacking, heat and escaping. Data only: add missions here. */
export const MISSIONS: MissionDef[] = [
  { id: 'kombi', name: 'Kombi Rush', giver: 'Bab\' Dlamini', start: [-30, 48], reward: 600,
    brief: 'Bab\' Dlamini\'s driver is sick. Pick up his regulars in Fairview and get them to Ngwane Park before the market closes.',
    steps: [
      { kind: 'goto', text: 'Pick up the passengers in Fairview', at: 'fairview', r: 30, inCar: true, t: 240 },
      { kind: 'goto', text: 'Drop them at Ngwane Park', at: 'ngwane_park', r: 30, inCar: true, t: 360 },
    ] },
  { id: 'wheels', name: 'Borrowed Wheels', giver: 'Zodwa', start: [-28, -214], reward: 900, after: 'kombi',
    brief: 'Zodwa needs a car nobody will recognise. Take one off the street and bring it to the Matsapha yards.',
    steps: [
      { kind: 'goto', text: 'Get out of your car (E)', at: [-28, -214], r: 1e5, onFoot: true },
      { kind: 'carjack', text: 'Take a car from the street (E beside it)', t: 180 },
      { kind: 'goto', text: 'Deliver it to Matsapha', at: 'matsapha', r: 40, inCar: true, t: 600 },
    ] },
  { id: 'heat', name: 'Feel the Heat', giver: 'Zodwa', start: 'matsapha', reward: 1200, after: 'wheels',
    brief: 'Draw the police away from Zodwa\'s yard: get two stars, then lose them.',
    steps: [
      { kind: 'wanted', text: 'Get a 2-star wanted level', n: 2, t: 180 },
      { kind: 'clear', text: 'Lose the police', t: 420 },
    ] },
];

export interface MissionCtx { x: number; z: number; onFoot: boolean; stars: number; hijacks: number; place: (k: string) => [number, number] | null }
export type MissionEvent = { e: 'offer' | 'start' | 'step' | 'pass' | 'fail'; m: MissionDef; text: string };

/**
 * Mission runner: start markers (tall amber beacons) for every unlocked mission, objectives in order, per-step timers, fail on
 * timeout / WASTED / BUSTED (the app calls fail()), rewards on pass. Progress (passed ids) is persisted in localStorage.
 */
export class Missions {
  active: MissionDef | null = null; step = 0; timeLeft = 0; target: [number, number] | null = null;
  onEvent?: (ev: MissionEvent) => void;
  passed = new Set<string>();
  private beacons = new Map<string, THREE.Mesh>(); private j0 = 0; private offered = '';
  private mat = new THREE.MeshBasicMaterial({ color: 0xffb300, transparent: true, opacity: 0.35, depthWrite: false, fog: false });

  constructor(private scene: THREE.Scene, private ground: (x: number, z: number) => number) {
    try { for (const id of JSON.parse(localStorage.getItem('shesha.missions') ?? '[]') as string[]) this.passed.add(id); } catch { /* fresh */ }
  }

  available(): MissionDef[] { return MISSIONS.filter((m) => !this.passed.has(m.id) && (!m.after || this.passed.has(m.after))); }
  private pos(a: string | [number, number], ctx: MissionCtx): [number, number] | null { return typeof a === 'string' ? ctx.place(a) : a; }

  start(m: MissionDef, ctx: MissionCtx): void { this.active = m; this.step = 0; this.j0 = ctx.hijacks; this.enter(ctx); this.onEvent?.({ e: 'start', m, text: m.brief }); }
  fail(why: string): void { const m = this.active; if (!m) return; this.active = null; this.target = null; this.onEvent?.({ e: 'fail', m, text: why }); }

  private enter(ctx: MissionCtx): void {
    const s = this.active!.steps[this.step]; this.timeLeft = s.t ?? 0;
    this.target = s.kind === 'goto' && (s.r ?? 30) < 1e4 ? this.pos(s.at, ctx) : null;
    if (s.kind === 'carjack') this.j0 = ctx.hijacks;
    this.onEvent?.({ e: 'step', m: this.active!, text: s.text });
  }

  update(dt: number, ctx: MissionCtx, accept: boolean): void {
    // beacons for missions you can start
    const av = this.active ? [] : this.available();
    for (const [id, b] of this.beacons) b.visible = av.some((m) => m.id === id);
    for (const m of av) {
      let b = this.beacons.get(m.id); const p = this.pos(m.start, ctx); if (!p) continue;
      if (!b) { b = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 60, 20, 1, true), this.mat); b.renderOrder = 3; this.scene.add(b); this.beacons.set(m.id, b); }
      b.visible = true; b.position.set(p[0], this.ground(p[0], p[1]) + 30, p[1]);
      const d = Math.hypot(ctx.x - p[0], ctx.z - p[1]);
      if (d < 9) { if (this.offered !== m.id) { this.offered = m.id; this.onEvent?.({ e: 'offer', m, text: `${m.name} — ${m.giver}. Press Enter (pad: Cross while stopped) to start.` }); } if (accept) { this.start(m, ctx); return; } }
      else if (this.offered === m.id && d > 14) this.offered = '';
    }
    const m = this.active; if (!m) return;
    const s = m.steps[this.step];
    if (s.t) { this.timeLeft -= dt; if (this.timeLeft <= 0) { this.fail('Out of time.'); return; } }
    let done = false;
    switch (s.kind) {
      case 'goto': { const p = this.pos(s.at, ctx); done = !!p && Math.hypot(ctx.x - p[0], ctx.z - p[1]) < (s.r ?? 30) && (!s.inCar || !ctx.onFoot) && (!s.onFoot || ctx.onFoot); break; }
      case 'carjack': done = ctx.hijacks > this.j0; break;
      case 'wanted': done = ctx.stars >= s.n; break;
      case 'clear': done = ctx.stars === 0; break;
    }
    if (!done) return;
    if (++this.step < m.steps.length) { this.enter(ctx); return; }
    this.passed.add(m.id); try { localStorage.setItem('shesha.missions', JSON.stringify([...this.passed])); } catch { /* ignore */ }
    this.active = null; this.target = null; this.onEvent?.({ e: 'pass', m, text: `Mission passed: ${m.name}  +E${m.reward}` });
  }
}
