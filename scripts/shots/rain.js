// Wet look: same street dry vs soaked (day and night). Usage: node scripts/shots/rain.js <out-prefix>
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errs.push(m.text().slice(0, 400)); });
await p.addInitScript(() => localStorage.setItem('shesha.quality', 'HIGH'));
await p.goto('http://localhost:4300/?hq'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(4000);
for (const [n, h, w] of [['day-dry', 16, 'SUNNY'], ['day-wet', 16, 'TROPICAL_RAIN'], ['night-wet', 20.5, 'TROPICAL_RAIN']]) {
  await p.evaluate(([h, w]) => { const s = window.__shesha; s.env.setTimeOfDay(h); s.env.setWeather(w); s.wet(w === 'SUNNY' ? 0 : 0.9); }, [h, w]); await p.waitForTimeout(4500);
  await p.screenshot({ path: `${process.argv[2]}-${n}.png` });
}
console.log('page errors', errs.length, errs.slice(0, 2).join(' | ')); await b.close(); })();
