// Map extension: visit Malkerns / Ezulwini / Lobamba snaps and Manzini; screenshot + terrain height + perf each.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
p.on('pageerror', e => console.log('PERR', e.message));
p.on('console', m => { if (m.type() === 'error') console.log('CERR', m.text().slice(0, 160)); });
await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
for (const k of (process.argv[2] || 'manzini,mantenga,happy_valley,mbabane').split(',')) {
  const s = await p.evaluate((k) => window.__shesha.wb.meta.snaps[k], k);
  await p.evaluate(([x, z]) => window.__shesha.tpRoad(x, z), s); await p.waitForTimeout(9000);
  const info = await p.evaluate(() => { const v = window.__shesha.veh.position; return { x: Math.round(v.x), y: +v.y.toFixed(1), z: Math.round(v.z), g: +window.__shesha.wb.groundHeightAt(v.x, v.z, v.y + 1).toFixed(1), perf: window.__shesha.perf?.() }; });
  console.log(k, JSON.stringify(info).slice(0, 300));
  await p.screenshot({path: `/tmp/west-${k}.png`});
}
await b.close(); })();
