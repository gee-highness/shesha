// M4/M5 v2: buy a shotgun via the arsenal, switch weapons (digit keys), reload, crouch (slower), swim (walk into water), and get shot at by police.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
p.on('pageerror', e => console.log('PERR', e.message));
const pre = process.argv[2] || '/tmp/weapons';
await p.goto('http://localhost:4300/?fresh'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
await p.evaluate(() => window.__shesha.veh.velocity.set(0,0,0)); await p.keyboard.press('KeyE'); await p.waitForTimeout(800);
const ar = () => p.evaluate(() => { const a = window.__shesha.arsenal; return { cur: a.def.id, mag: a.slot.mag, res: a.slot.res, reload: +a.reloadT.toFixed(1) }; });
console.log('start', JSON.stringify(await ar()));
await p.keyboard.press('KeyU'); await p.click('app-phone button:has-text("shop")'); await p.click('app-phone button:has-text("Buy") >> nth=0'); await p.waitForTimeout(300);
console.log('shop', await p.evaluate(() => [window.__shesha.arsenal.data.smg.own, window.__shesha.progress.cash()]));
await p.keyboard.press('KeyU');
await p.keyboard.press('Digit3'); console.log('after 3', JSON.stringify(await ar()));
await p.evaluate(() => window.__shesha.shoot()); await p.waitForTimeout(150); await p.evaluate(() => window.__shesha.shoot()); await p.waitForTimeout(300);
console.log('fired smg', JSON.stringify(await ar()));
await p.keyboard.press('KeyR'); await p.waitForTimeout(300); console.log('reloading', JSON.stringify(await ar()));
await p.waitForTimeout(6000); console.log('reloaded', JSON.stringify(await ar()));
// crouch slows walking
const walk = async (crouch) => { if (crouch) await p.keyboard.press('KeyC'); const a = await p.evaluate(() => window.__shesha.foot().pos.clone ? [window.__shesha.foot().pos.x, window.__shesha.foot().pos.z] : 0);
  await p.keyboard.down('KeyW'); await p.waitForTimeout(3000); await p.keyboard.up('KeyW'); const c = await p.evaluate(() => [window.__shesha.foot().pos.x, window.__shesha.foot().pos.z]); if (crouch) await p.keyboard.press('KeyC'); return Math.hypot(c[0] - a[0], c[1] - a[1]); };
const d1 = await walk(false), d2 = await walk(true); console.log('walk', d1.toFixed(1), 'crouch', d2.toFixed(1));
// swim: find a water polygon and drop in at its centre
const w = await p.evaluate(() => { const wb = window.__shesha.wb; let best = null, bd = 0; for (const q of wb.waters) for (let k = 0; k < 400; k++) { const x = q.x0 + Math.random() * (q.x1 - q.x0), z = q.z0 + Math.random() * (q.z1 - q.z0); if (wb.waterAt(x, z) === null) continue; const wy = wb.waterAt(x, z), d = wy - wb.calculateRawTerrainHeight(x, z); if (d > bd) { bd = d; best = [x, z, wy]; } } return best; });
console.log('lake', JSON.stringify(w));
if (w) { await p.evaluate(([x, z, y]) => { const f = window.__shesha.foot(); window.__shesha.tp(x, z - 30, 0); f.pos.set(x, y + 1, z); }, w); await p.waitForTimeout(2500);
  console.log('swim', await p.evaluate(() => { const f = window.__shesha.foot(); return { swimming: f.swimming, y: +f.pos.y.toFixed(2), hp: f.health }; })); await p.screenshot({path: pre + '-swim.png'}); }
await p.evaluate(() => { const s = window.__shesha, f = s.foot(); window.__shesha.tp(-28, -214, 0); f.pos.set(-30, 7, -212); });
// police fire back: wanted 3, unit close
await p.evaluate(() => { const s = window.__shesha, f = s.foot(), po = s.police(); po.crime('shot-person', f.pos.x, f.pos.z, true); po.crime('shot-police', f.pos.x, f.pos.z, true); });
for (let i = 0; i < 60; i++) { await p.waitForTimeout(500); const r = await p.evaluate(() => { const s = window.__shesha, f = s.foot(), po = s.police(), u = po.units.find(q => q.active); if (u && !window._pl) { window._pl = 1; u.x = f.pos.x + 25; u.z = f.pos.z; u.pts = []; } return { hp: Math.round(f.health), stars: po.stars, foot: f.active }; }); if (i % 6 === 0) console.log('hp', JSON.stringify(r)); if (r.hp < 90 || !r.foot) { console.log('shot at', JSON.stringify(r)); break; } }
await b.close(); })();
