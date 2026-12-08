import { Injectable, computed, effect, signal } from '@angular/core';
import {
  Quality,
  QualityChoice,
  SavedQuality,
  effectiveQuality,
  lowerQuality,
  readQuality,
  writeQuality,
} from './quality';

/**
 * 3D 畫質的設定(`fl:3d-quality`):設定對話框選等級,3D 檢視依顯示卡挑預設、太慢時降級。
 * 不匯入 three.js,設定對話框在主程式裡也會用到。
 */
@Injectable({ providedIn: 'root' })
export class QualitySettings {
  readonly saved = signal<SavedQuality>(readQuality());
  /** 依顯示卡挑的等級;開過 3D 檢視後才知道 */
  readonly detected = signal<Quality | null>(null);
  readonly effective = computed(() => effectiveQuality(this.saved(), this.detected() ?? 'high'));
  /** 選「自動」時會用的等級 */
  readonly auto = computed(() =>
    effectiveQuality({ ...this.saved(), choice: 'auto' }, this.detected() ?? 'high'),
  );

  constructor() {
    effect(() => writeQuality(this.saved()));
  }

  /** 手動選擇;改回自動時重新從顯示卡預設開始(清掉降級紀錄) */
  choose(choice: QualityChoice): void {
    this.saved.set({ choice });
  }

  /** 自動模式下降一級並記住;手動選的不動。回傳是否有降 */
  downgrade(): boolean {
    if (this.saved().choice !== 'auto') return false;
    const next = lowerQuality(this.effective());
    if (!next) return false;
    this.saved.set({ choice: 'auto', cap: next });
    return true;
  }
}
