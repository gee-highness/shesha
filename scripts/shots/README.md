# Headless verification scripts (Playwright + software GL)

Serve a build first: `npx ng build && python3 -m http.server 4300 --directory dist/app/browser &`
Run with the global Playwright: `NODE_PATH=$(npm root -g) node scripts/shots/<script>.js <out-prefix> [args]`

| Script | What it checks |
|---|---|
| `places.js <outdir> '<json [[name,x,z],...]>'` | teleports to road points (`__shesha.tpRoad`) and screenshots each |
| `one-car.js <out.png>` | exactly one car drawn through every camera; model rigid to the physics body while driving |
| `brake-lamps.js <prefix>` | player tail lamps brighten under braking (handbrake) |

Debug hooks on `window.__shesha`: `info() breakdown() perf() tp(x,z,yaw) tpRoad(x,z) tpBay(x,z) tpOver(x,z,under) veh scene wb drive`.
Physics regression suite: see header of `scripts/physics_test.mjs`.
Software GL renders at a few fps: absolute speeds in headless runs are meaningless; compare states, not timings.
