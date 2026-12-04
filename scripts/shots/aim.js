// M5 v3: aim mode lock-on (right mouse on foot) finds a person in front of the camera.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300/?fresh'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
await p.evaluate(() => window.__shesha.tpRoad(-30, 48)); await p.waitForTimeout(3000);
await p.evaluate(() => window.__shesha.toggleFoot()); await p.waitForTimeout(6000);
const pd = await p.evaluate(() => window.__shesha.peds()[1]);
await p.evaluate(([x,z]) => { const f = window.__shesha.foot(); f.pos.set(x-12, f.pos.y, z); f.yaw = Math.PI/2; }, pd); await p.waitForTimeout(3000);
await p.mouse.move(500, 300); await p.mouse.down({button:'right'}); await p.waitForTimeout(3000);
console.log('peds near', await p.evaluate(() => { const f = window.__shesha.foot(); return window.__shesha.peds ? JSON.stringify(window.__shesha.peds().slice(0,5)) : 'n/a'; }), 'foot', await p.evaluate(() => { const f = window.__shesha.foot(); return [f.pos.x, f.pos.z]; })); console.log('reticle', await p.locator('div.border-red-500').count());
await p.screenshot({path: process.argv[2] || '/tmp/aim.png'}); await p.mouse.up({button:'right'});
await b.close(); })();
