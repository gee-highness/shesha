// M9: character creator in the phone Style app changes the on-foot avatar (screenshot of the figure).
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:640}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300/?fresh'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
await p.evaluate(() => window.__shesha.tpRoad(-30, 48)); await p.waitForTimeout(2000);
await p.keyboard.press('KeyU'); await p.waitForTimeout(400); await p.click('app-phone button:has-text("style")'); await p.waitForTimeout(300);
await p.click('app-phone button:has-text("base female")'); await p.click('app-phone div.flex.flex-wrap >> nth=3 >> button >> nth=3'); await p.waitForTimeout(500);
console.log('look', await p.evaluate(() => JSON.stringify(window.__shesha.progress.look)));
await p.keyboard.press('KeyU'); await p.waitForTimeout(300);
await p.evaluate(() => window.__shesha.toggleFoot()); await p.waitForTimeout(6000);
await p.screenshot({path: process.argv[2] || '/tmp/style.png'});
await b.close(); })();
