// Physics v2: a car ploughing through street props knocks them loose (rigid bodies).
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300/?fresh'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
await p.evaluate(() => window.__shesha.tpRoad(-30, 48)); await p.waitForTimeout(4000);
const s = await p.evaluate(() => window.__shesha.clutter().sample(-30, 48)); console.log('prop', JSON.stringify(s), JSON.stringify(await p.evaluate(() => window.__shesha.clutter())));
await p.evaluate(([x, z]) => { const v = window.__shesha.veh; v.position.set(x - 14, v.position.y + 1, z); v.velocity.set(18, 0, 0); v.quaternion.setFromAxisAngle({x:0,y:1,z:0}, Math.PI / 2); }, [s.x, s.z]);
for (let i = 0; i < 6; i++) { await p.waitForTimeout(700); console.log(JSON.stringify(await p.evaluate(() => { const c = window.__shesha.clutter(); return { loose: c.loose, knocked: c.knocked }; }))); }
await p.screenshot({path: process.argv[2] || '/tmp/props.png'});
await b.close(); })();
