// M7 v2: speedboat — launch near water, sail, go ashore.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300/?fresh'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
const w = await p.evaluate(() => window.__shesha.wb.nearestWater(-30, 48, 6000, 15)); console.log('water', JSON.stringify(w));
await p.evaluate(([x, z]) => window.__shesha.tp(x + 60, z, 0), [w.x, w.z]); await p.waitForTimeout(5000);
await p.mouse.click(500, 300); await p.keyboard.press('Digit9'); await p.waitForTimeout(1500);
const st = () => p.evaluate(() => { const q = window.__shesha.boat(); return q && { act: q.active, spd: +q.speed.toFixed(1), y: +q.pos.y.toFixed(2), ag: q.aground }; });
console.log('launched', JSON.stringify(await st()));
await p.keyboard.down('w'); await p.waitForTimeout(8000); console.log('sailing', JSON.stringify(await st()));
await p.screenshot({path: process.argv[2] || '/tmp/boat.png'}); await p.keyboard.up('w');
await b.close(); })();
