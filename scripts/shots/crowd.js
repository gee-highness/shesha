// Every pedestrian is a V-Me person: near ones animated, far ones the baked instanced crowd (no box figures). Shots: <pre>-crowd.png, <pre>-near.png
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }); const p = await b.newPage({ viewport: { width: 1000, height: 600 } });
  p.on('pageerror', (e) => console.log('PERR', e.message)); const pre = process.argv[2] || '/tmp/crowd', port = process.argv[3] || '4300';
  await p.goto('http://localhost:' + port); await p.waitForSelector('button.go:not([disabled])', { timeout: 300000 }); await p.keyboard.press('Enter'); await p.waitForTimeout(20000);
  const stats = () => p.evaluate(() => { const o = { crowdMeshes: 0, crowdDrawn: 0, boxFigures: 0, fullChars: 0 }; window.__shesha.scene.traverse((m) => {
    if (m.isInstancedMesh) { const n = m.geometry.attributes.position.count; if (m.name === 'vme-crowd') { o.crowdMeshes++; o.crowdDrawn += m.count; } else if (n < 200 && m.count > 0 && m.geometry.attributes.position.count === 24 * 0 + n && m.material.color && m.material.color.getHex() === 0x2b3340) o.boxFigures += m.count; }
    if (m.isSkinnedMesh && m.parent && m.parent.visible) o.fullChars++; }); return o; });
  console.log('stats', JSON.stringify(await stats()));
  const ped = await p.evaluate(() => { let best = null; window.__shesha.scene.traverse((m) => { if (m.name === 'vme-crowd' && m.count > 0 && !best) { const M = new (m.matrixWorld.constructor)(); m.getMatrixAt(0, M); best = [M.elements[12], M.elements[13], M.elements[14]]; } }); return best; });
  console.log('far ped', ped);
  if (ped) { await p.evaluate((q) => window.__shesha.cam([q[0] + 2.5, q[1] + 6, q[2] + 2.5, q[0], q[1] + 0.9, q[2]]), ped); await p.waitForTimeout(1500); await p.screenshot({ path: pre + '-crowd.png' }); }
  await p.evaluate(() => window.__shesha.cam(null)); await p.keyboard.press('KeyE'); await p.waitForTimeout(3000); await p.screenshot({ path: pre + '-near.png' });
  console.log('stats on foot', JSON.stringify(await stats()));
  await b.close();
})();
