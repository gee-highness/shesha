import * as THREE from 'three';

/** One objective. `at` = a named place (world meta snaps) or [x, z]. `t` = time limit in seconds for this step. */
export type Step =
  | { kind: 'goto'; text: string; at: string | [number, number]; r?: number; inCar?: boolean; onFoot?: boolean; mode?: 'plane' | 'boat'; t?: number }
  | { kind: 'speed'; text: string; kmh: number; t?: number }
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

  // ---- Act II (Matsapha / Kwaluseni): bigger runs, more heat
  { id: 'mkt', name: 'Market Day', giver: 'Gogo Dube', start: 'ngwane_park', reward: 1100, after: 'heat',
    brief: 'Gogo Dube has stock for three stalls and no driver. Ngwane Park to Moneni, then Kwaluseni, before the traders pack up.',
    steps: [
      { kind: 'goto', text: 'Take the stock to Moneni', at: 'moneni', r: 35, inCar: true, t: 300 },
      { kind: 'goto', text: 'Then on to Kwaluseni', at: 'kwaluseni', r: 35, inCar: true, t: 360 },
    ] },
  { id: 'night', name: 'Night Shift', giver: 'Zodwa', start: 'matsapha', reward: 1400, after: 'mkt',
    brief: 'A crate must reach the airport road before the shift changes. Rival crews know the route; expect company.',
    steps: [
      { kind: 'goto', text: 'Collect the crate at Kwaluseni', at: 'kwaluseni', r: 30, inCar: true, t: 300 },
      { kind: 'wanted', text: 'Draw attention: reach 2 stars', n: 2, t: 240 },
      { kind: 'goto', text: 'Deliver the crate to the airport', at: 'airport', r: 45, inCar: true, t: 420 },
    ] },
  { id: 'foot-job', name: 'Walk It Off', giver: 'Bab\' Dlamini', start: 'manzini', reward: 800, after: 'night',
    brief: 'No wheels this time. A parcel in Fairview, on foot, and back again before anyone notices.',
    steps: [
      { kind: 'goto', text: 'Get out of the car (E)', at: [0, 0], r: 1e5, onFoot: true },
      { kind: 'goto', text: 'Walk to Fairview', at: 'fairview', r: 60, onFoot: true, t: 900 },
      { kind: 'goto', text: 'Walk back to Manzini', at: 'manzini', r: 60, onFoot: true, t: 900 },
    ] },
  { id: 'chase', name: 'Run Them Ragged', giver: 'Zodwa', start: 'matsapha', reward: 2200, after: 'foot-job',
    brief: 'Zodwa wants the police chasing you around town while her crew moves. Get 3 stars, then lose them all.',
    steps: [
      { kind: 'wanted', text: 'Reach 3 stars', n: 3, t: 300 },
      { kind: 'clear', text: 'Lose the police', t: 600 },
    ] },
  // ---- Act III (Eswatini wide): long hauls and finale
  { id: 'haul1', name: 'The Long Road', giver: 'Bab\' Dlamini', start: 'manzini', reward: 1800, after: 'chase',
    brief: 'Take the last of the family\'s money across the kingdom: Manzini to Matsapha to the airport, fast and clean.',
    steps: [
      { kind: 'goto', text: 'Matsapha first', at: 'matsapha', r: 35, inCar: true, t: 240 },
      { kind: 'goto', text: 'Then the airport', at: 'airport', r: 45, inCar: true, t: 420 },
    ] },
  { id: 'getaway', name: 'Getaway', giver: 'Zodwa', start: 'airport', reward: 3000, after: 'haul1',
    brief: 'The job is done and so is your luck. Get five stars on purpose, shake the helicopter and be back in Manzini.',
    steps: [
      { kind: 'wanted', text: 'Reach 4 stars', n: 4, t: 300 },
      { kind: 'clear', text: 'Lose the police and the helicopter', t: 600 },
      { kind: 'goto', text: 'Home to Manzini', at: 'manzini', r: 40, inCar: true, t: 600 },
    ] },
  { id: 'finale', name: 'Home Straight', giver: 'Bab\' Dlamini', start: 'manzini', reward: 5000, after: 'getaway',
    brief: 'One last run, all the way round: Fairview, Ngwane Park, Matsapha, back to Manzini. Do it clean and the debts are gone.',
    steps: [
      { kind: 'goto', text: 'Fairview', at: 'fairview', r: 35, inCar: true, t: 240 },
      { kind: 'goto', text: 'Ngwane Park', at: 'ngwane_park', r: 35, inCar: true, t: 300 },
      { kind: 'goto', text: 'Matsapha', at: 'matsapha', r: 35, inCar: true, t: 300 },
      { kind: 'goto', text: 'Back to Manzini', at: 'manzini', r: 35, inCar: true, t: 360 },
    ] },  // ---- Side jobs: speed, water and air
  { id: 'trap', name: 'Speed Trap', giver: 'Zodwa', start: 'manzini', reward: 700, after: 'mkt',
    brief: 'A buyer wants proof the car is quick. Hit 140 km/h and keep the paperwork out of it.',
    steps: [{ kind: 'speed', text: 'Reach 140 km/h', kmh: 140, t: 120 }] },
  { id: 'dam', name: 'Dam Run', giver: 'Gogo Dube', start: 'moneni', reward: 1300, after: 'trap',
    brief: 'Take the speedboat out on the water by the dam, get up to speed and come back to shore. Press 9 near water to launch.',
    steps: [
      { kind: 'goto', text: 'Launch the boat (9 near water) and sail out to the dam', at: [3636, -255], r: 60, mode: 'boat', t: 600 },
      { kind: 'speed', text: 'Open her up: 60 km/h', kmh: 60, t: 90 },
    ] },
  { id: 'sky', name: 'Sky Delivery', giver: 'Zodwa', start: 'airport', reward: 2600, after: 'dam',
    brief: 'The package goes by air. Take the aircraft (0 at the airport), fly over Matsapha and come home.',
    steps: [
      { kind: 'goto', text: 'Take off and fly over Matsapha', at: 'matsapha', r: 400, mode: 'plane', t: 600 },
      { kind: 'goto', text: 'Fly back over the airport', at: 'airport', r: 250, mode: 'plane', t: 600 },
    ] },
  // ---- Act IV: crews, heists and long hauls
  { id: 'scout', name: 'Case the Warehouse', giver: 'Zodwa', start: 'matsapha', reward: 1500, after: 'sky',
    brief: 'A job is coming at Matsapha. Walk the ground on foot, then bring the car round.',
    steps: [
      { kind: 'goto', text: 'Scout the warehouse yard on foot', at: 'matsapha', r: 40, onFoot: true, t: 300 },
      { kind: 'goto', text: 'Meet Zodwa at Kwaluseni', at: 'kwaluseni', r: 40, inCar: true, t: 300 },
    ] },
  { id: 'heist1', name: 'Night Shift', giver: 'Zodwa', start: 'kwaluseni', reward: 4500, after: 'scout',
    brief: 'Steal a fast getaway car, hit the yard and make the heat go away.',
    steps: [
      { kind: 'carjack', text: 'Steal a getaway car', t: 240 },
      { kind: 'goto', text: 'Reach the warehouse yard', at: 'matsapha', r: 35, inCar: true, t: 240 },
      { kind: 'wanted', text: 'Make some noise: get 2 stars', n: 2, t: 240 },
      { kind: 'speed', text: 'Floor it: 120 km/h', kmh: 120, t: 120 },
      { kind: 'clear', text: 'Lose the police', t: 300 },
      { kind: 'goto', text: 'Stash the car in Manzini', at: 'manzini', r: 35, inCar: true, t: 300 },
    ] },
  { id: 'courier2', name: 'Cross-Country', giver: 'Bab\' Dlamini', start: 'manzini', reward: 2400, after: 'heist1',
    brief: 'A parcel for Moneni, then another for the airport. No stops, no stars.',
    steps: [
      { kind: 'goto', text: 'Deliver to Moneni', at: 'moneni', r: 40, inCar: true, t: 420 },
      { kind: 'goto', text: 'Deliver to the airport', at: 'airport', r: 40, inCar: true, t: 480 },
    ] },
  { id: 'dive', name: 'Lake Crossing', giver: 'Gogo Dube', start: 'moneni', reward: 1900, after: 'courier2',
    brief: 'Take the boat out, open her up, then drop on the shore on foot.',
    steps: [
      { kind: 'goto', text: 'Launch the boat (9) and reach the dam', at: [3636, -255], r: 60, mode: 'boat', t: 600 },
      { kind: 'speed', text: 'Hit 70 km/h', kmh: 70, t: 120 },
    ] },
  { id: 'finale2', name: 'Last Delivery', giver: 'Bab\' Dlamini', start: 'manzini', reward: 9000, after: 'dive',
    brief: 'One more run, from the sky to the street. Do it clean.',
    steps: [
      { kind: 'goto', text: 'Fly over Matsapha', at: 'matsapha', r: 400, mode: 'plane', t: 600 },
      { kind: 'goto', text: 'Land and drive to Manzini', at: 'manzini', r: 40, inCar: true, t: 900 },
    ] },
  // ---- Act V: the MR3 corridor (Lobamba, Ezulwini, Malkerns)
  { id: 'valley', name: 'Valley Run', giver: 'Bab\' Dlamini', start: 'manzini', reward: 2800, after: 'finale2',
    brief: 'A client at the Ezulwini craft market wants a delivery before lunch. Take the MR3 west past Lobamba, drop it off and come home. It is a long road: keep to the speed limit and keep the heat off.',
    steps: [
      { kind: 'goto', text: 'Drive west to Lobamba', at: 'lobamba', r: 50, inCar: true, t: 900 },
      { kind: 'goto', text: 'Deliver to Ezulwini', at: 'ezulwini', r: 50, inCar: true, t: 600 },
      { kind: 'goto', text: 'Back to Manzini', at: 'manzini', r: 40, inCar: true, t: 1500 },
    ] },
  { id: 'pine', name: 'Pineapple Express', giver: 'Gogo Dube', start: 'malkerns', reward: 3200, after: 'valley',
    brief: 'Pineapple crates from Malkerns have to reach Matsapha before the factory shuts. Hit 100 km/h on the open road and stay ahead of the clock.',
    steps: [
      { kind: 'speed', text: 'Get up to 100 km/h', kmh: 100, t: 240 },
      { kind: 'goto', text: 'Deliver to Matsapha', at: 'matsapha', r: 45, inCar: true, t: 900 },
    ] },
  // ---- Act VI: the capital (Mbabane), Mantenga and Happy Valley
  { id: 'capital', name: 'Capital Run', giver: 'Zodwa', start: 'ezulwini', reward: 3600, after: 'pine',
    brief: 'The Mbabane office wants documents before the courts close. Take the valley road north, deliver them and keep it legal.',
    steps: [
      { kind: 'goto', text: 'Drive to Mbabane', at: 'mbabane', r: 60, inCar: true, t: 900 },
      { kind: 'goto', text: 'Back to Ezulwini', at: 'ezulwini', r: 60, inCar: true, t: 900 },
    ] },
  { id: 'tour', name: 'Valley Tour', giver: 'Gogo Dube', start: 'mantenga', reward: 3000, after: 'capital',
    brief: 'Tourists want the full valley: the cultural village, the casino and the sanctuary gate. Visit all three on foot or by car.',
    steps: [
      { kind: 'goto', text: 'Happy Valley', at: 'happy_valley', r: 60, t: 600 },
      { kind: 'goto', text: 'Mlilwane sanctuary gate', at: 'mlilwane', r: 60, t: 600 },
      { kind: 'goto', text: 'Back to Mantenga', at: 'mantenga', r: 60, t: 600 },
    ] },
  { id: 'casino', name: 'High Stakes', giver: 'Zodwa', start: 'happy_valley', reward: 8000, after: 'tour',
    brief: 'Take a car, hit the casino, make a noise, then lose the police on the climb to Mbabane. The biggest job yet.',
    steps: [
      { kind: 'carjack', text: 'Steal a fast car', t: 300 },
      { kind: 'wanted', text: 'Get 3 stars', n: 3, t: 300 },
      { kind: 'speed', text: 'Floor it: 130 km/h', kmh: 130, t: 180 },
      { kind: 'clear', text: 'Lose the police', t: 420 },
      { kind: 'goto', text: 'Hide the car in Mbabane', at: 'mbabane', r: 60, inCar: true, t: 900 },
    ] },
];

export interface MissionCtx { x: number; z: number; speed: number; mode: 'car' | 'plane' | 'boat'; onFoot: boolean; stars: number; hijacks: number; place: (k: string) => [number, number] | null }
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

  /** Checkpoints: a failed mission restarts at the step you had reached (multi-step missions only). */
  private cp = new Map<string, number>();
  start(m: MissionDef, ctx: MissionCtx): void { this.active = m; this.step = Math.min(this.cp.get(m.id) ?? 0, m.steps.length - 1); this.j0 = ctx.hijacks; this.enter(ctx); this.onEvent?.({ e: 'start', m, text: m.brief }); }
  fail(why: string): void { const m = this.active; if (!m) return; { const st = m.steps[this.step]; if (this.step > 0 && st.kind === 'goto' && !st.onFoot) this.cp.set(m.id, this.step); } this.active = null; this.target = null; this.onEvent?.({ e: 'fail', m, text: why }); }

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
      case 'goto': { const p = this.pos(s.at, ctx); done = !!p && Math.hypot(ctx.x - p[0], ctx.z - p[1]) < (s.r ?? 30) && (!s.inCar || !ctx.onFoot) && (!s.onFoot || ctx.onFoot) && (!s.mode || ctx.mode === s.mode); break; }
      case 'speed': done = ctx.speed >= s.kmh; break;
      case 'carjack': done = ctx.hijacks > this.j0; break;
      case 'wanted': done = ctx.stars >= s.n; break;
      case 'clear': done = ctx.stars === 0; break;
    }
    if (!done) return;
    if (++this.step < m.steps.length) { this.enter(ctx); return; }
    this.cp.delete(m.id); this.passed.add(m.id); try { localStorage.setItem('shesha.missions', JSON.stringify([...this.passed])); } catch { /* ignore */ }
    this.active = null; this.target = null; this.onEvent?.({ e: 'pass', m, text: `Mission passed: ${m.name}  +E${m.reward}` });
  }
}
