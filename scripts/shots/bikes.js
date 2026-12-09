// Screenshots the quad and the pedal bike from the side and the front. Usage: node bikes.js <prefix>
const { chromium } = require('playwright'); const pre = process.argv[2] || '/tmp/bikes';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }); const p = await b.newPage({ viewport: { width: 800, height: 450 } });
  p.on('pageerror', (e) => console.log('PERR', e.message));
  await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])', { timeout: 300000 }); await p.keyboard.press('Enter'); await p.waitForTimeout(8000); await p.mouse.click(400, 225); await p.keyboard.press('Space'); await p.waitForTimeout(3000);

  for (const id of ['quad-boma', 'bike-pedal']) {
    await p.evaluate((id) => window.__shesha.chooseCar(id), id); await p.waitForTimeout(2500);
    for (const [n, dx, dz] of [['side', 4.2, 0.3], ['front', 0.6, 4.4]]) {
      await p.evaluate(([dx, dz]) => { const v = window.__shesha.veh.position; window.__shesha.cam([v.x + dx, v.y + 1.4, v.z + dz, v.x, v.y + 0.7, v.z]); }, [dx, dz]); await p.waitForTimeout(1200);
      await p.screenshot({ path: `${pre}-${id}-${n}.jpg`, type: 'jpeg', quality: 80 });
    }
    await p.evaluate(() => window.__shesha.cam(null));
  }
  await b.close();
})();
