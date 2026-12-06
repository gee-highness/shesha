// M5: get out next to a pedestrian, shoot them (witnessed -> wanted stars), watch police units spawn, route in and bust the player.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
p.on('pageerror', e => console.log('PERR', e.message));
const pre = process.argv[2] || '/tmp/police';
await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(6000);
let peds = []; for (let i = 0; i < 30 && peds.length < 3; i++) { await p.waitForTimeout(1000); peds = await p.evaluate(() => window.__shesha.peds() || []); }
const [x, z] = peds[0]; console.log('peds', peds.length, 'target', x, z);
await p.evaluate(([x, z]) => { const s = window.__shesha; s.tp(x + 8, z + 8, 0); s.veh.velocity.set(0, 0, 0); }, [x, z]); await p.waitForTimeout(1500);
await p.keyboard.press('KeyE'); await p.waitForTimeout(800);
// aim the camera at the person and fire until somebody drops
for (let k = 0; k < 6; k++) {
  const r = await p.evaluate(() => { const s = window.__shesha, f = s.foot(), ps = s.peds(); let best = null, bd = 1e9; for (const q of ps) { const d = Math.hypot(q[0] - f.pos.x, q[1] - f.pos.z); if (d < bd) { bd = d; best = q; } }
    const cam = s.scene.children.find(() => false); f.yaw = Math.atan2(best[0] - f.pos.x, best[1] - f.pos.z); return bd; });
  await p.waitForTimeout(700);   // camera swings behind the new heading
  await p.evaluate(() => window.__shesha.shoot()); await p.waitForTimeout(400);
  const st = await p.evaluate(() => ({ stars: window.__shesha.police().stars }));
  console.log('shot', k, 'dist', r.toFixed(1), JSON.stringify(st)); if (st.stars) break;
}
await p.screenshot({path: pre + '-shot.png'});
// stand still: units should arrive and bust us
let last = '';
for (let i = 0; i < 300; i++) {
  await p.waitForTimeout(1000);
  const s = await p.evaluate(() => { const po = window.__shesha.police(), f = window.__shesha.foot(); const b = po.bodies().map((c) => Math.round(Math.hypot(c.x - f.pos.x, c.z - f.pos.z))); return { stars: po.stars, units: po.activeUnits, dist: b, busted: po.busted, seen: po.seen }; });
  const j = JSON.stringify(s); if (j !== last) { console.log(i + 's', j); last = j; }
  if (s.units && Math.min(...s.dist) < 40 && !p._shot2) { p._shot2 = 1; await p.screenshot({path: pre + '-units.png'}); }
  if (s.busted) break;
}
await b.close(); })();
