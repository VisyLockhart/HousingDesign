import { Injectable, effect, signal } from '@angular/core';
import { PriceBasis } from './pricing';
import { KEY_SETTINGS, readJson, writeJson } from './storage';

/** 特效:跟隨系統(系統要求減少動態時關閉)、標準、關閉 */
export type MotionPref = 'auto' | 'standard' | 'reduced';

interface Saved {
  basis: PriceBasis;
  motion: MotionPref;
}

@Injectable({ providedIn: 'root' })
export class Settings {
  private readonly saved = readJson<Partial<Saved>>(KEY_SETTINGS, {});
  readonly basis = signal<PriceBasis>(this.saved.basis === 'ask' ? 'ask' : 'median');
  readonly motion = signal<MotionPref>(this.saved.motion ?? 'auto');

  constructor() {
    effect(() => {
      writeJson(KEY_SETTINGS, { basis: this.basis(), motion: this.motion() } satisfies Saved);
      document.documentElement.dataset['motion'] = this.effectiveMotion();
    });
  }

  /** 實際套用的特效等級 */
  effectiveMotion(): 'standard' | 'reduced' {
    const pref = this.motion();
    if (pref !== 'auto') return pref;
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduced' : 'standard';
  }
}
