// Same view at noon on each quality tier (post stack + shadows differ). Usage: node scripts/shots/tiers.js <out-prefix> [hour]
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']});
for (const q of ['LOW', 'MED', 'HIGH', 'ULTRA']) {
  const p = await b.newPage({viewport:{width:1000,height:600}}); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' || m.text().includes('[post]')) errs.push(m.text()); });
  await p.addInitScript((q) => localStorage.setItem('shesha.quality', q), q);
  await p.goto('http://localhost:4300/?hq'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(4000);
  await p.evaluate((h) => window.__shesha.env.setTimeOfDay(h), +(process.argv[3] ?? 12)); await p.waitForTimeout(4000);
  await p.screenshot({ path: `${process.argv[2]}-${q}.png` }); console.log(q, 'errors', errs.length, errs.slice(0, 2).join(' | ')); await p.close();
}
await b.close(); })();
