import { ChangeDetectionStrategy, Component, ElementRef, inject, viewChild } from '@angular/core';
import { AppUpdate } from '../core/app-update';
import { GameDataStore } from '../core/game-data';
import { MotionPref, Settings } from '../core/settings';
import { APP_VERSION } from '../version';

/** 設定:特效、檢查更新、版本與資料來源 */
@Component({
  selector: 'app-settings-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dlg class="panel" aria-labelledby="settings-title" (click)="onBackdrop($event)">
      <h2 id="settings-title">設定</h2>
      <label class="field">
        特效
        <select [value]="settings.motion()" (change)="setMotion($any($event.target).value)">
          <option value="auto">跟隨系統設定</option>
          <option value="standard">標準</option>
          <option value="reduced">關閉</option>
        </select>
        <small>標準:總價數字滾動、價格查完時金色光澤掃過一次。系統開啟「減少動態效果」時，跟隨系統會自動關閉。</small>
      </label>
      <div class="field">
        版本 {{ version }}
        @if (up.supported) {
          <button type="button" class="btn" [disabled]="up.checking()" (click)="up.checkAndNotify()">{{ up.checking() ? '檢查中…' : '檢查更新' }}</button>
        } @else {
          <small>安裝成 App 或用正式網址開啟後，才會自動檢查更新。</small>
        }
      </div>
      <p class="about">
        物品名稱、圖示編號與染劑:繁中服解包資料(thewakingsands/ffxiv-datamining-tc){{ dataDate() }}。
        NPC 商店位置也來自同一份資料。市場價格:Universalis。圖示與地圖底圖:XIVAPI。
        FINAL FANTASY XIV © SQUARE ENIX CO., LTD.
      </p>
      <div class="actions"><button type="button" class="btn primary" (click)="close()">完成</button></div>
    </dialog>
  `,
})
export class SettingsDialog {
  protected readonly settings = inject(Settings);
  protected readonly up = inject(AppUpdate);
  private readonly gameData = inject(GameDataStore);
  protected readonly version = APP_VERSION;
  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');

  protected dataDate(): string {
    const at = this.gameData.data()?.generatedAt;
    return at ? `,${at.slice(0, 10)} 產生` : '';
  }

  open(): void {
    this.dlg().nativeElement.showModal();
  }

  close(): void {
    this.dlg().nativeElement.close();
  }

  protected setMotion(v: MotionPref): void {
    this.settings.motion.set(v);
  }

  /** 點對話框外的遮罩關閉 */
  protected onBackdrop(e: MouseEvent): void {
    if (e.target === this.dlg().nativeElement) this.close();
  }
}
