// M10 v1: Backslash cycles Shesha FM -> Sibebe Gospel -> Lowveld Rock -> off; the audio clock must advance and no errors may be thrown.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']}); const p = await b.newPage({viewport:{width:800,height:500}});
let errs = 0; p.on('pageerror', e => { errs++; console.log('PERR', e.message); });
await p.goto('http://localhost:4300/?fresh'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(5000);
for (let i = 0; i < 4; i++) { await p.keyboard.press('Backslash'); await p.waitForTimeout(2500); console.log(JSON.stringify(await p.evaluate(() => ({ st: window.__shesha.radio.station(), now: window.__shesha.radio.now() })))); }
console.log('errors', errs); await b.close(); })();
