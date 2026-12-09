# SHESHA v1.0.0 — implementation plan (2026-12-09)

Scope: only what is needed to ship 1.0 (blockers + "should have"). Everything in `STATUS.md` marked post-1.0 is out
(two protagonists, online v2, KTX2/WebGPU, joint ragdolls, foot IK, seasons, activities, superelevation/drainage visuals).
Definition of done per task (from GTA6_PLAN §0): `npx ng build`, `node scripts/physics_test.mjs`, a `scripts/shots/` check
with screenshots/numbers looked at, commit + push, `docs/CONTINUE.md` updated. Never model identifiers in commits.

## 0. Release train
| Release | Theme | Gate |
|---|---|---|
| v0.8.3 | Crossings finished + CI | crossing script passes; CI green on push |
| v0.9.0 | Performance & memory | owner device numbers inside budget (§A) |
| v0.9.1 | Missions framework v2 (checkpoints, cutscenes, subtitles) | Act I replays from checkpoint |
| v0.9.2 | Story content (40 missions, ending, heists) | bot/owner play-through Acts I–VI |
| v0.9.3 | World quality (bridges v2, 109-bridge drive test) | audit + drive gate 100 % |
| v0.9.4 | Police + city depth, interiors v2 | police/shop scripts pass |
| v0.9.5 | Audio, polish, store hygiene | 30-min device soak, 0 errors |
| **v1.0.0** | Release candidate | all §H gates ticked |

Owner-dependent steps (marked **[OWNER]**): anything needing a real phone / GPU / listening. I cannot run those; the in-game
benchmark (`B` key or `?bench`) already writes a JSON report the owner can send back.

---------------------------------------------------------------------------------------------------------------------------------
## A. Performance and memory (blocker #1, #2) — v0.9.0
Budgets (GTA6_PLAN §2.9, to be confirmed by measurement): phone LOW/MED p95 ≤ 20 ms (≥ 45 fps); desktop HIGH p95 ≤ 16.6 ms;
JS heap ≤ 700 MB on phone, load to playable ≤ 25 s on mid phone.
1. **Baseline** [OWNER]: run `?bench` on (a) mid Android phone (Redmi Note 13 class) LOW + MED, (b) Windows desktop HIGH + ULTRA.
   Send JSON + `__shesha.breakdown()` + heap. Record in `docs/PERF.md`. (Until then use headless relative numbers only.)
2. **Lazy chunk build** (`world-builder.ts` chunkOf/buildRoads, `street-builder.ts`, `city-builder.ts` pattern):
   - Keep only compact source data (typed arrays) per cell; build the `GeoBuf`/mesh when a cell first enters the stream radius,
     dispose + drop CPU copy when `unregisterChunk` far behind (hysteresis 1.5×).
   - Build budget: ≤ 3 ms/frame via a queue sorted by distance (no hitches); pre-warm the ring around spawn during load.
   - Roads: split `buildRoads` into per-cell jobs from `roads.json` index; physics `roadSurface` must stay data-driven (not mesh).
   - Gate: `scripts/shots/memory.js` heap ≤ 55 % of today (1.49 GB headless → ≤ 800 MB); drive 3 km, no pop-in holes (screenshot), 0 errors.
3. **Free upload copies**: after GPU upload set `geometry.attributes.*.array = null` via `onUploadCallback` where nothing reads CPU data
   (check collision/raycast users first); trees/instanced meshes keep matrices only.
4. **Crowd / avatar cost**: LOD for V-Me (4 phone / 8 desktop animated; baked crowd decimated 50 % beyond 40 m; cap total crowd bodies per tier).
   Gate: bench p95 delta ≤ 1.5 ms with 48 peds.
5. **Load time**: measure `scripts/shots/loadtime.js`; stream `roads.json` (3.8 MB gz) and buildings in chunks, texture mip/size by tier
   (LOW uses half-res textures; `scripts/optimize_textures.py` exists), lazy-load model GLBs after first frame.
6. **Bundle budget**: lazy-route phone, photo-mode, tuning, multiplayer, pipeline-modal components (`loadComponent`), split three.js addons;
   target initial ≤ 1.5 MB (now 1.91). Gate: `ng build` no budget warning.
7. **Tier auto-select**: `AUTO` picks tier from first 5 s of frame times (+ `navigator.deviceMemory`); never starts ULTRA on phones.
8. **Thermal/battery**: 30 fps cap option for phones; pause sim when tab hidden. [OWNER] 15-min battery/thermal check.

## B. Crossings, vehicles loose ends — v0.8.3
1. Verify traffic stops for booms: extend `scripts/shots/crossing.js` (spawn AI car 40 m before a gate with the train due; assert speed → 0
   inside the stop distance, resumes after boom rises).
2. Bell audio: `AudioService.playCrossingBell(dist)` loops while gate `closed`, doppler-free, distance-attenuated.
3. Boom collider: thin box collider on the road lane, active only while lowered; the player car stops (no tunnelling); break-through
   option = snaps boom (small fine + `crime` flag none). Test with player car at 60 km/h.
4. Boat: land on bank (swim/exit) and aircraft clean landing — scripted tests `boat.js`, `plane.js` extended; fix findings.
5. Replace placeholder quad and bicycle meshes with proper procedural models (`car-gen.ts` additions: quad body, bicycle frame/wheels/rider
   pose, pedals animate with speed). Gate: `rideall.js` screenshots.
6. Phone/UI: confirm every `STATUS` "built" vehicle is selectable from the dealer; fix any that are not.

## C. Mission framework v2 + cutscenes — v0.9.1
Files: `game/missions.ts` (Step/MissionDef), `app.ts` hooks, `components/hud`, new `game/cutscene.ts`, `progress.service.ts`.
1. **Checkpoints/retry**: `checkpoint` field per step (auto after each completed step + explicit); on fail/WASTED/BUSTED show
   Retry / Quit; retry restores position, car (respawn same model), wanted level, weapons, clock, cash delta. Persist in save.
   Gate: `missions.js` fails on purpose, retries, resumes mid-mission, finishes.
2. **New step kinds** needed by the content: `escort`/`follow` (keep distance to a moving NPC car), `deliver` (carry item to place),
   `survive` (timer + waves), `kill` (named targets), `stealth` (don't exceed detection), `wait`/`dialogue`, `chase` (catch/lose car),
   `race` (reuse race.ts), `heist` (see D). Every kind: HUD text, GPS beacon, fail rules, unit script.
3. **Cutscene system** (`cutscene.ts`): camera tracks (keyframes: pos/look/fov/time, spline), actor tracks (V-Me avatars with walk/idle/gesture
   poses, car moves), fades, letterbox, skip (hold), subtitles. Data-driven in mission files; 20+ scripted shots needed for story beats.
4. **Subtitles/dialogue**: speaker names, timed lines, size follows accessibility setting; TTS voice per character (existing
   `speechSynthesis` use in radio) with distinct pitch/rate per character; always-on subtitles toggle. Gate: `a11y.js` + screenshot.
5. **Save**: mission state v2 in save (current step, checkpoint, completed set, replay unlocks); migration of old saves (`progress.service`).
6. **Replay + stats**: replay any completed mission from phone Jobs (no reward repeat); gold-medal style optional bonus (time/no-damage).

## D. Story content and heists — v0.9.2
Target: **40 missions in 6 acts + finale + ending + epilogue** (23 exist). Authoring rules: each mission ≥ 3 steps, uses ≥ 1 of the new step
kinds, has a cutscene intro, dialogue, a fail reason, a checkpoint, and a reward scaled by `act`.
1. **Story bible** (`docs/STORY.md`): premise (Eswatini corridor crew, rise from Manzini kombi rank to the Mbabane finale), 6–8 named
   characters + voices, acts, mission list with beats/places/step kinds, ending(s) (1 canonical ending; optional 2nd branch deferred).
2. **Missions 24–40** (17 new): 3–4 per act in Acts II–VI, plus finale chain; each gated by `after` ids and optionally phone contact.
3. **Heist mechanics v1** (`game/heist.ts`): planning board (phone app): choose approach (loud / quiet), crew (2–3 contacts with cut + skill),
   set-up missions (steal van, scout, disable alarm); execution: alarm/detection meter (quiet), timer + police response delay (loud),
   vault interaction (hold E, progress bar), loot carry + escape; payout = take − crew cuts. Two heists (Night Shift = Act IV,
   Finale = Act VI). Gate: `heist.js` scripted run both approaches.
4. **Existing Acts IV–VI**: write bot play-through scripts (`scripts/shots/playthrough.js`): teleports along each step via
   `__shesha` hooks, forces step completion by performing the real action (drive/carjack/shoot), asserts mission passes and no stuck states.
   Fix every blocker found. [OWNER] manual full play-through once (~3 h) with notes → bug list.
5. **Balance**: reward/price curves (`docs/BALANCE.md`): total story income vs property/car/gun prices; wanted difficulty by act.
6. **Ending + credits**: end-game screen, post-game free roam flag, credits scroll (names, asset licences from `CREDITS.txt`).
7. **Side content (cheap, high value)**: 3 repeatable jobs (taxi, delivery, towing) using existing step kinds; 5 stunt jumps; 20 collectibles.

## E. World quality — v0.9.3
1. **Bridge structures v2** (CIVIL phase 3; `bridge-builder.ts`): from the solved `y[]` build per bridge: girders (span ≤ 35 m, multi-span),
   piers ≤ 30 m (not in carriageway / river centre; 0.8–1.5 m columns + cross-head), abutments + 6 m approach slabs + wing walls,
   H2 concrete parapets 0.9–1.0 m (rail 1.1 m on footbridges), expansion joints, deck depth ≈ span/20. Collision unchanged (deck from `y[]`).
   Culverts where a stream crosses a road without a mapped bridge. LOD/instancing: share pier/parapet geometry.
   Gate: screenshots of 6 representative bridges (river, road-over-road, rail, long, short, curved); build time +≤ 10 %.
2. **Drive test all 109 bridges** (`bridge_drive.js bridges.json`, batches of 20 in headless): fix #10 false positive (compare against
   the topmost surface that is under the car footprint) and any real failures. Gate: 109/109 pass or documented skip.
3. **Junction platforms + sight triangles** (CIVIL phase 4): last 20 m ≤ 4 % flatten pass in `road_profile.py`; clear props/trees from
   sight triangles; roundabout 1–2 % outward fall visual. Audit gate extended.
4. **Footway minimum**: footways/steps with handrails at stairs and bridges; kerb ramps 1:12 at crossings (visual + on-foot STEP_UP check).
5. **Landmark review**: street-level screenshots of 7 hero districts, fix floating/intersecting assets; Ezulwini/Mbabane minimal landmarks.
6. **West density**: tune traffic/ped counts in Lobamba–Mbabane (soak + perf at the far end of the map).
7. Lighting polish: noon flatness (ACES vs AgX A/B screenshots), stronger golden-hour grade.

## F. Police, city, interiors — v0.9.4
1. **Police depth** (`police.ts`): 
   - Heat description: witnesses report appearance + vehicle + last seen; police search toward last known position with vision cones.
   - Evade: changing car/clothes/hair/colour (paint shop) clears recognition after 20 s out of sight; hide in interiors/garage.
   - Roadblocks at graph junctions ahead of the player's route (3 stars+), spike strips (burst tyres via existing puncture model),
     PIT/boxing-in, tactical unit at 5.
   - Criminal profile light: counters (kills, chases) → reputation label shown in phone Stats; affects fines only (1.0 scope).
   Gate: `police.js` (headless, slow) + new `evade.js` (change car → star drops), `roadblock.js` extended.
2. **Shop robbery**: spaza/fuel/clothes shops: draw gun inside 8 m of counter → clerk hands cash, alarm after delay, witnesses → stars;
   `rob.js`. No-gun venues (tavern/club): entering armed → security ejects / wanted.
3. **Weapon loadout limit** (2 long + 2 sidearm; rest stored in car). Drive-by + tyre shooting (raycast tyre hit → `puncture`).
4. **Interiors v2** (`homes.ts` + new `shop-interiors.ts`): stairs + second storey for 3 homes (Fairview-style, pool villa, hillside),
   interior night lighting (baked emissive + 2–4 point lights, window glow), breakable glass optional → defer; Lobamba door swing fix.
   Enterable shops: bank, police station, hospital (heal), spaza, clothes, tavern (6 shells from one data-driven room kit; reuse homes
   mesher). Gate: `homes_enter.js` + `shops_enter.js`.
5. **City**: lane changes at junction turns (road-traffic.ts: pick lane by next turn, indicators), kombi stops to load/unload, AI minor
   crashes, pedestrian simple schedules (home→work→shop by clock), phone-filming reaction to crimes, call-police witness behaviour.
   Gate: `soak.js 30`: 0 errors, no stuck AI > 60 s (count metric), heap stable.

## G. Audio, polish, platform hygiene — v0.9.5
1. **Audio layers**: collision layers (metal/glass/plastic by impulse), surface sounds (asphalt/gravel/wet/grass), engine layering
   by RPM/load (procedural, no samples needed), rain-on-roof inside homes, crowd/church/tavern ambience by place+clock. [OWNER] listening test.
2. **Dialogue pass**: all mission dialogue voiced via TTS with per-character voices; fallback silent+subtitles when TTS unavailable.
3. **UX**: pause menu with map/legend, Retry/Quit flows, settings (quality, controls, subtitles, autosave), first-run tutorial
   (driving, on foot, phone), consistent touch/controller/keyboard prompts. Audit with `ui-ux-behaves` review pass; fix top issues.
4. **Accessibility** regression (`a11y.js`), colour-blind check on map/HUD icons.
5. **Error handling**: global error boundary → friendly message + autosave preserved; storage-full / private-mode paths tested.
6. **Licences**: audit every asset in `public/assets` + code deps; fill `CREDITS.txt`; remove anything non-CC0/owned; in-game credits screen.
7. **Store/platform**: Android (versionCode, icon, permissions, back button, orientation, immersive), Windows installer smoke, Linux
   AppImage smoke; PWA service worker version bump; README + help text + privacy/online note (peer connections, no data collection). [OWNER] install tests.

## H. Quality gates for 1.0.0 (all must be ticked)
- [ ] CI (`.github/workflows/ci.yml`): `npm ci --legacy-peer-deps`, `ng build`, physics suite, `road_audit.py --gate`, headless smoke
      (`smoke.js`: boot, drive 10 s, on-foot, phone open, mission accept; 0 console errors) on every push/PR
- [ ] Angular unit tests for services with logic (progress save/migrate, missions state machine, weapons, economy) — ≥ 60 % of those files
- [ ] Owner device numbers inside §A budgets, recorded in `docs/PERF.md`
- [ ] 109/109 bridges driven; road audit gate green
- [ ] Acts I–VI played end to end by bot and by owner; no blocker bugs; ending + credits reached
- [ ] Both heists playable loud and quiet
- [ ] 30-min soak (desktop) + 15-min soak (phone): 0 errors, no leak (heap slope < 2 MB/min)
- [ ] Saves: new game, autosave on/off, manual save, load, old-save migration, corrupt-save recovery
- [ ] Licence audit clean; credits screen
- [ ] Installers tested on Android phone, Windows, Linux
- [ ] README/help/changelog current; `docs/CONTINUE.md` updated; tag `v1.0.0` (PR → main → Release workflow)

## I. Sequencing, effort, risks
- Order: B → A (parallel CI) → C → D → E → F → G → H. A before C/D so content isn't built on an unstable base.
- Effort (sessions like these): B 1, A 3, C 2, D 4, E 2, F 3, G 2, H 1 ≈ **18 sessions**; D and A are largest/least certain.
- Risks: (1) phone perf worse than headless suggests → cut crowd/tier features, lower LOD; (2) lazy build causes pop-in → ring prewarm + hysteresis;
  (3) TTS quality varies per device → subtitles are primary; (4) heist scope creep → ship two scripted heists only; (5) headless tests are slow
  (SwiftShader) → batch scripts, run in background; (6) owner device availability gates A and G sign-off.
- Release rule: every release is a PR to main + Release workflow with the `tag` input, only when the owner asks.
