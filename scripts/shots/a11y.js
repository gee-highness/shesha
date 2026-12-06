// M12: accessibility settings apply (text size, contrast, cvd filter, reduce motion).
const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:640}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300/?fresh'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(6000);
await p.keyboard.press('F1'); await p.waitForTimeout(500);
if (!(await p.locator('app-help').count())) { await p.keyboard.press('Slash'); await p.waitForTimeout(500); }
console.log('help open', await p.locator('app-help').count());
await p.click('text=/Text size/'); await p.click('text=/High contrast/'); await p.click('text=/Colour-vision/'); await p.click('text=/Reduce camera/'); await p.waitForTimeout(300);
console.log(await p.evaluate(() => [document.documentElement.style.fontSize, document.body.style.filter, localStorage.getItem('shesha.reduce')]));
await b.close(); })();
