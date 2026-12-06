// Player homes: lists where each house stands, shoots the outside and a cutaway inside of every one, then buys one and walks in (door unlock, heal, roof cutaway).
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }); const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  p.on('pageerror', (e) => console.log('PERR', e.message)); p.on('console', (m) => { if (/home:/.test(m.text())) console.log(m.text()); });
  const pre = process.argv[2] || '/tmp/home', port = process.argv[3] || '4300', only = process.argv[4];
  await p.goto('http://localhost:' + port); await p.waitForSelector('button.go:not([disabled])', { timeout: 300000 }); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
  await p.addStyleTag({ content: 'body * { visibility: hidden !important; } canvas.shesha-main { visibility: visible !important; }' });
  await p.evaluate(() => { const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]; c.classList.add('shesha-main'); });
  const list = await p.evaluate(() => { const h = window.__shesha.homes(); return h ? [...h.placed.values()].map((q) => ({ id: q.id, x: q.x, z: q.z, y: q.y, yaw: q.yaw, W: q.W, D: q.D, door: q.door })) : null; });
  console.log('homes', list && list.map((q) => q.id + '@' + Math.round(q.x) + ',' + Math.round(q.z)).join(' '));
  for (const h of list || []) {
    if (only && h.id !== only) continue;
    await p.evaluate(([x, z]) => { window.__shesha.cam(null); window.__shesha.tp(x, z, 0); }, [h.x, h.z]); await p.waitForTimeout(5000);
    const cx = h.x + Math.cos(h.yaw) * h.W / 2 + Math.sin(h.yaw) * h.D / 2, cz = h.z - Math.sin(h.yaw) * h.W / 2 + Math.cos(h.yaw) * h.D / 2, R = Math.max(h.W, h.D);
    // outside: from the road side (local -z), then top-down cutaway with the roof removed
    const fx = -Math.sin(h.yaw), fz = -Math.cos(h.yaw);
    await p.evaluate((v) => window.__shesha.cam(v), [cx + fx * (R * 1.3 + 4) + 3, h.y + 5, cz + fz * (R * 1.3 + 4), cx, h.y + 1.5, cz]); await p.waitForTimeout(1200); await p.screenshot({ path: `${pre}-${h.id}-out.jpg`, type: 'jpeg', quality: 78 });
    await p.evaluate(([id, x, y, z, R]) => { const q = window.__shesha.homes().placed.get(id); q.roof.visible = false; window.__shesha.cam([x, y + R * 1.15, z - 0.01, x, y, z]); }, [h.id, cx, h.y, cz, R]); await p.waitForTimeout(1200);
    await p.screenshot({ path: `${pre}-${h.id}-plan.jpg`, type: 'jpeg', quality: 78 });
    console.log('shot', h.id);
  }
  // walk-in test on the first home: locked until owned
  const h0 = (list || []).find((q) => !q.round) ; if (h0 && !only) {
    await p.evaluate(() => window.__shesha.cam(null));
    const r = await p.evaluate(async ([h]) => {
      const s = window.__shesha; s.tp(h.door[0], h.door[1], h.yaw + Math.PI); await new Promise((r) => setTimeout(r, 1500)); s.toggleFoot(); await new Promise((r) => setTimeout(r, 1500));
      const f = s.foot(); const out = []; const walk = async (n) => { for (let i = 0; i < n; i++) { f.yaw = Math.atan2(h.x + Math.sin(h.yaw) * 3 - f.pos.x, h.z + Math.cos(h.yaw) * 3 - f.pos.z); f.pos.x += Math.sin(f.yaw) * 0.12; f.pos.z += Math.cos(f.yaw) * 0.12; await new Promise((r) => setTimeout(r, 40)); } };
      const hm = s.homes(); const before = hm.homeAt(f.pos.x, f.pos.z); await walk(60); const lockedPos = [f.pos.x, f.pos.z]; out.push({ stage: 'locked', inside: hm.homeAt(f.pos.x, f.pos.z) });
      return out;
    }, [h0]);
    console.log('walk', JSON.stringify(r));
  }
  await b.close();
})();
