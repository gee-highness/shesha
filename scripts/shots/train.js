// M7 train: exists, moves along the rail, is solid (car placed on the track bounces / is stopped).
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:900,height:550}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
const pos = () => p.evaluate(() => { const t = window.__shesha.train(); if (!t || !t.ready) return null; const b = t.bodies()[0]; return [Math.round(b.x), Math.round(b.z), +Math.hypot(b.vx, b.vz).toFixed(1), t.bodies().length]; });
const a = await pos(); console.log('loco', JSON.stringify(a)); if (!a) { await b.close(); return; }
await p.evaluate(([x, z]) => window.__shesha.tp(x + 25, z + 25, -2.36), a); await p.waitForTimeout(6000);
const c = await pos(); console.log('moved', JSON.stringify(c)); await p.screenshot({path: '/tmp/train.png'});
await b.close(); })();
