const { chromium } = require('playwright');
const out = process.argv[2], spots = JSON.parse(process.argv[3] || '[["spawn",-28,-215]]');
(async () => { const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }); const p = await b.newPage({ viewport: { width: 1000, height: 600 } });
  p.on('pageerror', (e) => console.log('PERR', e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) console.log('CERR', m.text().slice(0, 300)); });
  await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])', { timeout: 150000 }); await p.keyboard.press('Enter'); await p.waitForTimeout(3000);
  for (const [n, x, z] of spots) { console.log(n, JSON.stringify(await p.evaluate(([x, z]) => window.__shesha.tpRoad(x, z), [x, z]))); await p.waitForTimeout(6000); await p.screenshot({ path: `${out}/${n}.png` }); }
  await b.close(); })();
