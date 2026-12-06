export interface WeaponDef { id: string; name: string; melee?: boolean; dmg: number; rate: number; mag: number; maxRes: number; spread: number; pellets: number; range: number; auto: boolean; price: number; ammoPrice: number; reload: number }

export const WEAPONS: WeaponDef[] = [
  { id: 'fists', name: 'Fists', melee: true, dmg: 8, rate: 0.45, mag: 0, maxRes: 0, spread: 0, pellets: 1, range: 1.9, auto: false, price: 0, ammoPrice: 0, reload: 0 },
  { id: 'pistol', name: 'Pistol', dmg: 20, rate: 0.28, mag: 12, maxRes: 120, spread: 0.012, pellets: 1, range: 120, auto: false, price: 0, ammoPrice: 60, reload: 1.3 },
  { id: 'smg', name: 'SMG', dmg: 14, rate: 0.085, mag: 30, maxRes: 240, spread: 0.035, pellets: 1, range: 100, auto: true, price: 1800, ammoPrice: 120, reload: 1.8 },
  { id: 'shotgun', name: 'Shotgun', dmg: 12, rate: 0.85, mag: 6, maxRes: 48, spread: 0.09, pellets: 8, range: 40, auto: false, price: 2600, ammoPrice: 150, reload: 2.4 },
  { id: 'rifle', name: 'Rifle', dmg: 45, rate: 0.14, mag: 20, maxRes: 160, spread: 0.008, pellets: 1, range: 200, auto: true, price: 4200, ammoPrice: 220, reload: 2.2 },
];
interface Slot { own: boolean; mag: number; res: number }
export type WeaponSave = Record<string, Slot>;

/** Arsenal: ownership, magazines, reserve ammo, reload and fire-rate timing. Persisted through ProgressService.weapons. */
export class Arsenal {
  cur = 1; reloadT = 0; private cool = 0;
  constructor(public data: WeaponSave) {
    for (const w of WEAPONS) data[w.id] ??= { own: w.id === 'fists' || w.id === 'pistol', mag: w.mag, res: w.id === 'pistol' ? 36 : 0 };
  }
  get def(): WeaponDef { return WEAPONS[this.cur]; }
  get slot(): Slot { return this.data[this.def.id]; }
  select(i: number): boolean { if (i < 0 || i >= WEAPONS.length || !this.data[WEAPONS[i].id].own) return false; this.cur = i; this.reloadT = 0; return true; }
  cycle(d: number): void { for (let k = 1; k <= WEAPONS.length; k++) { const i = (this.cur + d * k + WEAPONS.length * 4) % WEAPONS.length; if (this.select(i)) return; } }
  tick(dt: number): void { this.cool = Math.max(0, this.cool - dt); if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) this.finishReload(); } }
  reload(): void { const w = this.def, s = this.slot; if (w.melee || this.reloadT > 0 || s.mag >= w.mag || s.res <= 0) return; this.reloadT = w.reload; }
  private finishReload(): void { const w = this.def, s = this.slot, n = Math.min(w.mag - s.mag, s.res); s.mag += n; s.res -= n; }
  /** True if a shot may be taken now (and consumes it). Auto-reloads on an empty magazine. */
  trigger(): boolean {
    const w = this.def, s = this.slot; if (this.cool > 0 || this.reloadT > 0) return false;
    if (!w.melee) { if (s.mag <= 0) { this.reload(); return false; } s.mag--; }
    this.cool = w.rate; return true;
  }
  buy(i: number): 'bought' | 'owned' { const w = WEAPONS[i], s = this.data[w.id]; if (s.own) return 'owned'; s.own = true; s.res = w.mag * 2; s.mag = w.mag; return 'bought'; }
  buyAmmo(i: number): boolean { const w = WEAPONS[i], s = this.data[w.id]; if (!s.own || w.melee || s.res >= w.maxRes) return false; s.res = Math.min(w.maxRes, s.res + w.mag * 2); return true; }
}
