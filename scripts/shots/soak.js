// M6 soak: hop between road points for N minutes (default 8) with the full city running (traffic, people, police chases, wildlife).
// Fails on any page error, NaN physics, or heap growth > 250 MB. Usage: node scripts/shots/soak.js <minutes>
const { chromium } = require('playwright');
(async()=>{ const mins = +(process.argv[2] || 8); const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--enable-precise-memory-info']}); const p = await b.newPage({viewport:{width:640,height:400}});
let errs = 0; p.on('pageerror', e => { errs++; console.log('PERR', e.message); }); p.on('console', m => { if (m.type() === 'error' && !/sw\.js|404/.test(m.text())) { errs++; console.log('CERR', m.text().slice(0, 160)); } });
await p.goto('http://localhost:4300/?fresh'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(6000);
const heap = () => p.evaluate(() => Math.round((performance.memory?.usedJSHeapSize || 0) / 1e6));
const h0 = await heap(); const t0 = Date.now(); let hops = 0, bad = 0;
const places = await p.evaluate(() => Object.values(window.__shesha.wb.meta.snaps));
while (Date.now() - t0 < mins * 60000) {
  const [x, z] = places[hops % places.length]; hops++;
  await p.evaluate(([x, z]) => { const s = window.__shesha; s.tpRoad(x + (Math.random() - 0.5) * 400, z + (Math.random() - 0.5) * 400); s.veh.velocity.set(0, 0, 0); }, [x, z]);
  if (hops % 3 === 0) await p.evaluate(() => { const s = window.__shesha, v = s.veh.position; s.police().crime('shot-person', v.x, v.z, true); });
  if (hops % 3 === 1) await p.evaluate(() => window.__shesha.police().clear());
  await p.keyboard.down('KeyW'); await p.waitForTimeout(15000); await p.keyboard.up('KeyW');
  const st = await p.evaluate(() => { const v = window.__shesha.veh; return { ok: [v.position.x, v.position.y, v.position.z, v.velocity.x, v.velocity.z].every(Number.isFinite), y: v.position.y }; });
  if (!st.ok || st.y < -200) { bad++; console.log('BAD STATE', JSON.stringify(st)); }
}
const h1 = await heap(); console.log(`soak ${mins} min: hops ${hops}, errors ${errs}, bad ${bad}, heap ${h0} -> ${h1} MB`);
if (errs || bad || h1 - h0 > 250) { console.log('SOAK FAILED'); process.exitCode = 1; } else console.log('SOAK OK');
await b.close(); })();
