// M3: hero landmarks visible beside the named places.
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300/?fresh'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
console.log('landmarks', await p.evaluate(() => { const n = []; window.__shesha.scene.traverse(o => { if (o.name.startsWith('landmark-')) n.push(o.name + '@' + Math.round(o.position.x) + ',' + Math.round(o.position.y) + ',' + Math.round(o.position.z)); }); return n.join(' '); }));
await p.evaluate(() => window.__shesha.tpRoad(-30, 48)); await p.waitForTimeout(5000);
await p.screenshot({path: process.argv[2] || '/tmp/landmark.png'});
await b.close(); })();
