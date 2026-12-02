# CONTINUE — live status (update every session)

**Plan:** `docs/GTA6_PLAN.md` · **Version:** 0.6.1 (branch pushed; release pending owner: PR → main, run Release with tag v0.6.1)

## Done
- v0.6.1: car-within-a-car fix, lamps, hitboxes, cameras, tree handoff, permanent `releases/latest` download links.
- M0.1 pedestrian collision + knockdown: circle-vs-box per car (player + traffic/race/remote), thrown/tumble/lie/get-up; player car takes the impulse. Check: `scripts/shots/ped-hit.js` (`__shesha.pedHits()`).
- Plan of record written (GTA6_PLAN.md) incl. GTA VI parity checklist (§8).

## Next (M0 → M1, in order)
1. M0: fixed-step physics with render interpolation; remove 60 fps cap.
2. M0: delete the CarFactory placeholder path in scene-manager.ts; race AI uses `CarBody` not `colliders()`.
3. M1: physical sky (three `Sky`) + sun from real position/time → PMREM env as sole ambient; drop stylised fill lights.
4. M1: CSM shadows (three `CSM`), N8AO/GTAO, AgX + auto-exposure, LUT grade per time-of-day, height fog.
5. M1: quality tiers (Low/Med/High/Ultra) wired to settings; measure vs §2.9 budget; screenshots at 4 times of day.

## Notes
- Downed people draw as the simple figure (V-Me avatar returns when upright); avatar ragdoll pose = later polish. Traffic knocks people down but feels no impulse.
- Poly Haven API + itch.io (Quaternius) reachable; Kenney/poly.pizza blocked. gltf-transform: `npx @gltf-transform/cli`.
- Writes via GitHub API to gee-highness/geehyness fail (repo renamed `shesha`); owner must merge or grant push.
