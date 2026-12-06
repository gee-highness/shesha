# SHESHA → "GTA VI standard" master plan

> **This is the plan of record.** It supersedes `MASTER_PLAN.md`, `PLAN.md`, `FIDELITY_PLAN.md` and `REALISM_IDEAS.md` (keep them as
> reference: their data sources, frame budget and Eswatini findings still apply). Progress lives in `docs/CONTINUE.md`.
> A new session: read `CLAUDE.md` → `docs/CONTINUE.md` → the milestone named there in this file, then work.

---------------------------------------------------------------------------------------------------------------------------------

## 0. North star and honest constraints

**Goal.** An open-world crime-action game set in the real Manzini ↔ Mbabane corridor (Eswatini) whose *systems* match GTA VI —
on-foot + driving + combat + police + missions + economy + phone + living city — and whose *look* is **stylised-realistic**:
real proportions, real materials and real light (not cartoon, not flat), with a clean art-directed finish (think *GTA VI lighting
on a slightly simplified world*, Fortnite-grade asset density at most, never Fortnite-simple).

**Platform reality (do not pretend otherwise).**
- Runs in a browser (Angular + three.js r187), packaged for Android (Capacitor), Windows/Linux (Electron). Target devices: mid
  phones (Redmi Note 13 Pro class) at 60 fps *Low/Medium*, desktop GPUs at 60 fps *High/Ultra*.
- GTA VI is made by ~2,000 people over a decade. We match **feature coverage and feel**, built procedurally and from free (CC0)
  assets, with quality tiers. Each feature ships in a "v1 complete, then deepen" order — never half-wired.
- Every feature must exist on every platform, scaled by quality tier (Low / Medium / High / Ultra), never removed.

**Definition of done for any task.** Built (`npx ng build`), physics suite passes (`scripts/physics_test.mjs`), verified in the
browser with a script from `scripts/shots/` (screenshots looked at, numbers checked), committed and pushed, `docs/CONTINUE.md`
updated. Performance budget (§2.9) not exceeded on the headless `__shesha.perf()` numbers.

---------------------------------------------------------------------------------------------------------------------------------

## 1. Where the game is today (v0.6.1)

**World data:** real OSM roads (6,063 ways), 61,092 buildings (38k houses, 18.5k sheds/garages, 2.3k villas, 749 industrial,
692 apartments, 143 shops, 53 supermarkets, 3 malls, 16 offices/banks, 41 schools, 18 churches, 22 clinics, 15 restaurants,
11 fuel shops, 5 civic, 295 canopies), DEM terrain 40 m grid, aerial ortho over the city, 90k trees, 124 named POIs, signals,
bus stops, lamps, rail, bridges/overpasses. Districts: Manzini Centre, Fairview, Ngwane Park, Kwaluseni, Matsapha Industrial,
Matsapha Airport, Moneni & Eastern Gate (+ the MR3 corridor west to Lobamba / Ezulwini / Malkerns / Mbabane in the data bounds).

**Systems present:** raycast car physics (120 Hz, per-wheel slip, ABS/TC), swept static collisions, oriented-box car-vs-car with
crash rigid bodies for traffic, 37 generated vehicles (`car-gen.ts`) + paint shop, AI traffic on the road graph with signals,
pedestrians (V-Me avatars near, instanced far, no collision!), street races, drift zones / speed traps (festival), sat-nav,
weather + day/night, haptics, gamepad mapping, multiplayer (WebRTC rooms), photo mode, tuning, telemetry, sunk roads with
boolean terrain cut, procedural town paving, CC0 trees with impostors.

**Missing for GTA parity (headline):** a player on foot, entering/leaving vehicles, weapons/combat, wanted level & police AI,
missions/story/cutscenes, money/economy/shops, phone, interiors, motorbikes/bikes/boats/aircraft, vehicle damage, saving,
ragdoll, animals, radio, a believable *look* (lighting, materials, density).

**Known defects to fix first (M0):** pedestrians have no collision (cars drive through people); fixed 60 fps cap without render
interpolation (judder on 90/120 Hz); old `CarFactory` placeholder still constructed (hidden; remove it); `colliders()` circle
API still used by race AI (move to `CarBody`); traffic on rails until hit; headless perf only (no real-device numbers).

---------------------------------------------------------------------------------------------------------------------------------

## 2. Rendering foundation — make it look REAL (milestones M1–M3; the user's first priority)

The cartoon look comes from: flat ambient light, no AO, no real shadows at distance, vertex-colour-only materials, plain sky, no
reflections, no atmospheric depth, uniform colours, low density of clutter. Fix in this order (largest perceived gain first):

### 2.1 Lighting model (M1)
- **Physically based sun + sky**: replace `sky.ts` gradients with a Preetham/Hosek-Wilkie sky (three `Sky` addon or a TSL port)
  driven by real sun position for −26.5°, 31.4° and date/time; derive sun colour/intensity and ambient from it (no hand palettes).
- **Image-based ambient**: render the sky to a cube every N minutes of game time → PMREM → `scene.environment` (already partly
  there; make it the *only* ambient). Remove the extra hemisphere/rim "stylised" lights.
- **Cascaded shadow maps**: `three/examples/jsm/csm/CSM.js` (3–4 cascades, 2k maps High, 1 cascade Low) instead of one sun map
  that follows the car. Shadow on buildings, trees, cars, people. Contact-hardening optional (Ultra).
- **Ambient occlusion**: N8AO (`n8ao`, MIT) or three's `GTAOPass` at half resolution; Low tier uses baked vertex AO only.
- **Exposure & tone**: AgX or ACES with auto-exposure (luminance histogram, slow adaptation) — tunnels/shade/noon must read.
- **Colour grading**: 3D LUT per time-of-day/weather (golden hour warm, overcast flat, night sodium/LED mix). Replace the current
  shader-chunk grade in `scene-manager.ts` with a LUT pass.
- **Atmospheric perspective**: height + distance fog with in-scattering coloured by the sun (Eswatini haze, smoke from cooking
  fires on winter evenings, morning mist in the valleys).
- **Night**: every street lamp a real light contribution via clustered/forward+ lighting (WebGPU) or the existing
  `lamp-light.ts` emitter slots extended to 64 with tiled culling; lit windows with interior mapping; vehicle headlights with
  projected light cookies; neon-free signage (real lightboxes, sodium + white LED mix).

### 2.2 Materials (M1–M2)
- **Texture pipeline**: CC0 PBR sets (Poly Haven, ambientCG) → KTX2/Basis (`toktx`, `KTX2Loader`) with mips; 1k on Low, 2k High.
  Budget: ≤ 64 material sets, atlased where possible.
- **Triplanar + detail mapping** for terrain, walls, roads so no UVs are needed and nothing stretches; macro variation via
  world-space noise (already used in `town-ground.ts` — generalise into a shared `materials/` module).
- **Buildings**: replace vertex-colour walls with PBR facade materials per use + era (plaster, face-brick, painted block,
  corrugated iron, concrete, glass curtain), weathering masks (rain streaks under sills, rising damp at the base, sun fade),
  **interior mapping** for windows (fake rooms with parallax, lit at night), real roof materials (IBR sheeting, tiles, thatch).
- **Roads**: asphalt with aggregate normal map, tar-snake crack repairs, oil-dark lane centres, potholes (decal + normal),
  worn paint markings, manholes, storm drains, gravel shoulders, puddles with SSR when wet.
- **Vehicles**: keep `vehicleSurfaces` (per-fragment materials); add clear-coat flake normal maps, dirt/dust layer that builds up
  off-road and washes in rain, damage masks (scratches, dents) in M7.
- **Characters**: skin with subsurface approximation (wrap lighting), cloth roughness; hair alpha-to-coverage.

### 2.3 Reflections and water (M2)
- Screen-space reflections (`realism-effects` SSR or three `SSRPass`) for wet roads, glass and car paint on High/Ultra;
  reflection probes (box-projected cubemaps) per block for Low/Medium.
- Rivers (Mzimnene, Lusushwana, Little Usutu) and dams: three `Water`/`Water2` with flow maps, shoreline foam, depth fade.
- Rain: wet-surface shader term (darken + gloss + ripples), streak particles, splashes from wheels, wipers in first person.

### 2.4 Vegetation and ground (M2)
- Grass: GPU-instanced blades near the camera (≤ 60 m, wind-animated, colour from the ground-class raster), cards further out.
- Trees: done with Quaternius CC0 + impostors; add species per real flora (jacaranda, flamboyant, msasa-like, eucalyptus
  plantations, pine, acacia, aloes, bananas in yards, maize plots) and seasonal colour.
- Ground cover: rocks/boulders on hillsides (CC0 Poly Haven rocks → impostors), litter, leaves, dust.
- Terrain: denser DEM near the corridor (10 m from a better DEM if available), splat-mapped materials by ground class with
  triplanar slopes; erosion gullies; dirt verges where pedestrians walk.

### 2.5 Post-processing stack (M1)
Order: GTAO/N8AO → SSR (High+) → bloom (threshold, physically scaled) → TAA or SMAA (Low: FXAA) → motion blur (camera only,
optional) → depth of field (photo mode, cutscenes) → LUT grade → film grain/vignette (subtle). Use `postprocessing` (pmndrs,
MIT) for performance (merged effect passes).

### 2.6 Density and clutter (M2–M3)
The single biggest "fake" signal is emptiness. Add, instanced and streamed: walls/fences/gates per plot (most Eswatini homes
have block walls + steel gates), burglar bars, water tanks (JoJo), satellite dishes, washing lines, braai stands, spaza shop
signage, informal stalls, hawker umbrellas, bins, litter, power lines to every house, streetlight variety, potted plants,
parked bicycles, minibus taxi ranks with queues, road signage per SADC standard, speed humps, painted kerbs (red/white at bus
stops), stormwater channels.

### 2.7 Characters and crowds (M3)
- Use V-Me avatars (done) + Quaternius *Universal Base Characters* / *Ultimate Modular* (CC0) for variety; outfits by context
  (school uniforms near schools, workwear in Matsapha, Sunday best near churches on Sunday).
- Animation: Quaternius *Universal Animation Library* 1 + 2 (CC0, retargetable) for idle/walk/run/talk/phone/sit/carry/flee.
- Crowd LOD: full skinned (≤ 16), animated impostors (≤ 200), static cards beyond.

### 2.8 WebGPU path (M3, optional per device)
three `WebGPURenderer` + TSL: compute-shader grass and crowds, clustered lights, GPU frustum/occlusion culling. Keep WebGL2 as
fallback; materials written once in TSL where practical.

### 2.9 Performance budget (contract; measure on every milestone)
| Tier | Target | Draw calls | Triangles | Texture memory | Shadows | Post |
|---|---|---|---|---|---|---|
| Low (phones) | 60 fps @ 0.75–1.0 DPR | ≤ 250 | ≤ 600k | ≤ 256 MB | 1 cascade 1k | FXAA, LUT |
| Medium | 60 fps | ≤ 400 | ≤ 1.2M | ≤ 512 MB | 2 cascades | + AO half-res, bloom |
| High | 60 fps desktop | ≤ 800 | ≤ 3M | ≤ 1 GB | 3 cascades 2k | + SSR, TAA |
| Ultra | 60+ fps desktop | ≤ 1500 | ≤ 6M | ≤ 2 GB | 4 cascades 2k | + volumetrics, DOF |
Tools: `__shesha.perf()`, `__shesha.breakdown()`, add GPU timer queries (`EXT_disjoint_timer_query_webgl2`).

---------------------------------------------------------------------------------------------------------------------------------

## 3. The town, district by district (environment design, M2–M6)

General rules for every district: real road network (OSM) is law; building footprints are real; *uses* come from OSM + POIs +
inference rules (`scripts/build_world.py`); every district gets (1) a material palette, (2) a prop/clutter kit, (3) 2–6 hero
landmarks modelled specifically, (4) a population/traffic profile by time of day, (5) gameplay hooks (missions, shops,
activities, safehouse). Landmark modelling uses Mapillary/OSM references (see `MAPILLARY_FINDINGS.md`); brand names on real
shops follow the existing approach (real names on signs; no logos copied).

### 3.1 Manzini Centre (CBD) — the hub
- **Character:** dense two- to four-storey commercial blocks, verandah shopfronts with painted fascias, Bhunu Mall (brick,
  Shoprite lettering), Manzini Shopping Mall (tan), a glass office tower, banks (Standard Bank, FNB), the **Main Bus Rank**
  (green/yellow shelters, kombi taxis queuing, vendors), the **Manzini Market** (green tin canopies, crafts, produce, mats),
  Mavuso Trade Centre arch, Mzimnene river bridge, Nkoseluhlaza / Ngwane / Mahleka streets.
- **Look targets:** face-brick + painted plaster, steel security shutters, hand-painted signage, overhead cables, busy kerbs
  with hawkers, litter in gutters, worn road paint, red/white kerbs at the rank.
- **Life:** heaviest pedestrian density 07:00–18:00, taxi hooting and touting, Saturday market peak, night shuttered and quieter.
- **Hooks:** start of story, bank (heist target), police station (Manzini Police), clothes shops, phone shop, barber, food
  stalls (heal/eat), the bus rank (taxi missions), market (trading side activity).

### 3.2 Fairview / Fairview North — middle-class hill suburb
- Villas behind high block walls and electric gates, palisade fences, jacarandas lining streets, tiled roofs, swimming pools,
  churches (EBC, Nazarene), Engen garage, schools.
- **Hooks:** safehouse #1 (rented house, garage), break-in missions (stealth), private security patrols as a faction.

### 3.3 Ngwane Park / Zakhele / Mzimnene — dense townships
- Small block houses with IBR roofs, many informal additions (sheds — already 18k "shed" footprints), dirt streets with
  concrete pavements only on mains, spaza shops, taverns with loud music, kids playing football, cattle/goats crossing.
- **Hooks:** gang territory, street races at night, drift spots, tavern social hub (music, pool table mini-game).

### 3.4 Kwaluseni — university town
- UNESWA campus (lecture blocks, residences, sports fields), student traffic, minibus stops, informal food stalls.
- **Hooks:** student contact missions, campus events, hacking/tech side jobs.

### 3.5 Matsapha Industrial — the logistics belt
- Large sheds (749 industrial footprints), loading yards, container stacks, rail sidings, fuel depots, police college,
  Coca-Cola-style bottling plant (generic name), textile factories, heavy trucks, night shift lighting (sodium high-masts).
- **Hooks:** heists on depots, truck hijack missions, chop shop (vehicle selling), drag strip on long straights, train
  robbery (rail line).

### 3.6 Matsapha Airport
- Runway, apron, small terminal, hangars, fence line. **Hooks:** aircraft unlock (light aircraft, helicopters) M9,
  smuggling missions, airfield races.

### 3.7 Moneni & Eastern Gate
- Mixed light industry and houses, Total filling station, entry from the east (Siteki road), toll/roadblock scenes.
- **Hooks:** police roadblocks (wanted system), car dealership.

### 3.8 MR3 corridor west — Lobamba, Ezulwini, Malkerns, Mbabane (M6, data already partly in bounds)
- **Lobamba:** royal/government precinct (Parliament, National Museum, Somhlolo stadium) — model respectfully, no violent
  missions on royal sites; cultural events (Umhlanga/Incwala-inspired festival days as ambient events, not gameplay crime).
- **Ezulwini Valley:** hotels/casino resort strip, craft markets, Mantenga falls/cultural village, Sibebe-like granite domes on
  the skyline. **Hooks:** casino (heist), hotel interiors, tourist side jobs.
- **Malkerns:** pineapple and sugar fields, candle-workshop craft centre (generic name), farm roads. **Hooks:** off-road,
  tractor missions, farm smuggling.
- **Mbabane:** hilly capital, government offices, malls, steep streets. **Hooks:** second city, corporate heist, political
  storyline.

### 3.9 Countryside between towns
- Bushveld, grassland, rocky koppies, cattle with herders, homesteads (rondavels, kraals), dirt tracks, river crossings,
  low-water bridges, roadside fruit sellers. Wildlife (§4.9).

---------------------------------------------------------------------------------------------------------------------------------

## 4. Gameplay systems to GTA VI parity (M4–M12)

Each system: **v1** (playable, complete loop) → **v2** (depth) → **v3** (polish). Order follows dependencies.

### 4.1 Player on foot (M4) — the foundation for everything else
- Third-person character controller: capsule physics (Rapier — `@dimforge/rapier3d-compat`, Apache-2.0 — for character, ragdolls,
  props; keep the custom vehicle model), slopes/steps, jump, sprint, crouch, stamina.
- Animation state machine: idle/walk/jog/sprint/turn-in-place/start-stop, 8-way strafing when aiming; foot IK on slopes (port
  V-Me `leg-rig.ts`/`gait.ts`); look-at IK.
- Enter/exit vehicles (door animations, driver side right-hand drive!), carjacking, passengers, getting thrown out in crashes.
- Climb/vault low walls, ledges, ladders; swim; fall damage; ragdoll on hits and falls (Rapier joints), get-up animations.
- Camera: orbit third-person, shoulder aim, first person optional.

### 4.2 Combat and weapons (M5)
- Weapon wheel (melee, pistol, SMG, rifle, shotgun, throwables), ammo, pickups, shops (gun store with licence/legal flavour).
- Aim: free aim + soft lock-on (accessibility), cover system (snap to walls/cars), blind fire, recoil patterns, reloads.
- Hit detection: raycasts vs character hitboxes; damage zones; armour; health regen to 50%; hospital respawn with fee.
- Vehicle combat: drive-by, shooting tyres (tyre burst affects physics), engine damage → smoke → fire → explosion.
- Melee: punches, kicks, takedowns, counter.

### 4.3 Wanted level and police (M5)
- Crime events (assault, theft, speeding near police, collisions with police, gunfire) with **witnesses** — a crime is only
  reported if a witness can phone it in (GTA VI-style).
- Heat 1–5 stars: patrol cars → pursuit units → roadblocks (using OSM junctions) → helicopters → tactical units.
- Search mode: cones of vision, last known position, hiding (change car, enter interiors, repaint at a spray shop).
- Police AI: pursuit driving (PIT manoeuvres, boxing in), on-foot arrest attempts, surrender/bust, prison respawn with fee.
- Royal Eswatini Police livery (already generated), local stations as spawn points.

### 4.4 Vehicles v2 (M7)
- **Damage model:** vertex deformation from impacts (per-vertex crush along impulse), detachable bumpers/doors/bonnet, broken
  glass, lights out, tyre puncture/burst, engine health → smoke/fire/explosion, mechanical effects (steering pull, power loss).
- **New classes:** motorbikes (lean physics), bicycles, quad bikes, boats (Mlilwane/dam water), light aircraft + helicopters
  (Matsapha airport), trains (ride / rob), buses you can drive with passengers.
- **Ownership:** personal vehicles stored in garages, tracking, insurance (respawn fee), impound lot.
- **Customisation:** existing paint shop + performance parts, wheels, tints, liveries, number plates (SD plates).
- **Models:** raise to GTA IV-level detail: higher-poly procedural (continue `car-gen.ts`: proper lamp cavities, door seams with
  depth, interiors visible through glass, separate opening doors/bonnet/boot for the damage model) and/or CC-BY models supplied
  by the owner (see §6).

### 4.5 AI city v2 (M6)
- Traffic: lane changes, overtaking on rural roads, indicators, reacting to sirens (pull over), honking, road rage, crashes
  between AI, kombi taxis stopping anywhere to load, police patrol routes, ambulances to injured peds, fire trucks to fires.
- Pedestrians: daily schedules (home → work → shop → church/tavern), conversations, phone use, reacting to the player (fear,
  anger, filming you on their phones — GTA VI social-media angle), fleeing, fighting back, calling police, ragdoll when hit
  (with collision — M0 fix).
- Ambient events: market day, church crowds on Sunday, school runs, football matches, protests/marches, breakdowns, robberies
  in progress (player can intervene), funerals, weddings.

### 4.6 Missions, story and heists (M8)
- **Mission framework:** data-driven JSON/TS scripts — objectives, triggers (zones, time, events), spawns, dialogue lines,
  checkpoints/retry, fail states, rewards. Editor via the existing pipeline modal (dev only).
- **Cutscenes:** in-engine camera tracks + character animation + subtitles; skippable.
- **Two protagonists** (GTA VI has a duo): switch between them (like GTA V) in free roam; joint missions.
- **Story:** three acts across Manzini → Matsapha → Mbabane; 40–60 missions; heists with planning boards, crew choice,
  approach choice (loud / stealth), set-up missions.
- **Side content:** taxi/kombi driver, deliveries (Matsapha logistics), towing, ambulance/fire/police vigilante, races (exists),
  drift (exists), time trials, stunt jumps, collectibles, hunting (§4.9), street-vendor trading, tavern games (pool, darts).

### 4.7 Economy and property (M9)
- Money (Emalangeni, E), bank account vs cash (lose cash on death), ATMs.
- Shops: clothes, barbers/hair salons (V-Me hair/looks), tattoo, guns, car dealers, mod garages, food/drink, phone shop.
- Properties/businesses: safehouses, garages, a tavern, a car wash, a taxi association share — passive income + missions.
- Prices tuned to local reality (scaled for fun).

### 4.8 Phone and social media (M9)
- In-game phone UI: contacts (mission givers), messages, map/GPS, camera (photo mode on the phone), internet (parody sites),
  bank app, social feed (players' and NPCs' posts, viral clips of your crimes — GTA VI theme), music app.

### 4.9 World simulation (M6–M10)
- Time: 1 game day = 48 real minutes (configurable), seasons optional (dry winter haze vs green summer storms).
- Weather: Lowveld thunderstorms with lightning, hail, mist in valleys, dust, heat haze (current weather system extends).
- Wildlife (CC0 Quaternius animated animals): cattle, goats, dogs, chickens, birds, monkeys/baboons near Mlilwane-like
  reserve, antelope; reactions to cars/gunfire; road-kill physics.
- Ambient audio: crowds, birds, taxi horns, church singing on Sundays, tavern music, rain on roofs.

### 4.10 Audio and radio (M10)
- Engine audio upgraded (granular samples by RPM/load), tyre and surface sounds, collision layers, doppler on traffic.
- Radio stations in cars (procedurally generated playlists of CC/licensed-free music + DJ chatter via TTS, local-language flavour).
- Dialogue: recorded or TTS voices per character; subtitles always.

### 4.11 Customisation of the protagonist (M9)
- V-Me avatar builder as the character creator (body, face, hair, skin, clothes); clothes from shops; tattoos; fitness/weight
  stats optional.

### 4.12 UI/UX (continuous)
- Pause-menu map with legend, waypoints, filters; minimap with heat/police; mission HUD; weapon wheel; phone; notifications;
  accessibility (aim assist, subtitles size, colour-blind modes, hold/toggle), full controller + touch + keyboard/mouse.

### 4.13 Save, progression, settings (M8)
- Save slots (IndexedDB + optional cloud), autosave at safehouses/mission ends, stats, achievements, quality tiers, controls.

### 4.14 Online v2 (M11)
- Shared free roam (existing rooms), jobs (races, deathmatch, co-op missions), crews; authority model kept host-based; anti-
  cheat light. Only after single-player core is solid.

---------------------------------------------------------------------------------------------------------------------------------

## 5. Technical architecture changes (do as each milestone needs them)
- **Game state & entities:** introduce a light ECS-style registry (`src/app/game/core/`) for actors (player, peds, vehicles,
  props) with components (transform, physics body, health, AI, inventory). Keep rendering in builders.
- **Physics:** add Rapier for characters/ragdolls/props/projectiles; vehicles keep `raycast-vehicle.ts` but publish a Rapier
  kinematic body for interactions; `CollisionWorld` statics mirrored into Rapier colliders (or replaced) — one source of truth.
- **Render interpolation:** fixed-step physics with interpolated render transforms; remove the 60 fps cap (M0).
- **Streaming:** world cells (already chunked) → load/unload with workers (OffscreenCanvas/Workers for geometry baking).
- **Content data:** missions, shops, POIs, districts in `public/assets/data/*.json` with TypeScript types.
- **Testing:** extend `scripts/physics_test.mjs`; add `scripts/shots/*` per feature; a smoke test that boots, drives, walks,
  shoots, and checks no console errors.

---------------------------------------------------------------------------------------------------------------------------------

## 6. Asset sources (free, licence-safe) and how to fetch them from a cloud session
| Need | Source | Licence | Fetch method |
|---|---|---|---|
| PBR textures, HDRIs, rocks, plants | Poly Haven (`api.polyhaven.com`) | CC0 | direct API (works here) |
| More PBR textures | ambientCG | CC0 | direct download (check proxy) |
| Trees, nature, rocks | Quaternius Stylized Nature MegaKit (done), Ultimate Nature | CC0 | itch.io free-download flow (see below) |
| Characters + animations | Quaternius Universal Base Characters, Universal Animation Library 1/2, Ultimate Modular Men/Women | CC0 | itch.io flow |
| Animals | Quaternius Ultimate Animated Animals | CC0 | itch.io flow |
| City props/buildings | Quaternius Downtown City MegaKit, Modular Streets, Public Transport | CC0 | itch.io flow |
| Cars (higher detail) | none reachable that are both free and GTA-IV-detailed → improve `car-gen.ts`; or the owner supplies CC-BY files (Sketchfab needs login) | — | owner upload |
| Characters (our own) | V-Me VRoid bodies (`assets/models/people`) | owner's | repo |

**itch.io free-download flow (works through the proxy):** GET `https://quaternius.itch.io/<pack>` → read `csrf_token` →
POST `<pack>/download_url` (csrf) → GET returned URL → read `data-upload_id` → POST `<pack>/file/<id>?source=game_download`
(csrf) → JSON `url` (R2 signed) → download zip → unzip in the scratchpad → optimise with `@gltf-transform/cli`
(`optimize --texture-compress webp --texture-size 512`) → copy only what is used into `public/assets/models/...` and credit
it in `public/assets/CREDITS.txt`. Kenney and Poly Pizza are blocked by the proxy.

---------------------------------------------------------------------------------------------------------------------------------

## 7. Milestones (ordered; each ends with a measured gate + release)

| # | Milestone | Contents (sections) | Gate |
|---|---|---|---|
| **M0** | Stabilise | pedestrian collision + ragdoll-lite knockdown; render interpolation + uncapped fps; delete `CarFactory` placeholder; race AI on `CarBody`; real-device perf hook (`?bench`) | no regressions in tests; 0 console errors |
| **M1** | Real light | §2.1 sky/sun/IBL, CSM, AO, exposure, LUT grade, fog; §2.5 post stack; quality tiers wired | side-by-side screenshots at 4 times of day look photographic, not flat; perf within tier |
| **M2** | Real materials & ground | §2.2 PBR pipeline (KTX2), building facades + interior mapping, roads with wear/decals, §2.3 water/wet, §2.4 grass/rocks | CBD + Fairview + Matsapha screenshot review |
| **M3** | Density & people | §2.6 clutter kits per district, §2.7 crowds with animation library, §3.1–3.3 hero landmarks | "empty street" metric: ≥ N props per 100 m of street |
| **M4** | On foot | §4.1 controller, animations, enter/exit cars, ragdoll, camera | walk the CBD, get in/out of any car, fall, swim |
| **M5** | Combat & police | §4.2, §4.3 | a 3-star chase escapable; combat loop works with controller + touch |
| **M6** | Living city | §4.5 AI v2, §4.9 time/weather/wildlife, §3.4–3.9 remaining districts | 30-minute soak test, no stuck AI, no errors |
| **M7** | Vehicles v2 | §4.4 damage, new classes (bikes, boats, aircraft), higher-detail models | crash gallery screenshots; aircraft fly |
| **M8** | Missions & story | §4.6 framework, first act (10 missions), cutscenes, save system §4.13 | play-through of act 1 |
| **M9** | Economy, phone, creator | §4.7, §4.8, §4.11 | buy clothes, a car, a safehouse; phone usable |
| **M10** | Audio & radio | §4.10 | blind listen test |
| **M11** | Online v2 | §4.14 | 4-player session |
| **M12** | Acts 2–3, heists, polish | story completion, balancing, accessibility, performance tuning on devices | full play-through |

Release after every milestone (`package.json` version bump → PR → merge → Release workflow; README links use `releases/latest`).

---------------------------------------------------------------------------------------------------------------------------------

## 8. GTA VI parity checklist (from public information, Dec 2026 — tick `[x]` when shipped)
Source: Wikipedia "Grand Theft Auto VI" + rockstargames.com/VI (released 19 Nov 2026, PS5/Xbox Series, RAGE engine).
Items marked (r) are reported/summarised, not verified verbatim.

**Protagonists & character**
- [ ] Two playable protagonists (Jason & Lucia → ours: two Eswatini leads), switch or play together in free roam — M8
- [ ] Relationship system influenced by player actions (hold hands, embrace, trust) — M8
- [ ] Appearance: hair, clothes, accessories; weight gain/loss from eating/exercise; tiredness shows on face — M9
**Missions & structure**
- [ ] Chapters (GTA VI: 5 chapters, 93 missions, ~50–60 h story); ours: 3 acts first, then expand — M8/M12
- [ ] Multiple endings from choices; final mission replayable for other endings — M12
- [ ] Heists with set-ups, deliveries/recoveries, rival gangs, camp-like safehouses (r) — M8
**Open-world activities**
- [ ] Skydiving, wrestling, basketball, exercising/gym, kayaking, fishing, scuba diving — M6/M9 (local: football, river kayaking, fishing at dams, hiking Sibebe)
- [ ] Birdwatching as an activity (rich bird species) — M6
- [ ] Random unpredictable encounters & hidden interactions — M6
- [ ] Rob establishments (shops, spazas, fuel stations), steal vehicles, fight NPCs — M5
**Police & reputation**
- [ ] Wanted stars; police do NOT converge instantly — they search using a **Heat** description: appearance, vehicle, whether done with partner — M5
- [ ] Evade by changing look/vehicle, splitting up, planning ahead — M5
- [ ] **Criminal Profile** reputation per character (Professional → Hardened → Violent → Psycho → Irredeemable) changes consequences & NPC reactions — M5/M8
- [ ] Statewide manhunts, frozen bank accounts, lethal response to high-profile surrender (r) — M8
**Combat**
- [ ] Weapon wheel; loadout limited (2 primaries + 2 sidearms), rest stored in your vehicle (r) — M5
- [ ] No guns in some venues (nightclubs) (r) — M5
**World**
- [ ] Enterable buildings, multi-floor via lifts (many, not all) — M9+ (start: shops, bank, police, safehouses, mall, hospital, tavern)
- [ ] Land / sea / air travel (plane crosses map ~2× faster than car) — M7
- [ ] Dense, varied crowds; "no background characters" — NPC traits by district and by how you treated them (r) — M3/M6
- [ ] Localised rain, persistent puddles, storms, rainbows, volumetric clouds (r) — M1/M2/M6
**Phone & media**
- [ ] Social app (Snapmatic-style parody of TikTok/Instagram), NPCs filming you — M9
- [ ] Phone podcasts/music outside the car (r) — M9/M10
**Audio**
- [ ] Licensed-style radio + score; talk radio (ours: CC/royalty-free + TTS DJs) — M10
**Online**
- [ ] (Reported only for GTA VI) online mode — ours exists in basic form; v2 in M11

## 9. Session protocol
1. Read `CLAUDE.md`, then `docs/CONTINUE.md` (**Next** list), then the milestone section here.
2. Work in small verified stages; after each: `npx ng build`, `node scripts/physics_test.mjs`, a `scripts/shots/` screenshot check.
3. Commit + push to the session's branch after every stage; update `docs/CONTINUE.md` (Done / Next / Notes).
4. At milestone end: bump version (package.json, package-lock lines 3 & 9, android/app/build.gradle versionCode), HANDOFF.md entry,
   ask the owner to merge + run the Release workflow (`tag` = vX.Y.Z) unless push access to main exists.
