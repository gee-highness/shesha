# SHESHA — full project status and to-do (2026-12-09, v0.8.2 + unreleased crossing work)

Legend: `[x]` done and tested · `[~]` built, partly tested or v1 only · `[ ]` missing.
Plan of record: `docs/GTA6_PLAN.md`; live log: `docs/CONTINUE.md`; civil works: `docs/CIVIL_PLAN.md`.

## 0. Snapshot
- Stack: Angular + three.js r187, Capacitor (Android), Electron (Windows/Linux). ~16 k lines in `src`, 221 commits, 126 MB assets.
- World: real Manzini ↔ Mbabane corridor, 35 × 29 km, 109 bridges, 8 towns, roads with a solved vertical profile.
- Content: 23 missions (Acts I–VI), ~45 vehicles, 8 enterable homes, 5 weapons, 3 radio stations, phone with 10+ apps.
- Releases: v0.8.0, v0.8.1, v0.8.2 published with Windows installers. After v0.8.2 (unreleased): level-crossing booms, traffic stops for booms.
- Tests: physics suite (`scripts/physics_test.mjs`), 50+ headless screenshot/behaviour scripts in `scripts/shots/`, road audit gate.
- Biggest honest gaps: **no real-device performance/memory numbers**, ~1 GB of unused CPU geometry in the headless profile,
  mission content is thin (23 of a planned 40–93), several systems are v1 only.

---------------------------------------------------------------------------------------------------------------------------------
## 1. Rendering and look (M1–M3)
- [x] Real solar position, Preetham sky, clouds, stars, moon, PMREM ambient, AgX tone map + auto exposure
- [x] Height fog, LUT grade per time/weather, CSM shadows (HIGH 3 / ULTRA 4 cascades), GTAO + SMAA, bloom, quality tiers (LOW–ULTRA)
- [x] Wet roads, puddles, rain ripples, interior-mapped windows, instanced grass, water material, road wear
- [x] Street clutter (~8–9 props / 100 m), hero landmarks for 7 districts, V-Me crowds
- [~] Noon still flat; golden hour grade weak (A/B ACES vs AgX)
- [ ] KTX2 PBR texture sets, rocks, more vegetation species
- [ ] WebGPU path (optional)
- [ ] Landmarks seen up close from street level (never reviewed)
- [ ] Per-tier frame-budget measurement on a real mid phone and a real desktop GPU (**never done**)

## 2. World and civil works
- [x] Roads/buildings/terrain from OSM + DEM, map extended west to Lobamba/Ezulwini/Malkerns/Mbabane
- [x] Vertical alignment solver, grade-limited roads, bridge decks ≤ 7.5 %, overpass clearance, terrain conformed (audit gate green)
- [x] Level-crossing booms with flashing lamps (visual)
- [~] Bridge drive test covers ~30 of 109 bridges (all drivable ones passed; #10 Ben Dunn St false positive)
- [ ] Bridge structures v2: piers, abutments, approach slabs, parapets, culverts (CIVIL phase 3)
- [ ] Junction platforms, sight triangles, roundabout cross-fall (phase 4)
- [ ] Footways / steps / ramps / drainage visuals (phase 5)
- [ ] Superelevation, camber, design-speed signage feeding traffic AI (phase 6)
- [ ] Ezulwini resorts, Mbabane landmarks; traffic/ped density tuning in the west
- [ ] Remaining districts in GTA6_PLAN §3.4–3.9 beyond landmarks

## 3. Player on foot (M4)
- [x] Capsule controller, sprint/stamina, jump, crouch, swim, fall damage, run-over, vault/mantle, enter/exit/carjack
- [x] V-Me animated avatar, ragdoll-lite get-up
- [ ] Foot IK, look-at IK, turn-in-place, 8-way strafe animations
- [ ] Ladders, climbing beyond mantle, joint ragdoll (Rapier), first-person camera option
- [ ] Passengers, being thrown from a car in crashes

## 4. Combat and police (M5)
- [x] 5 weapons, reload, ammo, weapon wheel (hold Tab), shop, cover (crouch-to-wall), 1–5 stars, witnesses, helicopter, bust
- [ ] Cover-to-cover moves, blind fire, takedowns/melee depth, throwables
- [ ] Heat description (appearance/vehicle search), Criminal Profile, evade by changing look/vehicle
- [ ] Roadblocks from junctions, PIT manoeuvres, tactical units, hiding/search cones
- [ ] Robbing shops/spazas/fuel stations; no-gun venues; weapon loadout limits
- [ ] Drive-by shooting, tyre shooting

## 5. Vehicles (M7)
- [x] Raycast vehicle physics v2 (tyre thermals, wear, punctures, wet/aquaplaning, water, wind, brake fade, alignment pull, trailer)
- [x] Vertex crush damage, smoke/fire/wreck/tow, motorbikes, quad, bicycle, speedboat, light aircraft, train (horn, booms)
- [x] Car dealer, ownership, paint shop, tuning, mechanic
- [ ] Detachable bumpers/doors, broken glass, lights-out, explosion
- [ ] Bike lean animation, rider, pedals; real quad and bicycle models (currently placeholders)
- [ ] Helicopters, buses with passengers, rideable/robbable train, train-vs-car crash damage
- [ ] Garages/insurance/impound; plates (SD plates)
- [ ] Boats: going ashore untested; aircraft clean landing untested
- [ ] Crossing booms: bell audio, physical blocking, traffic stop **verified in-game**

## 6. Living city (M6)
- [x] Traffic on road graph, signals, overtaking, siren reaction, ambulance/fire/refuse, wildlife, bird flocks, rush-hour pedestrian density
- [x] All pedestrians are V-Me (8 animated near, baked walking crowd far)
- [ ] Lane changes at junctions / turns, kombi stops, road rage, AI crashes
- [ ] Pedestrian schedules, conversations, filming the player, fighting back, calling police
- [ ] Ambient events (market day, church, football, funerals, weddings), random encounters, hidden interactions
- [ ] Activities: fishing, kayaking, skydiving, hiking, gym, basketball, birdwatching, pool/darts
- [ ] Seasons, hail, lightning storms, valley mist, dust

## 7. Missions, story, saves (M8)
- [x] Mission framework (goto/carjack/wanted/clear/speed steps, timers, fail rules, beacons, GPS), intro letterbox
- [x] 23 missions across Acts I–VI (Acts IV–VI not played end to end)
- [x] Autosave (default on), manual save at home (O) or phone, 2 save slots, sleep at owned home
- [ ] **30+ more missions** (plan: 40–60; GTA VI: 93)
- [ ] Checkpoints / retry, mission replay
- [ ] Real heist mechanics (planning board, crew, loud/stealth, vault)
- [ ] Cutscenes with camera tracks + dialogue/subtitles (letterbox only now)
- [ ] Two protagonists with switching; relationship system; multiple endings
- [ ] Save-slot UI beyond 2 slots; cloud save; achievements
- [ ] Act IV–VI end-to-end playtest

## 8. Economy, phone, creator, property (M9)
- [x] Cash/bank, fines, prizes, shops (guns, cars, clothes/barber), character creator, phone (jobs, GPS, bank, stats, saves, shop, estate, style, social feed)
- [x] 8 enterable furnished homes, locked until bought, heal on entry
- [ ] Homes: stairs and second storeys, night lighting, breakable glass, Lobamba hut door check
- [ ] Enterable shops/bank/police/hospital/mall/tavern interiors; lifts
- [ ] Businesses with passive income; tattoo; weight/fitness; clothes tint tuning
- [ ] Phone: music/podcast app, NPC photos/viral clips

## 9. Audio and radio (M10)
- [x] Engine/tyre audio, siren doppler, ambience, 3 generative radio stations with TTS DJ, train horn
- [ ] Granular engine samples, collision layers, surface sounds
- [ ] Per-character dialogue voices, church singing, tavern music, rain on roofs
- [ ] Blind-listen review on real hardware (train horn never heard on a device)

## 10. Online (M11)
- [x] Basic shared rooms (peer transport, room hub, remote players)
- [ ] Jobs (races/deathmatch/co-op), crews, anti-cheat, 4-player session test

## 11. Polish, platform, release (M12)
- [x] Accessibility (text size, contrast, colour-vision, reduced motion), controller + touch + keyboard, Help screen
- [x] Release workflow: Windows installer, Linux, Android; `releases/latest` links
- [~] Memory: unvisited street/road/terrain chunks hold ~1 GB CPU geometry (street 564 MB, road 178, terrain 155). Next step: lazy-build by distance or drop CPU copy after upload
- [ ] Phone performance: crowd cost (~48 full-res bodies), LOD/decimation, bundle over budget (1.91 MB vs 1.50 MB)
- [ ] Android/iOS real-device test, load time on a phone (42 MB world + 126 MB assets)
- [ ] Automated CI running physics + road gate on every push
- [ ] Unit/e2e tests in the Angular test runner (none exist; only headless scripts)
- [ ] Sound/music licensing and CREDITS audit before store release

---------------------------------------------------------------------------------------------------------------------------------
## 12. Recommended order (highest value first)
1. **Verify and release** the crossing work (script, bell, boom collider) → v0.8.3.
2. **Real-device perf + memory pass** (lazy chunk build, crowd LOD). Nothing else matters if phones crash.
3. **Missions**: checkpoints/retry, then 10 missions per release until 40; play Acts IV–VI end to end.
4. **Bridge structures v2** (visual quality of 109 bridges) and the remaining 80 bridge drive tests.
5. **Police depth**: heat description, roadblocks, evade by changing look; shop robbery.
6. **Interiors v2**: stairs/second storeys, enterable shops, night lighting.
7. **Living city**: junction lane changes, schedules, activities (fishing, kayaking, football).
8. **Audio layers + dialogue/subtitles + cutscene camera tracks.**
9. **Two protagonists, heists, endings** (the large story features).
10. **Online v2**, KTX2 PBR, WebGPU, joint ragdolls, foot IK last.
