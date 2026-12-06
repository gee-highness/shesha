// Buy a home, walk in through the front door with the real controls, check: locked before buying, open after, roof cut away, healed + saved. Shots <pre>-in.jpg
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }); const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  p.on('pageerror', (e) => console.log('PERR', e.message)); const pre = process.argv[2] || '/tmp/homein', id = process.argv[3] || 'malkerns';
  await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])', { timeout: 300000 }); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
  const h = await p.evaluate((id) => { const q = window.__shesha.homes().placed.get(id); return { x: q.x, z: q.z, yaw: q.yaw, W: q.W, D: q.D, door: q.door }; }, id);
  const start = async () => { await p.evaluate(([h]) => { const s = window.__shesha; s.cam(null); s.tp(h.door[0] - Math.sin(h.yaw) * 4, h.door[1] - Math.cos(h.yaw) * 4, 0); s.veh.velocity.set(0, 0, 0); }, [h]); await p.waitForTimeout(3500); await p.keyboard.press('KeyE'); await p.waitForTimeout(1200);
    await p.evaluate(([h]) => { const f = window.__shesha.foot(); f.pos.set(h.door[0] - 0 * 1, f.pos.y, h.door[1]); f.yaw = Math.atan2(Math.sin(h.yaw) * -1 * -1, Math.cos(h.yaw)) ; const gx = h.door[0], gz = h.door[1]; f.pos.x = gx; f.pos.z = gz; f.yaw = Math.atan2(Math.sin(h.yaw), Math.cos(h.yaw)); f.health = 30; }, [h]); };
  const walk = async () => { await p.keyboard.down('KeyW'); await p.waitForTimeout(13000); await p.keyboard.up('KeyW'); await p.waitForTimeout(500); return p.evaluate(([h]) => { const s = window.__shesha, f = s.foot(); const dx = f.pos.x - h.x, dz = f.pos.z - h.z; return { local: [+(dx * Math.cos(h.yaw) - dz * Math.sin(h.yaw)).toFixed(1), +(dx * Math.sin(h.yaw) + dz * Math.cos(h.yaw)).toFixed(1)], y: +f.pos.y.toFixed(2), fy: +s.homes().placed.get(h.id).y.toFixed(2), gnd: +s.wb.groundHeightAt(f.pos.x, f.pos.z, f.pos.y + 0.6).toFixed(2), inside: s.homes().homeAt(f.pos.x, f.pos.z), health: Math.round(f.health), roof: s.homes().placed.get(h.id)?.roof.visible }; }, [{ ...h, id }]); };
  await start(); console.log('locked ->', JSON.stringify(await walk()));
  await p.evaluate((id) => window.__shesha.progress.props.push('home-' + id), id); await p.waitForTimeout(800);
  await start(); const r = await walk(); console.log('owned ->', JSON.stringify(r)); await p.waitForTimeout(1500);
  await p.screenshot({ path: pre + '-in.jpg', type: 'jpeg', quality: 80 });
  await p.evaluate(() => { const f = window.__shesha.foot(); window.__shesha.cam([f.pos.x, f.pos.y + 1.6, f.pos.z, f.pos.x + Math.sin(f.yaw), f.pos.y + 1.3, f.pos.z + Math.cos(f.yaw)]); }); await p.waitForTimeout(800); await p.screenshot({ path: pre + '-eye.jpg', type: 'jpeg', quality: 80 });
  await b.close();
})();
