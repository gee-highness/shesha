// Load time to "Go" button and JS heap after spawn (headless, local server: compare builds, not absolute).
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--enable-precise-memory-info']}); const p = await b.newPage({viewport:{width:800,height:500}});
p.on('pageerror', e => console.log('PERR', e.message));
const t0 = Date.now(); await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])',{timeout:300000});
const tl = Date.now() - t0; await p.keyboard.press('Enter'); await p.waitForTimeout(10000);
const heap = await p.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1e6));
console.log('load s', (tl / 1000).toFixed(1), 'heap MB', heap);
await b.close(); })();
