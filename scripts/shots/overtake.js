// M6 overtaking: slow the nearest cars to a crawl on a road, watch for followers pulling out (overtakes counter + lateral offsets).
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:800,height:500}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(20000);
for (let r = 0; r < 3; r++) {
  const n = await p.evaluate(() => { const s = window.__shesha, v = s.veh.position; return s.ot().debugSlow(v.x, v.z, 30); });
  await p.waitForTimeout(20000);
  console.log('round', r, 'slowed', n, JSON.stringify(await p.evaluate(() => ({ ot: window.__shesha.ot().overtakes, out: window.__shesha.ot().debugLat(), pair: window.__shesha.ot().pairInfo() }))));
}
await b.close(); })();
