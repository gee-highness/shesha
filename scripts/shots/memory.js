// Where does the memory go? JS heap + total CPU-side geometry/texture bytes in the scene after the world has loaded.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info'] }); const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  p.on('pageerror', (e) => console.log('PERR', e.message));
  await p.goto('http://localhost:4300'); await p.waitForSelector('button.go:not([disabled])', { timeout: 300000 }); await p.keyboard.press('Enter'); await p.waitForTimeout(25000);
  const r = await p.evaluate(() => { const s = window.__shesha.scene; let geo = 0, idx = 0, n = 0, meshes = 0, inst = 0, tex = 0; const byName = {}, seen = new Set(), seenT = new Set(), big = [];
    s.traverse((o) => { if (!o.isMesh && !o.isPoints && !o.isLine) return; meshes++; if (o.isInstancedMesh) inst += o.instanceMatrix.array.byteLength; const g = o.geometry; if (!g || seen.has(g)) return; seen.add(g); let b = 0; for (const k in g.attributes) { const a = g.attributes[k]; if (a.array) b += a.array.byteLength; } if (g.index && g.index.array) { idx += g.index.array.byteLength; b += g.index.array.byteLength; } geo += b; n++; const nm = (o.name || o.material?.name || o.type).replace(/[:0-9,-]+.*$/, '') + (o.isInstancedMesh ? '[inst]' : ''); byName[nm] = (byName[nm] || 0) + b; if (b > 5e6) big.push([o.name || o.type, Math.round(b / 1e6)]);
      const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) for (const k in m) { const t = m[k]; if (t && t.isTexture && t.image && !seenT.has(t)) { seenT.add(t); const w = t.image.width || 0, h = t.image.height || 0; tex += w * h * 4 * 1.33; } } });
    const m = performance.memory; return { heapMB: Math.round(m.usedJSHeapSize / 1e6), geoMB: Math.round(geo / 1e6), indexMB: Math.round(idx / 1e6), instMB: Math.round(inst / 1e6), texMB: Math.round(tex / 1e6), meshes, geometries: n, byName: Object.fromEntries(Object.entries(byName).sort((a, c) => c[1] - a[1]).slice(0, 12).map(([k, v]) => [k, Math.round(v / 1e6)])), big: big.sort((a, c) => c[1] - a[1]).slice(0, 8) }; });
  console.log(JSON.stringify(r)); await b.close();
})();
