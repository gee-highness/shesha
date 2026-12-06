// Autosave: on by default (slot 0 rewritten every 30 s), off = no automatic writes; manual save at an owned home (O) and the phone's "Save now" still write.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }); const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  p.on('pageerror', (e) => console.log('PERR', e.message));
  await p.goto('http://localhost:4300'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForSelector('button.go:not([disabled])', { timeout: 300000 }); await p.keyboard.press('Enter'); await p.waitForTimeout(6000);
  const at = () => p.evaluate(() => { const g = JSON.parse(localStorage.getItem('shesha.save.0') || 'null'); return g ? g.at : 0; });
  const on = await p.evaluate(() => window.__shesha.progress.autosave()); console.log('default autosave', on);
  const t0 = await at(); let t1 = t0; for (let i = 0; i < 30 && t1 === t0; i++) { await p.waitForTimeout(5000); t1 = await at(); } console.log('ON: slot0 rewritten', t1 > t0, '(headless runs slower than real time)');
  await p.evaluate(() => window.__shesha.progress.setAutosave(false)); await p.waitForTimeout(500); const t2 = await at(); await p.waitForTimeout(36000); const t3 = await at(); console.log('OFF: not rewritten', t3 === t2, '| persisted', await p.evaluate(() => localStorage.getItem('shesha.autosave')));
  // at home (O): buy + walk in
  const h = await p.evaluate(() => { const q = window.__shesha.homes().placed.get('malkerns'); window.__shesha.progress.props.push('home-malkerns'); return { x: q.x, z: q.z, yaw: q.yaw, door: q.door }; });
  await p.evaluate(([h]) => { const s = window.__shesha; s.tp(h.door[0] - Math.sin(h.yaw) * 4, h.door[1] - Math.cos(h.yaw) * 4, 0); }, [h]); await p.waitForTimeout(3500); await p.keyboard.press('KeyE'); await p.waitForTimeout(1200);
  await p.evaluate(([h]) => { const f = window.__shesha.foot(); f.pos.x = h.door[0]; f.pos.z = h.door[1]; f.yaw = h.yaw; }, [h]); await p.keyboard.down('KeyW'); await p.waitForTimeout(13000); await p.keyboard.up('KeyW');
  console.log('inside', await p.evaluate(() => { const s = window.__shesha, f = s.foot(); return s.homes().homeAt(f.pos.x, f.pos.z); }), 'still unsaved', (await at()) === t2);
  await p.keyboard.press('KeyO'); await p.waitForTimeout(700); console.log('O at home saved', (await at()) > t2);
  await p.evaluate(() => window.__shesha.env.setTimeOfDay(23)); await p.keyboard.press('KeyO'); await p.waitForTimeout(700); console.log('sleep -> hour', await p.evaluate(() => Math.round(window.__shesha.env.timeOfDayHours() * 10) / 10));
  await b.close();
})();
