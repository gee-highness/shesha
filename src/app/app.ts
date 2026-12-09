import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  NgZone,
  OnDestroy,
  PLATFORM_ID,
  ViewChild,
  inject,
  signal, effect, untracked } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import * as THREE from 'three';

// Services
import { GamepadService } from './services/gamepad.service';
import { HapticsService } from './services/haptics.service';
import { SettingsService } from './services/settings.service';
import { DriveStateService } from './services/drive-state.service';
import { RaceService } from './services/race.service';
import { HelpComponent } from './components/help/help.component';
import { PhoneComponent } from './components/phone/phone.component';
import { NavigationService } from './services/navigation.service';
import { AudioService } from './services/audio.service';
import { TuningService } from './services/tuning.service';
import { TelemetryService } from './services/telemetry.service';
import { EnvironmentService } from './services/environment.service';
import { FestivalService } from './services/festival.service';
import { WorldPipelineService } from './services/world-pipeline.service';

// Graphics & Physics
import { SceneManager } from './game/graphics/scene-manager';
import { OnFoot } from './game/on-foot';
import { Missions } from './game/missions';
import { Arsenal, WEAPONS } from './game/weapons';
import { Plane } from './game/plane';
import { Boat } from './game/boat';
import { Trailer } from './game/trailer';
import { RaycastVehicle } from './game/physics/raycast-vehicle';

// Components
import { CarSelectComponent } from './components/car-select/car-select.component';
import { CAR_CATALOG, DEFAULT_CAR, CarDef, carConfig } from './game/cars';
import { PaintService, type CarPaint } from './services/paint.service';
import { ProgressService } from './services/progress.service';
import { RadioService } from './services/radio.service';
import { ControllerSetupComponent } from './components/controller-setup/controller-setup.component';
import { MultiplayerComponent } from './components/multiplayer/multiplayer.component';
import { MultiplayerService, FLAG } from './services/multiplayer.service';
import { IntroComponent } from './components/intro/intro.component';
import { HudComponent } from './components/hud/hud.component';
import { TelemetryComponent } from './components/telemetry/telemetry.component';
import { TuningComponent } from './components/tuning-dialog/tuning.component';
import { PhotoModeComponent } from './components/photo-mode/photo-mode.component';
import { MapModalComponent } from './components/map-modal/map-modal.component';
import { PipelineModalComponent } from './components/pipeline-modal/pipeline-modal.component';
import { TouchControlsComponent } from './components/touch-controls/touch-controls.component';

@Component({
  selector: 'app-root',
  imports: [ControllerSetupComponent, MultiplayerComponent, HelpComponent, PhoneComponent, 
    CommonModule,
    MatIconModule,
    HudComponent,
    IntroComponent,
    CarSelectComponent,
    TelemetryComponent,
    TuningComponent,
    PhotoModeComponent,
    MapModalComponent,
    PipelineModalComponent,
    TouchControlsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements AfterViewInit, OnDestroy {
  private ngZone = inject(NgZone);
  private platformId = inject(PLATFORM_ID);

  public gamepadService = inject(GamepadService);
  public hapticsService = inject(HapticsService);
  public settings = inject(SettingsService);
  public drive = inject(DriveStateService);
  private hornCool = 0; private bellCool = 0;
  public mp = inject(MultiplayerService);
  public raceSvc = inject(RaceService);
  private raceHooked = false; private raceAcc = 0;
  private crashNoise = 0; 
  public nav = inject(NavigationService);
  readonly showHelp = signal<boolean>(false);
  private pad = this.gamepadService.pollControls();
  private mouseLook = false; private mlx = 0; private mly = 0;
  public audioService = inject(AudioService);
  public tuningService = inject(TuningService);
  public paint = inject(PaintService);
  public progress = inject(ProgressService);
  public radio = inject(RadioService);
  private paintKey = '';
  /** Repaint the car being driven whenever its paint job changes (garage or Tuning > Visuals); physics untouched. */
  private paintFx = effect(() => { const p = this.paint.currentPaint(), def = this.paint.current(); untracked(() => this.dressCar(def, p)); });
  private dressCar(def: CarDef, p: CarPaint): void {
    const key = def.id + JSON.stringify(p); if (!this.sceneManager || key === this.paintKey) return; this.paintKey = key;
    this.sceneManager.spawnVehicle(this.tuningService.getActiveConfig(), this.tuningService.visuals(), def, p);
  }
  public telemetryService = inject(TelemetryService);
  public envService = inject(EnvironmentService);
  public festivalService = inject(FestivalService);
  public worldPipeline = inject(WorldPipelineService);

  @ViewChild('canvasContainer', { static: true }) canvasContainerRef!: ElementRef<HTMLDivElement>;
  @ViewChild(HudComponent) hudComponent!: HudComponent;
  @ViewChild(MapModalComponent) mapModalComponent?: MapModalComponent;
  @ViewChild(PhotoModeComponent) photoModeComponent?: PhotoModeComponent;

  // Modals state
  readonly showMap = signal<boolean>(false);
  readonly showTuning = signal<boolean>(false);
  readonly showPipeline = signal<boolean>(false);
  readonly isPhotoMode = signal<boolean>(false);
  readonly started = signal<boolean>(false);
  readonly showCars = signal<boolean>(false);
  readonly showPadSetup = signal<boolean>(false);
  readonly showPhone = signal<boolean>(false);
  readonly phoneApp = signal<string>('home');
  readonly currentCar = signal<CarDef>(DEFAULT_CAR);

  public onChooseCar(def: CarDef): void {
    this.currentCar.set(def); this.paint.current.set(def);
    this.tuningService.setCar(carConfig(def));
    queueMicrotask(() => this.mp.announceCar());
    const config = this.tuningService.getActiveConfig();
    const old = this.vehicle;
    this.vehicle = new RaycastVehicle(config, this.tuningService.tuning());
    this.vehicle.position.copy(old.position); this.vehicle.position.y += 0.6;
    const yaw = new THREE.Euler().setFromQuaternion(old.quaternion, 'YXZ').y;
    this.vehicle.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    this.paintKey = ''; this.dressCar(def, this.paint.get(def));
    this.showCars.set(false);
  }
  public begin(): void { this.audioService.unlockAudio(); this.started.set(true); this.watchInput(); try { window.focus(); } catch { /* embedded preview */ } }
  readonly showTouchControls = signal<boolean>(false);

  // Core Game Loop & Physics
  private sceneManager!: SceneManager;
  private themeFx = effect(() => { const t = this.settings.theme(); this.sceneManager?.setTheme(t); });
  private qualityFx = effect(() => { const q = this.settings.quality(); this.sceneManager?.setQuality(q); });
  private vehicle!: RaycastVehicle;

  private animFrameId = 0;
  private lastTime = 0;
  private physicsAccumulator = 0;
  private readonly FIXED_STEP = 1 / 60; // 60 Hz fixed timestep
  private prevPos = new THREE.Vector3(); private prevQuat = new THREE.Quaternion(); private curPos = new THREE.Vector3(); private curQuat = new THREE.Quaternion(); private interpolated = false;
  /** 0 = uncapped (render at the display rate, physics interpolated); 30/60 = battery-saver caps. */
  public fpsCap = 0;

  // Keyboard controls state
  private keySteerLeft = false;
  private keySteerRight = false;
  private keyThrottle = false;
  private keyBrake = false;
  private keyHandbrake = false;
  private keySprint = false;
  /** The player on foot (M4). Null until the world is ready; `foot.active` = out of the car. */
  public foot: OnFoot | null = null; public missions: Missions | null = null; public arsenal = new Arsenal(this.progress.weapons); private fireHeld = false; private keyCrouch = false; private acceptMission = false; private carDims = { L: 4.5, W: 1.8, H: 1.4 };

  // Touch controls state
  private touchSteer = 0;
  private touchThrottle = 0;
  private touchBrake = 0;
  private touchHandbrake = false;

  ngAfterViewInit(): void {
    this.drive.onTick = (on) => this.audioService.playIndicatorTick(on);
    if (isPlatformBrowser(this.platformId)) {
      this.initGame();
    }
  }

  ngOnDestroy(): void {
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
    }
  }

  private initGame(): void {
    this.mp.getLoadout = () => ({ car: this.currentCar().id, color: this.paint.get(this.currentCar()).body });
    this.mp.onEvent = (m) => this.raceSvc.flash(m);
    const container = this.canvasContainerRef.nativeElement;

    // Run high-frequency graphics & physics outside Angular Zone for 60 FPS
    this.ngZone.runOutsideAngular(() => {
      this.sceneManager = new SceneManager(container);

      // Create Raycast Vehicle
      this.tuningService.setCar(carConfig(this.currentCar()));
      const config = this.tuningService.getActiveConfig();
      const tuning = this.tuningService.tuning();
      this.vehicle = new RaycastVehicle(config, tuning);

      // Spawn 3D Vehicle mesh in Three.js
      this.paint.current.set(this.currentCar()); this.dressCar(this.currentCar(), this.paint.get(this.currentCar()));

      // Create Traffic Simulator (paused until it follows the real OSM road graph)

      // Drop the car on the real MR3 (Ngwane St, eastbound) once the world has streamed in
      (window as unknown as { __shesha: Record<string, unknown> }).__shesha = {
        ...((window as unknown as { __shesha?: Record<string, unknown> }).__shesha ?? {}),
        cam: (p: number[] | null) => { this.sceneManager.cameraRig.override = p ? { pos: new THREE.Vector3(p[0], p[1], p[2]), look: new THREE.Vector3(p[3], p[4], p[5]) } : null; }, ot: () => this.sceneManager.trafficSys, train: () => this.sceneManager.train, trailer: () => this.trailer, plane: () => this.plane, boat: () => this.boat, chooseCar: (id: string) => { const d = CAR_CATALOG.find((c) => c.id === id); if (d) this.onChooseCar(d); return !!d; }, foot: () => this.foot, radio: this.radio, damage: this.sceneManager.damage, crash: (v: number) => this.crashDamage(new THREE.Vector3(0, 0, v), v), arsenal: this.arsenal, missions: () => this.missions, progress: this.progress, police: () => this.sceneManager.police, shoot: () => this.shoot(), traffic: () => this.sceneManager.carBodies(), toggleFoot: () => this.toggleFoot(), roadCut: () => this.sceneManager.worldBuilder.collision.cut, roadFix: () => this.sceneManager.worldBuilder.roadFix, wb: this.sceneManager.worldBuilder, homes: () => this.sceneManager.homes, veh: this.vehicle, scene: this.sceneManager.scene, nav: this.nav, env: this.envService, drive: this.drive, race: () => this.sceneManager.race, raceSvc: this.raceSvc,
        perf: () => Object.fromEntries(Object.entries(this.perf).map(([k, v]) => [k, Math.round(v * 100) / 100])),
        tpRoad: (x: number, z: number) => {
          const wb = this.sceneManager.worldBuilder; const r = wb.nearestRoadSegment(x, z, 5); if (!r) return null;
          this.vehicle.position.set(r.px, wb.groundHeightAt(r.px, r.pz) + 1, r.pz); this.vehicle.velocity.set(0, 0, 0);
          this.vehicle.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(r.tx, r.tz)); return [Math.round(r.px), Math.round(r.pz), r.way.n];
        },
        tpBay: (x: number, z: number) => {
          const wb = this.sceneManager.worldBuilder; let best: { px: number; pz: number; yaw: number; d: number; n: string } | null = null;
          for (const w of wb.roadWays) { if (!w.bay || w.p.length < 8) continue; const i = Math.floor(w.p.length / 4) * 2; const px = w.p[i] / 10, pz = w.p[i + 1] / 10, d = Math.hypot(px - x, pz - z);
            if (!best || d < best.d) best = { px, pz, yaw: Math.atan2(w.p[i + 2] - w.p[i], w.p[i + 3] - w.p[i + 1]), d, n: w.n }; }
          if (!best) return null; this.vehicle.position.set(best.px, wb.groundHeightAt(best.px, best.pz) + 1, best.pz); this.vehicle.velocity.set(0, 0, 0);
          this.vehicle.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), best.yaw); return [Math.round(best.px), Math.round(best.pz), best.n];
        },
        tpOver: (x: number, z: number, under: boolean) => {
          const wb = this.sceneManager.worldBuilder; let best: { px: number; pz: number; yaw: number; d: number; dz: number } | null = null;
          for (const w of wb.roadWays) { if (!w.dz) continue; const mx = Math.max(...w.dz); if (mx < 40) continue; const k = w.dz.indexOf(mx); const i = Math.min(k, w.p.length / 2 - 2) * 2;
            const px = w.p[i] / 10, pz = w.p[i + 1] / 10, d = Math.hypot(px - x, pz - z); if (!best || d < best.d) best = { px, pz, yaw: Math.atan2(w.p[i + 2] - w.p[i], w.p[i + 3] - w.p[i + 1]), d, dz: mx / 10 }; }
          if (!best) return null;
          // deck: stand on it; under: stand on whatever lower surface exists at the same x,z
          const y = under ? wb.groundHeightAt(best.px, best.pz, -50) : wb.groundHeightAt(best.px, best.pz);
          this.vehicle.position.set(best.px, y + 1, best.pz); this.vehicle.velocity.set(0, 0, 0);
          this.vehicle.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), best.yaw); return [Math.round(best.px), Math.round(best.pz), best.dz, Math.round(y * 10) / 10];
        },
        tp: (x: number, z: number, yaw: number) => {
          const wb = this.sceneManager.worldBuilder; this.vehicle.position.set(x, wb.groundHeightAt(x, z) + 1, z);
          this.vehicle.velocity.set(0, 0, 0); this.vehicle.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
        },
      };
      this.sceneManager.ownedProps = () => this.progress.props; this.sceneManager.onHomeEntered = () => { if (this.foot?.active) { this.foot.health = 100; this.foot.stamina = 100; } if (this.progress.autosave()) { this.progress.save(0); this.raceSvc.flash('Home, safe and saved.', 2200); } else this.raceSvc.flash('Home, safe. Press O to save (autosave is off).', 3500); };
      this.sceneManager.setQuality(this.settings.quality()); this.sceneManager.setTheme(this.settings.theme()); this.sceneManager.graphProvider = () => this.nav.getGraph(); 
      this.nav.attach(this.sceneManager.worldBuilder);
      this.sceneManager.worldBuilder.onReady(() => {
        const sp = this.sceneManager.worldBuilder.meta.spawn;
        this.vehicle.position.set(sp.x, this.sceneManager.worldBuilder.calculateRawTerrainHeight(sp.x, sp.z) + 0.9, sp.z);
        this.vehicle.velocity.set(0, 0, 0);
        this.vehicle.angularVelocity.set(0, 0, 0);
        this.vehicle.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), sp.yaw);
        // continue where the autosave left off (position, car, clock, weather)
        const g = this.progress.read(0);
        if (g?.pos && !/[?&]fresh/.test(location.search)) this.restore(g);
        this.progress.snapshot = () => { const v = this.vehicle, f = this.fwdS.set(0, 0, 1).applyQuaternion(v.quaternion); return { pos: [Math.round(v.position.x * 10) / 10, Math.round(v.position.y * 10) / 10, Math.round(v.position.z * 10) / 10, Math.round(Math.atan2(f.x, f.z) * 100) / 100], car: this.currentCar().id, hour: this.envService.timeOfDayHours(), weather: this.envService.weather() }; };
      });

      // Auto-detect touch device
      if (typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0)) {
        this.showTouchControls.set(true);
      }

      // Start animation loop
      this.lastTime = performance.now(); if (location.search.includes('bench')) this.benchStart();
      this.loop(this.lastTime);
    });
  }

  private perf: Record<string, number> = {};
  private mark(k: string, t0: number): number { const t = performance.now(); this.perf[k] = (this.perf[k] ?? 0) * 0.9 + (t - t0) * 0.1; return t; }

  private warmed = false; private benchRec: { dt: number[]; t0: number; el: HTMLElement | null } | null = null;
  /** Benchmark: B (or ?bench) records frame times for 60 s, then shows + downloads a JSON report (p50/p95/p99, long frames, draw stats). */
  private benchStart(): void {
    if (this.benchRec) return; const el = document.createElement('pre');
    el.style.cssText = 'position:fixed;left:8px;top:8px;z-index:99999;margin:0;padding:8px 10px;font:12px/1.35 monospace;color:#9ff;background:rgba(0,0,0,.72);border-radius:8px;pointer-events:none;max-width:70vw;white-space:pre-wrap';
    document.body.appendChild(el); this.benchRec = { dt: [], t0: performance.now(), el };
  }
  private benchTick(dtMs: number): void {
    const b = this.benchRec; if (!b) return; b.dt.push(dtMs); const secs = (performance.now() - b.t0) / 1000;
    if (b.el && b.dt.length % 15 === 0) b.el.textContent = `BENCH ${secs.toFixed(0)}/60 s  ${(1000 / (b.dt.slice(-30).reduce((a, c) => a + c, 0) / Math.min(30, b.dt.length))).toFixed(0)} fps`;
    if (secs < 60) return;
    const d = b.dt.slice(30).sort((x, y) => x - y), q = (f: number): number => Math.round(d[Math.min(d.length - 1, Math.floor(d.length * f))] * 10) / 10;
    const sh = (window as unknown as { __shesha?: { info?: () => Record<string, number> } }).__shesha;
    const rep = { when: new Date().toISOString(), ua: navigator.userAgent, dpr: window.devicePixelRatio, screen: `${screen.width}x${screen.height}`, frames: d.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1),
      over20ms: d.filter((v) => v > 20).length, over33ms: d.filter((v) => v > 33).length, avgFps: Math.round(1000 / (d.reduce((a, c) => a + c, 0) / d.length)), render: sh?.info?.(), cpuMs: this.perf, quality: this.sceneManager.qualityTier, pixelRatio: this.sceneManager.resolution };
    const txt = JSON.stringify(rep, null, 1); if (b.el) { b.el.style.pointerEvents = 'auto'; b.el.textContent = 'BENCH DONE (saved as shesha-bench.json)\n' + txt; }
    console.info('[bench]', txt); this.benchRec = null;
    try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' })); a.download = 'shesha-bench.json'; a.click(); } catch { /* shown on screen anyway */ }
  }

  private loop = (now: number): void => {
    if (this.fpsCap && this.lastTime > 0 && now - this.lastTime < 1000 / this.fpsCap - 2) { this.animFrameId = requestAnimationFrame(this.loop); return; } // optional cap (battery saver); default uncapped
    if (!this.warmed && this.sceneManager.worldBuilder.ready) { this.warmed = true; this.sceneManager.warm(); }
    if (this.lastTime > 0) this.benchTick(now - this.lastTime);
    let tp = performance.now();
    const frameDelta = Math.min((now - this.lastTime) / 1000, 0.066);   // never feed physics more than ~4 steps: a slow frame must not snowball
    this.lastTime = now;
    this.pad = this.gamepadService.pollControls();
    this.handlePad(this.pad);

    if (!this.isPhotoMode()) {
      this.physicsAccumulator += frameDelta;

      // Fixed 60 Hz physics sub-stepping
      if (!this.sceneManager.worldBuilder.ready) this.physicsAccumulator = 0;
      let guard = 0;
      while (this.physicsAccumulator >= this.FIXED_STEP && guard++ < 4) {
        this.prevPos.copy(this.vehicle.position); this.prevQuat.copy(this.vehicle.quaternion);
        this.stepPhysics(this.FIXED_STEP);
        this.physicsAccumulator -= this.FIXED_STEP;
      }
      if (this.physicsAccumulator > this.FIXED_STEP) this.physicsAccumulator = 0;
      // render interpolation: draw the car between the last two physics states (smooth on 90/120/144 Hz panels)
      const alpha = Math.min(1, this.physicsAccumulator / this.FIXED_STEP);
      this.curPos.copy(this.vehicle.position); this.curQuat.copy(this.vehicle.quaternion);
      if (this.prevPos.distanceToSquared(this.curPos) < 25) { this.vehicle.position.lerpVectors(this.prevPos, this.curPos, alpha); this.vehicle.quaternion.slerpQuaternions(this.prevQuat, this.curQuat, alpha); }
      this.interpolated = true;
      tp = this.mark('physics', tp);

      // Day-Night environment tick
      this.envAccum += frameDelta;
      if (this.envAccum > 0.25) { // 4 Hz is plenty for the sun and fog
        this.envService.tickDayNight(this.envAccum);
        this.sceneManager.updateEnvironment(this.envService.envState());
        { const h = this.envService.envState().timeOfDayHours; this.nightFactor = h < 5.5 || h > 19 ? 0 : h < 6.5 || h > 18 ? 0.5 : 1; this.drive.autoLights(this.nightFactor < 0.6 || this.envService.weather() === 'TROPICAL_RAIN'); }
        this.envAccum = 0;
      }

      // Audio engine update
      const telem = this.vehicle.getTelemetry();
      this.audioService.updateEngineAudio(telem.rpm, telem.throttle, telem.speedKmh, this.vehicle.config.engineMaxRpm);
      this.audioService.updateTireAudio(telem.wheels[0].slipAngleDeg, telem.wheels[0].isSkidding, telem.speedKmh);
      this.audioService.updateSurfaceAudio(telem.wheels[0].surfaceClass, telem.speedKmh);

      this.raceTick(frameDelta);
      this.progress.tick(frameDelta);
      { const tr = this.sceneManager.train; this.hornCool = Math.max(0, this.hornCool - frameDelta); if (tr?.horn && this.hornCool <= 0) { this.hornCool = 25; this.audioService.playTrainHorn(tr.nearest_); } this.bellCool = Math.max(0, this.bellCool - frameDelta); if (tr && tr.bellDist < 200 && this.bellCool <= 0) { this.bellCool = 0.55; this.audioService.playCrossingBell(tr.bellDist); } }

      if (telem.backfirePop) {
        this.audioService.playBackfirePop();
        this.hapticsService.triggerImpulse('gearShift', 0.4, 0.7, 90);
      }

      // Blended DualShock 4 Haptic update
      this.updateHaptics(telem, now);
      tp = this.mark('audio+haptics', tp);

      // Posted speed limit + viewpoints (4 Hz is plenty)
      this.slowTick += frameDelta;
      if (this.slowTick > 0.25 && this.sceneManager.worldBuilder.ready) {
        this.slowTick = 0; const wb = this.sceneManager.worldBuilder, vp = this.vehicle.position;
        this.nav.update(vp.x, vp.z); const lim = wb.limitAt(vp.x, vp.z, vp.y); if (lim !== this.telemetryService.speedLimit() && lim) this.telemetryService.speedLimit.set(lim);
        for (const v of wb.meta.views ?? []) {
          if (!this.seenViews.has(v.n) && Math.hypot(v.p[0] - vp.x, v.p[1] - vp.z) < 45) { this.seenViews.add(v.n); this.festivalService.announceViewpoint(v.n); }
        }
      }

      // Festival triggers (speed camera traps & drift zones)
      this.festivalService.checkSpeedTraps(this.vehicle.position.x, this.vehicle.position.z, telem.speedKmh);
      this.festivalService.updateDriftZoneProgress(
        this.vehicle.position.x,
        this.vehicle.position.z,
        telem.isDrifting,
        telem.driftAngleDeg,
        telem.speedKmh,
        frameDelta
      );

      // Update Camera & Visuals
      const pad = this.pad;
      this.sceneManager.cameraRig.look(pad.lookX + this.mlx, pad.lookY + this.mly, frameDelta); this.mlx = this.mly = 0;
      this.sceneManager.setNav(this.nav.waypoint(), this.nav.route(), this.nav.progress, this.vehicle.position, frameDelta);
      this.drive.tick(frameDelta, this.vehicle.steerInput);
      this.audioService.setHorn(this.drive.horn());
      this.sceneManager.setLights(this.drive.headlights(), this.drive.leftOn, this.drive.rightOn, this.vehicle.brake > 0.15 || this.vehicle.handbrake, this.vehicle.reverse, this.nightFactor);
      this.drive.impact.update((v) => (v > 0.01 ? v * Math.exp(-3.2 * frameDelta) : 0));
      if (this.foot?.active) {
        this.sceneManager.cameraRig.update(frameDelta, this.foot.pos, this.foot.quat, 0, pad.lookBack); this.foot.draw();
        if (this.foot.wasted) { this.missions?.fail('Wasted.'); const fee = Math.max(200, Math.round(this.progress.cash() * 0.1)); this.progress.pay(-fee, 'hospital'); this.progress.count('wasted'); this.sceneManager.police?.clear(); this.raceSvc.flash(`WASTED — hospital bill E${fee}`, 2500); this.foot.health = 100; this.foot.stamina = 100; this.respawnAt('manzini'); this.toggleFoot(true); }
        const hf = this.hudComponent?.foot(), fh = Math.round(this.foot.health), fs = Math.round(this.foot.stamina), ar = this.arsenal, wn = (ar.def.melee ? ar.def.name : `${ar.def.name} ${ar.slot.mag}/${ar.slot.res}${ar.reloadT > 0 ? ' ⟳' : ''}`)+(this.foot.inCover ? " · COVER" : "");
        if (!hf || hf.health !== fh || hf.stamina !== fs || hf.weapon !== wn) this.hudComponent?.foot.set({ health: fh, stamina: fs, weapon: wn });
        this.sceneManager.cameraRig.body = this.foot.crouching ? { L: 0.6, W: 0.5, H: 1.2 } : { L: 0.6, W: 0.5, H: 1.75 };
      } else if (this.hudComponent?.foot()) this.hudComponent.foot.set(null);
      { const pol = this.sceneManager.police;
        if (pol) {
          if (!this.sceneManager.onRoadKill) this.sceneManager.onRoadKill = () => { this.progress.count('animals-killed'); this.sceneManager.reportCrime('runover'); };
          if (!pol.onShot) pol.onShot = (dmg) => { this.audioService.playShot(25); if (dmg > 0 && this.foot?.active) { this.foot.hurt(dmg); this.sceneManager.cameraRig.shake = Math.max(this.sceneManager.cameraRig.shake, 0.2); this.hapticsService.triggerImpulse('collision', 0.4, 0.5, 90); } else if (dmg > 0) this.sceneManager.cameraRig.shake = Math.max(this.sceneManager.cameraRig.shake, 0.15); };
          if (!pol.onEvent) pol.onEvent = (e, n) => {
            if (e === 'busted') { this.missions?.fail('Busted.'); const fine = 250 * Math.max(1, n); this.progress.pay(-fine, 'fine'); this.progress.count('busted'); this.raceSvc.flash(`BUSTED — fined E${fine}`, 3000); this.respawnAt('fairview'); if (this.foot?.active) this.toggleFoot(true); }
            else if (e === 'escaped') this.raceSvc.flash('You lost the police.', 2000);
            else if (e === 'stars') this.raceSvc.flash(`Wanted: ${'★'.repeat(n)}`, 1200);
          };
          const fp = this.foot?.active ? this.foot.pos : this.vehicle.position, w = this.hudComponent?.wanted(), search = pol.stars > 0 && !pol.seen;
          if (!pol.stars) { if (w) this.hudComponent?.wanted.set(null); } else if (!w || w.stars !== pol.stars || w.search !== search) this.hudComponent?.wanted.set({ stars: pol.stars, search });
          this.audioService.setSiren(pol.siren(fp.x, fp.z), pol.doppler(fp.x, fp.z, this.foot?.active ? this.sceneManager.footVel.x : this.vehicle.velocity.x, this.foot?.active ? this.sceneManager.footVel.z : this.vehicle.velocity.z));
        }
      }
      { const h = Math.round(this.sceneManager.damage.health), hh = this.hudComponent; if (hh && hh.carHealth() !== h) hh.carHealth.set(h); }
      { const fpz = this.foot?.active ? this.foot.pos : this.vehicle.position, cls = wbAmb(this.sceneManager.worldBuilder, fpz.x, fpz.z); this.audioService.ambientTick(frameDelta, this.nightFactor > 0.5, cls, this.sceneManager.pedestrians?.witnesses(fpz.x, fpz.z, 25) ?? 0); }
      this.sceneManager.setSchedule(this.envService.timeOfDayHours()); this.aimTick(); this.sceneManager.cameraRig.reduceMotion = this.settings.reduceMotion(); this.arsenal.tick(frameDelta); if (this.fireHeld && this.foot?.active && this.arsenal.def.auto) this.shoot();
      this.missionTick(frameDelta);
      if (!this.foot?.active)
      this.sceneManager.cameraRig.update(
        frameDelta,
        this.vehicle.position,
        this.vehicle.quaternion,
        telem.speedKmh,
        pad.lookBack
      );
      this.sceneManager.cameraRig.applyShake(frameDelta);
      tp = this.mark('camera', tp);
      this.sceneManager.syncVehicleVisuals(this.vehicle, frameDelta);
      if (this.mp.status() === 'online') {
        const h = this.drive.headlights(), fl = (this.vehicle.brake > 0.1 || this.vehicle.handbrake ? FLAG.BRAKE : 0) | (h > 0 ? FLAG.HEAD : 0) | (h > 1 ? FLAG.HIGH : 0) | (this.drive.horn() ? FLAG.HORN : 0) | (this.drive.hazards() ? FLAG.HAZARD : 0);
        this.mp.sendPose(this.vehicle, this.sceneManager.groundUnder(this.vehicle), fl, now);
      }
      if (this.mp.states.size || this.mp.status() === 'online') this.sceneManager.syncRemotes(this.mp.states, frameDelta);
      if (this.interpolated) { this.vehicle.position.copy(this.curPos); this.vehicle.quaternion.copy(this.curQuat); this.interpolated = false; }   // physics continues from its own state
      tp = this.mark('sync(world,traffic,wheels)', tp);

      // Push telemetry snapshot to Angular UI at ~20 Hz
      this.telemetryService.pushSnapshot(telem);
      if (this.hudComponent) {
        this.hudComponent.world = this.sceneManager.worldBuilder;
        const fwd = this.fwdS.set(0, 0, 1).applyQuaternion(this.vehicle.quaternion);
        const np = this.nav.pose; np.x = this.vehicle.position.x; np.z = this.vehicle.position.z; np.yaw = Math.atan2(fwd.x, fwd.z); np.speedKmh = telem.speedKmh;
        this.hudComponent.updateDistrictAndGps(this.vehicle.position.x, this.vehicle.position.z, Math.atan2(fwd.x, fwd.z));
      }
    } else {
      // In Photo Mode: orbit camera around car
      const photo = this.photoModeComponent;
      if (photo) {
        this.sceneManager.cameraRig.photoDistance = photo.distance();
        this.sceneManager.cameraRig.photoTheta = photo.theta();
        this.sceneManager.cameraRig.photoPhi = photo.phi();
        this.sceneManager.cameraRig.photoFov = photo.fov();
      }
      this.sceneManager.cameraRig.update(frameDelta, this.vehicle.position, this.vehicle.quaternion, 0, false);
    }

    // Render Scene
    tp = this.mark('hud+misc', tp);
    if (this.hudComponent?.showFps() && now - this.fpsT > 500) { this.fpsT = now; const sm = this.sceneManager; this.hudComponent.fpsText.set(`${sm.fps} fps · ${Math.round(sm.resolution * 100)}% res · ${Math.round((this.perf['physics'] ?? 0) * 10) / 10}ms phys\ninput: ${this.pad.connected ? 'pad ' + this.gamepadService.controllerName().slice(0, 28) + ` steer ${this.pad.steer.toFixed(2)} thr ${this.pad.throttle.toFixed(2)} brk ${this.pad.brake.toFixed(2)}` : 'no pad'} | keys ${this.keyThrottle ? 'W' : '-'}${this.keyBrake ? 'S' : '-'}${this.keySteerLeft ? 'A' : '-'}${this.keySteerRight ? 'D' : '-'} | car ${this.vehicle.throttle.toFixed(2)}/${this.vehicle.brake.toFixed(2)} ${Math.round(this.vehicle.velocity.length() * 3.6)} km/h`); }
    this.sceneManager.render(frameDelta * 1000);
    this.mark('render(cpu submit)', tp);

    this.animFrameId = requestAnimationFrame(this.loop);
  };

  private nightFactor = 1; private triT = 0; private triDone = false; private shotT = 0;
  /** One-shot controller actions (edge triggers), handled once per rendered frame. */
  private handlePad(pad0: ReturnType<GamepadService['pollControls']>): void {
    let pad = pad0; if (!pad.connected || !this.started()) return;
    if (pad.toggleRaces) this.raceSvc.toggle();
    const rm = this.raceSvc.menu() && this.raceSvc.phase() === 'IDLE', n = this.raceSvc.events.length;
    if (rm) { if (pad.padUp) this.raceSvc.sel.update((i) => (i + n - 1) % n); if (pad.padDown) this.raceSvc.sel.update((i) => (i + 1) % n); if (pad.padConfirm) this.raceSvc.start(this.raceSvc.sel()); pad = { ...pad, headlights: false, hazards: false, resetCar: false }; }
    if (pad.cycleCamera) this.onCycleCamera();
    if (pad.toggleTelemetry) this.telemetryService.toggleTelemetry();
    if (pad.toggleMap) this.showMap.update((m) => !m);
    if (pad.togglePhoto) this.togglePhotoMode();
    { // Triangle: tap = get in / out of a car, hold 0.6 s = put the car back on its wheels
      const now = performance.now();
      if (pad.resetCar) { if (!this.triT) this.triT = now; else if (!this.triDone && now - this.triT > 600) { this.triDone = true; if (!this.foot?.active) this.resetCarUpright(); } }
      else if (this.triT) { if (!this.triDone) this.toggleFoot(); this.triT = 0; this.triDone = false; }
    }
    if (this.foot?.active) { if (pad.shiftUp) this.shoot(); if (pad.shiftDown) this.arsenal.cycle(1); }
    else {
      if (pad.shiftUp && this.vehicle.currentGear < 6) { this.vehicle.currentGear++; this.audioService.playGearShift(); }
      if (pad.shiftDown && this.vehicle.currentGear > 1) { this.vehicle.currentGear--; this.audioService.playGearShift(); }
    }
    if (pad.indicateLeft) this.drive.toggleLeft();
    if (pad.indicateRight) this.drive.toggleRight();
    if (pad.hazards) this.drive.toggleHazards();
    if (pad.headlights) this.drive.cycleHeadlights();
    this.drive.setHorn(pad.horn || this.keyHorn);
    if (pad.recentreLook) this.sceneManager.cameraRig.recentreLook();
    if (pad.cycleWeather) this.envService.cycleWeather();
    if (pad.cycleQuality) this.settings.cycleQuality();
    if (pad.toggleCars) this.showCars.update((v) => !v);
    if (pad.toggleFps) this.hudComponent?.showFps.update((v) => !v);
    if (pad.toggleHaptics) this.hapticsService.setEnabled(!this.hapticsService.enabled());
    if (pad.toggleMute) this.audioService.isMuted.update((m) => !m);
    if (pad.garage) this.showTuning.update((v) => !v);
    if (pad.worldTools) this.showPipeline.update((v) => !v);
    if (pad.toggleHelp) this.showHelp.update((v) => !v);
  }
  /** If nothing at all (key, pad, touch) is received 15 s after starting, say how to get control. */
  private watchInput(): void {
    let seen = false; const on = () => { seen = true; };
    window.addEventListener('keydown', on, { once: true }); window.addEventListener('pointerdown', on, { once: true });
    setTimeout(() => { if (!seen && !this.pad.connected) this.raceSvc.flash('No input yet: click the game, then use W A S D / arrows or a controller. F2 = controller setup, F = input readout.', 9000); }, 15000);
  }
  private keyHorn = false; private fwdS = new THREE.Vector3();

  private stepPhysics(dt: number): void {
    // 1. Poll Controller inputs (DS4 priority > Touch > Keyboard)
    const pad = this.pad;

    let steer = 0;
    let throttle = 0;
    let brake = 0;
    let handbrake = false;

    // Controller wins while it is being used; an idle or phantom pad no longer locks out touch / keyboard
    const padActive = pad.connected && (Math.abs(pad.steer) > 0.12 || pad.throttle > 0.05 || pad.brake > 0.05 || pad.handbrake);
    if (padActive) {
      steer = pad.steer;
      throttle = pad.throttle;
      brake = pad.brake;
      handbrake = pad.handbrake;
    } else if (this.showTouchControls() && !pad.connected) {
      steer = this.touchSteer;
      throttle = this.touchThrottle;
      brake = this.touchBrake;
      handbrake = this.touchHandbrake;
    } else {
      // Keyboard
      if (this.keySteerLeft) steer -= 1;
      if (this.keySteerRight) steer += 1;
      if (this.keyThrottle) throttle = 1;
      if (this.keyBrake) brake = 1;
      handbrake = this.keyHandbrake;
    }

    // Reverse: brake held at (almost) a standstill with no throttle -> drive backwards; any throttle or forward motion cancels it
    {
      const v = this.vehicle, fx = 2 * (v.quaternion.x * v.quaternion.z + v.quaternion.w * v.quaternion.y), fz = 1 - 2 * (v.quaternion.x * v.quaternion.x + v.quaternion.y * v.quaternion.y);
      const fwd = v.velocity.x * fx + v.velocity.z * fz;
      if (!v.reverse && brake > 0.1 && throttle < 0.05 && fwd < 0.8) v.reverse = true;
      else if (v.reverse && (throttle > 0.1 || fwd > 1.5 || brake < 0.05)) v.reverse = false;
      if (v.reverse) { throttle = brake; brake = 0; }
    }
    // Input shaping: keyboard / touch are digital, so ramp them like a pad stick and pedals (no instant lock-to-lock, no wheelspin snap). Analog pad passes straight through.
    {
      const spdK = Math.hypot(this.vehicle.velocity.x, this.vehicle.velocity.z) * 3.6, digital = !pad.connected;
      if (digital) {
        const rate = steer === 0 || Math.sign(steer) !== Math.sign(this.steerSm) ? 7.5 : 3.6 / (1 + spdK / 95);
        const d = steer - this.steerSm, mx = rate * dt; this.steerSm += Math.abs(d) < mx ? d : Math.sign(d) * mx;
        const tr = (a: number, b: number, up: number, dn: number) => { const dd = b - a; return a + Math.max(-dn * dt, Math.min(up * dt, dd)); };
        this.thrSm = tr(this.thrSm, throttle, 4.5, 9); this.brkSm = tr(this.brkSm, brake, 6, 12);
        steer = this.steerSm; throttle = this.thrSm; brake = this.brkSm;
      } else { this.steerSm = steer; this.thrSm = throttle; this.brkSm = brake; }
    }
    if (this.foot?.active) {   // out of the car: it stays parked (brake + handbrake) and keeps settling under physics
      const fin = padActive ? { fwd: pad.throttle - pad.brake, turn: pad.steer, strafe: 0, sprint: pad.throttle > 0.85, jump: pad.handbrake } : this.showTouchControls() && !pad.connected
        ? { fwd: this.touchThrottle - this.touchBrake, turn: this.touchSteer, strafe: 0, sprint: this.touchThrottle > 0.85, jump: this.touchHandbrake }
        : { fwd: (this.keyThrottle ? 1 : 0) - (this.keyBrake ? 1 : 0), turn: (this.keySteerRight ? 1 : 0) - (this.keySteerLeft ? 1 : 0), strafe: 0, sprint: this.keySprint, jump: this.keyHandbrake, crouch: this.keyCrouch };
      { const ox = this.foot.pos.x, oz = this.foot.pos.z; this.foot.step(dt, fin, this.footCars()); this.sceneManager.footVel.set((this.foot.pos.x - ox) / dt, 0, (this.foot.pos.z - oz) / dt); }
      steer = 0; throttle = 0; brake = 1; handbrake = true; this.vehicle.reverse = false; this.steerSm = this.thrSm = this.brkSm = 0;
    }
    if (this.sceneManager.race?.holding) { throttle = 0; brake = 0; handbrake = true; this.vehicle.reverse = false; this.thrSm = 0; }
    this.vehicle.steerInput = steer;
    this.vehicle.throttle = throttle * this.sceneManager.damage.power;
    this.vehicle.brake = brake;
    this.vehicle.handbrake = handbrake;

    // Environment inputs for the tyre / water / wind physics
    { const wbq = this.sceneManager.worldBuilder, wet = this.envService.wetness(), t = performance.now() / 1000;
      { const h = this.sceneManager.damage.health; if (h >= 98) this.pullSign = Math.random() < 0.5 ? -1 : 1; this.vehicle.pull = h < 75 ? this.pullSign * Math.pow((75 - h) / 75, 1.3) * 0.03 : 0; }   // damaged steering / suspension pulls to one side
      this.vehicle.wetness = wet; this.vehicle.ambientC = 14 + 14 * Math.max(0, Math.sin(((this.envService.timeOfDayHours() - 9) / 24) * Math.PI * 2));
      if (!this.vehicle.waterAt) this.vehicle.waterAt = (x, z) => wbq.waterAt(x, z);
      const ws = 1.5 + wet * 9 + 2.5 * Math.sin(t * 0.13), wd = 0.9 + 0.6 * Math.sin(t * 0.021); this.vehicle.wind.set(Math.sin(wd) * ws, 0, Math.cos(wd) * ws);
      if (this.vehicle.engineDead && !this.drownedFlag) { this.drownedFlag = true; this.raceSvc.flash('Engine flooded!', 2500); setTimeout(() => { if (this.vehicle.engineDead) { this.vehicle.service(); this.progress.pay(-250, 'tow'); this.raceSvc.flash('Towed from the water: E250', 3000); this.resetCarUpright(); } this.drownedFlag = false; }, 3500); }
    }
    // Apply active tuning parameters
    this.vehicle.tuning = this.tuningService.tuning();

    if (this.plane?.active) { this.flightStep(dt, pad); return; }
    if (this.boat?.active) { this.boatStep(dt, pad); return; }
    // Query Ground Height & Normals from WorldBuilder
    const pp = this.vehicle.position, prev = { x: pp.x, y: pp.y, z: pp.z };
    this.vehicle.updatePhysics(dt, (x, z, y) => {
      return this.sceneManager.worldBuilder.queryGround(x, z, y);
    }, (x, z) => this.sceneManager.worldBuilder.calculateRawTerrainHeight(x, z));

    if (this.trailer?.active) { const f = this.fwdS.set(0, 0, 1).applyQuaternion(this.vehicle.quaternion); this.trailer.update(this.vehicle.position, Math.atan2(f.x, f.z), this.vehicle.velocity, dt); }
    // Solid world: buildings, trees, poles and other cars
    const wb = this.sceneManager.worldBuilder;
    if (wb.ready) {
      const pv = this.vehicle.velocity.clone();
      const hit = wb.collision.resolve(this.vehicle, [], dt, prev, this.sceneManager.carBodies());
      if (hit.impactSpeed > 1.5 && !this.foot?.active) this.crashDamage(pv, hit.impactSpeed);
      if (hit.impactSpeed > 9 && !this.foot?.active && Math.random() < Math.min(0.6, hit.impactSpeed * 0.03)) { const wi = Math.floor(Math.random() * 4); if (!this.vehicle.wheels[wi].punctured) { this.vehicle.puncture(wi); this.raceSvc.flash('Flat tyre!', 2000); } }
      if (hit.hits.length) this.sceneManager.applyCarHits(hit.hits);
      if (hit.impactSpeed > 1.2) {
        this.crashRumble(hit.impactSpeed); this.crashNoise = Math.max(this.crashNoise, Math.min(1, hit.impactSpeed / 8));
        const f = Math.min(1, hit.impactSpeed / 16), now = performance.now();
        if (now - this.lastCrashFx > 220 || f > this.lastCrashF + 0.25) {
          this.lastCrashFx = now; this.lastCrashF = f;
          this.audioService.playCollision(0.25 + f * 0.75);
          this.sceneManager.cameraRig.shake = Math.max(this.sceneManager.cameraRig.shake, 0.04 + f * 0.32);
          this.drive.impact.set(Math.max(this.drive.impact(), 0.12 + f * 0.7));
        }
      }
      // wedged against something for 3 s: tell the player how to get out
      if (hit.impactSpeed > 0.05 && Math.hypot(this.vehicle.velocity.x, this.vehicle.velocity.z) < 1.5) { this.stuckT += dt; if (this.stuckT > 3) { this.stuckT = -12; this.raceSvc.flash('Stuck? Press R (or the reset button) to put the car back on its wheels.', 4500); } }
      else if (this.stuckT > 0) this.stuckT = Math.max(0, this.stuckT - dt * 2);
    }
  }

  private steerSm = 0; private thrSm = 0; private brkSm = 0;
  private lastCrashRumble = 0; private lastCrashFx = 0; private lastCrashF = 0; private stuckT = 0;
  private slowTick = 0;
  private fpsT = 0;
  private seenViews = new Set<string>();
  private envAccum = 1;
  private updateHaptics(telem: ReturnType<RaycastVehicle['getTelemetry']>, now: number): void {
    const h = this.hapticsService;
    // Engine: silent at idle, a faint hum only when revving hard under throttle
    const normRpm = telem.rpm / this.vehicle.config.engineMaxRpm;
    const engine = telem.throttle > 0.3 && normRpm > 0.45 ? (normRpm - 0.45) * 0.35 : 0;
    if (engine > 0.02) h.setContinuous('engine', engine, 0.0, 90);

    // Tyre slip / drift buzz (weak motor), only while genuinely sliding
    if ((telem.wheels[0].isSkidding || telem.driftAngleDeg > 14) && telem.speedKmh > 25) {
      h.setContinuous('tireSlip', 0.08, Math.min(0.7, (telem.driftAngleDeg / 40) * 0.7), 90);
    }

    // Loose surfaces only (rock, dirt road, sand) and only when moving
    if ([6, 7, 10].includes(telem.wheels[0].surfaceClass) && telem.speedKmh > 30) {
      const k = Math.min(1, telem.speedKmh / 120);
      h.setContinuous('surfaceRoughness', 0.1 * k, 0.15 * k, 90);
    }
    h.update(now);
  }

  /** One short, rate-limited thump per crash instead of re-triggering every physics step. */
  private crashRumble(impact: number): void {
    const now = performance.now();
    if (now - this.lastCrashRumble < 350) return;
    this.lastCrashRumble = now;
    const f = Math.min(1, impact / 14);
    this.hapticsService.triggerImpulse('collision', 0.3 + f * 0.7, 0.2 + f * 0.6, 90 + f * 160);
  }

  // Window resize handler
  @HostListener('window:blur')
  @HostListener('document:visibilitychange')
  onFocusLost(): void {
    this.hapticsService.stopAll();
    // keys released while the window was unfocused never send keyup: forget them so the car does not drive itself
    this.keySteerLeft = this.keySteerRight = this.keyThrottle = this.keyBrake = this.keyHandbrake = this.keySprint = false; this.keyHorn = false; this.drive.setHorn(false);
  }

  @HostListener('window:resize')
  onResize(): void {
    if (this.sceneManager) {
      this.sceneManager.resize();
    }
  }

  // Keyboard controls listener
  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    this.audioService.unlockAudio();
    if ((event.target as HTMLElement | null)?.tagName === 'INPUT') return;   // typing in the lobby / chat
    if (!this.started()) { if (event.code === 'Enter') this.begin(); return; }
    if (event.code === 'Enter') { this.acceptMission = true; return; }

    if (event.code === 'KeyY') { try { localStorage.setItem('shesha.style', localStorage.getItem('shesha.style') === '1' ? '0' : '1'); } catch { /* ignore */ } location.reload(); return; }
    if (event.code === 'KeyF') { this.hudComponent?.showFps.update((v) => !v); return; }
    if (event.code === 'Digit0') { this.toggleFlight(); return; }
    if (event.code === 'Digit8' && !this.foot?.active) { this.toggleTrailer(); return; }
    if (event.code === 'Digit9' && !this.foot?.active) { this.toggleBoat(); return; }
    if (event.code === 'Tab' && this.foot?.active && this.arsenal) { event.preventDefault(); if (!this.hudComponent.wheel()) this.openWheel(); return; }
    if (event.code === 'KeyQ') { this.settings.cycleQuality(); return; }
    if (event.code === 'KeyG') { this.envService.cycleWeather(); return; }
    if (event.code === 'KeyH') { this.hapticsService.setEnabled(!this.hapticsService.enabled()); return; }
    if (event.code === 'Comma') { this.drive.toggleLeft(); return; }
    if (event.code === 'Period') { this.drive.toggleRight(); return; }
    if (event.code === 'KeyX') { this.drive.toggleHazards(); return; }
    if (event.code === 'KeyN') { this.raceSvc.toggle(); return; }
    if (this.raceSvc.menu()) { const d = /^Digit([1-9])$/.exec(event.code); if (d && +d[1] <= this.raceSvc.events.length) { this.raceSvc.start(+d[1] - 1); return; } if (event.code === 'Escape') { this.raceSvc.menu.set(false); return; } }
    if (event.code === 'KeyL') { this.drive.cycleHeadlights(); return; }
    if (event.code === 'KeyB') { this.keyHorn = true; this.drive.setHorn(true); return; }
    if (event.code === 'KeyO') {   // save at home (GTA IV style); the phone's Saves app is the menu save (GTA V style)
      const f = this.foot, hm = this.sceneManager.homes, id = f?.active ? hm?.homeAt(f.pos.x, f.pos.z) : null;
      if (id && this.progress.props.includes('home-' + id)) { const hr = this.envService.timeOfDayHours(); const night = hr >= 20 || hr < 5.5; if (night) { this.envService.setTimeOfDay(7); if (this.foot) { this.foot.health = 100; this.foot.stamina = 100; } } this.progress.save(0); this.raceSvc.flash(night ? 'Slept until 7:00. Game saved.' : 'Game saved.', 2200); } else this.raceSvc.flash(this.progress.autosave() ? 'Autosave is on.' : 'Save at a home you own, or in the phone (U, Saves).', 2500);
      return;
    }
    if (event.code === 'KeyK') { this.sceneManager.cameraRig.recentreLook(); return; }
    if (event.code === 'F1' || event.code === 'Slash' || event.code === 'KeyI') { event.preventDefault(); this.showHelp.update((v) => !v); return; }
    if (event.code === 'KeyV') { this.showCars.update((v) => !v); return; }
    if (event.code === 'F2') { event.preventDefault(); this.showPadSetup.update((v) => !v); this.gamepadService.cancelLearn(); return; }
    if (event.code === 'KeyJ') { this.mp.menu.update((v) => !v); return; }
    if (event.code === 'KeyE') { this.toggleFoot(); return; }
    if (event.code === 'KeyZ') { this.fireHeld = true; this.shoot(); return; }
    if (this.foot?.active) { const dg = /^Digit([1-9])$/.exec(event.code); if (dg && !this.raceSvc.menu()) { this.arsenal.select(+dg[1] - 1); return; } if (event.code === 'KeyR') { this.arsenal.reload(); return; } if (event.code === 'KeyC') { this.keyCrouch = !this.keyCrouch; return; } }
    if (event.code === 'Backslash') { this.radio.cycle(); this.raceSvc.flash(this.radio.now(), 2500); return; }
    if (event.code === 'KeyU') { this.phoneApp.set('home'); this.showPhone.update((v) => !v); return; }
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') { this.keySprint = true; return; }
    switch (event.code) {
      case 'ArrowLeft':
      case 'KeyA':
        this.keySteerLeft = true;
        break;
      case 'ArrowRight':
      case 'KeyD':
        this.keySteerRight = true;
        break;
      case 'ArrowUp':
      case 'KeyW':
        this.keyThrottle = true;
        break;
      case 'ArrowDown':
      case 'KeyS':
        this.keyBrake = true;
        break;
      case 'Space':
        this.keyHandbrake = true;
        break;
      case 'KeyR':
        this.resetCarUpright();
        break;
      case 'KeyC':
        this.onCycleCamera();
        break;
      case 'KeyT':
        this.telemetryService.toggleTelemetry();
        break;
      case 'KeyM':
        this.showMap.update(m => !m);
        break;
      case 'KeyP':
        this.togglePhotoMode();
        break;
      case 'KeyO':
        this.showPipeline.update(p => !p);
        break;
    }
  }

  @HostListener('window:keyup', ['$event'])
  onKeyUp(event: KeyboardEvent): void {
    if ((event.target as HTMLElement | null)?.tagName === 'INPUT') return;
    if (event.code === 'Tab') { const w = this.hudComponent?.wheel(); if (w) { this.arsenal?.select(w.sel); this.hudComponent.wheel.set(null); } return; }
    if (event.code === 'KeyB') { this.keyHorn = false; this.drive.setHorn(false); }
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') this.keySprint = false;
    if (event.code === 'KeyZ') this.fireHeld = false;
    switch (event.code) {
      case 'ArrowLeft':
      case 'KeyA':
        this.keySteerLeft = false;
        break;
      case 'ArrowRight':
      case 'KeyD':
        this.keySteerRight = false;
        break;
      case 'ArrowUp':
      case 'KeyW':
        this.keyThrottle = false;
        break;
      case 'ArrowDown':
      case 'KeyS':
        this.keyBrake = false;
        break;
      case 'Space':
        this.keyHandbrake = false;
        break;
    }
  }

  @HostListener('window:mousedown', ['$event']) onMouseDown(e: MouseEvent): void { if (e.button === 2) { this.mouseLook = true; this.aiming = true; } if (e.button === 0 && this.foot?.active && (e.target as HTMLElement | null)?.tagName === 'CANVAS') { this.fireHeld = true; this.shoot(); } }
  @HostListener('window:mouseup', ['$event']) onMouseUp(e: MouseEvent): void { if (e.button === 2) { this.mouseLook = false; this.aiming = false; this.lockT = null; this.hudComponent?.lock.set(null); } if (e.button === 0) this.fireHeld = false; }
  @HostListener('window:wheel', ['$event']) onWheel(e: WheelEvent): void { if (this.foot?.active && (e.target as HTMLElement | null)?.tagName === 'CANVAS') this.arsenal.cycle(e.deltaY > 0 ? 1 : -1); }
  @HostListener('window:contextmenu', ['$event']) onCtx(e: Event): void { if (this.started()) e.preventDefault(); }
  @HostListener('window:mousemove', ['$event']) onMouseMove(e: MouseEvent): void { this.wheelAim(e); if (this.mouseLook) { this.mlx += e.movementX * 0.012; this.mly += e.movementY * 0.012; } }

  /** Car boxes the player on foot bumps into: traffic plus the player's own parked car. */
  private footCars(): import('./game/physics/collision').CarBody[] {
    const v = this.vehicle, c = v.config, f = this.fwdS.set(0, 0, 1).applyQuaternion(v.quaternion);
    return [{ id: -1, x: v.position.x, z: v.position.z, yaw: Math.atan2(f.x, f.z), hl: (c.bodyLengthM ?? c.wheelBaseM + 1.9) / 2, hw: (c.bodyWidthM ?? c.trackWidthM + 0.28) / 2, vx: 0, vz: 0, w: 0, mass: c.massKg }, ...this.sceneManager.carBodies()];
  }

  /** E / Triangle: get out (slow enough), or get back in / carjack the nearest car within reach. */
  public toggleFoot(backToCar = false): void {
    const wb = this.sceneManager.worldBuilder; if (!wb.ready || this.isPhotoMode()) return;
    if (!this.foot) { this.foot = new OnFoot(this.sceneManager.scene, wb); this.foot.setLook(this.progress.look); }
    let v = this.vehicle; const rig = this.sceneManager.cameraRig, f = this.fwdS.set(0, 0, 1).applyQuaternion(v.quaternion), yaw = Math.atan2(f.x, f.z);
    const W = (v.config.bodyWidthM ?? v.config.trackWidthM + 0.28);
    if (!this.foot.active) {
      if (v.velocity.length() > 2.5) { this.raceSvc.flash('Slow down to get out.', 1500); return; }
      this.carDims = { ...rig.body };
      // right-hand drive: step out of the driver's door on the right, facing the way the car points
      const rx = Math.cos(yaw), rz = -Math.sin(yaw), side = W / 2 + 0.55;
      this.foot.enter(v.position.x - rx * side, v.position.y, v.position.z - rz * side, yaw);
      this.foot.step(1 / 60, { fwd: 0, turn: 0, strafe: 0, sprint: false, jump: false }, this.footCars());
      rig.body = { L: 0.6, W: 0.5, H: 1.75 }; if (rig.mode !== 'CHASE_NEAR' && rig.mode !== 'CHASE_FAR') rig.mode = 'CHASE_NEAR';
      this.sceneManager.focus = this.foot.pos; return;
    }
    const p = this.foot.pos, dOwn = Math.hypot(p.x - v.position.x, p.z - v.position.z) - W / 2;
    if (dOwn > 3 && !backToCar) {   // at a shop front (mall / market / supermarket): E opens the clothes & barber app
      const shop = (wb.meta.pois ?? []).find((q) => ['mall', 'marketplace', 'supermarket', 'convenience', 'clothes', 'hairdresser'].includes(q.k) && Math.hypot(q.p[0] - p.x, q.p[1] - p.z) < 18);
      if (shop) { this.phoneApp.set('style'); this.showPhone.set(true); this.raceSvc.flash(`${shop.n}: clothes and barber`, 1800); return; }
    }
    if (dOwn > 3 && !backToCar) {   // not by our car: carjack a traffic car within reach (the driver flees; the car is ours)
      const t = this.sceneManager.takeTrafficCar(p.x, p.z, 3);
      if (!t) { this.raceSvc.flash('No car within reach.', 1200); return; }
      const stolen = CAR_CATALOG.find((c) => c.gen === t.kind); if (stolen && stolen.id !== this.currentCar().id) this.onChooseCar(stolen);   // the stolen car keeps its model
      v = this.vehicle; v.position.set(t.x, wb.groundHeightAt(t.x, t.z, t.y + 1) + 0.6, t.z); v.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw);
      v.velocity.set(0, 0, 0); v.angularVelocity.set(0, 0, 0); this.foot.hijacks++; this.progress.count('carjacks'); this.sceneManager.reportCrime('carjack');
    }
    this.foot.leave(); rig.body = this.carDims; this.sceneManager.focus = null;
  }

  /** Fire the pistol along the camera's view (on foot; ~3 rounds a second). */
  public trailer: Trailer | null = null;
  /** Digit8: hitch / unhitch a trailer behind the car (physics: swings wide, wags, jackknifes in reverse, adds 700 kg of inertia). */
  private toggleTrailer(): void {
    if (this.plane?.active || this.boat?.active || this.foot?.active) return;
    this.trailer ??= new Trailer(this.sceneManager.scene); const t = this.trailer, v = this.vehicle;
    if (t.active) { t.detach(); v.towMassKg = 0; this.raceSvc.flash('Trailer unhitched.', 1500); return; }
    const f = this.fwdS.set(0, 0, 1).applyQuaternion(v.quaternion); t.attach(v.position, Math.atan2(f.x, f.z), (v.config.bodyLengthM ?? v.config.wheelBaseM + 1.9) / 2 + 0.3); v.towMassKg = t.mass; this.raceSvc.flash('Trailer hitched: mind the corners, never reverse fast.', 3000);
  }
  public boat: Boat | null = null;
  /** Digit9: launch a speedboat on open water within 220 m of the parked car; again near the shore to beach it and get the car back. */
  private toggleBoat(): void {
    const wb = this.sceneManager.worldBuilder; if (!wb.ready || this.foot?.active || this.plane?.active) return;
    this.boat ??= new Boat(this.sceneManager.scene);
    const bt = this.boat, v = this.vehicle;
    if (bt.active) {
      if (bt.speed > 4) { this.raceSvc.flash('Slow down to leave the boat.', 1500); return; }
      const r = wb.nearestRoadSegment(bt.pos.x, bt.pos.z, 120); if (!r) { this.raceSvc.flash('No road nearby: sail closer to the shore.', 2500); return; }
      bt.stop(); v.position.set(r.px, wb.groundHeightAt(r.px, r.pz) + 1, r.pz); v.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(r.tx, r.tz)); v.velocity.set(0, 0, 0); v.angularVelocity.set(0, 0, 0);
      this.sceneManager.vehicleMeshGroup.visible = true; this.hudComponent?.flight.set(null); this.raceSvc.flash('Ashore.', 1500); return;
    }
    if (v.velocity.length() > 5) { this.raceSvc.flash('Park the car first.', 1500); return; }
    const w = wb.nearestWater(v.position.x, v.position.z, 220); if (!w) { this.raceSvc.flash('Boat: no open water within 220 m.', 2500); return; }
    bt.start(w.x, w.y, w.z, Math.atan2(w.x - v.position.x, w.z - v.position.z)); this.raceSvc.flash('W/S throttle · A/D steer · 9 to go ashore', 4000);
  }
  private boatStep(dt: number, pad: { steer: number; throttle: number; brake: number; connected: boolean }): void {
    const bt = this.boat!, wb = this.sceneManager.worldBuilder, v = this.vehicle;
    bt.step(dt, { throttleUp: (this.keyThrottle ? 1 : 0) - (this.keyBrake ? 1 : 0) + (pad.connected ? pad.throttle - pad.brake : 0), steer: (this.keySteerRight ? 1 : 0) - (this.keySteerLeft ? 1 : 0) + (pad.connected ? pad.steer : 0) }, (x, z) => wb.waterAt(x, z));
    v.position.copy(bt.pos); bt.orient(v.quaternion); v.velocity.set(Math.sin(bt.yaw) * bt.speed, 0, Math.cos(bt.yaw) * bt.speed); v.angularVelocity.set(0, 0, 0);
    this.sceneManager.vehicleMeshGroup.visible = false;
    this.hudComponent?.flight.set({ spd: Math.round(bt.speed * 3.6), alt: 0, thr: Math.round(bt.throttle * 100) });
  }
  public plane: Plane | null = null;
  /** Digit0: take off from the airport in a light aircraft (within 250 m of it, parked); again on the ground to land and get your car back. */
  private toggleFlight(): void {
    const wb = this.sceneManager.worldBuilder; if (!wb.ready || this.foot?.active) return;
    this.plane ??= new Plane(this.sceneManager.scene);
    const pl = this.plane, v = this.vehicle;
    if (pl.active) {
      if (!pl.onGround || pl.speed > 8) { this.raceSvc.flash('Land first.', 1500); return; }
      pl.stop(); v.position.set(pl.pos.x, wb.groundHeightAt(pl.pos.x, pl.pos.z) + 1, pl.pos.z); v.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), pl.yaw); v.velocity.set(0, 0, 0); v.angularVelocity.set(0, 0, 0);
      this.sceneManager.vehicleMeshGroup.visible = true; this.hudComponent?.flight.set(null); this.raceSvc.flash('Landed.', 1500); return;
    }
    const a = wb.meta.snaps?.['airport']; if (!a || Math.hypot(v.position.x - a[0], v.position.z - a[1]) > 250 || v.velocity.length() > 5) { this.raceSvc.flash('Aircraft: park within 250 m of the airport.', 2500); return; }
    const r = wb.nearestRoadSegment(a[0], a[1], 300), x = r?.px ?? a[0], z = r?.pz ?? a[1], yaw = r ? Math.atan2(r.tx, r.tz) : 0;
    pl.start(x, wb.groundHeightAt(x, z), z, yaw); this.raceSvc.flash('W/S throttle · A/D bank · Space pull up · Shift push down · 0 to land-exit', 5000);
  }
  private flightStep(dt: number, pad: { steer: number; throttle: number; brake: number; handbrake: boolean; connected: boolean }): void {
    const pl = this.plane!, wb = this.sceneManager.worldBuilder, v = this.vehicle;
    const inp = { throttleUp: (this.keyThrottle ? 1 : 0) - (this.keyBrake ? 1 : 0) + (pad.connected ? pad.throttle - pad.brake : 0), pitch: (this.keyHandbrake ? 1 : 0) - (this.keySprint ? 1 : 0) + (pad.connected && pad.handbrake ? 1 : 0), roll: (this.keySteerRight ? 1 : 0) - (this.keySteerLeft ? 1 : 0) + (pad.connected ? pad.steer : 0) };
    if (pl.crashed > 0) { pl.crashed -= dt; if (pl.crashed <= 0) { const a = wb.meta.snaps?.['airport'] ?? [0, 0]; pl.start(a[0], wb.groundHeightAt(a[0], a[1]), a[1], pl.yaw); this.raceSvc.flash('Crashed — new aircraft at the airport.', 2500); } return; }
    if (pl.step(dt, inp, (x, z) => wb.groundHeightAt(x, z)) === 'crash') { this.raceSvc.flash('CRASH', 2000); this.sceneManager.cameraRig.shake = 0.6; this.audioService.playCollision(1); this.progress.count('plane-crashes'); }
    v.position.copy(pl.pos); pl.orient(v.quaternion); v.velocity.set(Math.sin(pl.yaw) * pl.speed, pl.vy, Math.cos(pl.yaw) * pl.speed); v.angularVelocity.set(0, 0, 0);
    this.sceneManager.vehicleMeshGroup.visible = false;
    this.hudComponent?.flight.set({ spd: Math.round(pl.speed * 3.6), alt: Math.round(pl.pos.y - wb.groundHeightAt(pl.pos.x, pl.pos.z)), thr: Math.round(pl.throttle * 100) });
  }
  private aiming = false; private lockT: { x: number; z: number } | null = null;
  /** Aim mode (right mouse on foot): lock the nearest person / officer in front of the camera, show a reticle; shots go at them. */
  private aimTick(): void {
    const f = this.foot; if (!this.aiming || !f?.active || this.arsenal.def.melee) { if (this.lockT) { this.lockT = null; this.hudComponent?.lock.set(null); } return; }
    const cam = this.sceneManager.cameraRig.camera, fwd = cam.getWorldDirection(new THREE.Vector3()); let best: { x: number; z: number } | null = null, bs = 1e9;
    const all = [...(this.sceneManager.pedestrians?.targets() ?? []), ...(this.sceneManager.police?.targets() ?? [])];
    for (const t of all) { const dx = t.x - f.pos.x, dz = t.z - f.pos.z, d = Math.hypot(dx, dz); if (d < 2 || d > 70) continue; const ang = Math.acos(Math.max(-1, Math.min(1, (dx * fwd.x + dz * fwd.z) / (d * Math.hypot(fwd.x, fwd.z))))); if (ang > 0.6) continue; const sc = ang * 40 + d * 0.3; if (sc < bs) { bs = sc; best = t; } }
    this.lockT = best;
    if (best) { const v = new THREE.Vector3(best.x, f.pos.y + 1.2, best.z).project(cam); this.hudComponent?.lock.set({ x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight }); } else this.hudComponent?.lock.set(null);
  }
  public shoot(): void {
    const f = this.foot; if (!f?.active || f.downT > 0 || f.swimming) return;
    const ar = this.arsenal, w = ar.def;
    if (!ar.trigger()) return;
    const cam = this.sceneManager.cameraRig.camera, d = cam.getWorldDirection(new THREE.Vector3());
    const o = f.pos.clone(); o.y += f.crouching ? 0.95 : 1.35;
    if (this.lockT) d.set(this.lockT.x - o.x, f.pos.y + 1.1 - o.y, this.lockT.z - o.z).normalize();   // locked on
    f.yaw = Math.atan2(d.x, d.z);   // turn to face the shot
    const hit = this.sceneManager.fire(o, d, { pellets: w.pellets, spread: w.spread * (f.crouching ? 0.6 : 1) * (f.speed > 2 ? 1.8 : 1), range: w.range, dmg: w.dmg, melee: w.melee });
    if (w.melee) this.audioService.playCollision(0.35); else { this.audioService.playShot(); this.sceneManager.cameraRig.shake = Math.max(this.sceneManager.cameraRig.shake, 0.03 + w.dmg * 0.001); }
    if (hit !== 'none') this.hapticsService.triggerImpulse('collision', 0.2, 0.3, 60);
  }

  /** Missions (M8 v1): beacons, objectives, GPS to the target, rewards; WASTED / BUSTED fail the mission. */
  private missionTick(dt: number): void {
    const wb = this.sceneManager.worldBuilder; if (!wb.ready) return;
    if (!this.missions) {
      const ms = this.missions = new Missions(this.sceneManager.scene, (x, z) => wb.groundHeightAt(x, z));
      ms.onEvent = (ev) => {
        if (ev.e === 'offer') this.raceSvc.flash(ev.text, 4000);
        else if (ev.e === 'start') { this.hudComponent?.cutscene.set({ giver: ev.m.giver, text: ev.text }); setTimeout(() => this.hudComponent?.cutscene.set(null), Math.min(9000, 3000 + ev.text.length * 45)); }
        else if (ev.e === 'pass') { this.progress.pay(ev.m.reward); this.progress.count('missions'); this.raceSvc.flash(ev.text, 4000); this.nav.clear(); this.progress.autoSave(); }
        else if (ev.e === 'fail') { this.raceSvc.flash(`Mission failed: ${ev.text}`, 4000); this.nav.clear(); }
        if (ev.e === 'step' && ms.target) this.nav.set(ms.target[0], ms.target[1]); else if (ev.e === 'step') this.nav.clear();
      };
    }
    const f = this.foot?.active ? this.foot.pos : this.vehicle.position, pol = this.sceneManager.police;
    const accept = this.acceptMission || (this.pad.padConfirm && this.vehicle.velocity.length() < 1); this.acceptMission = false;
    this.missions.update(dt, { x: f.x, z: f.z, speed: this.foot?.active ? 0 : this.vehicle.velocity.length() * 3.6, mode: this.plane?.active ? 'plane' : this.boat?.active ? 'boat' : 'car', onFoot: !!this.foot?.active, stars: pol?.stars ?? 0, hijacks: this.foot?.hijacks ?? 0, place: (k) => wb.meta.snaps?.[k] ?? null }, accept);
    const m = this.missions.active, hud = this.hudComponent;
    if (hud) {
      const o = hud.objective(), t = Math.ceil(this.missions.timeLeft);
      if (!m) { if (o) hud.objective.set(null); }
      else { const text = m.steps[this.missions.step].text; if (!o || o.text !== text || o.t !== t) hud.objective.set({ title: m.name.toUpperCase(), text, t: m.steps[this.missions.step].t ? t : 0 }); }
    }
  }

  /** Impact: crush the body where the car was heading, lose health, blow up at 0 (hospital bill + a fresh car). */
  private crashDamage(preV: THREE.Vector3, impact: number): void {
    const v = this.vehicle, c = v.config, inv = v.quaternion.clone().invert(), dir = preV.clone().setY(0).normalize().applyQuaternion(inv);
    const half = new THREE.Vector3((c.bodyWidthM ?? c.trackWidthM + 0.28) / 2, 0, (c.bodyLengthM ?? c.wheelBaseM + 1.9) / 2);
    const local = new THREE.Vector3(dir.x * half.x * 1.1, 0.2, dir.z * half.z * 1.05);
    const dm = this.sceneManager.damage; dm.hit(local, impact);
    if (dm.wrecked) this.wreckCar();
  }
  private wreckCar(): void {
    const v = this.vehicle, ps = this.sceneManager.particleSystem;
    for (let i = 0; i < 6; i++) ps.emitSparks(v.position.clone().add(new THREE.Vector3(0, 1, 0)), new THREE.Vector3(Math.random() - 0.5, 1, Math.random() - 0.5));
    this.audioService.playCollision(1); this.sceneManager.cameraRig.shake = 0.8; this.sceneManager.reportCrime('shots');
    const fee = Math.max(300, Math.round(this.progress.cash() * 0.12)); this.progress.pay(-fee, 'wreck'); this.progress.count('wrecked-cars'); this.missions?.fail('Your car was destroyed.');
    this.raceSvc.flash(`WRECKED — towed and repaired, E${fee}`, 3500); this.sceneManager.damage.repair(); this.resetCarUpright();
  }
  private drownedFlag = false; private pullSign = 1;
  public repairCar(): void {
    const dm = this.sceneManager.damage, tyres = this.vehicle.wheels.reduce((a, w) => a + w.wearPct * 0.4 + (w.punctured ? 60 : 0), 0), cost = Math.round((100 - dm.health) * 8 + tyres); if (dm.health >= 99 && tyres < 8) { this.raceSvc.flash('Nothing to fix.', 1200); return; }
    if (!this.progress.pay(-cost, 'repair')) { this.raceSvc.flash('Not enough money.', 1500); return; } dm.repair(); this.vehicle.service(); this.raceSvc.flash(`Repaired + new tyres: E${cost}`, 1500);
  }

  /** Put the world back as a save left it (position, car, clock). */
  private restore(g: import('./services/progress.service').SaveGame): void {
    const wb = this.sceneManager.worldBuilder;
    if (this.foot?.active) { this.foot.leave(); this.sceneManager.cameraRig.body = this.carDims; this.sceneManager.focus = null; }
    if (g.pos) { const [x, y, z, yaw] = g.pos; this.vehicle.position.set(x, wb.groundHeightAt(x, z, y + 2) + 0.9, z); this.vehicle.velocity.set(0, 0, 0); this.vehicle.angularVelocity.set(0, 0, 0); this.vehicle.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw); }
    const def = CAR_CATALOG.find((c) => c.id === g.car); if (def && def.id !== this.currentCar().id) this.onChooseCar(def);
    if (g.hour !== null) this.envService.setTimeOfDay(g.hour);
  }
  public loadSlot(i: number): void { const g = this.progress.load(i); if (!g) return; this.missions?.fail('Loaded a save.'); this.sceneManager.police?.clear(); this.restore(g); this.showPhone.set(false); this.raceSvc.flash(i ? `Loaded slot ${i}` : 'Loaded autosave', 1500); }
  /** Weapon wheel (hold Tab on foot, aim with the mouse, release to choose). */
  private openWheel(): void {
    const ar = this.arsenal; if (!ar) return;
    this.hudComponent.wheel.set({ items: WEAPONS.map((w) => ({ name: w.name, own: ar.data[w.id].own, ammo: w.melee ? '—' : `${ar.data[w.id].mag}/${ar.data[w.id].res}` })), sel: ar.cur });
  }
  private wheelAim(e: MouseEvent): void {
    const w = this.hudComponent?.wheel(); if (!w) return; const dx = e.clientX - innerWidth / 2, dy = e.clientY - innerHeight / 2; if (Math.hypot(dx, dy) < 30) return;
    const n = w.items.length, a = (Math.atan2(dx, -dy) + Math.PI * 2) % (Math.PI * 2), sel = Math.round((a / (Math.PI * 2)) * n) % n;
    if (sel !== w.sel && w.items[sel].own) this.hudComponent.wheel.set({ ...w, sel });
  }
  /** Hospital (WASTED) / police station (BUSTED) respawn: put the car on the road beside the named place. */
  private respawnAt(place: string): void {
    const wb = this.sceneManager.worldBuilder, p = wb.meta.snaps?.[place]; if (!p) return; const r = wb.nearestRoadSegment(p[0], p[1], 60); if (!r) return;
    this.vehicle.position.set(r.px, wb.groundHeightAt(r.px, r.pz) + 1, r.pz); this.vehicle.velocity.set(0, 0, 0); this.vehicle.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(r.tx, r.tz));
  }
  public applyLook(): void { this.foot ??= new OnFoot(this.sceneManager.scene, this.sceneManager.worldBuilder); this.foot.setLook(this.progress.look); }
  public phoneDrive(id: string): void { const d = CAR_CATALOG.find((c) => c.id === id); if (d) { this.onChooseCar(d); this.showPhone.set(false); this.progress.autoSave(); } }
  public phoneGps(k: string): void {
    const wb = this.sceneManager.worldBuilder, snaps = wb.meta.snaps ?? {};
    const m = k.startsWith('@') ? null : this.missions?.available().find((q) => q.id === k);
    const at = k.startsWith('@') ? snaps[k.slice(1)] : m ? (typeof m.start === 'string' ? snaps[m.start] : m.start) : null;
    if (at) { this.nav.set(at[0], at[1]); this.raceSvc.flash('GPS set', 1200); } this.showPhone.set(false);
  }

  public resetCarUpright(): void {
    if (!this.vehicle) return;
    const wb = this.sceneManager.worldBuilder, p = this.vehicle.position;
    const free = wb.collision.freeSpot(p.x, p.z, p.y);   // never respawn inside a wall, tree or other car
    p.x = free.x; p.z = free.z;
    p.y = wb.groundHeightAt(p.x, p.z, p.y + 1) + 0.6;
    this.stuckT = 0;
    this.vehicle.velocity.set(0, 0, 0);
    this.vehicle.angularVelocity.set(0, 0, 0);
    const yaw = new THREE.Euler().setFromQuaternion(this.vehicle.quaternion).y;
    this.vehicle.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    this.hapticsService.triggerImpulse('landing', 0.6, 0.6, 200);
  }

  public onCycleCamera(): void {
    this.sceneManager.cameraRig.cycleMode();
  }

  public togglePhotoMode(): void {
    const next = !this.isPhotoMode();
    this.isPhotoMode.set(next);
    if (next) {
      this.sceneManager.cameraRig.mode = 'PHOTO_FREE';
    } else {
      this.sceneManager.cameraRig.mode = 'CHASE_NEAR';
    }
  }

  public captureHighResPhoto(): void {
    const dataUrl = this.sceneManager.captureSnapshotPng();
    const link = document.createElement('a');
    link.download = `SHESHA_Eswatini_${Date.now()}.png`;
    link.href = dataUrl;
    link.click();
  }

  /** Street races: wire the menu, run the AI field every frame, mirror the state to the HUD. */
  private raceTick(dt: number): void {
    const sm = this.sceneManager, race = sm.race, rs = this.raceSvc; if (!race) return;
    if (!this.raceHooked) {
      this.raceHooked = true;
      rs.onStart = (i) => {
        const st = race.start(i); if (!st) { rs.flash('Route not ready'); return; }
        const v = this.vehicle; v.position.set(st.x, sm.worldBuilder.groundHeightAt(st.x, st.z) + 0.9, st.z); v.velocity.set(0, 0, 0); v.angularVelocity.set(0, 0, 0); v.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), st.yaw);
        const np = this.nav.pose; np.x = st.x; np.z = st.z; this.nav.follow(st.route, st.finish); rs.result.set(null);
      };
      rs.onAbandon = () => race.stop();
      race.onEvent = (e) => {
        if (e === 'count' || e === 'checkpoint') this.audioService.playCheckpointChime();
        else if (e === 'go') { this.audioService.playSpeedTrapChirp(); this.hapticsService.triggerImpulse('speedTrap', 0.9, 0.9, 250); }
        else if (e === 'finish') { this.audioService.playSpeedTrapChirp(); if (race.status.result) rs.finish(race.status.result); }
        else if (e === 'end') this.nav.clear();
      };
    }
    if (!race.active) { if (rs.phase() !== 'IDLE') rs.phase.set('IDLE'); return; }
    const v = this.vehicle; sm.raceUpdate(dt, { x: v.position.x, z: v.position.z, vx: v.velocity.x, vz: v.velocity.z });
    this.raceAcc += dt; if (this.raceAcc < 0.1 && rs.phase() === race.status.phase && rs.count() === race.status.count) return; this.raceAcc = 0;
    const s = race.status; rs.phase.set(s.phase); rs.name.set(s.name); rs.count.set(s.count); rs.pos.set(s.pos); rs.total.set(s.total); rs.time.set(s.time); rs.cp.set(s.cp); rs.cps.set(s.cps); rs.remaining.set(s.remaining); rs.offRoute.set(s.offRoute);
    if (rs.order().join() !== s.order.join()) rs.order.set(s.order.slice());
  }

  public teleportToDistrict(pos: [number, number]): void {
    if (!this.vehicle) return;
    this.vehicle.position.set(pos[0], 2, pos[1]);
    this.resetCarUpright();
  }

  // Touch controls event dispatchers
  public onTouchSteer(val: number): void { this.touchSteer = val; }
  public onTouchThrottle(val: number): void { this.touchThrottle = val; }
  public onTouchBrake(val: number): void { this.touchBrake = val; }
  public onTouchHandbrake(val: boolean): void { this.touchHandbrake = val; }
}

/** True away from town (grassy ground classes): more birdsong. */
function wbAmb(wb: { classifySurfaceAt(x: number, z: number): number }, x: number, z: number): boolean { const c = wb.classifySurfaceAt(x, z); return c === 1 || c === 2 || c === 3 || c === 4; }
