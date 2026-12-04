// M5 v3: weapon wheel — hold Tab on foot, aim, release.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300/?fresh'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
await p.evaluate(() => window.__shesha.tpRoad(-30, 48)); await p.waitForTimeout(3000);
await p.evaluate(() => window.__shesha.toggleFoot()); await p.waitForTimeout(2500);
console.log('foot', await p.evaluate(() => !!window.__shesha.foot()?.active), 'cur', await p.evaluate(() => window.__shesha.arsenal.cur));
await p.keyboard.down('Tab'); await p.waitForTimeout(500); await p.mouse.move(500, 300); await p.mouse.move(500, 120); await p.waitForTimeout(500);
await p.screenshot({path: process.argv[2] || '/tmp/wheel.png'});
await p.keyboard.up('Tab'); await p.waitForTimeout(500);
console.log('after release cur', await p.evaluate(() => window.__shesha.arsenal.cur));
await b.close(); })();
