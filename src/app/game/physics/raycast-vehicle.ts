import * as THREE from 'three';
import { TuningSetup, VehicleArchetypeConfig, VehicleTelemetry, WheelState } from '../../models/vehicle.types';

export class RaycastVehicle {
  public position = new THREE.Vector3(3.6, 0.45, 0); // lane centre, clear of median barrier
  public velocity = new THREE.Vector3();
  public angularVelocity = new THREE.Vector3();
  public quaternion = new THREE.Quaternion();

  // Controls input
  public throttle = 0;
  public brake = 0;
  public steerInput = 0;
  public handbrake = false;

  // Drivetrain state
  public currentGear = 1;
  /** Reverse engaged: `throttle` then drives the car backwards (set by the input layer when brake is held at a standstill). */
  public reverse = false;
  /** Driving assists (Forza-style defaults): counter-steer help when the rear steps out. 0 = off .. 1 = strong. */
  public stabilityAssist = 0.6;
  private shiftTimer = 0;
  private flipT = 0;          // torque is cut while a gear change completes
  private _latF = [0, 0, 0, 0];    // tyre lateral force with relaxation (tyres do not react instantly)
  public currentRpm = 900;
  public engineLoad = 0;
  public isAutomatic = true;

  /** Environment inputs (set by the app each frame): road wetness 0..1, ambient temperature, water surface height query, crosswind (m/s, world). */
  public wetness = 0;
  public ambientC = 25;
  public waterAt: ((x: number, z: number) => number | null) | null = null;
  public wind = new THREE.Vector3();
  /** Depth of water over the car body (m), seconds spent submerged, and a drowned (stalled) engine. */
  public waterDepth = 0; public drownT = 0; public engineDead = false;
  /** Mass of a towed trailer (kg): slows acceleration and braking. */
  public towMassKg = 0;
  /** Bent steering / damaged suspension: constant steering bias (-1..1 of full lock fraction, applied at speed). */
  public pull = 0;
  /** Burst a tyre (0..3 = FL FR RL RR). */
  public puncture(i: number): void { this.wheels[i].punctured = true; }
  /** Fit four new tyres, clear a drowned engine. */
  public service(): void { for (const w of this.wheels) { w.wearPct = 0; w.punctured = false; w.temperatureC = this.ambientC; } this.engineDead = false; this.drownT = 0; }

  // Active aero
  public activeAeroAngleDeg = 10;

  // Thermals
  public exhaustTempC = 380;
  public backfireTriggered = false;

  // Flight & jump stats
  public isAirborne = false;
  public airTimeSeconds = 0;
  public jumpLaunchPos: THREE.Vector3 | null = null;
  public lastJumpDistanceM = 0;

  // Drift score
  public isDrifting = false;
  public driftAngleDeg = 0;
  public driftScore = 0;

  // G-Forces
  public gForceLateral = 0;
  public gForceLongitudinal = 0;
  public gForceVertical = 1.0;

  // 4 wheels: FL, FR, RL, RR
  public wheels: WheelState[];

  // Reusable math scratch vectors (zero-allocation in loop)
  // scratch objects: the physics step must not allocate (garbage-collection hitches ruin 60 fps on phones)
  private _tq = new THREE.Vector3(); private _nf = new THREE.Vector3(); private _off = new THREE.Vector3(); private _wp = new THREE.Vector3();
  private _sf = new THREE.Vector3(); private _ta = new THREE.Vector3(); private _po = new THREE.Vector3(); private _wv = new THREE.Vector3();
  private _wf = new THREE.Vector3(); private _wr = new THREE.Vector3(); private _lf = new THREE.Vector3(); private _tb = new THREE.Vector3();
  private _wb = new THREE.Vector3(); private _ab = new THREE.Vector3(); private _ax = new THREE.Vector3();
  private _q1 = new THREE.Quaternion(); private _q2 = new THREE.Quaternion(); private _qs = new THREE.Quaternion(); private _qw = new THREE.Quaternion();
  private static Y = new THREE.Vector3(0, 1, 0);
  private _forward = new THREE.Vector3();
  private _up = new THREE.Vector3();
  private _right = new THREE.Vector3();
  private _wheelOffset = [
    new THREE.Vector3(-0.9, -0.1, 1.35),  // FL
    new THREE.Vector3(0.9, -0.1, 1.35),   // FR
    new THREE.Vector3(-0.9, -0.1, -1.35), // RL
    new THREE.Vector3(0.9, -0.1, -1.35),  // RR
  ];

  constructor(
    public config: VehicleArchetypeConfig,
    public tuning: TuningSetup
  ) {
    this.wheels = [
      this.initWheel(0, 'FL', true, config.driveType !== 'RWD'),
      this.initWheel(1, 'FR', true, config.driveType !== 'RWD'),
      this.initWheel(2, 'RL', false, config.driveType !== 'FWD'),
      this.initWheel(3, 'RR', false, config.driveType !== 'FWD'),
    ];
    this.updateWheelGeometry();
    this.stabilityAssist = config.driveType === 'RWD' ? 0.25 : 0.6;   // drift cars keep their tail-happy character
  }

  private initWheel(index: number, name: 'FL' | 'FR' | 'RL' | 'RR', isSteer: boolean, isDriven: boolean): WheelState {
    return {
      index,
      name,
      isSteerable: isSteer,
      isDriven,
      compressionM: 0.1,
      suspensionForceN: (this.config.massKg * 9.81) / 4,
      verticalLoadN: (this.config.massKg * 9.81) / 4,
      angularVelocityRadS: 0,
      slipRatioPct: 0,
      slipAngleDeg: 0,
      lateralForceN: 0,
      longitudinalForceN: 0,
      temperatureC: 70,
      rotorTemperatureC: 150,
      isLocked: false,
      isSkidding: false,
      surfaceClass: 11,
      surfaceName: 'Asphalt Highway',
      surfaceGrip: 1.0,
      wearPct: 0,
      punctured: false,
      gripFactor: 1,
    };
  }

  public updateWheelGeometry(): void {
    const halfTrack = this.config.trackWidthM * 0.5;
    const halfBase = this.config.wheelBaseM * 0.5;
    this._wheelOffset[0].set(-halfTrack, -0.05, halfBase);
    this._wheelOffset[1].set(halfTrack, -0.05, halfBase);
    this._wheelOffset[2].set(-halfTrack, -0.05, -halfBase);
    this._wheelOffset[3].set(halfTrack, -0.05, -halfBase);
  }

  /**
   * Fixed-step physics update.
   */
  public updatePhysics(dt: number, groundQuery: (x: number, z: number, y?: number) => { height: number; normal: THREE.Vector3; surfaceClass: number; surfaceName?: string }, terrainHeight?: (x: number, z: number) => number): void {
    // 120 Hz inner sub-steps: stiff springs, tyre forces and ground contacts integrate far more accurately than at the 60 Hz frame step
    const n = dt > 1 / 100 ? 2 : 1;
    for (let i = 0; i < n; i++) this.step(dt / n, groundQuery, terrainHeight);
  }

  private step(dt: number, groundQuery: (x: number, z: number, y?: number) => { height: number; normal: THREE.Vector3; surfaceClass: number; surfaceName?: string }, terrainHeight?: (x: number, z: number) => number): void {
    this._forward.set(0, 0, 1).applyQuaternion(this.quaternion);
    this._up.set(0, 1, 0).applyQuaternion(this.quaternion);
    this._right.set(1, 0, 0).applyQuaternion(this.quaternion);

    const speedMs = this.velocity.dot(this._forward);
    const speedKmh = Math.abs(speedMs * 3.6);

    // 1. Suspension & Wheel Raycasting
    const totalTorque = this._tq.set(0, 0, 0);
    let groundedWheels = 0;

    const netForce = this._nf.set(0, -9.81 * this.config.massKg, 0);

    // Anti-Roll Bar calculation (transfer load between left and right)
    const arbFront = (this.wheels[0].compressionM - this.wheels[1].compressionM) * this.tuning.antiRollBarFront * 100;
    const arbRear = (this.wheels[2].compressionM - this.wheels[3].compressionM) * this.tuning.antiRollBarRear * 100;

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const offsetWorld = this._off.copy(this._wheelOffset[i]).applyQuaternion(this.quaternion);
      const wheelPos = this._wp.copy(this.position).add(offsetWorld);

      // Raycast downward
      const ground = groundQuery(wheelPos.x, wheelPos.z, wheelPos.y);
      const restLength = this.config.suspensionRestLengthM;
      const rayDist = wheelPos.y - ground.height;

      const isContact = rayDist <= restLength && rayDist > -0.5 && this._up.y > 0.15;   // a car on its side or roof has no wheels on the ground
      w.surfaceClass = ground.surfaceClass;
      if (ground.surfaceName) w.surfaceName = ground.surfaceName;

      if (isContact) {
        groundedWheels++;
        const compression = Math.max(0, restLength - Math.max(0.05, rayDist));
        w.compressionM = compression;

        // Spring + Damper force
        const k = i < 2 ? this.tuning.springRateFront : this.tuning.springRateRear;
        const pointVelY = this.velocity.y + this.angularVelocity.z * offsetWorld.x - this.angularVelocity.x * offsetWorld.z;
        const bump = i < 2 ? this.tuning.bumpDampingFront : this.tuning.bumpDampingRear;
        const rebound = i < 2 ? this.tuning.reboundDampingFront : this.tuning.reboundDampingRear;
        const springForce = compression * k;
        const damperForce = -pointVelY * (pointVelY < 0 ? bump : rebound);

        // Apply anti-roll bar offset
        let arbOffset = 0;
        if (i === 0) arbOffset = -arbFront;
        else if (i === 1) arbOffset = arbFront;
        else if (i === 2) arbOffset = -arbRear;
        else if (i === 3) arbOffset = arbRear;

        const normalForce = Math.max(0, springForce + damperForce + arbOffset);
        w.verticalLoadN = normalForce;

        const suspForceVec = this._sf.copy(ground.normal).multiplyScalar(normalForce);
        netForce.add(suspForceVec);

        // Calculate lever arm torque
        totalTorque.add(this._ta.copy(offsetWorld).cross(suspForceVec));

        // 2. Pacejka Tire Friction & Slip
        const patchOffset = this._po.copy(offsetWorld); patchOffset.y = ground.height - this.position.y;
        this.computeTireForces(w, i, speedMs, normalForce, ground, dt, netForce, totalTorque, patchOffset);
      } else {
        this.spinFree(w, i, dt);
        w.compressionM = 0;
        w.verticalLoadN = 0;
        w.lateralForceN = 0;
        w.longitudinalForceN = 0;
        w.slipAngleDeg = 0;
        w.isSkidding = false;
      }

      // Rotor thermal decay & cooling
      const ambientC = 25;
      w.rotorTemperatureC = Math.max(ambientC, w.rotorTemperatureC - dt * 25);
      w.temperatureC = Math.max(ambientC, w.temperatureC - dt * 2);
    }

    // Airborne & Jump distance tracking
    if (groundedWheels === 0) {
      if (!this.isAirborne) {
        this.isAirborne = true;
        this.airTimeSeconds = 0;
        this.jumpLaunchPos = this.position.clone();
      } else {
        this.airTimeSeconds += dt;
      }
    } else {
      if (this.isAirborne && this.jumpLaunchPos) {
        this.lastJumpDistanceM = Math.round(this.position.distanceTo(this.jumpLaunchPos));
        this.isAirborne = false;
        this.jumpLaunchPos = null;
      }
    }

    // 2b. Water: the body displaces water (buoyancy), drag slows it, wet wheels lose their grip, an engine under water stalls
    if (this.waterAt) {
      const wy = this.waterAt(this.position.x, this.position.z), depth = wy === null ? 0 : wy - (this.position.y - 0.25);
      this.waterDepth = Math.max(0, depth);
      if (depth > 0) {
        const k = Math.min(1.3, depth / 1.3), m = this.config.massKg;
        netForce.y += m * 9.81 * k * 0.8 - this.velocity.y * m * 2.2 * Math.min(1, depth);
        const vh = this._wp.set(this.velocity.x, 0, this.velocity.z); netForce.addScaledVector(vh, -m * 1.6 * Math.min(1, depth / 0.6));
        this.angularVelocity.multiplyScalar(Math.pow(0.5, dt * Math.min(1, depth)));
        if (depth > 0.9) { this.drownT += dt; if (this.drownT > 4) this.engineDead = true; } else this.drownT = Math.max(0, this.drownT - dt);
      } else this.drownT = Math.max(0, this.drownT - dt * 2);
    }
    // 3. Aerodynamics (Downforce & Drag)
    const dynPressure = 0.5 * 1.225 * Math.pow(Math.max(0, speedMs), 2);
    const aeroDownforceN = (this.tuning.aeroDownforceFrontKg + this.tuning.aeroDownforceRearKg) * 9.81 * (dynPressure / 500);
    netForce.y -= aeroDownforceN;

    // Active Aero wing tilt
    if (this.brake > 0.4 && speedKmh > 90) {
      this.activeAeroAngleDeg = Math.min(65, this.activeAeroAngleDeg + dt * 180); // Airbrake mode
    } else if (speedKmh > 140) {
      this.activeAeroAngleDeg = Math.min(35, this.activeAeroAngleDeg + dt * 45); // Downforce mode
    } else {
      this.activeAeroAngleDeg = Math.max(10, this.activeAeroAngleDeg - dt * 40); // Cruising mode
    }

    if (this.wind.lengthSq() > 1e-4) { const rel = this._ab.copy(this.wind).sub(this.velocity); rel.y = 0; const rs = rel.length(); if (rs > 0.1) netForce.addScaledVector(rel, 0.5 * 1.225 * rs * this.config.dragCoefficient * 2.2 * 1.6); }   // wind pushes the car (crosswind, headwind)
    { const vMag = this.velocity.length(); if (vMag > 0.1) { const side = Math.abs(this.velocity.dot(this._right)) / vMag;   // sideways the car shows ~2x the frontal area
      const drag = 0.5 * 1.225 * vMag * vMag * this.config.dragCoefficient * 2.2 * (1 + side * 1.4); netForce.addScaledVector(this.velocity, -drag / vMag); } }

    // 4. Engine & Transmission updates
    this.updatePowertrain(dt, speedMs);

    // 5. Integrate Linear & Angular accelerations
    const linearAccel = netForce.divideScalar(this.config.massKg + this.towMassKg * 0.85);   // a towed trailer adds inertia
    this.velocity.addScaledVector(linearAccel, dt);

    // Rigid-body rotation with a box inertia tensor (pitch, yaw, roll differ), solved in the body frame
    const m = this.config.massKg, L = this.config.wheelBaseM * 1.65, Wd = this.config.trackWidthM * 1.1, Ht = 1.35;
    const inv = this._q1.copy(this.quaternion).invert();
    const tb = this._tb.copy(totalTorque).applyQuaternion(inv);
    const wb = this._wb.copy(this.angularVelocity).applyQuaternion(inv);
    const Ix = (m * (Ht * Ht + L * L)) / 12, Iy = (m * (Wd * Wd + L * L)) / 12, Iz = (m * (Wd * Wd + Ht * Ht)) / 12;
    const ab = this._ab.set(
      (tb.x - (Iz - Iy) * wb.y * wb.z) / Ix,
      (tb.y - (Ix - Iz) * wb.z * wb.x) / Iy,
      (tb.z - (Iy - Ix) * wb.x * wb.y) / Iz
    );
    this.angularVelocity.addScaledVector(ab.applyQuaternion(this.quaternion), dt);
    this.angularVelocity.multiplyScalar(Math.pow(groundedWheels ? 0.992 : 0.998, dt * 60)); // structural / air damping only: the tyres do the real work

    // Parking sleep: a stationary car must not creep or jitter
    if (groundedWheels >= 3 && this.throttle === 0 && Math.hypot(this.velocity.x, this.velocity.z) < 0.5) {
      const k = Math.pow(0.02, dt);
      this.velocity.x *= k; this.velocity.z *= k; this.angularVelocity.y *= k;
      if (this.brake > 0 || this.handbrake) { this.velocity.x = 0; this.velocity.z = 0; }
    }

    // Apply linear translation
    this.position.addScaledVector(this.velocity, dt);

    // Apply rotation (angular velocity is in the world frame, so pre-multiply)
    const angLen = this.angularVelocity.length();
    if (angLen > 1e-6) {
      this.quaternion.premultiply(this._q2.setFromAxisAngle(this._ax.copy(this.angularVelocity).divideScalar(angLen), angLen * dt));
      this.quaternion.normalize();
    }

    this.enforceGround(groundQuery, terrainHeight);

    // Keep car upright stabilization if flipped
    // Self-righting: only a car lying on its side / roof and nearly stopped gets a gentle roll torque back onto its wheels (never mid-jump)
    this._up.set(0, 1, 0).applyQuaternion(this.quaternion);
    if (this._up.y < 0.35 && groundedWheels < 2 && this.velocity.lengthSq() < 9) {
      this.flipT += dt;
      if (this.flipT > 0.8) {
        const ax = this._ax.set(0, 1, 0).cross(this._up); const s = ax.length();
        if (s < 1e-3) ax.copy(this._forward); else ax.divideScalar(s);   // fully on the roof: roll about the long axis
        this.angularVelocity.addScaledVector(ax, -dt * 7); this.velocity.y += dt * 6;
      }
    } else this.flipT = 0;

    // Compute G-forces
    this.gForceLateral = -linearAccel.dot(this._right) / 9.81;
    this.gForceLongitudinal = linearAccel.dot(this._forward) / 9.81;
    this.gForceVertical = 1.0 + linearAccel.y / 9.81;

    // Drift Detection
    const lateralVel = Math.abs(this.velocity.dot(this._right));
    this.driftAngleDeg = Math.round(Math.atan2(lateralVel, Math.max(0.1, Math.abs(speedMs))) * (180 / Math.PI));
    this.isDrifting = this.driftAngleDeg > 14 && speedKmh > 30;
    if (this.isDrifting) {
      this.driftScore += Math.round(this.driftAngleDeg * speedKmh * dt * 0.5);
    }
  }

  /**
   * Hard constraint: no wheel mount or underbody/bumper point may ever sit below the terrain.
   * Suspension normally prevents this; this catches hard landings, steep crests and teleports.
   */
  private _pts = [
    new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(),
    new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(),
  ];
  private enforceGround(groundQuery: (x: number, z: number, y?: number) => { height: number; normal: THREE.Vector3; surfaceClass: number }, terrainHeight?: (x: number, z: number) => number): void {
    const hl = this.config.bodyLengthM ? this.config.bodyLengthM / 2 - 0.08 : this.config.wheelBaseM / 2 + 0.85, hw = this.config.trackWidthM / 2 + 0.05, low = -0.26, hb = this.config.wheelBaseM / 2;
    let lift = 0;
    for (let i = 0; i < 8; i++) {
      const bumper = i >= 4, sx = i % 2 ? hw : -hw, sz = (i >> 1) % 2 ? (bumper ? -hl : -hb) : (bumper ? hl : hb);
      const p = this._pts[i].set(sx, bumper ? low : -0.05, sz).applyQuaternion(this.quaternion).add(this.position);
      // cheap terrain test first; the (costlier) road/deck query only matters near the surface
      const th = terrainHeight ? terrainHeight(p.x, p.z) : -1e9;
      if (terrainHeight && p.y > th + 1.1) continue;
      const g = groundQuery(p.x, p.z, p.y).height;
      lift = Math.max(lift, (bumper ? g + 0.03 : g + 0.06) - p.y);
    }
    // centre of mass too, and a deep-void safety net (bad teleport / NaN recovery)
    const thc = terrainHeight ? terrainHeight(this.position.x, this.position.z) : -1e9;
    const gc = terrainHeight && this.position.y > thc + 1.6 ? thc : groundQuery(this.position.x, this.position.z, this.position.y).height;
    lift = Math.max(lift, gc + 0.2 - this.position.y);
    if (!isFinite(this.position.y) || this.position.y < gc - 3) { this.position.y = gc + 1; this.velocity.y = 0; return; }
    if (lift > 0) {
      this.position.y += lift;
      if (this.velocity.y < 0) this.velocity.y *= 0.2; // absorb the impact, no tunnelling
    }
  }

  private computeTireForces(
    w: WheelState,
    wheelIndex: number,
    speedMs: number,
    normalForceN: number,
    ground: { normal: THREE.Vector3; surfaceClass: number },
    dt: number,
    netForce: THREE.Vector3,
    totalTorque: THREE.Vector3,
    offsetWorld: THREE.Vector3
  ): void {
    // Determine wheel forward & right vectors with steering angle
    let steerRad = 0;
    if (w.isSteerable) {
      // Speed-sensitive steering angle (less angle at top speed)
      const speedKmh = Math.abs(speedMs * 3.6);
      const lockDeg = Math.max(4.2, 34 / (1 + Math.pow(speedKmh / 58, 1.5)));       // 34 deg parked, ~18 at 50 km/h, ~10 at 100, ~5 at 200
      let steerCmd = this.steerInput + this.pull * Math.min(1, speedKmh / 60);
      if (this.stabilityAssist > 0 && speedKmh > 18 && !this.reverse) {              // body-slip counter-steer: catches slides like a good driver / the sim assists
        const vLatB = this.velocity.dot(this._right), beta = Math.atan2(vLatB, Math.max(2, Math.abs(speedMs)));
        const help = THREE.MathUtils.clamp(beta * 1.9 * this.stabilityAssist, -0.45, 0.45);
        if (Math.abs(beta) > 0.07) steerCmd += (Math.abs(this.steerInput) > 0.6 && Math.sign(this.steerInput) === Math.sign(help) ? 0 : help) * THREE.MathUtils.clamp((Math.abs(beta) - 0.07) * 8, 0, 1);
      }
      steerRad = -THREE.MathUtils.clamp(steerCmd, -1.15, 1.15) * THREE.MathUtils.degToRad(lockDeg);
      if (Math.abs(steerRad) > 1e-3) {   // Ackermann: both front wheels aim at the same turn centre (inner wheel steers more)
        const Lb = this.config.wheelBaseM, R = Lb / Math.tan(Math.abs(steerRad)), half = this.config.trackWidthM / 2;
        const inner = (steerRad < 0) === (wheelIndex === 0);   // steerRad < 0 turns the nose toward local -x, where wheel 0 sits: it is the inside wheel
        steerRad = Math.sign(steerRad) * Math.atan(Lb / (R + (inner ? -half : half)));
      }
    }

    const wheelRot = this._qw.copy(this.quaternion).multiply(this._qs.setFromAxisAngle(RaycastVehicle.Y, steerRad));
    const wheelForward = this._wf.set(0, 0, 1).applyQuaternion(wheelRot);
    const wheelRight = this._wr.set(1, 0, 0).applyQuaternion(wheelRot);

    // Wheel contact velocity
    const wheelVel = this._wv.copy(this.angularVelocity).cross(offsetWorld).add(this.velocity);
    const vLong = wheelVel.dot(wheelForward);
    const vLat = wheelVel.dot(wheelRight);

    // Slip angle (Pacejka input)
    const slipAngle = Math.atan2(vLat, Math.max(0.5, Math.abs(vLong)));
    w.slipAngleDeg = Math.abs(THREE.MathUtils.radToDeg(slipAngle));

    // Base surface grip from ground class
    const surfaceGrip = this.getSurfaceGrip(ground.surfaceClass);
    w.surfaceGrip = surfaceGrip;

    // Camber thrust bonus
    const camber = (wheelIndex % 2 === 0 ? this.tuning.camberFrontDeg : -this.tuning.camberFrontDeg) * (Math.PI / 180);
    const fz0 = (this.config.massKg * 9.81) / 4, loadSens = THREE.MathUtils.clamp(1 - 0.14 * (normalForceN / fz0 - 1), 0.78, 1.08);   // tyres lose mu as load rises: natural understeer / weight-transfer feel
    // Tyre condition: temperature window (cold tyres slip, overheated ones fade), wear, wet roads + aquaplaning, flat tyres
    const T = w.temperatureC, tempF = T < 92 ? 1 - 0.0022 * (92 - T) : 1 - 0.0035 * Math.min(60, T - 92);
    const hard = ground.surfaceClass === 11 || ground.surfaceClass === 8 || ground.surfaceClass === 9, spdK = Math.abs(speedMs) * 3.6;
    const wetF = 1 - this.wetness * (hard ? 0.3 : 0.14);
    const aqua = hard && this.wetness > 0.55 ? 1 - Math.min(0.55, Math.max(0, spdK - 80) / 130) * (this.wetness - 0.4) * (1 + w.wearPct / 60) : 1;
    const gripFactor = THREE.MathUtils.clamp(tempF, 0.7, 1) * (1 - 0.3 * (w.wearPct / 100)) * wetF * Math.max(0.35, aqua) * (w.punctured ? 0.45 : 1) * (this.waterDepth > 0.3 ? 0.15 : 1);
    w.gripFactor = gripFactor;
    const effectivePeakGrip = this.config.tireGripPeak * surfaceGrip * (1.0 + Math.abs(camber) * 0.1) * loadSens * gripFactor;

    // Pacejka Magic Formula curve parameters
    const B = 10.0;
    const C = 1.65;
    const D = normalForceN * effectivePeakGrip;
    const E = -0.6;

    // ---- Longitudinal: every wheel spins on its own. Its slip ratio sets the tyre force (wheelspin, lock-up, ABS, traction control),
    // and the wheel is integrated semi-implicitly (linearised tyre stiffness) so it stays stable at the 120 Hz step.
    const tractionLimit = normalForceN * effectivePeakGrip;
    const R = RaycastVehicle.WHEEL_R, Iw = w.isDriven ? 1.7 : 1.1, Dx = tractionLimit * 1.05, vRef = Math.max(3, Math.abs(vLong));
    const fx = (om: number): number => { const k = (om * R - vLong) / vRef, bk = 11 * k; return Dx * Math.sin(1.65 * Math.atan(bk - 0.35 * (bk - Math.atan(bk)))); };
    const slip0 = (w.angularVelocityRadS * R - vLong) / vRef;
    let Td = this.driveTorque(w), Tb = this.brakeTorque(w, wheelIndex);
    { const tcAt = this.stabilityAssist >= 0.5 ? 0.1 : 0.3; if (Td * slip0 > 0) Td *= THREE.MathUtils.clamp(1 - (Math.abs(slip0) - tcAt) * 6, 0.2, 1); }   // traction control (looser on drift cars)
    if (Tb > 0 && Math.abs(vLong) > 2 && !(this.handbrake && wheelIndex >= 2)) Tb *= THREE.MathUtils.clamp(1 - (-slip0 * Math.sign(vLong) - 0.1) * 6, 0.25, 1);   // ABS: eases off past peak slip; cuts out at walking pace like the real thing
    const f0 = fx(w.angularVelocityRadS), kd = Math.max(0, (fx(w.angularVelocityRadS + 0.25) - fx(w.angularVelocityRadS - 0.25)) / 0.5), damp = 1 + (dt * R * kd) / Iw;
    let om = w.angularVelocityRadS + ((dt / Iw) * (Td - R * f0)) / damp;
    if (Tb > 0) { const dOm = ((dt / Iw) * Tb) / damp; om = Math.abs(om) <= dOm ? 0 : om - Math.sign(om) * dOm; }        // brake friction: can stop the wheel, never reverse it
    w.angularVelocityRadS = om;
    let longForceN = fx(om);
    w.slipRatioPct = Math.round(((om * R - vLong) / vRef) * 100);
    w.isLocked = om === 0 && Math.abs(vLong) > 1;
    if (this.brake > 0) { w.rotorTemperatureC = Math.min(850, w.rotorTemperatureC + this.brake * (normalForceN / 2000) * dt * 90); }

    // Rolling resistance (worse on soft ground) + engine braking when off throttle
    const crr = this.getRollingResistance(ground.surfaceClass) * (w.punctured ? 3 : 1);
    longForceN -= Math.sign(vLong) * Math.min(Math.abs(vLong) * this.config.massKg * 0.1, normalForceN * crr);
    if (this.throttle === 0 && w.isDriven && this.brake === 0) longForceN -= Math.sign(vLong) * Math.min(Math.abs(vLong) * 40 + (this.currentRpm / this.config.engineMaxRpm) * 55 * this.tuning.gearRatios[this.currentGear - 1], normalForceN * 0.07);   // engine braking grows in lower gears

    const usage = Math.min(1, Math.abs(longForceN) / Math.max(1, tractionLimit));
    let latForceMagnitude = D * Math.sin(C * Math.atan(B * slipAngle - E * (B * slipAngle - Math.atan(B * slipAngle)))) * Math.sqrt(Math.max(0.04, 1 - usage * usage));

    // Handbrake drops rear lateral grip for drift initiation
    if (this.handbrake && wheelIndex >= 2) { latForceMagnitude *= 0.6; w.isSkidding = true; }   // locked rears: the friction circle does the rest

    { const speedAbs = Math.max(1.5, Math.abs(speedMs)), k = Math.min(1, dt * speedAbs / 0.32);                // tyre relaxation length ~0.32 m: removes the digital snap
      this._latF[wheelIndex] += (latForceMagnitude - this._latF[wheelIndex]) * Math.max(0.18, k); latForceMagnitude = this._latF[wheelIndex]; }
    w.lateralForceN = latForceMagnitude;
    const latForceVec = this._lf.copy(wheelRight).multiplyScalar(-latForceMagnitude);
    netForce.add(latForceVec);
    totalTorque.add(this._ta.copy(offsetWorld).cross(latForceVec));

    w.longitudinalForceN = longForceN;
    const longForceVec = this._lf.copy(wheelForward).multiplyScalar(longForceN);
    netForce.add(longForceVec);
    totalTorque.add(this._ta.copy(offsetWorld).cross(longForceVec));

    // Skid detection & tire heat
    w.isSkidding = w.slipAngleDeg > 12 || Math.abs(w.slipRatioPct) > 20;
    {   // thermal model: sliding power (F x slip speed) + flex heating from rolling in, convective cooling out (faster when moving / wet)
      const slideP = Math.abs(latForceMagnitude * vLat) + Math.abs(longForceN * (w.angularVelocityRadS * R - vLong)), sp = Math.abs(vLong);
      const heat = slideP / 4000 + 0.06 * sp * (w.punctured ? 3 : 1), cool = (w.temperatureC - this.ambientC) * (0.012 + 0.0009 * sp) * (1 + this.wetness * 0.6);
      w.temperatureC = THREE.MathUtils.clamp(w.temperatureC + (heat - cool) * dt, this.ambientC, 160);
      w.wearPct = Math.min(100, w.wearPct + (slideP * dt) / 150000 + (w.punctured ? 0.05 * sp * dt : 0));
      if (w.temperatureC > 150 && w.wearPct > 85 && Math.random() < dt * 0.15) w.punctured = true;   // an overheated, bald tyre lets go
    }
  }

  static readonly WHEEL_R = 0.33;
  /** Engine torque delivered to one wheel (Nm, signed; negative in reverse). */
  private driveTorque(w: WheelState): number {
    if (this.engineDead || !w.isDriven || this.throttle <= 0 || this.shiftTimer > 0 || this.currentRpm >= this.config.engineMaxRpm * 0.985) return 0;
    const share = this.config.driveType === 'AWD' ? 0.25 : 0.5;
    const t = this.calculateEngineTorque(this.currentRpm) * this.throttle * this.tuning.gearRatios[this.currentGear - 1] * this.tuning.finalDriveRatio * 0.9 * share;
    return this.reverse ? -t * 0.8 * Math.max(0, 1 - Math.max(0, -w.angularVelocityRadS * RaycastVehicle.WHEEL_R) / 9) : t;
  }
  /** Brake (and handbrake) torque at one wheel, Nm (always >= 0). */
  private brakeTorque(w: WheelState, i: number): number {
    const fz = (this.config.massKg * 9.81) / 4, R = RaycastVehicle.WHEEL_R;
    let t = 0;
    if (this.brake > 0) { const bias = 2 * (i < 2 ? this.tuning.brakeBiasFrontPct / 100 : (100 - this.tuning.brakeBiasFrontPct) / 100); t = this.brake * (this.tuning.brakePressurePct / 100) * bias * fz * 1.5 * R * this.config.tireGripPeak * (1 - THREE.MathUtils.clamp((w.rotorTemperatureC - 450) / 700, 0, 0.4)); }   // brake fade when the discs glow
    if (this.handbrake && i >= 2) t = Math.max(t, fz * 4 * R);
    return t;
  }
  /** A wheel off the ground: engine and brakes still act on it, nothing holds it back but a little bearing drag. */
  private spinFree(w: WheelState, i: number, dt: number): void {
    const Iw = w.isDriven ? 1.7 : 1.1; let om = w.angularVelocityRadS + (dt / Iw) * this.driveTorque(w);
    const Tb = this.brakeTorque(w, i), dOm = (dt / Iw) * Tb; om = Math.abs(om) <= dOm ? 0 : om - Math.sign(om) * dOm;
    w.angularVelocityRadS = om * (1 - 0.3 * dt);
  }

  private updatePowertrain(dt: number, speedMs: number): void {
    const wheelRadiusM = 0.33;
    const currentGearRatio = this.tuning.gearRatios[this.currentGear - 1] * this.tuning.finalDriveRatio;

    // RPM calculated from road speed with engine clutch slip
    let om = 0, n = 0; for (const w of this.wheels) if (w.isDriven) { om += Math.abs(w.angularVelocityRadS); n++; }
    const wheelSpeed = n ? (om / n) * RaycastVehicle.WHEEL_R : Math.abs(speedMs);               // driven wheels, so wheelspin flares the revs
    const roadRpm = ((wheelSpeed / (2 * Math.PI * wheelRadiusM)) * 60) * currentGearRatio;
    const targetRpm = Math.max(this.config.engineIdleRpm, Math.min(this.config.engineMaxRpm, roadRpm + this.throttle * 900));

    this.currentRpm = THREE.MathUtils.damp(this.currentRpm, targetRpm, 14, dt);

    // Automatic gearbox: shift points move with throttle, a short torque cut while shifting, kickdown on hard throttle, rev-match blip on downshifts
    this.shiftTimer = Math.max(0, this.shiftTimer - dt);
    if (this.isAutomatic && !this.reverse && this.shiftTimer <= 0) {
      const up = this.config.enginePeakRpm * (0.82 + 0.28 * this.throttle), down = Math.max(this.config.engineIdleRpm * 1.9, this.config.enginePeakRpm * (0.34 + 0.2 * this.throttle));
      if (this.currentRpm > up && this.currentGear < 6 && this.brake < 0.3) { this.currentGear++; this.currentRpm *= 0.74; this.shiftTimer = 0.16; }
      else if (this.currentRpm < down && this.currentGear > 1) { this.currentGear--; this.currentRpm *= 1.32; this.shiftTimer = 0.1; }
    }
    if (this.reverse) this.currentGear = 1;

    // Exhaust Backfire & Pop-and-Bang Logic (when releasing throttle from high RPM)
    this.backfireTriggered = false;
    if (this.throttle === 0 && this.currentRpm > 4800 && Math.random() < 0.18) {
      this.backfireTriggered = true;
      this.exhaustTempC = Math.min(750, this.exhaustTempC + 45);
    } else {
      this.exhaustTempC = Math.max(380, this.exhaustTempC - dt * 15);
    }
  }

  private calculateEngineTorque(rpm: number): number {
    const peakRpm = this.config.enginePeakRpm;
    const peakPowerWatts = this.config.engineMaxPowerKw * 1000;
    const peakTorqueNm = (peakPowerWatts * 9.5488) / peakRpm;

    // Torque curve parabola
    const normalized = rpm / peakRpm;
    const curve = Math.max(0.4, Math.sin(normalized * Math.PI * 0.75));
    return peakTorqueNm * curve;
  }

  private getRollingResistance(surfaceClass: number): number {
    switch (surfaceClass) {
      case 11: case 8: case 9: return 0.012;
      case 6: case 7: return 0.04;
      case 10: return 0.1;
      case 12: return 0.12;
      default: return 0.055; // grass, bush, farmland
    }
  }

  private getSurfaceGrip(surfaceClass: number): number {
    switch (surfaceClass) {
      case 11: return 1.0;  // Asphalt
      case 8:  return 0.95; // Urban
      case 9:  return 0.92; // Industrial hardstanding
      case 6:  return 0.75; // Rock/Scree
      case 7:  return 0.70; // Bare soil
      case 3:  return 0.65; // Valley pasture
      case 2:  return 0.62; // Highveld grass
      case 1:  return 0.58; // Bushveld
      case 5:  return 0.55; // Timber pine needles
      case 10: return 0.52; // River sand
      case 4:  return 0.50; // Cane soil
      case 12: return 0.38; // Wetland mud
      default: return 0.90;
    }
  }

  public getTelemetry(): VehicleTelemetry {
    const speedMs = this.velocity.dot(this._forward);
    const speedKmh = Math.abs(speedMs * 3.6);
    const torque = this.calculateEngineTorque(this.currentRpm) * this.throttle;
    const power = (torque * this.currentRpm) / 9548.8;

    return {
      speedKmh,
      rpm: this.currentRpm,
      gear: this.reverse ? -1 : this.currentGear,
      throttle: this.throttle,
      brake: this.brake,
      handbrake: this.handbrake,
      steerAngleDeg: -this.steerInput * 35,
      gForceLateral: this.gForceLateral,
      gForceLongitudinal: this.gForceLongitudinal,
      gForceVertical: this.gForceVertical,
      powerKw: Math.round(power),
      torqueNm: Math.round(torque),
      isDrifting: this.isDrifting,
      driftAngleDeg: this.driftAngleDeg,
      driftScoreSession: this.driftScore,
      activeAeroAngleDeg: Math.round(this.activeAeroAngleDeg),
      exhaustTempC: Math.round(this.exhaustTempC),
      backfirePop: this.backfireTriggered,
      isAirborne: this.isAirborne,
      airTimeSeconds: Math.round(this.airTimeSeconds * 10) / 10,
      jumpDistanceM: this.lastJumpDistanceM,
      wheels: this.wheels as [WheelState, WheelState, WheelState, WheelState],
    };
  }
}
