import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { GameDataStore } from '../core/game-data';
import { ListStore } from '../core/list-store';
import { Settings } from '../core/settings';
import { Toast } from '../core/toast';
import { ViewNav } from '../core/view-nav';
import { isClick } from '../three/camera-focus';
import { CameraMode, HouseScene, LoadProgress, Picked } from '../three/house-scene';
import { modelHost } from '../three/model-host';
import { QUALITY_NAME, pickQuality } from '../three/quality';
import { QualitySettings } from '../three/quality-settings';
import { ModelsFile, ScenePlan, ShellsFile, planScene } from '../three/scene-plan';

const LEVEL_NAME: Record<string, string> = {
  Basement: '地下室',
  'Ground Floor': '一樓',
  'Upper Floor': '二樓',
};

/** 3D 檢視(D-0008 第一期):室內的房屋本體與家具,只檢視不編輯 */
@Component({
  selector: 'app-house-viewer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="viewer-bar">
      @if (plan(); as p) {
        @if (p.levels.length > 1) {
          <div class="seg" role="group" aria-label="樓層">
            @for (l of p.levels; track l) {
              <button type="button" [attr.aria-pressed]="level() === l" (click)="setLevel(l)">
                {{ levelName(l) }}
              </button>
            }
          </div>
        }
      }
      @if (canWalk) {
        <div class="seg" role="group" aria-label="鏡頭操作">
          <button type="button" [attr.aria-pressed]="mode() === 'walk'" (click)="setMode('walk')">
            漫遊
          </button>
          <button type="button" [attr.aria-pressed]="mode() === 'orbit'" (click)="setMode('orbit')">
            環繞
          </button>
        </div>
        @if (mode() === 'walk') {
          <span class="opt speed" title="漫遊時用滑鼠滾輪調整">速度 ×{{ speedText() }}</span>
        }
      }
      <label class="opt"
        ><input
          type="checkbox"
          [checked]="ceiling()"
          (change)="setCeiling($any($event.target).checked)"
        />
        天花板與吊燈</label
      >
      <label class="opt"
        ><input type="checkbox" [checked]="dye()" (change)="setDye($any($event.target).checked)" />
        染色</label
      >
      <label class="opt section"
        >剖面
        <input
          type="range"
          [min]="sectionMin"
          [max]="sectionMax"
          step="0.1"
          [value]="section() ?? sectionMax"
          [attr.aria-valuetext]="sectionText()"
          (input)="setSection(+$any($event.target).value)"
        />
        <span class="val">{{ sectionText() }}</span></label
      >
      <button type="button" class="btn ghost" [disabled]="!ready()" (click)="overview()">看整層</button>
      <span class="spacer"></span>
      <span class="status" aria-live="polite">{{ status() }}</span>
    </div>

    @if (error()) {
      <div class="error" role="alert">{{ error() }}</div>
    }

    <div
      class="viewer"
      #host
      (pointerdown)="onPointerDown($event)"
      (click)="onClick($event)"
    >
      @if (mode() === 'walk') {
        @if (locked()) {
          <i class="crosshair" aria-hidden="true"></i>
        } @else if (ready()) {
          <div class="walk-hint">
            <b>點畫面開始漫遊</b>
            <span>WASD 或方向鍵移動 · E / 空白鍵上升 · Q / Shift 下降</span>
            <span>移動滑鼠轉視角 · 滾輪調整速度 · 點準星對到的家具看名稱 · Esc 放開滑鼠</span>
          </div>
        }
      }
      @if (picked(); as pk) {
        <div class="pick">
          <b>{{ itemName(pk) }}</b>
          @if (pk.dye) {
            <span class="dye"
              ><i class="sw" [style.background]="'#' + pk.dye"></i
              >{{ pk.dyeSource === 'default' ? '預設染色' : '染色' }} #{{ pk.dye }}</span
            >
          }
          @if (inList(pk)) {
            @if (locked()) {
              <span class="dim">按 Esc 放開滑鼠後可「在清單中查看」</span>
            } @else {
              <button type="button" class="btn" (click)="showInList(pk)">在清單中查看</button>
            }
          }
        </div>
      }
    </div>

    @if (plan()?.missing?.length) {
      <details class="missing">
        <summary>{{ missingCount() }} 件家具沒有 3D 模型，以灰色方塊代替</summary>
        <ul>
          @for (m of plan()!.missing; track m.itemId) {
            <li>{{ itemName(m) }} ×{{ m.count }}</li>
          }
        </ul>
      </details>
    }
    <p class="foot">
      漫遊:點畫面鎖定滑鼠,WASD 或方向鍵前後左右、E / Q 上下,滑鼠轉視角,滾輪調整速度,可以穿牆,Esc 放開滑鼠。
      環繞:拖曳旋轉、滾輪或雙指縮放、右鍵或雙指拖曳平移；點家具顯示名稱並拉近。「看整層」回到全景；「剖面」切掉這層地板以上某個高度的房屋與家具，適合用家具當天花板的「封層」蓋法。只顯示室內;光照與陰影是近似，和遊戲內不完全相同。
      畫質可以在設定裡調整。
      模型取自 Re:MakePlace。FINAL FANTASY XIV © SQUARE ENIX CO., LTD.
    </p>
  `,
})
export class HouseViewer {
  private readonly store = inject(ListStore);
  private readonly gameData = inject(GameDataStore);
  private readonly settings = inject(Settings);
  private readonly quality = inject(QualitySettings);
  private readonly toast = inject(Toast);
  private readonly nav = inject(ViewNav);
  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');

  protected readonly plan = signal<ScenePlan | null>(null);
  protected readonly level = signal('');
  protected readonly ceiling = signal(false);
  protected readonly dye = signal(true);
  protected readonly picked = signal<Picked | null>(null);
  /** 有滑鼠、能鎖定游標時才提供漫遊;手機、平板只有環繞 */
  protected readonly canWalk =
    typeof matchMedia === 'function' &&
    matchMedia('(pointer: fine)').matches &&
    'requestPointerLock' in HTMLElement.prototype;
  /** 鏡頭操作:有滑鼠時預設漫遊 */
  protected readonly mode = signal<CameraMode>(this.canWalk ? 'walk' : 'orbit');
  protected readonly locked = signal(false);
  private readonly speed = signal(1);
  protected readonly speedText = computed(() => {
    const s = this.speed();
    return s < 1 ? s.toFixed(2) : s.toFixed(1);
  });
  /**
   * 剖面高度(離樓層地板的公尺數);null 是「不切」。一層樓高 7 公尺,拉到最右邊就是不切。
   * 「不切」仍畫到上一層的地板面為止(house-scene 的 applySection),最上層才完全不切。
   */
  protected readonly section = signal<number | null>(null);
  protected readonly sectionMin = 0.5;
  protected readonly sectionMax = 7;
  protected readonly sectionText = computed(() => {
    const h = this.section();
    return h === null ? '不切' : `${h.toFixed(1)} 公尺`;
  });
  protected readonly error = signal('');
  private readonly progress = signal<LoadProgress | null>(null);
  private readonly backend = signal('');

  protected readonly missingCount = computed(() =>
    (this.plan()?.missing ?? []).reduce((n, m) => n + m.count, 0),
  );
  protected readonly status = computed(() => {
    const p = this.progress();
    if (!p) return '準備中…';
    const failed = p.failed ? `,${p.failed} 個載入失敗` : '';
    if (p.done < p.total) return `載入模型 ${p.done} / ${p.total}${failed}`;
    return `${this.backend()} · 畫質${QUALITY_NAME[this.quality.effective()]}${failed}`;
  });
  protected readonly levelName = (l: string) => LEVEL_NAME[l] ?? l;

  private scene: HouseScene | null = null;
  /** scene 初始化完成(讓畫質的 effect 重新執行) */
  protected readonly ready = signal(false);
  /** 按下的位置;放開時移動太多就當成拖曳鏡頭,不算點選 */
  private down: { x: number; y: number } | null = null;
  private building = 0;
  private destroyed = false;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => void this.start());
    destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.scene?.dispose();
      this.scene = null;
    });
    // 換了佈局檔就重建場景
    effect(() => {
      const layout = this.store.layout();
      if (layout && this.scene) void this.rebuild();
    });
    // 畫質(設定裡手動選、或自動降級)與減少動態效果
    effect(() => {
      const q = this.quality.effective();
      const reduced = this.settings.effectiveMotion() === 'reduced';
      if (!this.ready()) return;
      this.scene!.setQuality(q);
      this.scene!.reducedMotion = reduced;
    });
  }

  protected itemName(x: { itemId: number; name: string }): string {
    return this.gameData.data()?.items.get(x.itemId)?.name ?? x.name ?? `#${x.itemId}`;
  }

  protected setLevel(l: string): void {
    this.level.set(l);
    this.picked.set(null);
    this.scene?.setLevel(l);
  }
  protected setMode(m: CameraMode): void {
    this.mode.set(m);
    this.picked.set(null);
    this.scene?.setCameraMode(m);
  }
  protected setCeiling(on: boolean): void {
    this.ceiling.set(on);
    this.scene?.setCeiling(on);
  }
  protected setSection(v: number): void {
    const h = v >= this.sectionMax ? null : v;
    this.section.set(h);
    this.scene?.setSection(h);
  }
  protected setDye(on: boolean): void {
    this.dye.set(on);
    this.scene?.setDye(on);
  }

  protected onPointerDown(e: PointerEvent): void {
    this.down = e.isPrimary ? { x: e.clientX, y: e.clientY } : null;
  }

  protected onClick(e: MouseEvent): void {
    if (!this.scene) return;
    // 漫遊:第一次點擊鎖定游標(提示框上點也算);鎖定後點擊選準星對到的家具,只顯示名稱不移動鏡頭
    if (this.mode() === 'walk') {
      if (!this.scene.pointerLocked) {
        if (!(e.target as HTMLElement).closest('.pick')) this.scene.lockPointer();
        return;
      }
      this.picked.set(this.scene.pickCenter()?.item ?? null);
      return;
    }
    if ((e.target as HTMLElement).tagName !== 'CANVAS') return;
    const down = this.down;
    this.down = null;
    if (down && !isClick(down, { x: e.clientX, y: e.clientY })) return;
    const rect = (e.target as HTMLElement).getBoundingClientRect();
    const hit = this.scene.pick(e.clientX - rect.left, e.clientY - rect.top);
    this.picked.set(hit?.item ?? null);
    if (hit) this.scene.focus(hit);
  }

  protected overview(): void {
    this.scene?.overview();
  }

  /** 採購清單裡室內家具那一列的 key(shopping-list.ts) */
  private rowKey(p: Picked): string {
    return `interior:${p.itemId}`;
  }

  protected inList(p: Picked): boolean {
    const key = this.rowKey(p);
    return this.store.list()?.rows.interior.some((r) => r.key === key) ?? false;
  }

  protected showInList(p: Picked): void {
    this.nav.showRow(this.rowKey(p));
  }

  private async start(): Promise<void> {
    const base = modelHost();
    if (!base) {
      this.error.set('模型網址尚未設定，3D 檢視暫時無法使用。');
      return;
    }
    const scene = new HouseScene(
      this.host().nativeElement,
      base,
      new URL('basis/', document.baseURI).href,
    );
    try {
      await scene.init();
    } catch {
      scene.dispose();
      if (this.destroyed) return;
      this.error.set(
        '這個瀏覽器無法顯示 3D(需要 WebGPU 或 WebGL 2)。請改用新版的 Chrome、Edge、Safari 或 Firefox。',
      );
      return;
    }
    // 初始化期間已切回採購清單:元件已銷毀,釋放顯示卡資源
    if (this.destroyed) {
      scene.dispose();
      return;
    }
    this.quality.detected.set(pickQuality(await scene.gpuInfo()));
    if (this.destroyed) {
      scene.dispose();
      return;
    }
    scene.onSlow = () => {
      if (this.quality.downgrade())
        this.toast.show(`畫面太慢，畫質自動降為「${QUALITY_NAME[this.quality.effective()]}」`);
    };
    scene.onWalkSpeed = (s) => this.speed.set(s);
    scene.onPointerLock = (l) => this.locked.set(l);
    scene.onPointerLockError = () =>
      this.toast.show('無法鎖定滑鼠。剛按過 Esc 時請稍等一下再點;仍不行時請改用「環繞」');
    scene.setCameraMode(this.mode());
    this.scene = scene;
    this.ready.set(true);
    this.backend.set(scene.backend);
    scene.setDye(this.dye());
    scene.setCeiling(this.ceiling());
    scene.setSection(this.section());
    await this.rebuild();
  }

  private async rebuild(): Promise<void> {
    const layout = this.store.layout();
    const scene = this.scene;
    if (!layout || !scene) return;
    const run = ++this.building;
    this.picked.set(null);
    this.error.set('');
    let models: ModelsFile, shells: ShellsFile;
    try {
      [models, shells] = await loadData();
    } catch {
      this.error.set('3D 對照資料載入失敗。請確認網路連線後重新整理頁面。');
      return;
    }
    if (run !== this.building) return;
    const plan = planScene(layout, models, shells);
    if (!shells.sizes[plan.size])
      this.error.set(`不認得的房型「${plan.size || '空白'}」，只顯示家具。`);
    this.plan.set(plan);
    // 場景在 build 開始時也選這一層;載入中可以換樓層,載完不再重設
    this.level.set(plan.levels.includes('Ground Floor') ? 'Ground Floor' : (plan.levels[0] ?? ''));
    await scene.build(plan, (p) => {
      if (run === this.building) this.progress.set(p);
    });
  }
}

let data: Promise<[ModelsFile, ShellsFile]> | null = null;
/** models.json、shells.json 只抓一次;失敗時下次重抓 */
function loadData(): Promise<[ModelsFile, ShellsFile]> {
  data ??= Promise.all([
    fetchJson<ModelsFile>('data/3d/models.json'),
    fetchJson<ShellsFile>('data/3d/shells.json'),
  ]).catch((e) => {
    data = null;
    throw e;
  });
  return data;
}

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetch(new URL(path, document.baseURI));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}
