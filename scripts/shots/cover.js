// M5 cover: crouch against a wall -> inCover, hurt() takes 35%.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:800,height:500}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
await p.evaluate(() => window.__shesha.veh.velocity.set(0,0,0)); await p.keyboard.press('KeyE'); await p.waitForTimeout(1500);
await p.evaluate(() => { const f = window.__shesha.foot(); f.yaw = 0; const cx = f.pos.x, cz = f.pos.z + 1.0, y = f.pos.y;
  window.__wz = cz; f.world.collision.addPolygon([cx-3,cz-0.3,cx+3,cz-0.3,cx+3,cz+0.3,cx-3,cz+0.3], y-1, y+3, false, true); });
await p.keyboard.down('KeyC'); await p.keyboard.down('KeyW'); await p.waitForTimeout(3000);
console.log(JSON.stringify(await p.evaluate(() => { const f = window.__shesha.foot(); f.health = 100; f.hurt(20); const a = f.health; return { z: +(f.pos.z).toFixed(2), wallZ: +(window.__wz).toFixed(2), cover: f.inCover, crouch: f.crouching, hpAfter20: Math.round(a) }; })));
await b.close(); })();
