// M9 v1 phone: U opens it; bank deposit moves cash to the bank; save slot 1 then load it; GPS to a place sets a waypoint.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:640}});
p.on('pageerror', e => console.log('PERR', e.message));
const pre = process.argv[2] || '/tmp/phone';
await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
await p.keyboard.press('KeyU'); await p.waitForTimeout(800); await p.screenshot({path: pre + '-home.png'});
await p.click('app-phone button:has-text("bank")'); await p.click('text=Deposit all'); await p.waitForTimeout(300);
console.log('after deposit', await p.evaluate(() => [window.__shesha.progress.cash(), window.__shesha.progress.bank()]));
await p.click('text=‹ Back'); await p.click('app-phone button:has-text("saves")'); await p.click('app-phone button:has-text("Save") >> nth=0'); await p.waitForTimeout(300);
await p.screenshot({path: pre + '-saves.png'});
await p.evaluate(() => { window.__shesha.tp(500, 500, 0); window.__shesha.progress.cash.set(42); });
await p.click('app-phone button:has-text("Load") >> nth=-1'); await p.waitForTimeout(800);
console.log('after load', await p.evaluate(() => { const v = window.__shesha.veh.position; return [Math.round(v.x), Math.round(v.z), window.__shesha.progress.cash(), window.__shesha.progress.bank()]; }));
await p.keyboard.press('KeyU'); await p.click('app-phone button:has-text("gps")'); await p.click('text=Matsapha'); await p.waitForTimeout(500);
console.log('waypoint', await p.evaluate(() => window.__shesha.nav.waypoint()));
await b.close(); })();
