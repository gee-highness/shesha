// M4 ragdoll-lite: knock down, sample avatar pitch while down and during get-up (should rise to 0).
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:800,height:500}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
await p.evaluate(() => window.__shesha.veh.velocity.set(0,0,0)); await p.keyboard.press('KeyE'); await p.waitForTimeout(1500);
await p.evaluate(() => { const f = window.__shesha.foot(); f.downT = 0.65; });
const rot = () => p.evaluate(() => { const f = window.__shesha.foot(); return { down: +f.downT.toFixed(2), pitch: +f.stand.rotation.x.toFixed(2), y: +(f.stand.position.y - f.pos.y).toFixed(2) }; });
for (let i = 0; i < 6; i++) { console.log(JSON.stringify(await rot())); if (i === 1) await p.screenshot({path:'/tmp/ragdoll.png'}); await p.waitForTimeout(150); }
await b.close(); })();
