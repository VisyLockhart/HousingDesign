import { Injectable, computed, effect, signal } from '@angular/core';
import { CURRENT_PATCH, restorePatch } from './patch';
import { PriceBasis } from './pricing';
import { KEY_SETTINGS, readJson, writeJson } from './storage';

/** 特效:跟隨系統(系統要求減少動態時關閉)、標準、關閉 */
export type MotionPref = 'auto' | 'standard' | 'reduced';

interface Saved {
  basis: PriceBasis;
  motion: MotionPref;
  /** 自選的伺服器版本;null = 跟隨 App 記錄的目前版本 */
  patch: number | null;
}

@Injectable({ providedIn: 'root' })
export class Settings {
  private readonly saved = readJson<Partial<Saved>>(KEY_SETTINGS, {});
  readonly basis = signal<PriceBasis>(this.saved.basis === 'ask' ? 'ask' : 'median');
  readonly motion = signal<MotionPref>(this.saved.motion ?? 'auto');
  readonly patchChoice = signal<number | null>(restorePatch(this.saved.patch));
  /** 用來判斷道具是否已開放的伺服器版本 */
  readonly serverPatch = computed(() => this.patchChoice() ?? CURRENT_PATCH);

  constructor() {
    effect(() => {
      writeJson(KEY_SETTINGS, { basis: this.basis(), motion: this.motion(), patch: this.patchChoice() } satisfies Saved);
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
