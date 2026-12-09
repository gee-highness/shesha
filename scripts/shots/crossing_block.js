// Crossing: lowered boom blocks the player's car (and AI stop distance is reported). Usage: node crossing_block.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }); const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  p.on('pageerror', (e) => console.log('PERR', e.message));
  await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])', { timeout: 300000 }); await p.keyboard.press('Enter'); await p.waitForTimeout(10000);
  const g = await p.evaluate(() => { const s = window.__shesha, t = s.train(), q = t.gates[0]; if (!q) return null; const lc = s.wb.levelCrossings.find((c) => Math.hypot(c[0] - q.x, c[1] - q.z) < 14); return { x: q.x, z: q.z, ang: lc[2], n: t.gates.length }; });
  console.log('gates', g && g.n); if (!g) { await b.close(); return; }
  const tx = Math.sin(g.ang), tz = Math.cos(g.ang), nx = -tz, nz = tx;
  await p.evaluate(([x, z]) => window.__shesha.tp(x + 60, z + 60, 0), [g.x, g.z]); await p.waitForTimeout(3000);
  const hold = () => p.evaluate(([x, z]) => { const t = window.__shesha.train(); let bi = 0, bd = 1e9; for (let i = 0; i < t.pts.length; i += 2) { const d = Math.hypot(t.pts[i] - x, t.pts[i + 1] - z); if (d < bd) { bd = d; bi = i / 2; } } t.s = t.cum[bi] - 30; t.dir = 1; }, [g.x, g.z]);
  for (let k = 0; k < 6; k++) { await hold(); await p.waitForTimeout(900); }   // train near the gate -> booms lower
  const st = await p.evaluate(([x, z, nx, nz, tx, tz]) => { const s = window.__shesha, t = s.train(); return { closed: t.gates[0].closed, blocking: t.gates[0].blocking, stop: t.stopDistance(x + nx * 25 + tx * 5.2, z + nz * 25 + tz * 5.2, -nx, -nz) }; }, [g.x, g.z, nx, nz, tx, tz]);
  console.log('state', JSON.stringify(st));
  // drive the car at the boom, lane at +5.2 along the track direction, heading -n
  const sx = g.x + nx * 22 + tx * 5.2, sz = g.z + nz * 22 + tz * 5.2, yaw = Math.atan2(-nx, -nz);
  await p.evaluate(([x, z, yaw]) => { window.__shesha.tp(x, z, yaw); }, [sx, sz, yaw]); await p.waitForTimeout(1500);
  let minAlong = 1e9;
  for (let i = 0; i < 40; i++) { await hold(); const r = await p.evaluate(([nx, nz, tx, tz, gx, gz]) => { const v = window.__shesha.veh; v.velocity.x = -nx * 10; v.velocity.z = -nz * 10; return ((v.position.x - gx) * nx + (v.position.z - gz) * nz); }, [nx, nz, tx, tz, g.x, g.z]); minAlong = Math.min(minAlong, r); await p.waitForTimeout(120); }
  console.log('closest approach along road axis (m, boom at ~ rw/2+1.3):', minAlong.toFixed(2), minAlong > 1.5 ? 'BLOCKED' : 'PASSED THROUGH');
  await b.close();
})();
