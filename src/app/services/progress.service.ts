import { Injectable, signal } from '@angular/core';

/** Everything that survives a reload: money, where you were, what you drove, the clock and lifetime stats. */
export interface SaveGame {
  v: 1; at: number;
  cash: number; bank: number;
  pos: [number, number, number, number] | null;   // x, y, z, yaw of the player's car
  car: string | null; hour: number | null; weather: string | null;
  stats: Record<string, number>;
  weapons?: Record<string, { own: boolean; mag: number; res: number }>;
  owned?: string[]; props?: string[]; look?: { base: string; skin: string; hair: string; clothes: string };
}
export const PROPERTIES = [
  { id: 'flat-manzini', name: 'Flat in Manzini CBD', price: 15000, rent: 60 },
  { id: 'shop-fairview', name: 'Tuck shop, Fairview', price: 40000, rent: 180 },
  { id: 'yard-matsapha', name: 'Scrap yard, Matsapha', price: 90000, rent: 450 },
  { id: 'hotel-ngwane', name: 'Guest house, Ngwane Park', price: 160000, rent: 900 },
  // player homes (one unique house per town, enterable; see game/graphics/homes.ts): safe houses that heal and save, no rent
  { id: 'home-manzini', name: 'Townhouse, Manzini', price: 60000, rent: 0 },
  { id: 'home-matsapha', name: "Worker's cottage, Matsapha", price: 25000, rent: 0 },
  { id: 'home-kwaluseni', name: 'Family house, Kwaluseni', price: 45000, rent: 0 },
  { id: 'home-malkerns', name: 'Farmhouse, Malkerns', price: 85000, rent: 0 },
  { id: 'home-ezulwini', name: 'Pool villa, Ezulwini', price: 220000, rent: 0 },
  { id: 'home-lobamba', name: 'Homestead, Lobamba', price: 30000, rent: 0 },
  { id: 'home-mbabane', name: 'Hillside house, Mbabane', price: 140000, rent: 0 },
  { id: 'home-mantenga', name: 'Thatched lodge, Mantenga', price: 110000, rent: 0 },
];
const KEY = 'shesha.save.', SLOTS = 3;
const fresh = (): SaveGame => ({ v: 1, at: 0, cash: 2500, bank: 0, pos: null, car: null, hour: null, weather: null, stats: {} });

/**
 * Save slots + the wallet (Emalangeni, E). Autosaves every 30 s and on page hide into localStorage (slot 0 = autosave);
 * manual slots 1..2. Cash is lost on WASTED (hospital) and fined on BUSTED; the bank is safe.
 */
@Injectable({ providedIn: 'root' })
export class ProgressService {
  readonly cash = signal(2500);
  readonly bank = signal(0);
  stats: Record<string, number> = {};
  /** Arsenal state (see game/weapons.ts); the same object is mutated in place. */
  weapons: Record<string, { own: boolean; mag: number; res: number }> = {};
  /** Filled by the app just before a save (position, car, clock). */
  snapshot?: () => Pick<SaveGame, 'pos' | 'car' | 'hour' | 'weather'>;
  /** Cars bought at the dealer (ids from the car catalogue). */
  owned: string[] = [];
  /** Properties bought (see PROPERTIES): each pays rent into the bank every minute of play. */
  props: string[] = [];
  private rentT = 0;
  /** The player's character look (V-Me creator in the phone's Style app). */
  look = { base: 'base-male', skin: '#6e4228', hair: '#151010', clothes: '#c9783a' };
  private t = 0;
  /** Autosave (default ON): every 30 s, on a passed mission, on page hide. OFF = GTA-style: save at a home you own (O) or from the phone's Saves app. */
  readonly autosave = signal(ProgressService.loadAuto());
  private static loadAuto(): boolean { try { return localStorage.getItem('shesha.autosave') !== '0'; } catch { return true; } }
  setAutosave(on: boolean): void { this.autosave.set(on); try { localStorage.setItem('shesha.autosave', on ? '1' : '0'); } catch { /* private mode */ } }
  /** Called by every automatic save point; does nothing while autosave is off. */
  autoSave(): void { if (this.autosave()) this.save(0); }

  constructor() {
    const s = this.read(0); if (s) { this.cash.set(s.cash); this.bank.set(s.bank); this.stats = { ...s.stats }; this.weapons = s.weapons ?? {}; this.owned = s.owned ?? []; this.props = s.props ?? []; if (s.look) this.look = s.look; }
    if (typeof window !== 'undefined') window.addEventListener('pagehide', () => this.autoSave());
  }

  /** Money in (+) or out (-). Spending more than you carry takes the rest from the bank; returns false if you cannot pay at all. */
  pay(n: number, why = ''): boolean {
    if (n >= 0) { this.cash.update((c) => c + Math.round(n)); return true; }
    const need = -Math.round(n), c = this.cash();
    if (c >= need) { this.cash.set(c - need); return true; }
    if (c + this.bank() < need) { this.cash.set(0); this.bank.update((b) => Math.max(0, b - (need - c))); this.count('debt:' + why); return false; }
    this.cash.set(0); this.bank.update((b) => b - (need - c)); return true;
  }
  deposit(n: number): void { n = Math.min(n, this.cash()); this.cash.update((c) => c - n); this.bank.update((b) => b + n); }
  count(k: string, n = 1): void { this.stats[k] = (this.stats[k] ?? 0) + n; }

  /** Call every frame: autosave each 30 s. */
  tick(dt: number): void { this.rentT += dt; if (this.rentT >= 60) { this.rentT = 0; const r = this.props.reduce((a, id) => a + (PROPERTIES.find((q) => q.id === id)?.rent ?? 0), 0); if (r) this.bank.update((b) => b + r); }
    this.t += dt; if (this.t > 30) { this.t = 0; this.autoSave(); } }

  save(slot: number): SaveGame {
    const g: SaveGame = { ...fresh(), ...(this.snapshot?.() ?? {}), at: Date.now(), cash: this.cash(), bank: this.bank(), stats: { ...this.stats }, weapons: JSON.parse(JSON.stringify(this.weapons)), owned: [...this.owned], props: [...this.props], look: { ...this.look } };
    try { localStorage.setItem(KEY + slot, JSON.stringify(g)); } catch { /* storage full or blocked: play on */ }
    return g;
  }
  read(slot: number): SaveGame | null {
    try { const raw = localStorage.getItem(KEY + slot); if (!raw) return null; const g = JSON.parse(raw) as SaveGame; return g?.v === 1 ? { ...fresh(), ...g } : null; } catch { return null; }
  }
  slots(): (SaveGame | null)[] { return Array.from({ length: SLOTS }, (_, i) => this.read(i)); }
  /** Load a slot's wallet + stats; returns it so the app can restore position / car / clock. */
  load(slot: number): SaveGame | null { const g = this.read(slot); if (!g) return null; this.cash.set(g.cash); this.bank.set(g.bank); this.stats = { ...g.stats }; for (const k of Object.keys(this.weapons)) delete this.weapons[k]; Object.assign(this.weapons, g.weapons ?? {}); this.owned = g.owned ?? []; this.props = g.props ?? []; if (g.look) this.look = g.look; return g; }
  wipe(): void { for (let i = 0; i < SLOTS; i++) try { localStorage.removeItem(KEY + i); } catch { /* ignore */ } const f = fresh(); this.cash.set(f.cash); this.bank.set(f.bank); this.stats = {}; this.owned = []; this.props = []; }
}
