// M6: pedestrian density follows the clock.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:800,height:500}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300/?fresh'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
await p.evaluate(() => window.__shesha.tpRoad(-30, 48));
for (const h of [12, 2]) { await p.evaluate((h) => window.__shesha.env.timeOfDayHours.set(h), h); await p.waitForTimeout(30000); console.log('hour', h, 'peds', await p.evaluate(() => window.__shesha.peds().length)); }
await b.close(); })();
