import { Injectable, effect, signal } from '@angular/core';

export type QualityTier = 'AUTO' | 'ULTRA' | 'HIGH' | 'MED' | 'LOW';
const ORDER: QualityTier[] = ['AUTO', 'ULTRA', 'HIGH', 'MED', 'LOW'];

/** User graphics preferences, persisted locally. */
@Injectable({ providedIn: 'root' })
export class SettingsService {
  /** Accessibility (M12): text size, contrast, colour-vision filter and reduced camera motion; persisted and applied to the page. */
  readonly textScale = signal<number>(SettingsService.num('shesha.text', 1));
  readonly contrast = signal<boolean>(SettingsService.num('shesha.contrast', 0) === 1);
  readonly reduceMotion = signal<boolean>(SettingsService.num('shesha.reduce', 0) === 1);
  readonly cvd = signal<'off' | 'deuter' | 'tritan'>((['off', 'deuter', 'tritan'] as const)[SettingsService.num('shesha.cvd', 0)] ?? 'off');
  private static num(k: string, d: number): number { try { const v = Number(localStorage.getItem(k)); return Number.isFinite(v) && localStorage.getItem(k) !== null ? v : d; } catch { return d; } }
  private put(k: string, v: number): void { try { localStorage.setItem(k, String(v)); } catch { /* private mode */ } }
  constructor() {
    effect(() => {
      const d = document.documentElement; d.style.fontSize = `${16 * this.textScale()}px`;
      const f = [this.contrast() ? 'contrast(1.25) saturate(1.15)' : '', this.cvd() === 'deuter' ? 'hue-rotate(-18deg) saturate(1.2)' : this.cvd() === 'tritan' ? 'hue-rotate(24deg) saturate(1.2)' : ''].filter(Boolean).join(' ');
      document.body.style.filter = f || '';
    });
  }
  setText(v: number): void { this.textScale.set(v); this.put('shesha.text', v); }
  toggleContrast(): void { this.contrast.update((b) => !b); this.put('shesha.contrast', this.contrast() ? 1 : 0); }
  toggleReduce(): void { this.reduceMotion.update((b) => !b); this.put('shesha.reduce', this.reduceMotion() ? 1 : 0); }
  cycleCvd(): void { const o = ['off', 'deuter', 'tritan'] as const; this.cvd.set(o[(o.indexOf(this.cvd()) + 1) % 3]); this.put('shesha.cvd', o.indexOf(this.cvd())); }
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
