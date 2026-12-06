// Look at each hero landmark from 60 m: screenshot /tmp/lm-<name>.png
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:900,height:550}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
for (const k of process.argv.slice(2)) {
  const s = await p.evaluate((k) => window.__shesha.wb.meta.snaps[k], k);
  await p.evaluate(([x, z]) => window.__shesha.tpRoad(x + 38, z + 22), s); await p.waitForTimeout(7000);
  const found = await p.evaluate((k) => !!window.__shesha.scene.getObjectByName('landmark-' + k), k);
  console.log(k, 'landmark in scene:', found); await p.screenshot({path: `/tmp/lm-${k}.png`});
}
await b.close(); })();
