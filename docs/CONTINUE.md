# CONTINUE — live status (update every session)

**Plan:** `docs/GTA6_PLAN.md` · **Version:** 0.8.0 on branch (M0, M1, M2 part, M4 v1, M5 v1, M8 v1, M9 phone v1). Release pending owner go-ahead: PR → main, Release tag v0.8.0

## Done
- v0.6.1: car-within-a-car fix, lamps, hitboxes, cameras, tree handoff, permanent `releases/latest` download links.
- **M0 complete** (pushed): ped collision + knockdown (`scripts/shots/ped-hit.js`); render interpolation + uncapped fps (`App.fpsCap`, 0 = uncapped);
  CarFactory placeholder deleted; `colliders()` API removed, race AI avoids traffic `CarBody` boxes. `?bench` hook already existed.
- **M1 lighting** (built, screenshot-verified, pushed in 7e6c111):
  `sun.ts` real solar position for Manzini (NOAA eqs, verified sunrise ~05:00 / sunset ~18:40 in Dec) + atmospheric sun colour;
  `sky.ts` Preetham sky (three `Sky` shader) with lit clouds, stars, moon, twilight glow, overcast greying, dark ground below horizon;
  sky PMREM is the only ambient (hemi + rim lights removed); AgX tone mapping + auto-exposure (wall-clock adaptation);
  `height-fog.ts` analytic height fog patched into three's fog chunks (Fog carrier: near = density, far = falloff);
  `post-stack.ts` per tier: LOW none, MED OutputPass + LUT grade, HIGH + GTAO half-res + SMAA, ULTRA GTAO full-res;
  procedural 3D-LUT grades per time of day/weather; `shadow-rig.ts` CSM (HIGH 3, ULTRA 4 cascades, 600 m); new ULTRA tier.
  Checks: `scripts/shots/times-of-day.js`, `scripts/shots/tiers.js`.

- **M2 (partial, 53fbc4d):** wet surfaces + puddles + rain ripples (`lamp-light.ts`), bloom, interior-mapped windows (`city-builder.ts`),
  instanced grass (`grass.ts`), water material (`water.ts`), fog normalised to local ground. Checks: `rain.js`, `grass.js`.
- **M4 v1 (on foot):** `game/on-foot.ts` capsule controller (walk / Shift sprint with stamina / Space jump, steps, ledges, fall damage,
  run over by cars, health regen to 50 %, WASTED -> back to car), `CollisionWorld.pushCircle`, V-Me avatar with walk cycle;
  E (pad Triangle tap; hold = reset) exits on the RHD driver side / re-enters / carjacks the nearest traffic car (`RoadTraffic.take`);
  world, traffic, people, weather and shadows follow `SceneManager.focus`. On-foot HUD. Check: `scripts/shots/on-foot.js`.
- **M5 v1 (combat + police):** pistol (left click / Z / pad R1 on foot): tracer, muzzle flash, `AudioService.playShot`; people drop
  (`Pedestrians.shoot`), witnesses panic. `graphics/police.ts`: witnessed crimes (carjack, run-over, shots, shooting people/police,
  ramming police) raise 1-5 stars; units spawn out of sight, route over the road graph, close in and ram; rammed/shot units stall
  and drop out; out of sight long enough = lose a star; standing still beside a unit = BUSTED. Stars HUD + siren. Units route from just ahead (no U-turns), skip absurd detours, respawn when wedged.
  Checks: `bust.js` (fast), `police.js` (full chase, very slow headless).
- **M8 v1 (missions) + M9 groundwork:** `game/missions.ts` data-driven missions (goto / carjack / wanted / clear steps, per-step
  timers, fail on WASTED/BUSTED/timeout, beacons, GPS to the target, objective HUD, Enter / pad Cross to accept); Act I chain:
  Kombi Rush -> Borrowed Wheels -> Feel the Heat. `services/progress.service.ts`: autosave (30 s + page hide; `?fresh` skips restore)
  of position, car, clock, cash/bank, stats; fines, hospital bills, race prizes, mission rewards; cash on HUD. Check: `missions.js`.
- **M9 phone v1:** `components/phone` (U): jobs (mark mission on GPS), GPS to places, bank (deposit/withdraw), stats, save/load slots.
  Check: `phone.js`. Help screen lists all new controls.

- **M4/M5 v2 (partial):** crouch (C, slower + tighter spread), swimming (`WorldBuilder.waterAt`, floats at the surface away from banks),
  weapon system `game/weapons.ts` (fists, pistol, SMG, shotgun, rifle: mags, reserve ammo, reload R, auto fire, digit keys / wheel / pad L1),
  phone **shop** (buy guns + ammo), weapon in HUD, officers return fire from 2 stars (3 vs cars). Check: `weapons.js`.

- **M6 v1:** `graphics/wildlife.ts` cows/goats (scatter from fast cars + runners, road-kill), daytime bird flocks; traffic crawls for sirens;
  people run from gunfire. Checks: `wildlife.js`, `soak.js <minutes>` (long run: errors / NaN / heap).
- **M7 v1:** `graphics/car-damage.ts` vertex crush at the impact point, health + power loss, smoke <50 %, fire <20 %, wreck -> bill + tow;
  phone Mechanic repairs. Check: `damage.js`.
- **M10 v1:** `services/radio.service.ts` three generative stations (Backslash), DJ lines via speech synthesis; ambience (birds, crickets,
  crowd murmur) in `AudioService.ambientTick`. Check: `radio.js`.

## Physics v2 (done)
- Tyres: thermal model (grip window 92 C), wear, punctures (crash / overheated bald tyre), wet-road grip + aquaplaning, water (lake bed, buoyancy, drag, flooded engine + tow), wind (gusts scale with wetness). Tests: scripts/physics_test.mjs tail ("tyre + environment physics"), scripts/shots/ford.js. Mechanic (phone) fits new tyres.

- Props: bins/bollards/benches/crates/signs/stalls are knocked loose by cars and runners (rigid bodies: gravity, bounce, friction, spin, settle); scripts/shots/props.js.

- Brake fade (discs >450 C lose up to 40%), alignment pull from crash damage (steering bias); tests added.

- Trailer (Digit8): hitch physics (swing, wag, jackknife) + towed mass; test in physics suite.

- M7 train (graphics/train.ts): loco + 6 wagons shuttle along the longest in-bounds real rail line at 14 m/s, solid for cars (ids 9000+, mass 400 t, ignored by hit routing). Tested scripts/shots/train.js (moves, wagons visible). Not yet: horn audio, crossing gates, rideable/driveable train, crash damage to the car from the train.
- M9 shops in the world: on foot within 18 m of a mall/market/supermarket/clothes/hairdresser POI, E opens the Style app. Tested scripts/shots/shopfront.js. POI list now includes hotels, attractions, cinema, casino etc. (build_world KEEP) and map labels cover the whole map (max 130). Shops are not enterable interiors.
- Map now includes Mbabane (snaps mbabane, mantenga, happy_valley, mlilwane); hero landmarks for Lobamba/Ezulwini/Malkerns/Mbabane/Mantenga/Happy Valley/Mlilwane in landmarks.ts (not yet seen up close); Act VI missions capital/tour/casino (untested end to end). World assets now 42 MB (was 15): needs a load-time/memory check on a phone.
- MAP EXTENDED west to Lobamba/Ezulwini/Malkerns (bounds x -28500..6500, z -23500..5500; was 17x12 km, now 35x29 km incl. Mbabane) by changing the 4 script bounds and rebuilding from data/ (README has the chain). Tested scripts/shots/west.js: roads, buildings, terrain, minimap OK at all 3 towns; physics suite and Act IV start still pass. Not done: Ezulwini landmarks/resorts, Mbabane (further NW, still out), traffic/ped density tuning out there, perf not measured on a real GPU. Act V missions (valley, pine) added, untested end to end.
- M7 quad (quad-boma, kart body with 0.3 m wheels, AWD) + pedal bike (bike-pedal, moto body, weak engine) added to cars.ts. Verified: select + ride (HUD 28 km/h, screenshot). Placeholder look: quad reuses kart mesh; bicycle reuses motorbike mesh (no pedals/rider). rideall.js position readout is stale after chooseCar (veh ref), use HUD/screenshot.
- M6 overtaking: traffic stuck >3 s behind a car <80% of its cruise speed on a road >=5.5 m wide pulls out 3.1 m, passes if no oncoming/crossing car (laneClear), tucks back in. Tested scripts/shots/overtake.js (forced pair: out, pass, return). Lane changes for turns/junction lanes still not done.
- M8 Act IV (5 missions: scout, heist1 Night Shift, courier2, dive, finale2) added in missions.ts. Tested: places resolve, scout starts (scripts/shots/missions4.js). Steps not played end to end; still no real heist mechanics (crew/vault).
- M4 ragdoll-lite: knocked-down avatar tumbles while airborne/sliding, lies flat, then pushes up over last 0.7 s (on-foot.ts draw). Tested scripts/shots/ragdoll.js (get-up pitch 1.57->0). Not a joint ragdoll; peds are not ragdolled yet.
- M5 cover: crouch against wall/prop (within 20 cm) = inCover, hurt() x0.35, HUD shows COVER. Tested scripts/shots/cover.js. No cover-to-cover moves/blind fire yet.
- M4 vault/mantle (on-foot.ts): jump into a ledge = vault (vaults++), blocked wall-high step + jump + W = mantle (climbs++). Tested: scripts/shots/vault.js (1.6 m ledge reached, vaults=1; mantle branch itself untested).
- CIVIL phase 1+2 DONE (docs/CIVIL_PLAN.md §0b): designed vertical profile `y[]` per road (scripts/road_profile.py, exact grade envelope, bridge decks <= 7.5 %, overpass clearance vs solved lower road), terrain conformed to roads in height.bin, client reads y[] (WorldBuilder.roadY, DATUM 610) for physics, mesh, clearance volume, traffic. Audit gate green (0 over limit, was 596 stretches > 30 %, worst 134 %). Acceptance: scripts/shots/bridge_drive.js (drive every bridge at 60 km/h). roads.json now 10.5 MB raw / 3.8 MB gzip (densified to 10 m). Not done: phase 3 (piers/abutments from the solved profile; bridge-builder still uses its old layout), 4-6, superelevation, cross-fall.
- All people are V-Me now: pedestrians beyond the 8 animated characters (4 on phones) were box-and-sphere figures; now each of 8 V-Me looks is baked once (CPU-skinned, arms down) into an instanced crowd mesh ('vme-crowd'), knocked-down peds tilt that body. Player ragdoll-lite and swimming use the V-Me body instead of the capsule (capsule only until the model loads). Tested scripts/shots/crowd.js (0 box figures, crowd + player V-Me). Not done: far crowd has no leg swing; real-GPU cost of ~48 instanced full-res bodies unmeasured (LOD/decimation may be needed on phones).
- PLAYER HOMES (graphics/homes.ts, V-Me-style data tables): 8 unique enterable houses, one per town (Manzini townhouse, Matsapha cottage, Kwaluseni family house with fence, Malkerns farmhouse with porch + fireplace, Ezulwini pool villa, Mbabane hillside mono-pitch, Mantenga thatched lodge, Lobamba rondavel homestead). Real door/window openings, animated doors, furnished rooms, roof cut away inside, locked front door (collider toggle CollisionWorld.setPolyActive) until bought in the phone Estate app (ids home-*; heal on entry). Tested: scripts/shots/homes.js (exterior + plan of all 8), homes_enter.js (locked, then buy + walk in + heal, via the real W key). Not done: single-storey only (no stairs), no sleep/time skip, wall-only windows (no breakable glass), interiors unlit at night except one point light, Lobamba huts' door swing direction unchecked visually.
- AUTOSAVE (progress.service autosave signal, default ON, persisted 'shesha.autosave'): ON = every 30 s + mission pass + page hide + car change; OFF = only manual: key O inside an owned home (GTA IV style) or phone Saves app "Save now" (GTA V style). Tested scripts/shots/autosave.js.
- v0.8.1 released (see releases). Bridge drive test covered ~30 of 109 bridges (all drivable ones passed; #10 Ben Dunn St is a test false positive at a bridge-over-road).
- v0.8.2: far V-Me crowd walks (3 baked poses per look); train horn (two-tone, 25 s cooldown, plays within 120 m; not yet heard on a real device); sleep at an owned home (O at night = 07:00, heal, save); GeoBuf geometry compacted (8-bit normals/colours, 16-bit indices): headless JS heap 1.87 -> 1.49 GB, no visual change. Memory probe: scripts/shots/memory.js (street 564 MB, road 178, terrain 155 are CPU copies of chunks never yet drawn: next step = build street/road chunks lazily by distance like city-builder, or drop the CPU copy by uploading once).
- Level-crossing booms (train.ts buildGates): crossings on the train's line get hinged striped booms + flashing red lamps; they lower while any wagon is within 55 m and rise after. Tested scripts/shots/crossing.js (arms 0.35 down with the train 20 m away, 1.31 up when far). Booms are visual only (cars can drive through a lowered boom), no bell audio, traffic AI does not stop for them. Unreleased (after v0.8.2).
## Next
1. Owner: PR branch → main and run Release with tag `v0.8.0` (version already bumped: package.json, lock, gradle versionCode 9).
2. M1 polish: noon still slightly flat (consider ACES vs AgX A/B), golden-hour grade stronger; real-device perf numbers vs §2.9.
3. M2 rest: rocks, more vegetation species, KTX2 PBR sets. (Road wear done: world-space patches/cracks/oil on asphalt via `userData.wear`.)
4. M4 v3: climb/vault, ragdoll + get-up, foot IK, door animation.
5. M5 v3 (wheel done: hold Tab): cover. (Helicopter at 4+ stars done: searchlight, keeps player seen within 160 m; scripts/shots/heli.js.)
6. M8 v2: Acts II+III added (+3 speed/boat/air side jobs; 13 missions); still: 30+ more missions, save-slot UI (slots 1-2 exist in the service), checkpoints.
7. M7 v2: speedboat done (Digit9 near water; WorldBuilder.nearestWater; sailing verified on a dam, going ashore untested), light aircraft done (Digit0 near the airport; arcade flight, take-off + landing, crash respawn; headless: took off and climbed, crash + respawn verified, clean landing untested), motorbikes done (Ndlovu 250, Mamba 600, class Bike; no lean animation yet); still: bicycles, quads, boats, aircraft, trains, buses, ownership/garage, tyre bursts.
8. M9: phone car dealer + ownership done (progress.owned persisted); still: clothes/barber shops, properties, character creator, social feed.
9b. M9: properties (rent) + social feed done.
10b. M6: ambulances, fire trucks and refuse lorries now drive in traffic.
10c. M4: stolen cars now keep their body model (catalogue match by generated kind).
10d. M12 accessibility: text size, high contrast, colour-vision filter, reduce camera motion (Help screen, F1).
10e. M10: siren doppler (nearest unit closing speed shifts pitch).
10f. M3: hero landmarks (7 districts, placed beside snaps; visual check from the street still to do).
10g. M6: pedestrian density follows the clock (rush hour busy, night 20%); slots beyond the count are skipped (debug peds() still lists them as active).
10h. M8: mission intro letterbox cutscene with giver + briefing (no camera tracks yet).
10i. M9: V-Me character creator + barber/clothes pricing (phone Style app; body, skin, hair, clothes; persisted in saves). Clothes tint looks muted on some bodies: tune tint strength.
11. Then M6 living city, M7 vehicles v2, M8 missions/save, M9 economy/phone, M10 audio, M11 online, M12 polish.

## Notes
- M3 v1 street clutter ~8-9 props/100 m verified; 8-min soak: 0 errors, heap stable.
- Downed people draw as the simple figure (V-Me avatar returns when upright); avatar ragdoll pose = later polish. Traffic knocks people down but feels no impulse.
- Local test builds 404 on `/sw.js`: generated only at release by `scripts/gen-sw.mjs` (not a bug).
- Headless (swiftshader) runs at a few fps: compare states, not timings. Debug: `__shesha.exposure()` → [current, target].
- Poly Haven API + itch.io (Quaternius) reachable; Kenney/poly.pizza blocked. gltf-transform: `npx @gltf-transform/cli`.
- Pushes go through the repo redirect to `gee-highness/shesha`.

## Crossing traffic stop (unreleased)
- Done: Train.stopDistance() + RoadTraffic.extraStop: AI cars brake for lowered booms. Builds clean; NOT yet verified in-game.
- VERIFIED (scripts/shots/crossing_block.js): booms lower, collider blocks the player car (stops 2 m short of the arm), AI stopDistance = 18 m; bell audio (AudioService.playCrossingBell, 0.55 s ding while a gate is down within 200 m) added, not heard on a device.
- v1 work now follows docs/V1_PLAN.md (B -> A -> C ...). B5 DONE: real quad (fenders, racks, bar, rider) and bicycle (frame, fork, cranks, rider) models in car-gen.ts, screenshot-checked (scripts/shots/bikes.js); pedals do not animate. Next: B4 boat/plane landing tests, B6 dealer check, then A (perf/memory) + CI.

## v1.0.0 plan
See docs/V1_PLAN.md (workstreams A-I, release train v0.8.3 to v1.0.0). Start with B (crossings) then A (perf/memory) + CI.

- OWNER AUTHORISATION: merge everything to main when the v1 plan is done (merge only; release tag still needs a separate ask).
