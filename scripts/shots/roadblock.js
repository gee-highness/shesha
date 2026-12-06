// M5 v3: roadblock appears ahead of a fleeing car at 3 stars.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300/?fresh'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
await p.evaluate(() => window.__shesha.tpRoad(-30, 48)); await p.waitForTimeout(3000);
await p.evaluate(() => { window.__shesha.police().stars = 3; });
const r = await p.evaluate(() => { const v = window.__shesha.veh, po = window.__shesha.police(); const x = v.position?.x ?? v.x, z = v.position?.z ?? v.z; po.roadblock({ x, z, vx: 0, vz: 25, onFoot: false }); return [x, z, po.roadblocks, po.activeUnits]; });
console.log('forced', JSON.stringify(r));
console.log('roadblocks:', await p.evaluate(() => window.__shesha.police().roadblocks));
await b.close(); })();
