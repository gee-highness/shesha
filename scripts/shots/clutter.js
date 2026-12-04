// M3 v1: street clutter density (props per 100 m of street) in town and out of town + a street-level screenshot.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
p.on('pageerror', e => console.log('PERR', e.message));
const pre = process.argv[2] || '/tmp/clutter';
await p.goto('http://localhost:4300/?fresh'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
for (const [n, x, z] of [['manzini', -30, 48], ['fairview', -754, -2101], ['ngwane_park', -870, 2945]]) {
  await p.evaluate(([x, z]) => window.__shesha.tpRoad(x, z), [x, z]); await p.waitForTimeout(2500);
  console.log(n, JSON.stringify(await p.evaluate(() => window.__shesha.clutter())));
  if (n === 'manzini') await p.screenshot({path: pre + '-' + n + '.png'});
}
await b.close(); })();
