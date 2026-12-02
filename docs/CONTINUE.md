# CONTINUE — live status (update every session)

**Plan:** `docs/GTA6_PLAN.md` · **Version:** 0.6.1 (branch pushed; release pending owner: PR → main, run Release with tag v0.6.1)

## Done
- v0.6.1: car-within-a-car fix, lamps, hitboxes, cameras, tree handoff, permanent `releases/latest` download links.
- **M0 complete** (pushed): ped collision + knockdown (`scripts/shots/ped-hit.js`); render interpolation + uncapped fps (`App.fpsCap`, 0 = uncapped);
  CarFactory placeholder deleted; `colliders()` API removed, race AI avoids traffic `CarBody` boxes. `?bench` hook already existed.
- **M1 lighting** (built + screenshot-verified; commit was blocked by the session permission check — see Notes):
  `sun.ts` real solar position for Manzini (NOAA eqs, verified sunrise ~05:00 / sunset ~18:40 in Dec) + atmospheric sun colour;
  `sky.ts` Preetham sky (three `Sky` shader) with lit clouds, stars, moon, twilight glow, overcast greying, dark ground below horizon;
  sky PMREM is the only ambient (hemi + rim lights removed); AgX tone mapping + auto-exposure (wall-clock adaptation);
  `height-fog.ts` analytic height fog patched into three's fog chunks (Fog carrier: near = density, far = falloff);
  `post-stack.ts` per tier: LOW none, MED OutputPass + LUT grade, HIGH + GTAO half-res + SMAA, ULTRA GTAO full-res;
  procedural 3D-LUT grades per time of day/weather; `shadow-rig.ts` CSM (HIGH 3, ULTRA 4 cascades, 600 m); new ULTRA tier.
  Checks: `scripts/shots/times-of-day.js`, `scripts/shots/tiers.js`.

## Next
1. Commit + push the M1 files (see `git status`), bump version to 0.7.0 (package.json, package-lock lines 3 & 9,
   android/app/build.gradle versionCode), HANDOFF entry, ask owner to merge + run Release `v0.7.0`.
2. M1 polish: noon still slightly flat (consider ACES vs AgX A/B), golden-hour grade stronger; real-device perf numbers vs §2.9.
3. M2: PBR materials (KTX2), facades + interior mapping, road wear/decals, wet/water, grass/rocks (plan §2.2–2.4).

## Notes
- Downed people draw as the simple figure (V-Me avatar returns when upright); avatar ragdoll pose = later polish. Traffic knocks people down but feels no impulse.
- Local test builds 404 on `/sw.js`: generated only at release by `scripts/gen-sw.mjs` (not a bug).
- Headless (swiftshader) runs at a few fps: compare states, not timings. Debug: `__shesha.exposure()` → [current, target].
- Poly Haven API + itch.io (Quaternius) reachable; Kenney/poly.pizza blocked. gltf-transform: `npx @gltf-transform/cli`.
- Pushes go through the repo redirect to `gee-highness/shesha`.
