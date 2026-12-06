// M5 v3: police helicopter appears at 4 stars, keeps the player seen, leaves at 0.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300/?fresh'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
await p.evaluate(() => window.__shesha.tpRoad(-30, 48)); await p.waitForTimeout(4000);
await p.evaluate(() => { window.__shesha.police().stars = 4; }); await p.waitForTimeout(15000);
console.log('heli on at 4*:', await p.evaluate(() => window.__shesha.police().helicopter));
await p.screenshot({path: (process.argv[2]||'/tmp/heli') + '.png'});
await p.evaluate(() => window.__shesha.police().clear()); await p.waitForTimeout(1500);
console.log('heli on after clear:', await p.evaluate(() => window.__shesha.police().helicopter));
await b.close(); })();
