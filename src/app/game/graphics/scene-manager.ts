import { playerLamps } from './car-gen';
import type { CarBody, CarHit } from '../physics/collision';
import * as THREE from 'three';
import { Weather } from './weather';
import { SLOT, LAMP, setEmitter, clearEmitter } from './lamp-light';
import { Race, RacePose } from './race';
import type { RoadGraph } from '../road-graph';
import { Sky, skyPalette, SkyPalette } from './sky';
import { solarDirection, moonDirection, sunlight, dayOfYear } from './sun';
import { installHeightFog, heightFog } from './height-fog';
import { PostStack, PostTier } from './post-stack';
import { ShadowRig } from './shadow-rig';
import { Grass } from './grass';
import { Police, type Crime } from './police';
import { Wildlife } from './wildlife';
import { CarDamage } from './car-damage';
import { Clutter } from './clutter';
import { Train } from './train';
import { Landmarks } from './landmarks';
import { Homes } from './homes';
import { Pedestrians } from './pedestrians';
import { TrafficSignals } from './traffic-signals';
import { QualityTier } from '../../services/settings.service';
import { CameraRig } from './camera-rig';
import { WorldBuilder } from './world-builder';
import { ParticleSystem } from './particle-system';

/** Stylised "chunky low-poly" retro look: OFF by default (Y toggles + reloads); the default is the clean full-resolution render. */
export const STYLE = (() => { try { return localStorage.getItem('shesha.style') === '1'; } catch { return false; } })();
let graded = false;
/** One global colour grade patched into three's output chunk: saturation + contrast, then posterise with ordered dither (flat, printed, retro bands). */
function applyStyleGrade(): void {
  if (graded) return; graded = true;
  if (!STYLE) return;   // the clean look is graded by the post stack's LUT; only the chunky-pixel style posterises in the material
  THREE.ShaderChunk.colorspace_fragment += `
  {
    vec3 sc = gl_FragColor.rgb; float sl = dot(sc, vec3(0.299, 0.587, 0.114));
    sc = mix(vec3(sl), sc, 1.24); sc = (sc - 0.5) * 1.08 + 0.5;
    float dth = fract(dot(floor(gl_FragCoord.xy), vec2(0.7548776662, 0.5698402910)));
    gl_FragColor.rgb = clamp(floor(sc * 13.0 + dth) / 13.0, 0.0, 1.0);
  }`;
}
import { AssetLibrary } from './asset-library';
import { RoadTraffic } from './road-traffic';
import { CAR_CATALOG, CarDef } from '../cars';
import type { CarPaint } from '../../services/paint.service';
import { RemotePlayers } from './remote-players';
import { NavMarkers } from './nav-markers';
import type { Route } from '../road-graph';
import type { PeerState } from '../../services/multiplayer.service';
import { RaycastVehicle } from '../physics/raycast-vehicle';
import { VehicleArchetypeConfig, VisualCustomization } from '../../models/vehicle.types';
import { WorldEnvironmentState } from '../../models/world.types';

import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

export class SceneManager {
  public scene: THREE.Scene;
  public renderer!: THREE.WebGLRenderer;
  public cameraRig!: CameraRig;
  public worldBuilder!: WorldBuilder;
  public particleSystem!: ParticleSystem;

  public vehicleMeshGroup!: THREE.Group;
  private modelWheels: THREE.Object3D[] = [];
  private modelTail: THREE.MeshStandardMaterial | null = null;
  private modelSpinSign = 1;
  private modelHolder: THREE.Group | null = null;
  private modelWheelCy = 0.33;
  private modelWheelY: number[] = [];
  private modelRadius = 0.33;
  private roadTraffic?: RoadTraffic;
  public train?: Train;
  public police?: Police;
  public wildlife?: Wildlife;
  public damage = new CarDamage();
  private clutter?: Clutter;
  private smokeT = 0;
  public onRoadKill?: () => void;
  /** Carjack the nearest traffic car (see RoadTraffic.take). */
  public get trafficSys() { return this.roadTraffic; }
  public takeTrafficCar(x: number, z: number, maxD: number) { return this.roadTraffic?.take(x, z, maxD) ?? null; }
  public pedestrians?: Pedestrians;
  private fwdS = new THREE.Vector3(); private fpHidden = false; private fpT = 0; public race?: Race; private remotes?: RemotePlayers;
  public graphProvider?: () => RoadGraph | undefined;
  private signals?: TrafficSignals;
  private pedFraction = 1; private schedK = -1;
  /** Daily rhythm (M6): the streets are busy at rush hour and midday, thin out in the evening and are nearly empty at night. */
  public setSchedule(hour: number): void {
    const f = hour >= 22 || hour < 5 ? 0.2 : hour < 7 ? 0.5 : hour < 10 ? 1 : hour < 16 ? 0.85 : hour < 19 ? 1 : 0.6, k = Math.round(f * 100);
    if (k === this.schedK) return; this.schedK = k; this.pedestrians?.setCount(this.pedFraction * f);
  }
  private vehicleParts?: { root: THREE.Group; wheelLocal: THREE.Vector3[] };

  // Lighting & Sky
  private sunLight!: THREE.DirectionalLight;

  // Software GL detection flag
  public isSoftwareGl = false;
  public isMobile = false;
  private pixelRatio = 1;
  private autoDetail = 1; private tierDetail = 1;
  private maxPixelRatio = 1;
  private frameMs = 16;
  private weather!: Weather;
  private quality: QualityTier = 'AUTO';
  private windKmh = 12;
  private baseDaylight = 1; private tmpV = new THREE.Vector3();
  private neo = false; private moon!: THREE.DirectionalLight; private sunDirSky = new THREE.Vector3(0, 1, 0);
  private sky!: Sky; private envScene!: THREE.Scene;
  private moonDir = new THREE.Vector3(0, 1, 0); private sunCol = new THREE.Color(); private fogBase = new THREE.Color(); private turbidity = 4; private skyNight = 0; private targetExposure = 1; private exposure = 1; private lastRenderT = 0; private wetTarget = 0; private fogD0 = 0.0003;
  /** Debug: current and target exposure. */
  public get exposureInfo(): [number, number] { return [this.exposure, this.targetExposure]; }
  /** Sun strength at noon (three units) and the exposure key: together they set the day's brightness. */
  static SUN_K = 5.5; static EXPOSURE_KEY = 1.5;
  private envRT?: THREE.WebGLRenderTarget; private envKey = ''; private envT = 0;
  private pal: SkyPalette = { zenith: new THREE.Color(), horizon: new THREE.Color(), sun: new THREE.Color(), sunI: 1, day: 1 }; private skyClock = 0; private skyCover = 0.55; private skyGloom = 0;
  private govTimer = 0;

  constructor(private container: HTMLElement) {
    this.scene = new THREE.Scene();
    this.detectSoftwareGl();
    this.initRenderer();
    this.initLighting();
    this.cameraRig = new CameraRig(container.clientWidth / container.clientHeight);

    this.worldBuilder = new WorldBuilder();
    this.worldBuilder.renderer = this.renderer;
    this.worldBuilder.buildWorld(this.scene);
    this.worldBuilder.shadowsOn = this.renderer.shadowMap.enabled;
    if (!this.renderer.shadowMap.enabled) this.makeBlobShadow();

    this.particleSystem = new ParticleSystem(this.scene);
    this.weather = new Weather(this.scene);
    this.worldBuilder.onReady(() => { this.train = new Train(this.scene, this.worldBuilder, this.worldBuilder.railLines); this.signals = new TrafficSignals(this.scene, this.worldBuilder); this.roadTraffic = new RoadTraffic(this.scene, this.worldBuilder); this.roadTraffic.signals = this.signals; this.roadTraffic.extraStop = (x, z, hx, hz) => this.train?.stopDistance(x, z, hx, hz) ?? null; this.roadTraffic.graph = () => this.graphProvider?.(); this.race = new Race(this.scene, this.worldBuilder, () => this.graphProvider?.()); this.pedestrians = new Pedestrians(this.scene, this.worldBuilder); this.pedestrians.setCount(this.pedFraction); this.grass = new Grass(this.scene, this.worldBuilder, ...this.grassDetail); this.police = new Police(this.scene, this.worldBuilder, () => this.graphProvider?.()); this.wildlife = new Wildlife(this.scene, this.worldBuilder); this.clutter = new Clutter(this.scene, this.worldBuilder); new Landmarks(this.scene, this.worldBuilder); this.homes = new Homes(this.scene, this.worldBuilder); });
  }

  private detectSoftwareGl(): void {
    if (typeof document === 'undefined') return;
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      if (!gl) {
        this.isSoftwareGl = true;
        return;
      }
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      this.isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      this.isSoftwareGl = true;
    }
  }

  private initRenderer(): void {
    const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints ?? 0) > 1;
    this.isMobile = mobile;
    if (location.search.includes('hq')) this.isSoftwareGl = false; // force full quality on a software renderer (screenshots)
    applyStyleGrade(); installHeightFog();
    this.renderer = new THREE.WebGLRenderer({
      antialias: (!this.isSoftwareGl && !mobile), // MSAA off on phones (tile-GPU cost); resolution scaling carries the quality instead
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false, // photo mode renders then reads in the same task
    });
    this.maxPixelRatio = this.isSoftwareGl ? 1 : mobile ? Math.min(window.devicePixelRatio, 1.5) : Math.min(window.devicePixelRatio, 2);
    this.pixelRatio = mobile ? Math.min(this.maxPixelRatio, 1.0) : this.maxPixelRatio;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.renderer.shadowMap.enabled = !this.isSoftwareGl && !this.isMobile;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    // Studio PBR reflections for car paint, chrome, glass, and wet tarmac
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    this.container.appendChild(this.renderer.domElement);
    if (STYLE) { this.renderer.domElement.style.imageRendering = 'pixelated'; this.applyStyleRes(); }
    (window as unknown as { __shesha?: unknown }).__shesha = { breakdown: () => this.breakdown(), info: () => ({ ...this.renderer.info.render, geometries: this.renderer.info.memory.geometries, textures: this.renderer.info.memory.textures, pr: this.pixelRatio }) };
  }

  private initLighting(): void {
    // Procedural stylized sky replaces the HDRI: background + image-based lighting both come from it
    this.sky = new Sky(this.scene); this.scene.background = null;
    this.envScene = new THREE.Scene(); this.envScene.add(this.sky.envMesh);
    this.moon = new THREE.DirectionalLight(0x9fb4ff, 0); this.scene.add(this.moon);   // the sky (baked to the environment map) is the only ambient light

    // Sun directional light with soft shadows
    this.sunLight = new THREE.DirectionalLight(0xfef08a, 2.8);
    this.sunLight.position.set(120, 320, 220);
    this.sunLight.castShadow = !this.isSoftwareGl && !this.isMobile;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 850;
    const d = 110; // covers the street ahead and the buildings beside it
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004; this.sunLight.shadow.normalBias = 0.35;
    this.scene.add(this.sunLight);

    // African distance fog blending mountains into the sky
    heightFog(this.scene);
    this.makeHills();
  }

  public spawnVehicle(config: VehicleArchetypeConfig, visuals: VisualCustomization, def: CarDef, paint: CarPaint): void {
    if (this.vehicleMeshGroup) {
      this.scene.remove(this.vehicleMeshGroup);
    }
    // One root for the generated car model, its lamp rig and beam. (The old box placeholder is gone: the model is the only car.)
    const root = new THREE.Group(); root.name = 'VehicleRoot'; void visuals;
    const hx = config.trackWidthM / 2, hz = config.wheelBaseM / 2;
    this.vehicleParts = { root, wheelLocal: [new THREE.Vector3(-hx, 0, hz), new THREE.Vector3(hx, 0, hz), new THREE.Vector3(-hx, 0, -hz), new THREE.Vector3(hx, 0, -hz)] };
    this.vehicleMeshGroup = root;
    this.scene.add(this.vehicleMeshGroup);
    this.buildLightRig(config.wheelBaseM, config.trackWidthM);
    this.vehicleMeshGroup.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.visible = false; });   // rig lamp boxes only drive state; the model's own lamps glow
    this.cameraRig.body = { L: config.bodyLengthM ?? config.wheelBaseM + 1.9, W: config.bodyWidthM ?? config.trackWidthM + 0.28, H: config.bodyHeightM ?? 1.4 };
    this.modelWheels = [];
    this.modelTail = null;
    this.modelHolder = null;
    const parts = this.vehicleParts;
    AssetLibrary.attachPlayerCar(this.vehicleMeshGroup, def, config.wheelBaseM, paint, this.playerLamps.mat, this.playerLamps).then((r) => {
      if (r && parts === this.vehicleParts) { this.modelWheels = r.wheels; this.modelTail = r.tail; this.modelSpinSign = r.spinSign; this.modelRadius = r.radius; this.modelHolder = r.holder; this.damage.attach(r.holder); this.modelWheelCy = r.wheelCentreY; this.modelWheelY = r.wheels.map((w) => w.position.y); this.fpHidden = false; }
    });
  }

  // ---- lights rig: head/tail/indicator lamps + one beam, driven by DriveStateService each frame
  private rig?: { head: THREE.Mesh[]; tail: THREE.Mesh[]; ind: { m: THREE.Mesh; side: number; front: boolean }[]; beam: THREE.SpotLight };
  private buildLightRig(wheelBase: number, track: number): void {
    const g = this.vehicleMeshGroup; if (!g) return;
    const fz = wheelBase / 2 + 0.95, rz = -wheelBase / 2 - 0.95, x = Math.max(0.55, track * 0.4), y = 0.62;
    const lamp = (px: number, py: number, pz: number, col: number, w = 0.3, h = 0.11) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.06), new THREE.MeshBasicMaterial({ color: col, toneMapped: false })); m.position.set(px, py, pz); g.add(m); return m; };
    const head = [lamp(-x, y, fz, 0xfff6d8), lamp(x, y, fz, 0xfff6d8)], tail = [lamp(-x, y, rz, 0x7a0000), lamp(x, y, rz, 0x7a0000)];
    const ind: { m: THREE.Mesh; side: number; front: boolean }[] = [];
    for (const side of [-1, 1]) { ind.push({ m: lamp(side * (x + 0.28), y, fz - 0.02, 0x3a2500, 0.14, 0.1), side, front: true }); ind.push({ m: lamp(side * (x + 0.28), y + 0.04, rz + 0.02, 0x3a2500, 0.14, 0.1), side, front: false }); }
    const beam = new THREE.SpotLight(0xfff3d6, 0, 75, 0.5, 0.55, 1.2); beam.position.set(0, 0.8, fz); beam.target.position.set(0, 0.2, fz + 25); g.add(beam, beam.target);
    this.rig = { head, tail, ind, beam };
  }
  /** left of the car is +x (it faces +z)  */
  public playerLamps = playerLamps();
  public setLights(headlights: number, left: boolean, right: boolean, braking: boolean, reversing: boolean, daylight = 1): void {
    this.playerLamps.set(headlights, braking, left, right, reversing);   // the car you see: its own lamps follow the real state
    const r = this.rig; if (!r) return;
    const hm = (m: THREE.Mesh, c: number) => (m.material as THREE.MeshBasicMaterial).color.setHex(c);
    for (const m of r.head) hm(m, headlights ? (headlights === 2 ? 0xffffff : 0xfff0c8) : 0x9a9a8c);
    for (const m of r.tail) hm(m, braking ? 0xff1a1a : headlights ? 0xb01010 : 0x6a0000);
    for (const i of r.ind) hm(i.m, (i.side > 0 ? left : right) ? 0xffb000 : (!i.front && reversing && i.side > 0 ? 0xffffff : 0x3a2500));
    const night = 1 - Math.min(1, daylight);
    r.beam.intensity = headlights === 0 ? 0 : (headlights === 2 ? 30 : 14) * (0.35 + night * 0.9); r.beam.distance = headlights === 2 ? 110 : 70;
  }

  // ---- map waypoint beacon: a tall magenta light shaft
  private beacon?: THREE.Mesh;
  private navMarkers?: NavMarkers;
  /** Sat-nav in the world: route chevrons on the road, destination beam + label, next-turn marker. */
  public setNav(wp: [number, number] | null, route: Route | null, idx: number, car: THREE.Vector3, dt: number): void {
    (this.navMarkers ??= new NavMarkers(this.scene, (x, z, y) => this.worldBuilder.groundHeightAt(x, z, y))).update(wp, route, idx, car, dt);
  }
  public setWaypoint(wp: [number, number] | null): void {
    if (!wp) { if (this.beacon) this.beacon.visible = false; return; }
    if (!this.beacon) {
      this.beacon = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 400, 16, 1, true).translate(0, 200, 0), new THREE.MeshBasicMaterial({ color: 0xd946ef, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      this.beacon.frustumCulled = false; this.beacon.renderOrder = 4; this.scene.add(this.beacon);
    }
    this.beacon.visible = true; this.beacon.position.set(wp[0], this.worldBuilder.calculateRawTerrainHeight(wp[0], wp[1]), wp[1]);
  }

  /** Real / Neo-Eswatini look: neon facades (shader uniform), glowing lane markings, violet night-grade sky. */
  public setTheme(t: 'REAL' | 'NEO'): void {
    this.neo = t === 'NEO';
    const wb = this.worldBuilder, mark = wb.markMat, asph = wb.asphMat;
    if (mark) { mark.emissive.setRGB(0.1, 0.9, 1.0); mark.emissiveMap = this.neo ? mark.map : null; mark.emissiveIntensity = this.neo ? 0.55 : 0; mark.needsUpdate = true; }
    if (asph) { asph.color.setScalar(this.neo ? 0.55 : 1); asph.needsUpdate = true; }
    if (!this.neo && wb.city) wb.city.neo.value = 0;
  }

  /** Per-frame emitters: signals, AI headlights, siren strobes and the player's own tail glow. */
  private updateDynamicEmitters(vehicle: RaycastVehicle): void {
    if (LAMP.uLampOn.value < 0.01) return;
    const px = vehicle.position.x, pz = vehicle.position.z, gy = vehicle.position.y;
    const sg = this.signals?.nearestHeads(px, pz, SLOT.SIGNALS) ?? [];
    for (let k = 0; k < SLOT.SIGNALS; k++) { const h = sg[k]; if (h) setEmitter(SLOT.SIGNAL + k, h.x, h.y, h.z, 14, h.col[0], h.col[1], h.col[2], 1.1); else clearEmitter(SLOT.SIGNAL + k); }
    const cars = this.roadTraffic?.nearestCars(px, pz, SLOT.CARS) ?? [];
    for (let k = 0; k < SLOT.CARS; k++) { const c = cars[k]; if (c) setEmitter(SLOT.CAR + k, c.x, c.y, c.z, 17, 1, 0.94, 0.78, 1.5); else clearEmitter(SLOT.CAR + k); }
    clearEmitter(SLOT.COP); clearEmitter(SLOT.COP + 1);
    if (vehicle.brake > 0.15) setEmitter(SLOT.PLAYER, px, gy + 0.8, pz, 8, 1, 0.08, 0.05, 0.9); else clearEmitter(SLOT.PLAYER);
  }

  /** Re-bake the image-based lighting from the sky when its look has changed (throttled; a PMREM of a 50 m dome is cheap). */
  private refreshEnvironmentMap(): void {
    const now = performance.now(); const key = `${Math.round(this.sunDirSky.y * 30)}|${Math.round(Math.atan2(this.sunDirSky.x, this.sunDirSky.z) * 6)}|${this.skyGloom.toFixed(1)}|${this.neo ? 1 : 0}`;
    if (key === this.envKey && this.envRT) return; if (now - this.envT < 1500 && this.envRT) return; this.envKey = key; this.envT = now;
    this.sky.update(new THREE.Vector3(), this.sunDirSky, this.moonDir, this.skyNight, this.skyClock, this.skyCover, this.skyGloom, 0, this.turbidity);
    const pm = new THREE.PMREMGenerator(this.renderer); const rt = pm.fromScene(this.envScene, 0, 0.1, 100); pm.dispose();
    this.scene.environment = rt.texture; this.envRT?.dispose(); this.envRT = rt;
  }

  public updateEnvironment(env: WorldEnvironmentState): void {
    this.windKmh = env.windSpeedKmh; this.weather.set(env.weather); this.wetTarget = env.wetness;
    this.roadTraffic?.setHour(env.timeOfDayHours); this.wildlife?.setHour(env.timeOfDayHours);
    // real sun for Manzini at this clock time and today's date; its colour/strength after the atmosphere drives every light
    const sd = solarDirection(env.timeOfDayHours, dayOfYear(new Date()), this.sunDirSky); moonDirection(sd, this.moonDir);
    const w = env.weather, gloomK = w === 'TROPICAL_RAIN' ? 0.18 : w === 'OVERCAST' ? 0.4 : w === 'MIST' ? 0.55 : 1;
    this.skyGloom = 1 - gloomK; this.skyCover = w === 'SUNNY' ? 0.35 : w === 'MIST' ? 0.6 : 0.92;
    this.turbidity = w === 'SUNNY' ? 3.6 : w === 'MIST' ? 9 : w === 'OVERCAST' ? 6 : 7;
    const pal = skyPalette(sd.y, gloomK, this.neo, this.pal), day = pal.day;
    const sun = sunlight(sd.y, this.turbidity, this.sunCol);
    this.sunLight.position.set(sd.x * 400, Math.max(40, sd.y * 400), sd.z * 400);
    this.sunLight.color.copy(sun.color); this.sunLight.intensity = SceneManager.SUN_K * sun.intensity * gloomK * gloomK;
    const night = 1 - THREE.MathUtils.smoothstep(sd.y, -0.2, -0.04); this.skyNight = night;
    this.moon.intensity = night * 0.09 * (0.3 + 0.7 * gloomK); this.moon.position.copy(this.moonDir).multiplyScalar(300);
    this.scene.environmentIntensity = 0.6;
    // auto-exposure target from a model of the scene illuminance (sun on the ground + sky dome), adapted slowly in render()
    const E = this.sunLight.intensity * Math.max(0.05, sd.y) + 1.1 * THREE.MathUtils.smoothstep(sd.y, -0.2, 0.35) * (1 + 1.2 * (1 - gloomK)) + 0.012;   // a grey sky is bright: the eye opens up only ~2x under cloud
    this.targetExposure = THREE.MathUtils.clamp(SceneManager.EXPOSURE_KEY / Math.pow(E, 0.82), 0.12, 5.5);   // <1 power: nights stay darker than noon
    const daylight = Math.max(0.06, day);
    this.baseDaylight = 1;
    if (this.worldBuilder.city) { this.worldBuilder.city.night.value = THREE.MathUtils.clamp(1 - (daylight - 0.06) / 0.3, 0, 1); this.worldBuilder.city.neo.value += ((this.neo ? 1 : 0) - this.worldBuilder.city.neo.value) * 0.5; }
    this.worldBuilder.setNightGlow?.(this.worldBuilder.city ? this.worldBuilder.city.night.value : 0);
    // height fog: valley haze by weather, coloured by the light it scatters (sky blue, warmed by a low sun, grey when overcast)
    const f = heightFog(this.scene);
    this.fogD0 = (w === 'MIST' ? 0.0035 : w === 'TROPICAL_RAIN' ? 0.0009 : w === 'OVERCAST' ? 0.0005 : 0.00032) * (this.neo ? 1.3 : 1);
    f.far = w === 'MIST' ? 1 / 45 : 1 / 140;
    const lit = THREE.MathUtils.smoothstep(sd.y, -0.12, 0.25);
    this.fogBase.setRGB(0.5, 0.63, 0.84).lerp(sun.color, (0.25 + 0.5 * (1 - THREE.MathUtils.clamp(sd.y * 3, 0, 1))) * lit).multiplyScalar(0.62 * lit + 0.012);
    this.fogBase.lerp(new THREE.Color(0.5, 0.53, 0.57).multiplyScalar(0.3 * lit + 0.012), 1 - gloomK);
    this.post?.setGrade(sd.y, this.skyGloom, this.neo);
    this.refreshEnvironmentMap();

    // wet roads: handled per pixel by the shared wet-surface term (lamp-light.ts: darkening, gloss, puddles, ripples)
  }

  private modelSpins = [0, 0, 0, 0];
  /** Where the world centres (streaming, traffic, people, weather, shadows): the player on foot, or null = the car. */
  public focus: THREE.Vector3 | null = null;
  /** Player houses (one per town), built once the world is ready. */
  public homes?: Homes;
  public ownedProps: () => string[] = () => [];
  public onHomeEntered?: (id: string) => void;
  /** Velocity of the player on foot (for the police bust check). */
  public footVel = new THREE.Vector3();
  public syncVehicleVisuals(vehicle: RaycastVehicle, dt: number): void {
    if (!this.vehicleMeshGroup || !this.vehicleParts) return;

    const fp = this.focus ?? vehicle.position;   // the player on foot, or the car
    this.worldBuilder.update(fp.x, fp.z);
    { const sh = (window as unknown as { __shesha?: Record<string, unknown> }).__shesha!; sh['sig'] = this.signals; sh['exposure'] = () => this.exposureInfo; sh['wet'] = (v: number) => { LAMP.uWet.value = v; this.wetTarget = v; }; sh['top'] = (x?: number, z?: number, h = 400) => { this.topView = x === undefined ? null : { x, z: z!, h }; if (x === undefined) this.cameraRig.camera.up.set(0, 1, 0); }; }
    this.signals?.update(dt);
    if (this.homes) { const e = this.homes.update(dt, this.focus ? { x: this.focus.x, z: this.focus.z } : null, this.ownedProps()); if (e) this.onHomeEntered?.(e); }
    this.updateDynamicEmitters(vehicle);
    this.roadTraffic?.update(dt, fp.x, fp.z); this.train?.update(dt, fp.x, fp.z);
    if (this.pedestrians) {   // people collide with the player's car and every other car; the player's car feels the hit
      const fq = new THREE.Vector3(0, 0, 1).applyQuaternion(vehicle.quaternion), cfg = vehicle.config;
      const me: CarBody = { id: -1, x: vehicle.position.x, z: vehicle.position.z, yaw: Math.atan2(fq.x, fq.z), hl: (cfg.bodyLengthM ?? cfg.wheelBaseM + 1.9) / 2, hw: (cfg.bodyWidthM ?? cfg.trackWidthM + 0.28) / 2, vx: vehicle.velocity.x, vz: vehicle.velocity.z, w: vehicle.angularVelocity.y, mass: cfg.massKg };
      const imp = this.pedestrians.update(dt, fp.x, fp.z, this.focus ? 0 : vehicle.velocity.x, this.focus ? 0 : vehicle.velocity.z, [me, ...this.carBodies()]).get(-1);
      if (imp) { vehicle.velocity.x -= imp.jx / cfg.massKg; vehicle.velocity.z -= imp.jz / cfg.massKg; this.reportCrime('runover'); }
      (window as unknown as { __shesha?: Record<string, unknown> }).__shesha!['pedHits'] = () => this.pedestrians?.hits;
    }
    (window as unknown as { __shesha?: Record<string, unknown> }).__shesha!['peds'] = () => this.pedestrians?.debug();
    this.playerPos.copy(vehicle.position);
    if (this.clutter) { this.clutter.update(fp.x, fp.z); (window as unknown as { __shesha?: Record<string, unknown> }).__shesha!['clutter'] = () => ({ ...this.clutter?.density(), loose: this.clutter?.looseCount, sample: (x: number, z: number) => this.clutter?.sample(x, z), knocked: this.clutter?.knockedCount }); }
    if (this.wildlife) {
      const cfg = vehicle.config, fq2 = new THREE.Vector3(0, 0, 1).applyQuaternion(vehicle.quaternion), onF = !!this.focus;
      const mine: CarBody[] = onF ? [] : [{ id: -1, x: vehicle.position.x, z: vehicle.position.z, yaw: Math.atan2(fq2.x, fq2.z), hl: (cfg.bodyLengthM ?? cfg.wheelBaseM + 1.9) / 2, hw: (cfg.bodyWidthM ?? cfg.trackWidthM + 0.28) / 2, vx: vehicle.velocity.x, vz: vehicle.velocity.z, w: 0, mass: cfg.massKg }];
      this.clutter?.physics(dt, [...mine, ...this.carBodies()], onF ? { x: fp.x, z: fp.z, vx: this.footVel.x, vz: this.footVel.z } : null);
      const kill = this.wildlife.update(dt, fp.x, fp.z, [...mine, ...this.carBodies().filter((c) => c.id < 2000 || c.id >= 4000)], onF ? { x: fp.x, z: fp.z, v: Math.hypot(this.footVel.x, this.footVel.z) } : null);
      if (kill && !onF) { vehicle.velocity.multiplyScalar(0.96); this.onRoadKill?.(); }
      (window as unknown as { __shesha?: Record<string, unknown> }).__shesha!['wildlife'] = () => this.wildlife?.debug(); (window as unknown as { __shesha?: Record<string, unknown> }).__shesha!['animals'] = () => this.wildlife?.positions();
    }
    if (this.roadTraffic) this.roadTraffic.sirens = this.police?.sirenPositions() ?? [];
    if (this.police) {
      const onFoot = !!this.focus; this.police.update(dt, { x: fp.x, z: fp.z, vx: onFoot ? this.footVel.x : vehicle.velocity.x, vz: onFoot ? this.footVel.z : vehicle.velocity.z, onFoot });
    }
    if (this.tracer?.visible) { this.tracerT -= dt; if (this.tracerT <= 0) { this.tracer.visible = false; this.muzzle!.intensity = 0; } }
    this.weather.update(dt, fp, this.windKmh);
    this.grass?.update(dt, this.cameraRig.camera.position, this.windKmh);
    { // surfaces soak up in ~15 s of rain and dry over ~90 s; puddle ripples follow the rain itself
      const w = LAMP.uWet.value, k = this.wetTarget > w ? dt / 15 : dt / 90; LAMP.uWet.value = w + THREE.MathUtils.clamp(this.wetTarget - w, -k, k);
      LAMP.uRain.value = this.weather.rainAmount; LAMP.uWTime.value += dt; }
    this.skyClock += dt; this.sky.update(this.cameraRig.camera.position, this.sunDirSky, this.moonDir, this.skyNight, this.skyClock, this.skyCover, this.skyGloom, this.weather.lightning * 0.5, this.turbidity);
    this.scene.environmentIntensity = 0.6 + this.weather.lightning * 1.2;
    const clouds = this.worldBuilder.streets?.clouds;
    if (clouds) {
      clouds.visible = false;   // the physical sky draws its own lit clouds
      clouds.position.set(vehicle.position.x, 0, vehicle.position.z);
      for (const c of clouds.children) { c.position.x += dt * 6; if (c.position.x > 4500) c.position.x -= 9000; }
    }

    if (this.blob) {
      const gy = this.worldBuilder.groundHeightAt(vehicle.position.x, vehicle.position.z, vehicle.position.y);
      this.blob.position.set(vehicle.position.x, gy + 0.05, vehicle.position.z);
      this.blob.rotation.y = Math.atan2(2 * (vehicle.quaternion.w * vehicle.quaternion.y + vehicle.quaternion.x * vehicle.quaternion.z), 1 - 2 * (vehicle.quaternion.y * vehicle.quaternion.y + vehicle.quaternion.z * vehicle.quaternion.z));
    }

    // 1. Position and orientation of vehicle body
    { // first person: hide the car's own body so roof, pillars and bonnet never block the view (lights and wheels' physics stay)
      const fp = this.cameraRig.mode === 'COCKPIT' || this.cameraRig.mode === 'BUMPER', now = performance.now();
      if (fp !== this.fpHidden || (fp && now - this.fpT > 700)) { this.fpHidden = fp; this.fpT = now; this.modelHolder?.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.visible = !fp; }); }
    }
    this.vehicleMeshGroup.position.copy(vehicle.position);
    this.vehicleMeshGroup.quaternion.copy(vehicle.quaternion);

    // Move the sun shadow camera and sky dome with the car so shadows remain razor sharp anywhere in Eswatini
    this.sunLight.position.set(fp.x + 120, fp.y + 320, fp.z + 220);
    this.sunLight.target.position.copy(fp);
    this.sunLight.target.updateMatrixWorld();


    // 2. Tyre smoke & dust at each skidding wheel's contact patch
    for (let i = 0; i < 4; i++) {
      const w = vehicle.wheels[i]; if (!w.isSkidding) continue;
      const contactPos = this.vehicleParts.wheelLocal[i].clone().applyQuaternion(vehicle.quaternion).add(vehicle.position);
      this.particleSystem.emitTireSmoke(contactPos, false, [1, 4, 7, 10].includes(w.surfaceClass));
    }

    // 2a. Seat the real model on the actual surface: tyres touch the ground whatever the suspension is doing
    // The body is rigidly the physics body (no separate smoothing or re-seating, so nothing can lag or stretch). Its floor sits at the
    // static ride height below the physics centre; each wheel moves on its own spring travel, so tyres stay on the road while the body
    // pitches and rolls on its suspension exactly as the simulation does.
    const fz0 = (vehicle.config.massKg * 9.81) / 4, rest = vehicle.config.suspensionRestLengthM;
    if (this.modelHolder) {
      const comp0 = Math.min(rest * 0.9, fz0 / Math.max(1, vehicle.tuning.springRateFront));
      this.modelHolder.position.y = -(0.05 + rest - comp0);
    }
    if (this.modelWheels.length === 4 && this.modelWheelY.length === 4) this.modelWheels.forEach((w, i) => {
      const k = i < 2 ? vehicle.tuning.springRateFront : vehicle.tuning.springRateRear, comp0 = Math.min(rest * 0.9, fz0 / Math.max(1, k));
      w.position.y = this.modelWheelY[i] + Math.max(-0.14, Math.min(0.14, vehicle.wheels[i].compressionM - comp0));
    });

    // 2b. Model wheels: steer (front) + roll
    if (this.modelWheels.length === 4) {
      this.modelWheels.forEach((w, i) => {
        this.modelSpins[i] += this.modelSpinSign * ((vehicle.wheels[i].angularVelocityRadS * 0.33) / this.modelRadius) * dt;   // each wheel's own spin: burnouts and lock-ups show
        w.rotation.x = this.modelSpins[i];
        w.rotation.y = i < 2 ? -vehicle.steerInput * THREE.MathUtils.degToRad(30) : 0;
      });
    }
    if (this.modelTail) this.modelTail.emissiveIntensity = (vehicle.brake > 0.1 || vehicle.handbrake) ? 4 : 0.2;

    // 6. Damage: smoke from the bonnet below 50 %, flames below 20 %
    if (this.damage.health < 50) {
      this.smokeT -= dt; const rate = this.damage.health < 20 ? 0.03 : 0.12;
      if (this.smokeT <= 0) { this.smokeT = rate; const fwdL = (vehicle.config.bodyLengthM ?? vehicle.config.wheelBaseM + 1.9) / 2 - 0.5, pt = new THREE.Vector3(0, 0.95, fwdL).applyQuaternion(vehicle.quaternion).add(vehicle.position);
        this.particleSystem.emitTireSmoke(pt, false, false); if (this.damage.health < 20) this.particleSystem.emitSparks(pt, new THREE.Vector3(0, 1, 0)); }
    }
    // 7. Update particles
    this.particleSystem.update(dt);
  }

  private breakdown(): Record<string, number> {
    const out: Record<string, number> = {};
    this.scene.traverseVisible((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return; const g = m.geometry; const t = (g.index ? g.index.count : g.attributes['position'].count) / 3 * ((o as THREE.InstancedMesh).count ?? 1);
      const mm = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial, k = o.name || mm.type + ':' + (mm.map ? 'tex' : 'plain'); out[k] = (out[k] ?? 0) + t; out['calls:' + k] = (out['calls:' + k] ?? 0) + 1;
    });
    return out;
  }

  /** Cheap soft contact shadow under the car where real shadow maps are off (phones). */
  private blob?: THREE.Mesh;
  private makeBlobShadow(): void {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(64, 64, 6, 64, 64, 62); gr.addColorStop(0, 'rgba(0,0,0,.62)'); gr.addColorStop(0.55, 'rgba(0,0,0,.34)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, fog: false }));
    this.blob.scale.set(2.9, 1, 5.4); this.blob.renderOrder = 2; this.scene.add(this.blob);
  }

  /** Draw / move the other online players (called every frame while connected). */
  public syncRemotes(states: Map<number, PeerState>, dt: number): void { (this.remotes ??= new RemotePlayers(this.scene)).update(states, dt, performance.now()); }
  /** Surface height under a vehicle (sent to other players so their copy of our car sits on the road). */
  public groundUnder(v: RaycastVehicle): number { return this.worldBuilder.groundHeightAt(v.position.x, v.position.z, v.position.y); }
  /** Every other vehicle as an oriented box: traffic, racers, other players. */
  public carBodies(): CarBody[] { return [...(this.roadTraffic?.bodies() ?? []), ...(this.police?.bodies() ?? []), ...(this.race?.bodies() ?? []), ...(this.remotes?.bodies() ?? []), ...(this.train?.bodies() ?? [])]; }
  /** Hand the impulses from the player's crashes to the cars that were hit. */
  public applyCarHits(hits: CarHit[]): void { for (const h of hits) { if (h.id >= 9000) continue; if (h.id < 2000) this.roadTraffic?.applyHit(h); else if (h.id < 3000) this.race?.hit(h.id, h.speed); else if (h.id >= 4000) { this.police?.hit(h.id, h.speed); if (h.speed > 2) this.reportCrime('ram-police', h.speed); } } }
  public hitTraffic(id: number, impact: number): void { if (id >= 9000) return; if (id >= 4000) { this.police?.hit(id, impact); return; } if (id >= 3000) return; if (id >= 2000) this.race?.hit(id, impact); else this.roadTraffic?.hit(id, impact); }
  /** Crime at the player's position: reported if a pedestrian (40 m) or a police unit sees it. */
  public reportCrime(c: Crime, _sev = 1): void {
    const f = this.focus ?? this.playerPos; this.police?.crime(c, f.x, f.z, (this.pedestrians?.witnesses(f.x, f.z, 40) ?? 0) > 0);
    if (c === 'shots' || c === 'shot-person') this.pedestrians?.panic(f.x, f.z, 60);
  }
  private playerPos = new THREE.Vector3();
  private tracer?: THREE.Line; private tracerT = 0; private muzzle?: THREE.PointLight;
  /**
   * Fire one round from (o) along the unit direction d (horizontal aim, 120 m). People drop, police units take damage, traffic cars
   * are struck (they brake). Draws a tracer and a muzzle flash. Returns what was hit.
   */
  public fire(o: THREE.Vector3, d: THREE.Vector3, w: { pellets: number; spread: number; range: number; dmg: number; melee?: boolean } = { pellets: 1, spread: 0.012, range: 120, dmg: 20 }): 'person' | 'police' | 'car' | 'none' {
    type Hit = 'person' | 'police' | 'car' | 'none'; let hit = 'none' as Hit, first = 0;
    const flat = Math.hypot(d.x, d.z) || 1, baseYaw = Math.atan2(d.x, d.z);
    for (let k = 0; k < w.pellets; k++) {
      const yaw = baseYaw + (Math.random() - 0.5) * 2 * w.spread, dx = Math.sin(yaw), dz = Math.cos(yaw), R = w.range;
      let h = 'none' as Hit, dist = R;
      const tp = this.pedestrians?.shoot(o.x, o.z, dx, dz, R) ?? -1; if (tp >= 0) { h = 'person'; dist = tp; }
      const pu = this.police?.ray(o.x, o.z, dx, dz, dist); if (pu) { h = 'police'; dist = pu[1]; this.police!.hit(pu[0], w.dmg * 0.6); }
      if (h === 'none') for (const c of this.roadTraffic?.bodies() ?? []) { const rx = c.x - o.x, rz = c.z - o.z, t = rx * dx + rz * dz; if (t > 0 && t < dist && Math.hypot(rx - dx * t, rz - dz * t) < c.hw + 0.2) { dist = t; h = 'car'; this.roadTraffic?.hit(c.id, w.dmg * 0.3); } }
      if (h !== 'none' && hit !== 'police') hit = h; else if (hit === 'none') hit = h;
      if (k === 0) first = dist;
      if (k === 0 || w.pellets > 1 && k < 3 && !w.melee) this.tracerAt(o, dx, dz, d.y * (dist / flat) / (dist || 1), dist, k);
    }
    this.reportCrime(hit === 'person' ? 'shot-person' : hit === 'police' ? 'shot-police' : w.melee ? 'runover' : 'shots');
    void first; return hit;
  }
  private tracerAt(o: THREE.Vector3, dx: number, dz: number, slope: number, dist: number, k: number): void {
    if (!this.tracer) {
      this.tracer = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.8, fog: false }));
      this.tracer.frustumCulled = false; this.scene.add(this.tracer);
      this.muzzle = new THREE.PointLight(0xffc070, 0, 9, 2); this.scene.add(this.muzzle);
    }
    if (k) return;   // one tracer line (the pellets share it)
    const pa = this.tracer.geometry.attributes['position'] as THREE.BufferAttribute;
    pa.setXYZ(0, o.x + dx * 0.6, o.y, o.z + dz * 0.6); pa.setXYZ(1, o.x + dx * dist, o.y + slope * dist, o.z + dz * dist); pa.needsUpdate = true;
    this.tracer.visible = true; this.tracerT = 0.06; this.muzzle!.position.set(o.x + dx * 0.7, o.y, o.z + dz * 0.7); this.muzzle!.intensity = 40;
  }

  public raceUpdate(dt: number, p: RacePose): void { if (this.race?.active) this.race.update(dt, p, this.roadTraffic?.bodies() ?? []); }

  /** Chunky-pixel mode: fixed internal height per tier, nearest-neighbour upscaled. Cheap on the GPU and part of the look. */
  private applyStyleRes(): void {
    if (!STYLE || !this.container) return;
    const hgt = Math.max(1, this.container.clientHeight), tgt = this.quality === 'LOW' ? 300 : this.quality === 'HIGH' ? 600 : this.isMobile ? 400 : 480;
    const pr = Math.min(1, Math.max(0.25, tgt / hgt)); this.maxPixelRatio = pr; this.pixelRatio = pr;
    this.renderer.setPixelRatio(pr); this.renderer.setSize(this.container.clientWidth, hgt);
  }

  public resize(): void {
    if (!this.container || !this.renderer) return;
    if (STYLE) { this.applyStyleRes(); this.cameraRig.setAspect(this.container.clientWidth / Math.max(1, this.container.clientHeight)); return; }
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.renderer.setSize(w, h); this.syncPost();
    this.cameraRig.setAspect(w / h); this.shadowRig?.aspectChanged();
  }

  /** Dynamic resolution: hold ~50 fps by trading pixel ratio (never below 0.5x, never above the device cap). */
  private govern(dtMs: number): void {
    this.frameMs += (dtMs - this.frameMs) * 0.1;
    this.govTimer += dtMs;
    if (this.govTimer < 700) return;
    this.govTimer = 0;
    let pr = this.pixelRatio, ad = this.autoDetail;
    const floorPr = this.isMobile ? 0.75 : 0.85;                                  // phones may drop to 0.75 render scale before missing 60 fps (GTA3-style softness beats stutter)
    if (this.frameMs > 18.4) {                                                    // over budget: first draw less (distance / chunk detail), only then lower resolution toward its floor
      if (ad > 0.45) ad = Math.max(0.45, ad - (this.frameMs > 26 ? 0.15 : 0.07));
      else pr = Math.max(floorPr, pr - (this.frameMs > 26 ? 0.1 : 0.04));
    } else if (this.frameMs < 13.6) {                                             // headroom: resolution back up first, then distance
      if (pr < this.maxPixelRatio) pr = Math.min(this.maxPixelRatio, pr + 0.04);
      else if (ad < 1) ad = Math.min(1, ad + 0.04);
    }
    if (Math.abs(ad - this.autoDetail) > 0.001) { this.autoDetail = ad; this.worldBuilder.setDetailScale(this.tierDetail * ad); }
    if (!STYLE && Math.abs(pr - this.pixelRatio) > 0.001) {
      this.pixelRatio = pr; this.renderer.setPixelRatio(pr);
      this.renderer.setSize(this.container.clientWidth, this.container.clientHeight); this.syncPost();
    }
  }

  private hills?: THREE.Mesh; private hillMat = new THREE.MeshBasicMaterial({ color: 0x8fa3ad, fog: false, side: THREE.DoubleSide });
  /** Far skyline ring of low-poly Highveld hills (outside the playable DEM): one ~320-tri mesh that follows the camera, tinted like distant haze. */
  private makeHills(): void {
    const seg = 160, R = 3900, pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, x = Math.cos(a) * R, z = Math.sin(a) * R;
      const h = Math.max(50, 110 + 120 * Math.sin(a * 3 + 1) + 70 * Math.sin(a * 7 + 2) + 40 * Math.sin(a * 13 + 0.5) + 25 * Math.sin(a * 29));
      pos.push(x, -400, z, x, h, z);
      if (i < seg) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    this.hills = new THREE.Mesh(g, this.hillMat); this.hills.frustumCulled = false; this.hills.renderOrder = -1; this.scene.add(this.hills);
  }

  /** Compile every shader program once, up front, so first sight of a material never hitches mid-drive. */
  public warm(): void { if (this.isSoftwareGl) return; try { void this.renderer.compileAsync(this.scene, this.cameraRig.camera).catch(() => undefined); } catch { /* best effort */ } }

  /** Apply a graphics tier. AUTO keeps the device defaults; the dynamic-resolution governor still runs inside each tier's cap. */
  public setQuality(q: QualityTier): void {
    this.quality = q;
    const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio;
    const devCap = this.isSoftwareGl ? 1 : this.isMobile ? Math.min(dpr, 1.5) : Math.min(dpr, 2);
    const cap = q === 'HIGH' || q === 'ULTRA' ? Math.min(dpr, 2) : q === 'MED' ? Math.min(devCap, 1) : q === 'LOW' ? Math.min(devCap, 0.7) : devCap;
    this.maxPixelRatio = cap; this.pixelRatio = Math.min(this.pixelRatio, cap);
    if (q === 'HIGH' || q === 'ULTRA' || q === 'LOW') this.pixelRatio = cap;
    this.renderer.setPixelRatio(this.pixelRatio); this.renderer.setSize(this.container.clientWidth, this.container.clientHeight); this.applyStyleRes();
    const sw = this.isSoftwareGl && !location.search.includes('hq');
    const tier: PostTier = STYLE || sw ? 'LOW' : q === 'AUTO' ? (this.isMobile ? 'MED' : 'HIGH') : q === 'ULTRA' ? 'ULTRA' : q;
    (this.post ??= new PostStack(this.renderer, this.scene, this.cameraRig.camera)).setTier(tier); this.postTier = tier; this.syncPost();
    (this.shadowRig ??= new ShadowRig(this.scene, this.cameraRig.camera, this.sunLight)).setCascades(sw || this.isMobile && q !== 'ULTRA' ? 0 : q === 'ULTRA' ? 4 : q === 'HIGH' || q === 'AUTO' ? 3 : 0);
    const shadows = !this.isSoftwareGl && (q === 'HIGH' || q === 'ULTRA' || (q === 'AUTO' && !this.isMobile));
    if (shadows !== this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.enabled = shadows; this.sunLight.castShadow = shadows; this.worldBuilder.shadowsOn = shadows;
      this.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; if (m) (Array.isArray(m) ? m : [m]).forEach((x) => (x.needsUpdate = true)); });
    }
    this.sunLight.shadow.mapSize.setScalar(q === 'ULTRA' || q === 'HIGH' ? 4096 : 2048); this.sunLight.shadow.map?.dispose(); (this.sunLight.shadow as { map: unknown }).map = null;
    if (this.blob) this.blob.visible = !shadows; else if (!shadows) this.makeBlobShadow();
    this.grassDetail = sw ? [0, 0] : q === 'LOW' ? [0, 0] : q === 'MED' || (q === 'AUTO' && this.isMobile) ? [450, 2] : q === 'ULTRA' ? [1400, 4] : [900, 3]; this.grass?.setDetail(...this.grassDetail);
    this.pedFraction = q === 'LOW' ? 0.3 : q === 'MED' ? 0.65 : 1; this.schedK = -1;
    LAMP.uLampN.value = q === 'LOW' ? 14 : q === 'MED' || (q === 'AUTO' && this.isMobile) ? 22 : 24;
    this.weather.setDetail(q === 'LOW' ? 0.35 : q === 'MED' ? 0.65 : 1);
    this.tierDetail = q === 'LOW' ? 0.5 : q === 'MED' ? 0.75 : 1; this.worldBuilder.setDetailScale(this.tierDetail * this.autoDetail);
  }
  public get qualityTier(): QualityTier { return this.quality; }
  private grass?: Grass; private grassDetail: [number, number] = [900, 3];
  private post?: PostStack; public postTier: PostTier = 'LOW'; private shadowRig?: ShadowRig;
  private syncPost(): void { const c = this.post?.composer; if (c) { c.setPixelRatio(this.renderer.getPixelRatio()); c.setSize(this.container.clientWidth, this.container.clientHeight); } }

  public get fps(): number { return Math.round(1000 / Math.max(1, this.frameMs)); }
  public get resolution(): number { return this.pixelRatio; }

  /** Debug: straight-down camera over a point (metres above ground), for comparing against satellite imagery. */
  public topView: { x: number; z: number; h: number } | null = null;
  public render(dtMs = 16): void {
    this.govern(dtMs);
    { // eye adaptation (~2 s time constant) and fog in-scatter brightening when looking towards the sun
      const now = performance.now(), real = this.lastRenderT ? Math.min(1000, now - this.lastRenderT) : dtMs; this.lastRenderT = now;   // wall-clock: slow frames still adapt on time
      const k = 1 - Math.exp(-real / 1500); this.exposure += (this.targetExposure - this.exposure) * k; this.renderer.toneMappingExposure = this.exposure; this.post?.setExposure(this.exposure);
      const f = this.scene.fog as THREE.Fog | null, cam = this.cameraRig.camera;
      if (f) { const fw = cam.getWorldDirection(this.tmpV), mu = Math.max(0, fw.dot(this.sunDirSky)), g = Math.pow(mu, 8) * 0.3 * (1 - this.skyGloom); f.color.copy(this.fogBase).lerp(this.sunCol, g * 0.5).multiplyScalar(1 + g);
        const gy = this.worldBuilder.calculateRawTerrainHeight(cam.position.x, cam.position.z); f.near = this.fogD0 * Math.exp(Math.min(20, Math.max(-20, f.far * gy))); }   // density quoted at the local ground, wherever the town sits
      if (this.hills && f) { const c = cam.position; this.hills.position.set(c.x, c.y - 20, c.z); this.hillMat.color.copy(f.color).multiplyScalar(0.7).lerp(new THREE.Color(0.3, 0.4, 0.46), 0.35); }
    }
    if (this.topView) { const c = this.cameraRig.camera, t = this.topView; c.up.set(0, 0, -1); c.position.set(t.x, this.worldBuilder.calculateRawTerrainHeight(t.x, t.z) + t.h, t.z); c.lookAt(t.x, c.position.y - 100, t.z); c.fov = 50; c.updateProjectionMatrix(); }
    this.shadowRig?.update(dtMs);
    if (!this.post?.render()) this.renderer.render(this.scene, this.cameraRig.camera);
  }

  public captureSnapshotPng(): string {
    this.render();
    return this.renderer.domElement.toDataURL('image/png');
  }
}
