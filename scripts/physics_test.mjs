// Headless physics benchmark. Build + run:
import * as THREE from 'three';
// Build + run: npx esbuild src/app/game/physics/raycast-vehicle.ts src/app/game/physics/collision.ts src/app/game/trailer.ts src/app/services/tuning.service.ts --bundle --platform=node --format=esm --outdir=.phys --tsconfig-raw='{"compilerOptions":{"experimentalDecorators":true}}' --external:@angular/core --external:three && node scripts/physics_test.mjs


const { RaycastVehicle } = await import('../.phys/game/physics/raycast-vehicle.js');
const { ARCHETYPES } = await import('../.phys/services/tuning.service.js');
const TUNE = (a) => ({ tirePressureFrontPsi: 32, tirePressureRearPsi: 32, finalDriveRatio: a.finalDrive, gearRatios: a.gearRatios, camberFrontDeg: -1.5, camberRearDeg: -1, toeFrontDeg: 0, toeRearDeg: 0,
  antiRollBarFront: 30, antiRollBarRear: 25, springRateFront: a.suspensionStiffness, springRateRear: a.suspensionStiffness * 0.9, rideHeightFrontMm: 120, rideHeightRearMm: 120,
  bumpDampingFront: a.suspensionDamping, bumpDampingRear: a.suspensionDamping, reboundDampingFront: a.suspensionDamping, reboundDampingRear: a.suspensionDamping,
  aeroDownforceFrontKg: 20, aeroDownforceRearKg: 40, brakeBiasFrontPct: 60, brakePressurePct: 100, diffAccelLockPct: 40, diffDecelLockPct: 20 });
const ground = () => ({ height: 0, normal: new THREE.Vector3(0, 1, 0), surfaceClass: 11 });
const DT = 1 / 60;
function mk(id) { const a = ARCHETYPES[id]; const v = new RaycastVehicle(a, TUNE(a)); v.position.set(0, 0.6, 0); return v; }
function settle(v, s = 3) { for (let i = 0; i < s / DT; i++) v.updatePhysics(DT, ground); }
const kmh = (v) => v.velocity.length() * 3.6;
const bad = (v) => [v.position, v.velocity, v.angularVelocity, v.quaternion].some((o) => Object.values(o.toJSON ? { ...o } : o).some?.((x) => typeof x === 'number' && !isFinite(x)));
for (const id of Object.keys(ARCHETYPES)) {
  console.log(`\n== ${id}  (${ARCHETYPES[id].massKg} kg, ${ARCHETYPES[id].engineMaxPowerKw} kW)`);
  let v = mk(id); settle(v);
  console.log('rest: y=%s  |v|=%s  tilt=%s', v.position.y.toFixed(3), v.velocity.length().toFixed(4), (Math.acos(Math.min(1, new THREE.Vector3(0, 1, 0).applyQuaternion(v.quaternion).y)) * 57.3).toFixed(3) + 'deg');
  // 0-100 and top speed
  v = mk(id); settle(v, 1); v.throttle = 1; let t = 0, t100 = null, vmax = 0;
  for (let i = 0; i < 60 / DT; i++) { v.updatePhysics(DT, ground); t += DT; if (t100 === null && kmh(v) >= 100) t100 = t; vmax = Math.max(vmax, kmh(v)); }
  console.log('0-100 km/h: %s s   top speed: %s km/h   yaw drift: %s deg   NaN: %s', t100?.toFixed(2), vmax.toFixed(0), (new THREE.Euler().setFromQuaternion(v.quaternion, 'YXZ').y * 57.3).toFixed(2), bad(v));
  // 100->0 braking
  v = mk(id); settle(v, 1); v.velocity.set(0, 0, 27.78); v.throttle = 0; v.brake = 1; let d = 0, tb = 0;
  while (kmh(v) > 2 && tb < 15) { v.updatePhysics(DT, ground); d += v.velocity.length() * DT; tb += DT; }
  console.log('100-0 braking: %s m in %s s (decel %s g)', d.toFixed(1), tb.toFixed(2), (27.78 / tb / 9.81).toFixed(2));
  // steady-state cornering at constant speed (P-controller on throttle/brake)
  for (const [spd, steer] of [[60, 0.3], [60, 1.0], [100, 0.3], [100, 0.6]]) {
    v = mk(id); settle(v, 1); v.velocity.set(0, 0, spd / 3.6); v.steerInput = steer; let gs = 0, n = 0, roll = 0, flip = false;
    for (let i = 0; i < 8 / DT; i++) {
      const err = spd - kmh(v); v.throttle = Math.max(0, Math.min(1, err * 0.08)); v.brake = Math.max(0, Math.min(1, -err * 0.08));
      v.updatePhysics(DT, ground);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(v.quaternion); const tilt = Math.acos(Math.min(1, up.y)) * 57.3;
      if (tilt > 60) flip = true; if (i > 3 / DT) { gs += Math.abs(v.gForceLateral); n++; roll = Math.max(roll, tilt); }
    }
    console.log('corner %skm/h steer %s -> lat-g %s  max roll %sdeg  speed %s  %s', spd, steer, (gs / n).toFixed(2), roll.toFixed(1), kmh(v).toFixed(0), flip ? 'ROLLED OVER' : 'ok');
  }
  // handbrake turn + landing from a 2 m drop must stay finite
  v = mk(id); settle(v, 1); v.velocity.set(0, 0, 25); v.handbrake = true; v.steerInput = 1; for (let i = 0; i < 3 / DT; i++) v.updatePhysics(DT, ground);
  const f1 = !bad(v); v = mk(id); v.position.y = 2.5; for (let i = 0; i < 4 / DT; i++) v.updatePhysics(DT, ground);
  console.log('handbrake finite: %s   2m-drop settles: y=%s |v|=%s', f1, v.position.y.toFixed(2), v.velocity.length().toFixed(3));
}

// ---------------- collision tests
const { CollisionWorld } = await import('../.phys/game/physics/collision.js');
function crash(name, setup, steps = 240) {
  const cw = new CollisionWorld(); const dyn = [];
  const v = mk('AWD_GRIP'); settle(v, 1); v.position.set(0, 0.35, 0);
  setup(cw, v, dyn);
  let maxPen = 0, maxImpact = 0, tunnelled = false, nan = false; const e0 = 0.5 * v.config.massKg * v.velocity.lengthSq();
  for (let i = 0; i < steps; i++) {
    v.updatePhysics(DT, ground); const r = cw.resolve(v, dyn, DT); maxImpact = Math.max(maxImpact, r.impactSpeed);
    if ([v.position.x, v.position.z, v.velocity.x, v.velocity.z, v.angularVelocity.y].some((x) => !isFinite(x))) { nan = true; break; }
  }
  const e1 = 0.5 * v.config.massKg * v.velocity.lengthSq();
  console.log('%s: impact %s m/s, KE kept %s%%, final pos z=%s x=%s, |v|=%s m/s, yaw rate %s rad/s, %s', name, maxImpact.toFixed(1), (100 * e1 / e0).toFixed(0), v.position.z.toFixed(1), v.position.x.toFixed(1), v.velocity.length().toFixed(2), v.angularVelocity.y.toFixed(2), nan ? 'NaN!' : 'finite');
  return v;
}
console.log('\n== collisions (AWD car)');
const box = (x0, z0, x1, z1) => [x0, z0, x1, z0, x1, z1, x0, z1];
let v1 = crash('head-on 50 km/h into 10x10 building', (cw, v) => { cw.addPolygon(box(-5, 20, 5, 30)); v.velocity.set(0, 0, 13.9); });
console.log('   stayed outside building: %s', v1.position.z + 2.2 <= 20.3);
crash('head-on 150 km/h (tunnelling check)', (cw, v) => { cw.addPolygon(box(-5, 60, 5, 62)); v.velocity.set(0, 0, 41.7); });
crash('glancing 60 km/h, 15deg into a long wall', (cw, v) => { cw.addPolygon(box(3, -10, 8, 400)); v.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.26); v.velocity.set(Math.sin(0.26) * 16.7, 0, Math.cos(0.26) * 16.7); }, 300);
crash('tree trunk 70 km/h', (cw, v) => { cw.addCircle(0, 25, 0.38); v.velocity.set(0, 0, 19.4); });
crash('slow bump (11 km/h) into wall', (cw, v) => { cw.addPolygon(box(-5, 5, 5, 9)); v.velocity.set(0, 0, 3.0); }, 200);
crash('car ahead at 20 km/h, we do 80', (cw, v, dyn) => { v.velocity.set(0, 0, 22.2); dyn.push({ x: 0, z: 30, r: 1, vx: 0, vz: 5.5, mass: 1500, id: 1 }, { x: 0, z: 31.3, r: 1, vx: 0, vz: 5.5, mass: 1500, id: 1 }); }, 120);
crash('start INSIDE a building (eject)', (cw, v) => { cw.addPolygon(box(-6, -6, 6, 6)); }, 60);

// ---------------- ground-floor guarantee on hostile terrain
console.log('\n== never under ground');
for (const [label, hf] of [['steep sine hills (6 m amplitude, 40 m period)', (x, z) => 6 * Math.sin(z / 6.4)], ['2 m cliff step', (x, z) => (z > 60 ? 2 : 0)], ['pothole field', (x, z) => -0.8 * Math.max(0, Math.sin(z / 3) * Math.sin(x / 2))]]) {
  const gq = (x, z) => { const e = 0.5, h = hf(x, z); return { height: h, normal: new THREE.Vector3(hf(x - e, z) - hf(x + e, z), 2 * e, hf(x, z - e) - hf(x, z + e)).normalize(), surfaceClass: 11 }; };
  for (const id of ['AWD_GRIP', 'HEAVY_CRUISER']) {
    const v = mk(id); v.position.set(0, hf(0, 0) + 0.6, 0); v.throttle = 1; let minClear = 9, flip = false;
    for (let i = 0; i < 12 / DT; i++) {
      v.updatePhysics(DT, gq);
      const hl = v.config.wheelBaseM / 2 + 0.85, hw = v.config.trackWidthM / 2;
      for (const [ox, oy, oz] of [[-hw, -0.26, hl], [hw, -0.26, hl], [-hw, -0.26, -hl], [hw, -0.26, -hl], [0, 0, 0]]) {
        const p = new THREE.Vector3(ox, oy, oz).applyQuaternion(v.quaternion).add(v.position); minClear = Math.min(minClear, p.y - gq(p.x, p.z).height);
      }
      if (new THREE.Vector3(0, 1, 0).applyQuaternion(v.quaternion).y < -0.2) flip = true;
    }
    console.log('%s / %s: min clearance of body points %s m  %s  ended z=%s', label, id, minClear.toFixed(3), minClear >= -0.001 ? 'OK (never below ground)' : 'PENETRATED', v.position.z.toFixed(0));
  }
}

// ---------------- self-righting: a car left on its roof or side must get back onto its wheels
console.log('\n== self-righting');
for (const [label, ang] of [['roof', Math.PI], ['side', Math.PI / 2]]) {
  const v = mk('AWD_GRIP'); v.position.set(0, 1.2, 0); v.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), ang);
  for (let i = 0; i < 6 / DT; i++) v.updatePhysics(DT, ground);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(v.quaternion).y;
  console.log('%s: up.y=%s  %s', label, up.toFixed(2), up > 0.9 ? 'OK (back on its wheels)' : 'STILL OVER');
}

// ---------------- wheel spin: launch slip, handbrake lock, free wheels in the air
console.log('\n== wheel spin');
for (const id of ['RWD_DRIFT', 'AWD_GRIP']) {
  const v = mk(id); settle(v, 1); v.throttle = 1; let peak = 0;
  for (let i = 0; i < 2 / DT; i++) { v.updatePhysics(DT, ground); for (const w of v.wheels) if (w.isDriven) peak = Math.max(peak, w.slipRatioPct); }
  console.log('%s launch: peak driven-wheel slip %s%%, speed after 2 s %s km/h', id, peak, kmh(v).toFixed(0));
}
{ const v = mk('RWD_DRIFT'); settle(v, 1); v.velocity.set(0, 0, 16.7); for (const w of v.wheels) w.angularVelocityRadS = 16.7 / 0.33; v.handbrake = true; v.steerInput = 0.6;
  let yaw = 0; for (let i = 0; i < 1 / DT; i++) { v.updatePhysics(DT, ground); yaw = Math.max(yaw, Math.abs(v.angularVelocity.y)); }
  console.log('handbrake @60: rear wheel speed %s rad/s (locked = 0), peak yaw rate %s rad/s', v.wheels[2].angularVelocityRadS.toFixed(1), yaw.toFixed(2)); }
{ const v = mk('AWD_GRIP'); v.position.y = 3; v.throttle = 1; for (let i = 0; i < 0.3 / DT; i++) v.updatePhysics(DT, ground);
  console.log('throttle in the air: driven wheels spin to %s rad/s, rpm %s', v.wheels[0].angularVelocityRadS.toFixed(0), v.currentRpm.toFixed(0)); }

// ---------------- car vs car (oriented boxes, shared impulses)
console.log('\n== car vs car');
{ const { yawInertia } = await import('../.phys/game/physics/collision.js');
  const run = (label, setup, steps = 90) => {
    const cw = new CollisionWorld(); const v = mk('AWD_GRIP'); settle(v, 1); v.position.set(0, 0.35, 0);
    const b = { id: 7, x: 0, z: 8, yaw: 0, hl: 2.3, hw: 0.95, vx: 0, vz: 0, w: 0, mass: 1400 }; setup(v, b);
    const p0 = v.velocity.clone().multiplyScalar(v.config.massKg).add(new THREE.Vector3(b.vx * b.mass, 0, b.vz * b.mass)); let maxW = 0, hit = 0;
    for (let i = 0; i < steps; i++) {
      v.updatePhysics(DT, ground); const pb = v.velocity.clone().multiplyScalar(v.config.massKg).add(new THREE.Vector3(b.vx * b.mass, 0, b.vz * b.mass));
      const r = cw.resolve(v, [], DT, undefined, [b]);
      if (r.hits.length && !hit) { const pa = v.velocity.clone().multiplyScalar(v.config.massKg).add(new THREE.Vector3(b.vx * b.mass + r.hits[0].jx, 0, b.vz * b.mass + r.hits[0].jz)); console.log('   momentum through the impact step: %s kg m/s change (of %s)', pa.sub(pb).length().toFixed(1), pb.length().toFixed(0)); }
      for (const h of r.hits) { b.vx += h.jx / b.mass; b.vz += h.jz / b.mass; b.w += ((h.pz - b.z) * h.jx - (h.px - b.x) * h.jz) / yawInertia(b); b.x += h.sx; b.z += h.sz; hit = Math.max(hit, h.speed); }
      b.x += b.vx * DT; b.z += b.vz * DT; b.yaw += b.w * DT; maxW = Math.max(maxW, Math.abs(b.w));
    }
    console.log('%s: impact %s m/s, us %s km/h, them %s km/h, their peak spin %s rad/s, gap ok %s', label, hit.toFixed(1), kmh(v).toFixed(0), (Math.hypot(b.vx, b.vz) * 3.6).toFixed(0), maxW.toFixed(2), boxOk(v, b));
  };
  const boxOk = (v, b) => Math.hypot(v.position.x - b.x, v.position.z - b.z) > 1.0;
  run('rear-end 50 km/h into a parked car', (v, b) => { v.velocity.set(0, 0, 13.9); }, 90);
  run('T-bone 50 km/h into its rear door', (v, b) => { v.velocity.set(0, 0, 13.9); b.yaw = Math.PI / 2; b.x = 1.2; }, 90);
  run('offset head-on, both 40 km/h', (v, b) => { v.velocity.set(0, 0, 11.1); b.yaw = Math.PI; b.vz = -11.1; b.x = 1.0; }, 90);
}

// ---------------- tyre thermal / wear / wet / puncture / water / wind (physics v2)
console.log('\n== tyre + environment physics');
let fails2 = 0; const check = (name, ok, info = '') => { if (!ok) fails2++; console.log('%s %s %s', ok ? 'OK  ' : 'FAIL', name, info); };
const brakeDist = (v) => { v.velocity.set(0, 0, 27.78); v.throttle = 0; v.brake = 1; let d = 0, t = 0; while (kmh(v) > 2 && t < 15) { v.updatePhysics(DT, ground); d += v.velocity.length() * DT; t += DT; } return d; };
{ // temperature rises when cornering hard, and cools down again
  const v = mk('AWD_GRIP'); settle(v, 1); v.velocity.set(0, 0, 100 / 3.6); v.steerInput = 0.9;
  for (let i = 0; i < 20 / DT; i++) { const err = 100 - kmh(v); v.throttle = Math.max(0, Math.min(1, err * 0.08)); v.brake = Math.max(0, Math.min(1, -err * 0.08)); v.updatePhysics(DT, ground); }
  const hot = v.wheels[0].temperatureC, wear = v.wheels[0].wearPct; v.steerInput = 0; v.velocity.set(0, 0, 25); v.quaternion.identity(); v.angularVelocity.set(0, 0, 0);
  for (let i = 0; i < 60 / DT; i++) { v.throttle = 0.15; v.updatePhysics(DT, ground); }
  check('tyres heat up cornering hard', hot > 80, `(${hot.toFixed(0)} C front-left, wear ${wear.toFixed(2)}%)`);
  check('tyres cool again when driven straight', v.wheels[0].temperatureC < hot - 10, `(${v.wheels[0].temperatureC.toFixed(0)} C)`);
  check('tyre wear accumulates but stays sane', wear > 0 && wear < 20);
}
{ // cold tyres brake a bit longer than warm ones
  const cold = mk('AWD_GRIP'); settle(cold, 1); for (const w of cold.wheels) w.temperatureC = 25;
  const warm = mk('AWD_GRIP'); settle(warm, 1); for (const w of warm.wheels) w.temperatureC = 92;
  const dc = brakeDist(cold), dw = brakeDist(warm); check('cold tyres brake longer than warm', dc > dw * 1.03, `(${dc.toFixed(1)} m vs ${dw.toFixed(1)} m)`);
}
{ const a = mk('AWD_GRIP'), b = mk('AWD_GRIP'); settle(a, 1); settle(b, 1); for (const w of a.wheels) w.temperatureC = 92; for (const w of b.wheels) w.temperatureC = 92; a.wetness = 0; b.wetness = 1;
  const d0 = brakeDist(a), d1 = brakeDist(b); check('wet road lengthens braking', d1 > d0 * 1.2, `(${d0.toFixed(1)} m dry, ${d1.toFixed(1)} m wet)`);
  const c = mk('AWD_GRIP'), d = mk('AWD_GRIP'); settle(c, 1); settle(d, 1); c.wetness = d.wetness = 1; for (const w of d.wheels) w.wearPct = 90;
  c.velocity.set(0, 0, 33); d.velocity.set(0, 0, 33); c.steerInput = d.steerInput = 0.25; let gc = 0, gd = 0; for (let i = 0; i < 2 / DT; i++) { c.updatePhysics(DT, ground); d.updatePhysics(DT, ground); gc += Math.abs(c.gForceLateral); gd += Math.abs(d.gForceLateral); }
  check('bald tyres aquaplane worse in the wet at speed', gd < gc * 0.95, `(${(gc / 120).toFixed(2)} g new, ${(gd / 120).toFixed(2)} g bald)`);
}
{ const a = mk('AWD_GRIP'), b = mk('AWD_GRIP'); settle(a, 1); settle(b, 1); for (const w of a.wheels) w.temperatureC = 92; for (const w of b.wheels) w.temperatureC = 92; b.puncture(0);
  a.velocity.set(0, 0, 20); b.velocity.set(0, 0, 20); for (let i = 0; i < 1 / DT; i++) { a.updatePhysics(DT, ground); b.updatePhysics(DT, ground); }
  check('punctured tyre loses grip', b.wheels[0].gripFactor < a.wheels[0].gripFactor * 0.6, `(${b.wheels[0].gripFactor.toFixed(2)} vs ${a.wheels[0].gripFactor.toFixed(2)})`);
  b.service(); check('service() fits new tyres', !b.wheels[0].punctured && b.wheels[0].wearPct === 0);
}
{ // water: a car driven into a pond slows hard, floats (does not sink to the bed), and an engine under water stalls
  const v = mk('AWD_GRIP'); settle(v, 1); v.waterAt = (x, z) => (z > 20 ? 1.2 : null); v.velocity.set(0, 0, 20);
  let minY = 9, nan = false; for (let i = 0; i < 12 / DT; i++) { v.throttle = 1; v.updatePhysics(DT, ground); minY = Math.min(minY, v.position.y); if (!isFinite(v.position.y)) nan = true; }
  check('car slows in water', kmh(v) < 40, `(${kmh(v).toFixed(0)} km/h)`); check('car is buoyant, finite', !nan && minY > -1.5, `(min y ${minY.toFixed(2)})`);
  check('deep water drowns the engine', v.engineDead || v.waterDepth < 0.9, `(depth ${v.waterDepth.toFixed(2)}, dead ${v.engineDead})`);
  v.service(); check('service() restarts a drowned engine', !v.engineDead);
}
{ const a = mk('AWD_GRIP'), b = mk('AWD_GRIP'), c = mk('AWD_GRIP'); for (const v of [a, b, c]) settle(v, 1); b.wind.set(15, 0, 0); c.wind.set(0, 0, -15); for (const v of [a, b, c]) v.velocity.set(0, 0, 28);
  let la = 0, lb = 0; for (let i = 0; i < 2 / DT; i++) { for (const v of [a, b, c]) { v.throttle = 0; v.updatePhysics(DT, ground); } la += a.wheels.reduce((s, w) => s + Math.abs(w.lateralForceN), 0); lb += b.wheels.reduce((s, w) => s + Math.abs(w.lateralForceN), 0); }
  check('crosswind loads the tyres sideways', lb > la + 50 * 120 * 0.5, `(sum lateral ${(lb / 120).toFixed(0)} N vs ${(la / 120).toFixed(0)} N)`);
  check('headwind slows the car more than still air', c.velocity.z < a.velocity.z - 0.15, `(${c.velocity.z.toFixed(2)} vs ${a.velocity.z.toFixed(2)} m/s)`);
}
{ // brake fade: repeated 160->0 stops overheat the discs and lengthen the stop
  const v = mk('AWD_GRIP'); settle(v, 1); const stops = [];
  for (let n = 0; n < 6; n++) { v.velocity.set(0, 0, 44); v.quaternion.identity(); v.angularVelocity.set(0, 0, 0); for (const w of v.wheels) w.angularVelocityRadS = 44 / 0.33; v.throttle = 0; v.brake = 1; let d = 0, t = 0; while (kmh(v) > 2 && t < 15) { v.updatePhysics(DT, ground); d += v.velocity.length() * DT; t += DT; } stops.push(d); v.brake = 0; }
  check('brakes fade after repeated hard stops', stops[5] > stops[0] * 1.04, `(${stops.map((d) => d.toFixed(0)).join(' / ')} m, discs ${v.wheels[0].rotorTemperatureC.toFixed(0)} C)`);
}
{ const a = mk('AWD_GRIP'), b = mk('AWD_GRIP'); settle(a, 1); settle(b, 1); b.pull = 0.12; a.velocity.set(0, 0, 25); b.velocity.set(0, 0, 25);
  for (let i = 0; i < 3 / DT; i++) { a.throttle = b.throttle = 0.3; a.updatePhysics(DT, ground); b.updatePhysics(DT, ground); }
  check('bent steering pulls to one side', Math.abs(b.position.x) > Math.abs(a.position.x) + 1, `(drift ${b.position.x.toFixed(1)} m vs ${a.position.x.toFixed(1)} m in 3 s)`);
}
{ // trailer: straightens out when towed straight, swings inside the car's path in a turn, jackknifes in reverse
  const { Trailer } = await import('../.phys/game/trailer.js'); const T = new THREE.Vector3(); const sim = (steerRate, speed, secs, a0 = 0) => {
    const t = new Trailer({ add() {} }); let yaw = 0; const pos = new THREE.Vector3(0, 0, 0); t.attach(pos, yaw, 2.4); t.yaw = a0; let maxA = 0;
    for (let i = 0; i < secs / DT; i++) { yaw += steerRate * DT; const vel = T.set(Math.sin(yaw) * speed, 0, Math.cos(yaw) * speed); pos.addScaledVector(vel, DT); t.update(pos, yaw, vel, DT); maxA = Math.max(maxA, Math.abs(t.angle)); }
    return { angle: t.angle, maxA }; };
  const straight = sim(0, 20, 8, 0.5), turn = sim(0.25, 12, 8), rev = sim(0.05, -4, 12, 0.02);
  check('trailer straightens out towed straight', Math.abs(straight.angle) < 0.05, `(${straight.angle.toFixed(3)} rad from 0.5)`);
  check('trailer trails inside a steady turn', Math.abs(turn.angle) > 0.05 && Math.abs(turn.angle) < 1.2, `(${turn.angle.toFixed(2)} rad)`);
  check('trailer jackknifes when reversing and is clamped', rev.maxA > 1.0 && rev.maxA <= 1.46, `(max ${rev.maxA.toFixed(2)} rad)`);
  const a = mk('AWD_GRIP'), b = mk('AWD_GRIP'); settle(a, 1); settle(b, 1); b.towMassKg = 700; a.throttle = b.throttle = 1; for (let i = 0; i < 5 / DT; i++) { a.updatePhysics(DT, ground); b.updatePhysics(DT, ground); }
  check('towing slows acceleration', kmh(b) < kmh(a) - 4, `(${kmh(b).toFixed(0)} vs ${kmh(a).toFixed(0)} km/h after 5 s)`);
}
{ // fuzz: random inputs, wet/cold/worn tyres, punctures, water patches and wind on every archetype must stay finite and above ground
  let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (const id of Object.keys(ARCHETYPES)) {
    const v = mk(id); settle(v, 1); v.waterAt = (x, z) => (Math.abs(x) > 40 && Math.abs(z) < 60 ? 0.8 : null); let bad2 = false, minY = 9, maxV = 0, input = [0, 0, 0, false];
    for (let i = 0; i < 90 / DT; i++) {
      if (i % 40 === 0) { input = [rnd(), rnd() < 0.25 ? rnd() : 0, rnd() * 2 - 1, rnd() < 0.07]; v.wetness = rnd(); v.wind.set((rnd() - 0.5) * 20, 0, (rnd() - 0.5) * 20); if (rnd() < 0.05) v.puncture(Math.floor(rnd() * 4)); if (rnd() < 0.03) v.service(); v.pull = rnd() < 0.2 ? (rnd() - 0.5) * 0.05 : 0; }
      v.throttle = input[0]; v.brake = input[1]; v.steerInput = input[2]; v.handbrake = input[3]; v.updatePhysics(DT, ground);
      if ([v.position.x, v.position.y, v.position.z, v.velocity.x, v.velocity.y, v.velocity.z, v.quaternion.x, v.quaternion.w, v.angularVelocity.y].some((q) => !isFinite(q))) { bad2 = true; break; }
      minY = Math.min(minY, v.position.y); maxV = Math.max(maxV, kmh(v));
      if (Math.abs(v.position.x) > 300 || Math.abs(v.position.z) > 300) { v.position.set(0, 0.6, 0); v.velocity.set(0, 0, 0); }
    }
    check(`fuzz ${id}: finite, above ground, sane speed`, !bad2 && minY > -2 && maxV < 400, `(min y ${minY.toFixed(2)}, top ${maxV.toFixed(0)} km/h)`);
  }
}
console.log(fails2 ? `\nPHYSICS v2: ${fails2} FAILED` : '\nPHYSICS v2: all checks passed');
