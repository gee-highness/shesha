// Level-crossing booms: down (arms near horizontal) while the train is within 55 m, up otherwise. Shots <pre>-down.jpg
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }); const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  p.on('pageerror', (e) => console.log('PERR', e.message)); const pre = process.argv[2] || '/tmp/cross';
  await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])', { timeout: 300000 }); await p.keyboard.press('Enter'); await p.waitForTimeout(10000);
  const g = await p.evaluate(() => { const t = window.__shesha.train(), gs = t.gates; if (!gs.length) return null; const q = gs[0]; let bi = 0, bd = 1e9; for (let i = 0; i < t.pts.length; i += 2) { const d = Math.hypot(t.pts[i] - q.x, t.pts[i + 1] - q.z); if (d < bd) { bd = d; bi = i / 2; } } t.s = t.cum[bi] - 20; t.dir = 1; return { n: gs.length, x: q.x, z: q.z }; });
  console.log('gates on the train line:', g && g.n); if (!g) { await b.close(); return; }
  await p.evaluate(([x, z]) => { const s = window.__shesha; s.tp(x, z + 12, 0); }, [g.x, g.z]); await p.waitForTimeout(4000);
  const st = () => p.evaluate(() => window.__shesha.train().gates[0].arms.map((a) => +a.rotation.x.toFixed(2)));
  console.log('train 20 m away -> arms', JSON.stringify(await st()));
  await p.evaluate(([x, z]) => { const w = window.__shesha.wb, h = w.groundHeightAt(x, z); window.__shesha.cam([x + 9, h + 4, z + 9, x, h + 1, z]); }, [g.x, g.z]); await p.waitForTimeout(1500); await p.screenshot({ path: pre + '-down.jpg', type: 'jpeg', quality: 80 });
  await p.evaluate(() => { const t = window.__shesha.train(); t.s = t.len - 200; t.dir = -1; }); await p.waitForTimeout(9000);
  console.log('train far away -> arms', JSON.stringify(await st()));
  await b.close();
})();
