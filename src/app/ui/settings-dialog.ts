import { ChangeDetectionStrategy, Component, ElementRef, inject, viewChild } from '@angular/core';
import { AppUpdate } from '../core/app-update';
import { GameDataStore } from '../core/game-data';
import { MotionPref, Settings } from '../core/settings';
import { QUALITY_NAME, QualityChoice } from '../three/quality';
import { QualitySettings } from '../three/quality-settings';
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
      <label class="field">
        3D 檢視的畫質
        <select [value]="quality.saved().choice" (change)="setQuality($any($event.target).value)">
          <option value="auto">自動{{ autoLabel() }}</option>
          <option value="ultra">最高</option>
          <option value="high">高</option>
          <option value="medium">中</option>
          <option value="low">低</option>
        </select>
        @if (quality.saved().cap) {
          <button type="button" class="btn" (click)="setQuality('auto')">重新自動挑選</button>
        }
        <small>自動:依顯示卡挑選，畫面太慢時自動降一級並記住;「重新自動挑選」清掉降級紀錄。最高:陰影、環境光遮蔽、TRAA、光暈;高:改用 SMAA;中:陰影解析度減半、不開環境光遮蔽與光暈;低:只有環境光照。</small>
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
        NPC 商店位置也來自同一份資料。道具加入的版本:Teamcraft、Re:MakePlace。市場價格:Universalis。圖示與地圖底圖:XIVAPI。
        FINAL FANTASY XIV © SQUARE ENIX CO., LTD.
      </p>
      <div class="actions"><button type="button" class="btn primary" (click)="close()">完成</button></div>
    </dialog>
  `,
})
export class SettingsDialog {
  protected readonly settings = inject(Settings);
  protected readonly quality = inject(QualitySettings);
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

  protected setQuality(v: QualityChoice): void {
    this.quality.choose(v);
  }

  /** 開過 3D 檢視後才知道自動會選哪一級 */
  protected autoLabel(): string {
    return this.quality.detected() ? `(目前:${QUALITY_NAME[this.quality.auto()]})` : '';
  }

  /** 點對話框外的遮罩關閉 */
  protected onBackdrop(e: MouseEvent): void {
    if (e.target === this.dlg().nativeElement) this.close();
  }
}
