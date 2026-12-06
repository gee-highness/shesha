// Pedestrian knockdown: aim the player's car at a person at speed; they must be thrown (pedHits++) and the car must lose a little speed.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(6000);
let peds = []; for (let i = 0; i < 30 && !peds.length; i++) { await p.waitForTimeout(1000); peds = await p.evaluate(() => window.__shesha.peds() || []); }
console.log('peds active', peds.length);
const [x, z] = peds[0];
await p.evaluate(([x, z]) => { const s = window.__shesha; s.tp(x, z - 3.2, 0); s.veh.velocity.set(0, 0, 14); }, [x, z]);
const v0 = await p.evaluate(() => window.__shesha.veh.velocity.length());
for (let i = 0; i < 12; i++) { await p.waitForTimeout(150); const h = await p.evaluate(() => window.__shesha.pedHits()); if (h) { console.log('hit after', (i + 1) * 150, 'ms'); break; } }
await p.waitForTimeout(400);
console.log(JSON.stringify(await p.evaluate(() => ({ hits: window.__shesha.pedHits(), speed: +window.__shesha.veh.velocity.length().toFixed(2) }))), 'start speed', v0.toFixed(2));
await p.screenshot({path: process.argv[2]}); await b.close(); })();
