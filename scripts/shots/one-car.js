const { chromium } = require('playwright');
(async()=>{ const b = await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p = await b.newPage({viewport:{width:1000,height:600}});
p.on('pageerror', e => console.log('PERR', e.message));
await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])',{timeout:150000}); await p.keyboard.press('Enter'); await p.waitForTimeout(4000);
await p.mouse.click(500,300);
const count = () => p.evaluate(()=>{ const v = window.__shesha.veh; let root=null; window.__shesha.scene.traverse(o=>{ if(o.name==='VehicleRoot') root=o; });
  let holder=0, other=0; root.traverse(o=>{ if(!o.isMesh) return; let vis=true,q=o; while(q){ if(!q.visible) vis=false; q=q.parent; } if(!vis) return; let inH=false; q=o; while(q){ if(q.name==='PlayerCarModel') inH=true; q=q.parent; } if(inH) holder++; else other++; });
  const h = root.getObjectByName('PlayerCarModel'); const wp = h.getWorldPosition(new h.position.constructor()); return { holderMeshes: holder, placeholderMeshesVisible: other, modelBelowBody: +(v.position.y - wp.y).toFixed(3) }; });
console.log('start', JSON.stringify(await count()));
for (let i = 0; i < 8; i++) { await p.keyboard.press('KeyC'); await p.waitForTimeout(400); }
console.log('after cycling cameras', JSON.stringify(await count()));
await p.keyboard.down('KeyW'); const ys=[]; for (let i=0;i<8;i++){ await p.waitForTimeout(500); ys.push((await count()).modelBelowBody); } await p.keyboard.up('KeyW');
console.log('model offset under the body while driving (must be constant):', ys.join(' '));
await p.screenshot({path: process.argv[2]}); await b.close(); })();
