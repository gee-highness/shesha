// Choose each given car id, hold W for 6 s, report distance moved and top speed.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:800,height:500}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
for (const id of process.argv.slice(2)) {
  if (id !== 'none') await p.evaluate((id) => window.__shesha.chooseCar(id), id); await p.mouse.click(400, 250); await p.waitForTimeout(3000);
  await p.evaluate(() => window.__shesha.tpRoad(-30, 48)); await p.waitForTimeout(2500);
  const a = await p.evaluate(() => { const v = window.__shesha.veh.position; return [v.x, v.z]; });
  await p.keyboard.down('KeyW'); let top = 0; for (let i = 0; i < 12; i++) { await p.waitForTimeout(500); top = Math.max(top, await p.evaluate(() => { const v = window.__shesha.veh.velocity; return Math.hypot(v.x, v.z); })); } await p.keyboard.up('KeyW');
  const c = await p.evaluate(() => { const v = window.__shesha.veh.position; return [v.x, v.z]; });
  console.log(id, 'moved', Math.hypot(c[0]-a[0], c[1]-a[1]).toFixed(1), 'm, top', (top*3.6).toFixed(0), 'km/h');
  await p.screenshot({path: `/tmp/ride-${id}.png`});
}
await b.close(); })();
