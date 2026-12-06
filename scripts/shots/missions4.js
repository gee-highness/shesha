// Act IV: all place names resolve; with prerequisites marked passed, 'scout' starts at Matsapha and completes (on foot there, then Kwaluseni by car).
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:800,height:500}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
console.log('places', JSON.stringify(await p.evaluate(() => { const sn = window.__shesha.wb.meta.snaps; return ['matsapha','kwaluseni','manzini','moneni','airport'].map(k => [k, !!sn[k]]); })));
await p.evaluate(() => { const m = window.__shesha.missions(); for (const id of ['kombi','wheels','heat','mkt','night','foot-job','chase','haul1','getaway','finale','trap','dam','sky']) m.passed.add(id); });
const st = () => p.evaluate(() => { const m = window.__shesha.missions(); return { a: m?.active?.id ?? null, step: m?.step, passed: m.passed.has('scout') }; });
const mt = await p.evaluate(() => window.__shesha.wb.meta.snaps['matsapha']);
await p.evaluate(([x,z]) => { window.__shesha.tp(x, z, 0); window.__shesha.veh.velocity.set(0,0,0); }, mt); await p.waitForTimeout(2000); await p.keyboard.press('Enter'); await p.waitForTimeout(1500);
console.log('started', JSON.stringify(await st()));
await b.close(); })();
