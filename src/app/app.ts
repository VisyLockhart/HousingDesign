import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { GameDataStore } from './core/game-data';
import { ListStore } from './core/list-store';
import { ShopStore } from './core/shops';
import { Toast } from './core/toast';
import { ViewNav } from './core/view-nav';
import { DropZone } from './ui/drop-zone';
import { HouseViewer } from './ui/house-viewer';
import { modelHost } from './three/model-host';
import { ItemList } from './ui/item-list';
import { MapDialog } from './ui/map-dialog';
import { Ledger } from './ui/ledger';
import { SettingsDialog } from './ui/settings-dialog';
import { UpdateBanner } from './ui/update-banner';
import { APP_VERSION } from './version';

const HOUSE: Record<string, string> = { Small: '小型房屋', Medium: '中型房屋', Large: '大型房屋', Apartment: '公寓' };
/** 插件一次最多讀 400 個室內物件;剛好 400 件時可能被截斷 */
const PLUGIN_READ_LIMIT = 400;

@Component({
  selector: 'app-root',
  imports: [DropZone, HouseViewer, Ledger, ItemList, MapDialog, SettingsDialog, UpdateBanner],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-update-banner />
    <div class="wrap">
      <header class="top">
        <h1 class="brand">裝修採購單</h1>
        <span class="ver">v{{ version }}</span>
        <span class="spacer"></span>
        @if (store.layout()) {
          <button type="button" class="btn ghost" (click)="store.close()">換一個檔案</button>
        }
        <button type="button" class="btn ghost" (click)="settings.open()">設定</button>
      </header>

      @if (gameData.error()) {
        <div class="error" role="alert">{{ gameData.error() }}</div>
      }

      @if (store.layout(); as layout) {
        <div class="filebar">
          <span class="fname">{{ layout.fileName }}</span>
          <div class="kv"><small>房型</small><span>{{ house(layout.houseSize) }}</span></div>
          <div class="kv"><small>家具</small><span>{{ layout.interior.length + layout.exterior.length }} 件</span></div>
          <div class="kv"><small>品項</small><span>{{ kinds() }} 種</span></div>
          <div class="kv"><small>需要染色</small><span>{{ store.list()?.dyedCount ?? 0 }} 件・{{ store.list()?.rows?.dyes?.length ?? 0 }} 色</span></div>
        </div>
        @if (layout.interior.length === readLimit) {
          <div class="notice">
            <span aria-hidden="true">⚠</span>
            <div><strong>室內家具剛好 {{ readLimit }} 件。</strong>如果這份檔案是用遊戲內插件存的，可能被讀取上限截斷，實際件數也許更多。</div>
          </div>
        }
        @if (has3d) {
        <div class="view-switch seg" role="group" aria-label="檢視">
          <button type="button" [attr.aria-pressed]="view() === 'list'" (click)="view.set('list')">採購清單</button>
          <button type="button" [attr.aria-pressed]="view() === '3d'" (click)="view.set('3d')">3D 檢視</button>
        </div>
        }
        @if (view() === '3d') {
          <!-- three.js 只在打開 3D 檢視時才下載 -->
          @defer {
            <app-house-viewer />
          } @loading (minimum 200ms) {
            <p class="foot">載入 3D 檢視…</p>
          } @error {
            <div class="error" role="alert">3D 檢視載入失敗。請確認網路連線後重新整理頁面。</div>
          }
        } @else if (store.list()) {
          <app-ledger />
          <app-item-list />
        }
        @if (view() === 'list') {
        <p class="foot">
          價格來源:Universalis 陸行鳥資料中心，只計目前開放的 7 個伺服器。「7 日成交中位數」是近 7 天成交單價的中位數，比平均值不容易被少數高價拉高。
          近 7 天沒有成交時改用目前最低掛單，並標示出來。NPC 商店有賣而且比較便宜的物品用商店價。染劑只能向 NPC 購買。
        </p>
        }
      } @else {
        <app-drop-zone />
      }
    </div>
    <app-settings-dialog #settings />
    <app-map-dialog />
    @if (toast.current(); as t) {
      <div class="toast" [class.warn]="t.tone === 'warn'" role="status" aria-live="polite">{{ t.text }}</div>
    }
  `,
})
export class App {
  protected readonly store = inject(ListStore);
  protected readonly gameData = inject(GameDataStore);
  protected readonly toast = inject(Toast);
  private readonly shops = inject(ShopStore);
  protected readonly version = APP_VERSION;
  protected readonly readLimit = PLUGIN_READ_LIMIT;
  /** 採購清單或 3D 檢視(3D 檢視點家具時會切回清單) */
  protected readonly view = inject(ViewNav).view;
  /** 模型網址還沒設定時(正式站在填入 R2 網址前)不顯示 3D 切換 */
  protected readonly has3d = modelHost() !== '';
  protected readonly house = (s: string) => HOUSE[s] ?? (s || '未知');
  protected readonly kinds = computed(() => {
    const l = this.store.list();
    return l ? l.rows.interior.length + l.rows.exterior.length : 0;
  });

  constructor() {
    void this.gameData.load();
    void this.shops.load();
    void this.store.restore();
    // 安裝成 App 後,可以直接用它開啟 .json 檔(manifest 的 file_handlers,Chromium 系桌面瀏覽器支援)
    const queue = (window as unknown as { launchQueue?: { setConsumer(cb: (p: { files: FileSystemFileHandle[] }) => void): void } }).launchQueue;
    queue?.setConsumer(async ({ files }) => {
      const handle = files[0];
      if (handle) await this.store.openFile(await handle.getFile());
    });
  }
}
