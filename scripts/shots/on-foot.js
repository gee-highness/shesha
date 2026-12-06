// M4 on foot: get out (E), sprint forward, turn back and walk into our own parked car (must be stopped by its box), get back in,
// then stand by a traffic car and carjack it. Screenshots: <prefix>-out.png, <prefix>-walk.png.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
p.on('pageerror', e => console.log('PERR', e.message));
const pre = process.argv[2] || '/tmp/foot';
await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
const st = () => p.evaluate(() => { const f = window.__shesha.foot(), v = window.__shesha.veh.position; return f ? { active: f.active, x: +f.pos.x.toFixed(2), y: +f.pos.y.toFixed(2), z: +f.pos.z.toFixed(2), g: f.grounded, car: [+v.x.toFixed(2), +v.z.toFixed(2)], dCar: +Math.hypot(f.pos.x - v.x, f.pos.z - v.z).toFixed(2), hij: f.hijacks } : null; });
await p.evaluate(() => window.__shesha.veh.velocity.set(0, 0, 0)); await p.waitForTimeout(500);
await p.keyboard.press('KeyE'); await p.waitForTimeout(1500);
const s0 = await st(); console.log('out', JSON.stringify(s0));
await p.screenshot({path: pre + '-out.png'});
await p.keyboard.down('ShiftLeft'); await p.keyboard.down('KeyW'); await p.waitForTimeout(4000); await p.keyboard.up('KeyW'); await p.keyboard.up('ShiftLeft');
const s1 = await st(); console.log('sprinted', JSON.stringify(s1), 'moved', Math.hypot(s1.x - s0.x, s1.z - s0.z).toFixed(1));
await p.screenshot({path: pre + '-walk.png'});
// face the car and walk into it: must stop outside its box
await p.evaluate(() => { const f = window.__shesha.foot(), v = window.__shesha.veh.position; f.yaw = Math.atan2(v.x - f.pos.x, v.z - f.pos.z); });
await p.keyboard.down('ShiftLeft'); await p.keyboard.down('KeyW'); await p.waitForTimeout(9000); await p.keyboard.up('KeyW'); await p.keyboard.up('ShiftLeft');
const s2 = await st(); console.log('into car', JSON.stringify(s2), '(dCar must stay >= ~0.9)');
await p.keyboard.press('KeyE'); await p.waitForTimeout(800); console.log('back in', JSON.stringify(await st()));
// carjack: out again, stand beside the nearest traffic car
await p.keyboard.press('KeyE'); await p.waitForTimeout(800);
const cars = await p.evaluate(() => window.__shesha.traffic().map((c) => [c.x, c.z, c.hw]));
const v = s2.car; cars.sort((a, c) => Math.hypot(a[0] - v[0], a[1] - v[1]) - Math.hypot(c[0] - v[0], c[1] - v[1]));
console.log('traffic cars', cars.length);
if (cars.length) {
  await p.evaluate(([x, z, hw]) => { const f = window.__shesha.foot(); f.pos.set(x + hw + 0.6, f.pos.y, z); window.__shesha.toggleFoot(); }, cars[0]);
  await p.waitForTimeout(500); const s3 = await st(); console.log('carjack', JSON.stringify(s3), 'car now near', cars[0].slice(0, 2).map((n) => n.toFixed(1)));
}
// fall damage: drop from 9 m above the ground
await p.keyboard.press('KeyE'); await p.waitForTimeout(800);
await p.evaluate(() => { const f = window.__shesha.foot(); f.pos.y += 9; f.grounded = false; f.peakY = f.pos.y; });
for (let i = 0; i < 40 && !(await p.evaluate(() => window.__shesha.foot().grounded)); i++) await p.waitForTimeout(500);
console.log('after 9 m fall', JSON.stringify(await p.evaluate(() => { const f = window.__shesha.foot(); return { health: Math.round(f.health), down: +f.downT.toFixed(2), g: f.grounded }; })));
await p.screenshot({path: pre + '-hud.png'});
await b.close(); })();
