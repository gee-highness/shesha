// M5: a police unit placed 40 m away pulls up beside the player on foot and busts them (fine charged, back in the car).
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:800,height:500}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
await p.evaluate(() => window.__shesha.veh.velocity.set(0,0,0)); await p.keyboard.press('KeyE'); await p.waitForTimeout(800);
await p.evaluate(() => { const s = window.__shesha, f = s.foot(), po = s.police(); po.crime('shots', f.pos.x, f.pos.z, true); });
for (let i = 0; i < 140; i++) { await p.waitForTimeout(500);
  const r = await p.evaluate(() => { const s = window.__shesha, f = s.foot(), po = s.police(), u = po.units.find(u => u.active); if (u && !window._placed) { window._placed = 1; u.x = f.pos.x + 40; u.z = f.pos.z; u.pts = []; } return u ? { d: Math.round(Math.hypot(u.x - f.pos.x, u.z - f.pos.z)), sp: +u.speed.toFixed(1), bustT: +po.bustT.toFixed(1), stars: po.stars, busted: po.busted, cash: s.progress.cash(), foot: f.active } : { stars: po.stars, busted: po.busted }; });
  if (i % 4 === 0 || r.busted) console.log(JSON.stringify(r)); if (r.busted) break; }
await p.screenshot({path: 'process.argv[2] || "/tmp/bust.png"'}); await b.close(); })();
