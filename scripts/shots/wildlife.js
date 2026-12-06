// M6 v1: cows/goats graze near grassy ground, scatter from a fast car, and can be hit; birds circle by day; traffic crawls for sirens.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
p.on('pageerror', e => console.log('PERR', e.message));
const pre = process.argv[2] || '/tmp/wildlife';
await p.goto('http://localhost:4300/?fresh'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(4000);
const spot = await p.evaluate(() => { const s = window.__shesha, wb = s.wb, v = s.veh.position; let best = null, bf = 0;
  for (let r = 300; r < 3500; r += 150) for (let a = 0; a < 6.28; a += 0.35) { const x = v.x + Math.cos(a) * r, z = v.z + Math.sin(a) * r; let g = 0; for (let k = 0; k < 12; k++) { const c = wb.groundClassAt(x + (Math.random() - 0.5) * 240, z + (Math.random() - 0.5) * 240); if ([1, 2, 3].includes(c)) g++; } if (g > bf && wb.waterAt(x, z) === null) { bf = g; best = [x, z]; } } return best; });
console.log('spot', JSON.stringify(spot));
await p.evaluate(([x, z]) => { window.__shesha.tp(x, z, 0); window.__shesha.veh.velocity.set(0, 0, 0); }, spot);
let w = null; for (let i = 0; i < 40; i++) { await p.waitForTimeout(1000); w = await p.evaluate(() => window.__shesha.wildlife && window.__shesha.wildlife()); if (w && w.cows + w.goats > 3) break; }
console.log('animals', JSON.stringify(w)); await p.screenshot({path: pre + '-herd.png'});
// road-kill: put the car 8 m behind an animal doing 12 m/s straight at it (they flee, so aim at the nearest and repeat)
let kills = 0;
for (let t = 0; t < 8 && !kills; t++) { await p.evaluate(() => { const s = window.__shesha, v = s.veh.position, a = s.animals().sort((q, c) => Math.hypot(q[0] - v.x, q[1] - v.z) - Math.hypot(c[0] - v.x, c[1] - v.z))[0]; if (!a) return;
    const yaw = 0.3; s.tp(a[0] - Math.sin(yaw) * 6, a[1] - Math.cos(yaw) * 6, yaw); s.veh.velocity.set(Math.sin(yaw) * 14, 0, Math.cos(yaw) * 14); });
  await p.waitForTimeout(700); kills = (await p.evaluate(() => window.__shesha.wildlife())).kills; }
console.log('roadkill', kills);
await b.close(); })();
