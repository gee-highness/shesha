// M9 shops in the world: walk to a clothes/mall POI on foot, press E -> phone opens on the Style app.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:900,height:600}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
const poi = await p.evaluate(() => window.__shesha.wb.meta.pois.find(q => q.k === 'mall'));
console.log('poi', JSON.stringify(poi));
await p.evaluate((q) => window.__shesha.tpRoad(q.p[0] + 30, q.p[1]), poi); await p.waitForTimeout(3000);
await p.evaluate(() => window.__shesha.veh.velocity.set(0,0,0)); await p.keyboard.press('KeyE'); await p.waitForTimeout(1500);
await p.evaluate((q) => { const f = window.__shesha.foot(); f.pos.set(q.p[0], f.pos.y, q.p[1] + 5); }, poi); await p.waitForTimeout(500);
await p.keyboard.press('KeyE'); await p.waitForTimeout(1500);
console.log('phone open:', await p.evaluate(() => !!document.querySelector('app-phone')), 'text:', await p.evaluate(() => (document.querySelector('app-phone')?.textContent ?? '').slice(0, 120).replace(/\s+/g, ' ')));
await p.screenshot({path: '/tmp/shopfront.png'});
await b.close(); })();
