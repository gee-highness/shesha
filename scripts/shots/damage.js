// M7 v1: a 12 m/s crash dents the model, drops health, smokes below 50 %, then a wreck bills + repairs the car; the mechanic repairs.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
p.on('pageerror', e => console.log('PERR', e.message));
const pre = process.argv[2] || '/tmp/damage';
await p.goto('http://localhost:4300/?fresh'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
await p.evaluate(() => window.__shesha.veh.velocity.set(0,0,0)); await p.keyboard.press('KeyC'); await p.waitForTimeout(500);   // a chase camera that shows the front
const h = () => p.evaluate(() => Math.round(window.__shesha.damage.health));
console.log('health', await h()); await p.screenshot({path: pre + '-0.png'});
await p.evaluate(() => { const s = window.__shesha; const f = s.veh; s.crash(14); }); await p.waitForTimeout(800); console.log('after 14 m/s', await h());
await p.evaluate(() => window.__shesha.crash(14)); await p.waitForTimeout(1500); console.log('after 2nd', await h()); await p.screenshot({path: pre + '-1.png'});
const pw = await p.evaluate(() => window.__shesha.damage.power); console.log('power', pw.toFixed(2));
const cash = await p.evaluate(() => window.__shesha.progress.cash());
await p.evaluate(() => { for (let i = 0; i < 6; i++) window.__shesha.crash(16); }); await p.waitForTimeout(800);
console.log('wrecked->', await h(), 'cash', cash, '->', await p.evaluate(() => window.__shesha.progress.cash()));
await b.close(); })();
