// M9: phone dealership — buy a car (money drops, owned list grows), it becomes the current car.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:640}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300/?fresh'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
await p.evaluate(() => window.__shesha.progress.cash.set(500000));
await p.keyboard.press('KeyU'); await p.waitForTimeout(500); await p.click('app-phone button:has-text("cars")'); await p.waitForTimeout(300);
await p.screenshot({path: process.argv[2] || '/tmp/dealer.png'});
await p.click('app-phone button:has-text("Buy") >> nth=1'); await p.waitForTimeout(1500);
console.log('after buy', await p.evaluate(() => [window.__shesha.progress.cash(), window.__shesha.progress.owned.join(',')]));
await b.close(); })();
