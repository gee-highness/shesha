// M7 v2: motorbike class — choose, ride, screenshot.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300/?fresh'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
await p.evaluate(() => window.__shesha.tpRoad(-30, 48)); await p.waitForTimeout(2000);
if (process.argv[3] !== 'none') console.log('chose', await p.evaluate((id) => window.__shesha.chooseCar(id), process.argv[3] || 'moto-mamba')); await p.waitForTimeout(3000); await p.evaluate(() => window.__shesha.tpRoad(-30, 48)); await p.waitForTimeout(3000);
await p.mouse.click(500, 300);
const pos = () => p.evaluate(() => { const v = window.__shesha.veh; return [v.position.x, v.position.y, v.position.z, v.quaternion.x, v.quaternion.z].map(n => +n.toFixed(2)); });
console.log('start', JSON.stringify(await pos()));
await p.keyboard.down('w'); await p.waitForTimeout(6000); console.log('riding', JSON.stringify(await pos()));
await p.screenshot({path: process.argv[2] || '/tmp/moto.png'}); await p.keyboard.up('w');
await b.close(); })();
