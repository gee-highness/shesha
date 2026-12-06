// CIVIL_PLAN acceptance test: drive across every bridge at 60 km/h and assert the car never drops through the deck.
// Usage: node scripts/shots/bridge_drive.js bridges.json [from] [to]   (bridges.json: [{id,x,z,tx,tz,len,name}], see docs/CIVIL_PLAN.md)
// Physics runs normally; only the horizontal velocity is held along the bridge axis so steering cannot leave the deck.
const { chromium } = require('playwright'); const fs = require('fs');
const [,, list, from = '0', to = '9999'] = process.argv; const B = JSON.parse(fs.readFileSync(list)).slice(+from, +to);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }); const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  p.on('pageerror', (e) => console.log('PERR', e.message));
  await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])', { timeout: 300000 }); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
  let fails = 0, last = null;
  for (const br of B) {
    const far = !last || Math.hypot(br.x - last.x, br.z - last.z) > 600; last = br;
    const L = br.len / 2 + 40, sx = br.x - br.tx * L, sz = br.z - br.tz * L, V = 16.7;
    await p.evaluate(([x, z, yaw]) => { const s = window.__shesha; s.tp(x, z, yaw); }, [sx, sz, Math.atan2(br.tx, br.tz)]);
    await p.waitForTimeout(far ? 5000 : 1500);
    await p.evaluate(([x, z, yaw]) => { const s = window.__shesha; s.tp(x, z, yaw); s.veh.angularVelocity.set(0, 0, 0); }, [sx, sz, Math.atan2(br.tx, br.tz)]);
    let worst = 0, at = null, n = 0;
    const steps = Math.ceil((2 * L - 10) / V / 0.1);
    for (let i = 0; i < steps; i++) {
      const r = await p.evaluate(([tx, tz, V]) => {
        const s = window.__shesha, v = s.veh, wb = s.wb; v.velocity.x = tx * V; v.velocity.z = tz * V;
        const x = v.position.x, z = v.position.z, top = wb.roadSurface(x, z);   // highest drivable surface here (the deck when over it)
        return { x, z, y: v.position.y, top: top ? top.h : null, w: top ? top.way.w : 0, bk: top ? !!(top.way.bk || top.way.br) : false };
      }, [br.tx, br.tz, V]);
      // below the highest surface here by more than 1.5 m while that surface is the bridge = fell through
      if (r.top !== null && r.bk) { n++; const drop = r.top - r.y; if (drop > worst) { worst = drop; at = [Math.round(r.x), Math.round(r.z)]; } }
      await p.waitForTimeout(100);
    }
    const ok = worst < 1.5 && n > 0; if (!ok) fails++;
    console.log(ok ? 'OK  ' : (n ? 'FAIL' : 'SKIP'), 'bridge', br.id, br.name || '(unnamed)', 'samples on deck', n, 'max drop', worst.toFixed(2), at ? 'at ' + at : '');
  }
  console.log('bridge drive:', B.length, 'bridges,', fails, 'not passed'); await b.close();
})();
