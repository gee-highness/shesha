import * as THREE from 'three';
import type { WorldBuilder } from './world-builder';

/**
 * Hero landmarks (M3): one distinctive, tall silhouette per district so places can be told apart from far away
 * (clock tower, chimney, control tower, spire, water tower, radio mast, market arch). Built once, placed beside the named snaps.
 */
const MAT = (c: number, e = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, emissive: e, emissiveIntensity: e ? 1.4 : 0 });
const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; return o; };
const cyl = (r0: number, r1: number, h: number, x: number, y: number, z: number, m: THREE.Material, seg = 14) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, h, seg), m); o.position.set(x, y, z); o.castShadow = true; return o; };

function build(kind: string): THREE.Group {
  const g = new THREE.Group(), stone = MAT(0xcfc7b6), dark = MAT(0x3b3b40), red = MAT(0xb53a2c), white = MAT(0xeeeeee), glow = MAT(0xff2020, 0xff2020);
  switch (kind) {
    case 'manzini': g.add(box(5, 22, 5, 0, 11, 0, stone), box(6.4, 1.2, 6.4, 0, 22.6, 0, dark)); for (const [x, z, r] of [[0, 2.55, 0], [0, -2.55, 0], [2.55, 0, 1], [-2.55, 0, 1]]) { const f = cyl(1.6, 1.6, 0.3, x, 17, z, white, 20); f.rotation.x = r ? 0 : Math.PI / 2; f.rotation.z = r ? Math.PI / 2 : 0; g.add(f); } g.add(cyl(0, 3.6, 5, 0, 25.5, 0, red, 4)); break;
    case 'matsapha': g.add(cyl(2.6, 1.8, 46, 0, 23, 0, MAT(0x9a5b44), 16), cyl(2.7, 2.7, 1.6, 0, 40, 0, white, 16), cyl(2.7, 2.7, 1.6, 0, 33, 0, red, 16), box(14, 8, 10, 12, 4, 0, MAT(0x8a8f96))); break;
    case 'airport': g.add(cyl(2.2, 1.6, 26, 0, 13, 0, white, 12), cyl(3.4, 4.2, 3.4, 0, 27.6, 0, MAT(0x5a7a92), 12), cyl(4.6, 4.6, 0.5, 0, 29.6, 0, dark, 12), cyl(0.1, 0.1, 5, 0, 32, 0, dark, 5), box(0.5, 0.5, 0.5, 0, 34.7, 0, glow)); break;
    case 'moneni': g.add(box(8, 8, 12, 0, 4, 0, stone), box(3, 14, 3, 0, 15, -4.5, stone), cyl(0, 2.1, 7, 0, 25.5, -4.5, MAT(0x4a4a52), 4), box(0.2, 2, 0.2, 0, 30, -4.5, dark), box(1.2, 0.2, 0.2, 0, 29.6, -4.5, dark)); break;
    case 'kwaluseni': g.add(cyl(0.6, 0.6, 22, 3, 11, 3, dark, 6), cyl(0.6, 0.6, 22, -3, 11, 3, dark, 6), cyl(0.6, 0.6, 22, 3, 11, -3, dark, 6), cyl(0.6, 0.6, 22, -3, 11, -3, dark, 6), cyl(6.5, 6.5, 8, 0, 26, 0, MAT(0x4a8bb0), 20), cyl(0, 6.6, 3, 0, 31.5, 0, dark, 20)); break;
    case 'fairview': g.add(cyl(0.9, 0.3, 48, 0, 24, 0, MAT(0xdddddd), 8), box(0.4, 0.4, 0.4, 0, 48.5, 0, glow)); for (const y of [14, 28, 40]) g.add(box(4 - y * 0.05, 0.15, 0.15, 0, y, 0, red)); break;
    case 'lobamba': g.add(box(18, 5, 10, 0, 2.5, 0, stone), box(12, 2.4, 7, 0, 6.2, 0, MAT(0x9a5b44)), cyl(0.15, 0.15, 24, 11, 12, 0, dark, 6), box(3.2, 1.8, 0.1, 12.7, 22, 0, MAT(0x1f5fb8))); break;   // parliament-style hall + flag mast
    case 'ezulwini': g.add(box(10, 28, 10, 0, 14, 0, MAT(0xd9d2c3)), box(11, 1.4, 11, 0, 28.7, 0, dark), box(6, 0.8, 0.3, 0, 26, 5.2, glow), box(22, 6, 12, 0, 3, -14, MAT(0xd9d2c3))); break;   // resort tower with a sign
    case 'malkerns': g.add(cyl(4.5, 4.5, 16, 0, 8, 0, MAT(0xd89a1e), 14), cyl(0, 4.6, 4, 0, 18, 0, MAT(0x2f7a3a), 8)); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.add(box(0.5, 4.5, 0.5, Math.cos(a) * 1.4, 21, Math.sin(a) * 1.4, MAT(0x2f7a3a))); } break;   // pineapple silo
    case 'mbabane': g.add(box(14, 38, 14, 0, 19, 0, MAT(0x9fb0bf)), box(15, 1.6, 15, 0, 38.8, 0, dark), cyl(0.15, 0.15, 14, 0, 46, 0, dark, 5), box(4, 4, 0.3, 0, 34, 7.2, MAT(0xf2f2ee)), box(10, 14, 9, 14, 7, 0, stone)); break;   // capital city office tower with clock face
    case 'mantenga': for (const [x, z] of [[-4, 0], [4, 1], [0, -5]]) g.add(cyl(2.6, 2.6, 2.6, x, 1.3, z, MAT(0xcdb98a), 12), cyl(0, 3.2, 2.8, x, 4, z, MAT(0xb89a45), 12)); g.add(box(0.8, 9, 0.8, 8, 4.5, -3, MAT(0x6b4a2a))); break;   // beehive huts of the cultural village
    case 'happy_valley': g.add(box(18, 12, 14, 0, 6, 0, MAT(0xe7dfd0)), box(12, 4, 0.4, 0, 10, 7.2, glow), box(8, 2.4, 6, 0, 13, 0, MAT(0xc0392b))); break;   // casino block with neon strip
    case 'mlilwane': g.add(box(1.2, 10, 1.2, -6, 5, 0, MAT(0x6b4a2a)), box(1.2, 10, 1.2, 6, 5, 0, MAT(0x6b4a2a)), box(14.5, 1.6, 2, 0, 10.4, 0, MAT(0xb89a45)), box(3, 2.2, 0.3, 0, 12.4, 0, MAT(0x2f7a3a))); break;   // thatched sanctuary gate
    case 'ngwane_park': for (const x of [-5, 5]) g.add(box(1.8, 11, 1.8, x, 5.5, 0, MAT(0xc8742e))); g.add(box(13, 1.8, 2.2, 0, 11.5, 0, MAT(0xc8742e)), box(10, 0.6, 1.2, 0, 13.1, 0, MAT(0x2f9a5a))); break;
  }
  return g;
}

export class Landmarks {
  constructor(scene: THREE.Scene, private world: WorldBuilder) {
    const snaps = world.meta.snaps ?? {};
    for (const k of Object.keys(snaps)) {
      const [x, z] = snaps[k]; const g = build(k); if (!g.children.length) continue;
      const lx = x + 38, lz = z + 22; g.position.set(lx, world.groundHeightAt(lx, lz, undefined), lz); g.name = 'landmark-' + k; scene.add(g);
    }
  }
}
