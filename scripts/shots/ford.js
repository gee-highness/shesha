// Physics v2: a car driven into a dam slows, floats and its engine floods; towing recovers it.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:900,height:520}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300/?fresh'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
const w = await p.evaluate(() => window.__shesha.wb.nearestWater(-30, 48, 6000, 15));
await p.evaluate(([x, z, y]) => { const v = window.__shesha.veh; v.position.set(x, y + 3, z); v.velocity.set(0, 0, 0); }, [w.x, w.z, w.y]); await p.waitForTimeout(1500);
await p.mouse.click(450, 260); await p.keyboard.down('w');
for (let i = 0; i < 8; i++) { await p.waitForTimeout(2500); console.log(JSON.stringify(await p.evaluate(() => { const v = window.__shesha.veh; return { depth: +v.waterDepth.toFixed(2), dead: v.engineDead, y: +v.position.y.toFixed(1), spd: +(v.velocity.length()*3.6).toFixed(0), err: !isFinite(v.position.y) }; }))); }
await p.keyboard.up('w'); await b.close(); })();
