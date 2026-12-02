import { Injectable, signal } from '@angular/core';

export type QualityTier = 'AUTO' | 'ULTRA' | 'HIGH' | 'MED' | 'LOW';
const ORDER: QualityTier[] = ['AUTO', 'ULTRA', 'HIGH', 'MED', 'LOW'];

/** User graphics preferences, persisted locally. */
@Injectable({ providedIn: 'root' })
export class SettingsService {
  readonly quality = signal<QualityTier>(SettingsService.load());
  private static load(): QualityTier {
    try { const v = localStorage.getItem('shesha.quality') as QualityTier | null; if (v && ORDER.includes(v)) return v; } catch { /* private mode */ }
    return 'AUTO';
  }
  /** The neon 'Neo-Eswatini' theme is retired: the city is always rendered as it really looks. */
  readonly theme = signal<'REAL' | 'NEO'>('REAL');
  toggleTheme(): void { /* retired */ }
  setQuality(q: QualityTier): void { this.quality.set(q); try { localStorage.setItem('shesha.quality', q); } catch { /* private mode */ } }
  cycleQuality(): void { this.setQuality(ORDER[(ORDER.indexOf(this.quality()) + 1) % ORDER.length]); }
}
