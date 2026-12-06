// Memory: tour all towns, report JS heap + city chunks unloaded, then come back to Manzini (buildings must rebuild).
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--enable-precise-memory-info']}); const p = await b.newPage({viewport:{width:800,height:500}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])',{timeout:300000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
const st = () => p.evaluate(() => { const s = window.__shesha, c = s.wb.city; let n = 0; s.wb.landmarksGroup.traverse((o) => { if (o.name.startsWith('bld:')) n++; }); return { heap: Math.round(performance.memory.usedJSHeapSize / 1e6), unloaded: c.unloaded, bldMeshes: n }; });
console.log('start', JSON.stringify(await st()));
for (const k of ['mbabane', 'manzini']) {
  const s = await p.evaluate((k) => window.__shesha.wb.meta.snaps[k], k); await p.evaluate(([x, z]) => window.__shesha.tpRoad(x, z), s); await p.waitForTimeout(9000);
  console.log(k, JSON.stringify(await st()));
}
await p.screenshot({path: '/tmp/unload-manzini.png'});
await b.close(); })();
