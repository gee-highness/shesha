// M1 lighting review: the same street at dawn, noon, golden hour and night (+ overcast noon), with exposure and light numbers.
// Usage: node scripts/shots/times-of-day.js <out-prefix> [weather]
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('response', r => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); });
await p.addInitScript(() => localStorage.setItem('shesha.quality', 'HIGH')); await p.goto('http://localhost:4300/?hq'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(5000);
const out = process.argv[2], times = [['dawn', 5.9], ['morning', 9], ['golden', 17.4], ['night', 21.5]];
if (process.argv[3]) await p.evaluate((w) => window.__shesha.env.setWeather(w), process.argv[3]);
for (const [n, h] of times) {
  await p.evaluate((h) => window.__shesha.env.setTimeOfDay(h), h); await p.waitForTimeout(3500);
  const st = await p.evaluate(() => { const r = window.__shesha.scene; let sun = null, moon = null; r.traverse(o => { if (o.isDirectionalLight) { if (o.castShadow) sun = o; else moon = o; } }); return { sunI: +(sun?.intensity ?? 0).toFixed(2), sunCol: sun?.color.getHexString(), moonI: +(moon?.intensity ?? 0).toFixed(3), fog: r.fog?.color.getHexString() }; });
  console.log(n, h, JSON.stringify(st));
  await p.screenshot({ path: `${out}-${n}.png` });
}
console.log('errors', errs.length, errs.slice(0, 3).join(' | ')); await b.close(); })();
