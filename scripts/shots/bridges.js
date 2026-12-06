// Four views of every bridge (approach A, approach B, side elevation, aerial). Input: bridges.json from the clusterer.
// Usage: node scripts/shots/bridges.js bridges.json outdir [from] [to]
const { chromium } = require('playwright'); const fs = require('fs');
const [,, list, out, from = '0', to = '9999'] = process.argv; const B = JSON.parse(fs.readFileSync(list)).slice(+from, +to);
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:960,height:540}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])',{timeout:300000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
await p.addStyleTag({ content: 'body * { visibility: hidden !important; } canvas.shesha-main { visibility: visible !important; }' });
await p.evaluate(() => { const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]; c.classList.add('shesha-main'); });
let last = null;
for (const br of B) {
  const far = !last || Math.hypot(br.x - last.x, br.z - last.z) > 600; last = br;
  await p.evaluate(([x, z]) => { const s = window.__shesha; s.cam(null); s.tp(x, z, 0); s.veh.velocity.set(0, 0, 0); }, [br.x, br.z]);
  await p.waitForTimeout(far ? 6000 : 2500);
  const views = await p.evaluate((br) => {
    const wb = window.__shesha.wb, h = wb.roadSurface(br.x, br.z)?.h ?? wb.calculateRawTerrainHeight(br.x, br.z), L = Math.max(br.len / 2 + 25, 45), nx = -br.tz, nz = br.tx;
    const g = (x, z) => Math.max(wb.calculateRawTerrainHeight(x, z), wb.roadSurface(x, z)?.h ?? -1e9);
    const look = [br.x, h + 0.5, br.z], under = [br.x, h - 2, br.z];
    const ax = br.x - br.tx * L, az = br.z - br.tz * L, bx = br.x + br.tx * L, bz = br.z + br.tz * L, sx = br.x + nx * L, sz = br.z + nz * L;
    return { h, v: [[ax, g(ax, az) + 3, az, ...look], [bx, g(bx, bz) + 3, bz, ...look], [sx, Math.max(g(sx, sz) + 2, h - 1), sz, ...under], [br.x + nx * L * 0.7 - br.tx * L * 0.5, h + L * 0.8, br.z + nz * L * 0.7 - br.tz * L * 0.5, ...look]] };
  }, br);
  for (let k = 0; k < 4; k++) { await p.evaluate((v) => window.__shesha.cam(v), views.v[k]); await p.waitForTimeout(700); await p.screenshot({ path: `${out}/b${String(br.id).padStart(3, '0')}_${k}.jpg`, type: 'jpeg', quality: 72 }); }
  console.log('bridge', br.id, br.name || '(unnamed)', 'deck', views.h.toFixed(1));
}
await b.close(); })();
