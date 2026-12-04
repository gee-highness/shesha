// M4 mantle: put a 1.6 m ledge in front of the player, hold W + jump, expect climbs>0 and y on top.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:800,height:500}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
await p.evaluate(() => window.__shesha.veh.velocity.set(0,0,0)); await p.keyboard.press('KeyE'); await p.waitForTimeout(1500);
const r = await p.evaluate(() => { const f = window.__shesha.foot(); f.yaw = 0; const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw), y = f.pos.y;
  const cx = f.pos.x + fx * 2.5, cz = f.pos.z + fz * 2.5, h = 1.6;
  f.world.collision.addPolygon([cx-2,cz-2,cx+2,cz-2,cx+2,cz+2,cx-2,cz+2], y-1, y+h, true, true);
  return { y, climbs: f.climbs, top: f.world.groundHeightAt(cx, cz, y + 2.3) }; });
console.log('setup', JSON.stringify(r));
await p.keyboard.down('KeyW'); await p.waitForTimeout(1500); await p.keyboard.down('Space'); await p.waitForTimeout(300); await p.keyboard.up('Space'); await p.waitForTimeout(3000); await p.keyboard.up('KeyW');
console.log('after', JSON.stringify(await p.evaluate(() => { const f = window.__shesha.foot(); return { y: +f.pos.y.toFixed(2), climbs: f.climbs, vaults: f.vaults, g: f.grounded }; })));
await b.close(); })();
