// M7 v2: aircraft — take off from the airport, climb, land.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300/?fresh'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
const ap = await p.evaluate(() => window.__shesha.wb.meta.snaps.airport);
await p.evaluate(([x,z]) => window.__shesha.tpRoad(x, z), ap); await p.waitForTimeout(5000);
await p.mouse.click(500, 300); await p.keyboard.press('Digit0'); await p.waitForTimeout(1000);
const st = () => p.evaluate(() => { const q = window.__shesha.plane(); return q && { act: q.active, spd: +q.speed.toFixed(1), y: +q.pos.y.toFixed(1), og: q.onGround, pitch: +q.pitch.toFixed(2), crashed: q.crashed }; });
console.log('started', JSON.stringify(await st()));
await p.keyboard.down('w'); for (let i = 0; i < 12; i++) { await p.waitForTimeout(2500); const s = await st(); if (i % 3 === 2) console.log('roll', JSON.stringify(s)); if (s.spd > 45) break; }
await p.keyboard.down(' '); for (let i = 0; i < 8; i++) { await p.waitForTimeout(2500); console.log('climb', JSON.stringify(await st())); if (!(await st()).og && (await st()).y > 60) break; }
await p.keyboard.up(' ');
await p.evaluate(() => { const q = window.__shesha.plane(); q.pitch = -0.7; });
for (let i = 0; i < 6; i++) { await p.waitForTimeout(2500); const s = await st(); console.log('dive', JSON.stringify(s)); if (s.crashed > 0) break; }
await p.waitForTimeout(5000); console.log('after crash', JSON.stringify(await st()));
await p.screenshot({path: process.argv[2] || '/tmp/plane.png'});
await b.close(); })();
