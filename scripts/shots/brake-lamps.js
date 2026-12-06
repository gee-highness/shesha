const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(4000); await p.mouse.click(500,300);
await p.screenshot({path:process.argv[2]+'-off.png'});
await p.keyboard.down('Space'); await p.waitForTimeout(800); await p.screenshot({path:process.argv[2]+'-brake.png'}); await p.keyboard.up('Space');
await p.evaluate(()=>window.__shesha.drive.toggleHazards()); const shots=[]; for (let i=0;i<4;i++){ await p.waitForTimeout(180); await p.screenshot({path:process.argv[2]+'-haz'+i+'.png'}); }
await b.close(); })();
