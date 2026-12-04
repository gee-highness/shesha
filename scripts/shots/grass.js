// Grass + facade check: drive to a grassy verge and a close facade; also rain at day. Usage: node scripts/shots/grass.js <out-prefix>
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errs.push(m.text().slice(0, 400)); });
await p.addInitScript(() => localStorage.setItem('shesha.quality', 'HIGH'));
await p.goto('http://localhost:4300/?hq'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(4000);
const spot = await p.evaluate(() => { const s = window.__shesha, wb = s.wb, v = s.veh.position; let best = null;
  for (let r = 40; r < 1500 && !best; r += 40) for (let a = 0; a < 6.28 && !best; a += 0.3) { const x = v.x + Math.cos(a) * r, z = v.z + Math.sin(a) * r; const c = wb.groundClassAt(x, z);
    if ([1, 2, 3].includes(c) && !wb.nearBuildingPublic(x, z)) { const rr = wb.nearestRoadSegment(x, z, 40); if (rr) best = [x, z, c]; } } return best; });
console.log('grassy spot', JSON.stringify(spot));
if (spot) { await p.evaluate(([x, z]) => { const s = window.__shesha; s.tpRoad(x, z); s.env.setTimeOfDay(15.5); s.env.setWeather('SUNNY'); s.wet(0); }, spot); await p.waitForTimeout(7000); await p.screenshot({ path: `${process.argv[2]}-grass.png` }); await p.evaluate(([x, z]) => window.__shesha.tp(x, z, 1.2), spot); await p.waitForTimeout(6000); await p.screenshot({ path: `${process.argv[2]}-onGrass.png` }); }
await p.evaluate(() => { const s = window.__shesha; s.env.setWeather('TROPICAL_RAIN'); s.wet(0.9); }); await p.waitForTimeout(4000); console.log('rain exposure', JSON.stringify(await p.evaluate(() => window.__shesha.exposure()))); await p.screenshot({ path: `${process.argv[2]}-grass-rain.png` });
console.log('errors', errs.length, errs.slice(0, 2).join(' | ')); await b.close(); })();
