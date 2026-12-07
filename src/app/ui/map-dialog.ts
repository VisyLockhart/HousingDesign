import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { iconUrl } from '../core/game-data';
import { GameMap, ShopStore, coordToFrac, iconSrc, mapSrc } from '../core/shops';

/** 縮放範圍與按鈕 / 滾輪的倍率(同 eranaut 的取得管道地圖) */
const Z_MIN = 1;
const Z_MAX = 6;
const Z_STEP = 1.5;
const Z_WHEEL = 1.2;
/** 點 NPC、回到 NPC 時的放大倍率 */
const Z_FOCUS = 2.5;
/** 縮放滑桿的格數;位置與倍率是對數關係,每格的放大感一致 */
const Z_SLIDE = 100;
const zToSlide = (z: number): number => Math.round((Math.log(z / Z_MIN) / Math.log(Z_MAX / Z_MIN)) * Z_SLIDE);
const slideToZ = (v: number): number => Z_MIN * Math.pow(Z_MAX / Z_MIN, Math.max(0, Math.min(Z_SLIDE, v)) / Z_SLIDE);

const fmt = new Intl.NumberFormat('zh-TW');

/**
 * NPC 販售地點地圖:底圖可滾輪 / 雙指縮放、拖曳;定位點、繁中地名、官方標示維持固定大小
 * (畫在縮放層外面,只跟著換算位置)。移植自 eranaut 的 CraftMapDialog,改用原生 <dialog>。
 */
@Component({
  selector: 'app-map-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dlg class="panel map-dlg" aria-labelledby="map-title" (close)="shops.close()" (pointerdown)="overlayDown($event)" (click)="overlayClick($event)">
      @if (shops.view(); as v) {
        <div class="map-box">
        @let p = cur();
        @let m = map();
        <div class="map-head">
          <h2 id="map-title">{{ v.item }}</h2>
          <span class="map-price">
            @if (v.price) {
              NPC 商店價 <b>{{ fmtN(v.price) }}</b> gil
            } @else {
              兌換管道
            }
          </span>
          <button type="button" class="map-x" (click)="close()" aria-label="關閉">×</button>
        </div>
        <div class="map-vp" #vp (wheel)="wheel($event)" (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up($event)" (pointercancel)="up($event)">
          @if (m) {
            <img class="map-img" [class.anim]="anim()" [src]="src(m)" [alt]="m.name + ' 地圖'" draggable="false" [style.width.px]="size()" [style.height.px]="size()" [style.transform]="layer()" />
            <div class="map-over" [class.anim]="anim()" aria-hidden="true">
              @for (k of marks(); track $index) {
                <span class="map-mark" [style.transform]="k.t"><img [src]="k.src" alt="" width="22" height="22" />@if (k.n) {<i>{{ k.n }}</i>}</span>
              }
              @for (l of labels(); track $index) {
                <span class="map-lbl" [style.transform]="l.t">{{ l.n }}</span>
              }
              @if (pin(); as pt) {
                <span class="map-pin" [style.transform]="pt">
                  <svg viewBox="0 0 24 24" width="26" height="26"><path d="M12 23s7-7.2 7-12.5A7 7 0 0 0 5 10.5C5 15.8 12 23 12 23z" /><circle cx="12" cy="10.5" r="2.6" /></svg>
                  <b>{{ p?.npc }} ({{ p?.x }}, {{ p?.y }})</b>
                </span>
              }
            </div>
            <div class="map-zoom" (pointerdown)="$event.stopPropagation()">
              <button type="button" (click)="zoomBy(zStep)" aria-label="放大">+</button>
              <div class="map-slide">
                <input type="range" min="0" [max]="zSlide" step="1" [value]="slide()" (input)="slideTo($event)" aria-label="縮放倍率" [attr.aria-valuetext]="z().toFixed(1) + ' 倍'" />
              </div>
              <button type="button" (click)="zoomBy(1 / zStep)" aria-label="縮小">−</button>
            </div>
            <div class="map-tools" (pointerdown)="$event.stopPropagation()">
              <button type="button" (click)="focus()" aria-label="回到 NPC 位置" title="回到 NPC 位置">
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" /></svg>
              </button>
            </div>
            <div class="map-cap">{{ m.region }} › {{ m.name }}，{{ coarse ? '雙指縮放' : '滾輪縮放' }}、拖曳移動，{{ z().toFixed(1) }}×</div>
          } @else if (p) {
            <p class="map-msg">這個地點({{ p.area }})沒有地圖。</p>
          }
        </div>
        <div class="map-list" role="list" aria-label="販售地點">
          @for (n of v.places; track $index) {
            <button type="button" role="listitem" class="map-npc" [class.on]="$index === v.i" [attr.aria-current]="$index === v.i" (click)="pick($index)">
              <b>{{ n.npc }}@if (n.title) {<small>{{ n.title }}</small>}</b>
              <span class="map-at">{{ n.area }} ({{ n.x }}, {{ n.y }})</span>
              <span class="map-cost">
                @for (c of n.cost; track $index) {
                  @if ($index) {<span class="plus">＋</span>}
                  @if (c.icon) {<img [src]="icon(c.icon)" alt="" width="18" height="18" loading="lazy" />}{{ c.name }}<span class="k">×{{ fmtN(c.count) }}</span>
                } @empty {
                  <span class="gil">{{ fmtN(v.price) }} gil</span>
                }
              </span>
            </button>
          }
        </div>
        </div>
      }
    </dialog>
  `,
})
export class MapDialog {
  protected readonly shops = inject(ShopStore);
  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');
  private readonly vp = viewChild<ElementRef<HTMLElement>>('vp');

  /** 顯示區大小(ResizeObserver 更新) */
  private readonly box = signal({ w: 0, h: 0 });
  protected readonly z = signal(1);
  protected readonly tx = signal(0);
  protected readonly ty = signal(0);
  /** 按鈕、點清單時平滑移動;滾輪、拖曳時跟手 */
  protected readonly anim = signal(false);
  protected readonly zStep = Z_STEP;
  protected readonly zSlide = Z_SLIDE;
  protected readonly coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  protected readonly src = mapSrc;
  protected readonly icon = iconUrl;
  protected readonly fmtN = (n: number) => fmt.format(n);

  protected readonly cur = computed(() => {
    const v = this.shops.view();
    return v ? (v.places[v.i] ?? null) : null;
  });
  protected readonly map = computed<GameMap | null>(() => this.cur()?.map ?? null);
  /** 底圖邊長:顯示區的短邊(正方形底圖整張看得到,長的那邊留白) */
  protected readonly size = computed(() => Math.min(this.box().w, this.box().h));
  /** 底圖比例 → 顯示區像素 */
  private readonly at = computed(() => {
    const s = this.size() * this.z();
    const tx = this.tx();
    const ty = this.ty();
    return (fx: number, fy: number) => `translate(${(tx + fx * s).toFixed(1)}px, ${(ty + fy * s).toFixed(1)}px)`;
  });
  protected readonly pin = computed(() => {
    const m = this.map();
    const p = this.cur();
    return m && p ? this.at()(coordToFrac(p.x, m.sf), coordToFrac(p.y, m.sf)) : null;
  });
  protected readonly labels = computed(() => {
    const m = this.map();
    if (!m) return [];
    const at = this.at();
    return m.labels.map((l) => ({ n: l.n, t: at(l.x, l.y) }));
  });
  protected readonly marks = computed(() => {
    const m = this.map();
    if (!m) return [];
    const at = this.at();
    const named = this.z() >= 2;
    return m.marks.map((k) => ({ src: iconSrc(k.i), n: named ? (k.n ?? '') : '', t: at(k.x, k.y) }));
  });
  protected readonly layer = computed(() => `translate(${this.tx()}px, ${this.ty()}px) scale(${this.z()})`);
  protected readonly slide = computed(() => zToSlide(this.z()));

  private readonly pts = new Map<number, { x: number; y: number }>();
  private pinch: { d: number; z: number } | null = null;

  constructor() {
    // 有物品就開啟對話框;關閉(Esc、按鈕、點遮罩)由 (close) 清掉狀態
    effect(() => {
      const el = this.dlg().nativeElement;
      if (this.shops.view()) {
        if (!el.open) el.showModal();
      } else if (el.open) el.close();
    });
    // 量顯示區大小
    effect((onCleanup) => {
      const el = this.vp()?.nativeElement;
      if (!el) return;
      untracked(() => this.box.set({ w: el.clientWidth, h: el.clientHeight }));
      if (typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver(() => this.box.set({ w: el.clientWidth, h: el.clientHeight }));
      ro.observe(el);
      onCleanup(() => ro.disconnect());
    });
    // 換地圖(或第一次開):整張置中;同一張地圖內換 NPC 由 pick 平滑移過去。
    // 顯示區大小變了(手機轉向)而且沒放大時也重新置中
    let lastMap: GameMap | null = null;
    effect(() => {
      const m = this.map();
      const { w, h } = this.box();
      if (!m) lastMap = null;
      if (!m || !w || !h || (m === lastMap && untracked(this.z) !== 1)) return;
      lastMap = m;
      untracked(() => {
        this.anim.set(false);
        this.z.set(1);
        const s = this.size();
        this.tx.set((w - s) / 2);
        this.ty.set((h - s) / 2);
      });
    });
  }

  protected pick(i: number): void {
    const v = this.shops.view();
    if (!v || !v.places[i]) return;
    const before = this.map();
    if (i !== v.i) this.shops.view.set({ ...v, i });
    // 同一張地圖:平滑移到 NPC 並放大;換地圖時由上面的 effect 整張置中
    if (this.map() === before) this.focus(Z_FOCUS);
  }

  /** 把目前的 NPC 移到中央並放大到 z */
  protected focus(z: number = Z_FOCUS): void {
    const m = this.map();
    const p = this.cur();
    const { w, h } = this.box();
    if (!m || !p) return;
    const s = this.size() * z;
    this.anim.set(true);
    this.z.set(z);
    this.tx.set(w / 2 - coordToFrac(p.x, m.sf) * s);
    this.ty.set(h / 2 - coordToFrac(p.y, m.sf) * s);
  }

  /** 以顯示區內的 (cx, cy) 為中心縮放 */
  private zoomAt(nz: number, cx: number, cy: number, anim: boolean): void {
    const z = this.z();
    nz = Math.max(Z_MIN, Math.min(Z_MAX, nz));
    const k = nz / z;
    this.anim.set(anim);
    this.z.set(nz);
    this.tx.set(cx - (cx - this.tx()) * k);
    this.ty.set(cy - (cy - this.ty()) * k);
  }
  protected zoomBy(f: number): void {
    const { w, h } = this.box();
    this.zoomAt(this.z() * f, w / 2, h / 2, true);
  }
  protected slideTo(e: Event): void {
    const { w, h } = this.box();
    this.zoomAt(slideToZ(Number((e.target as HTMLInputElement).value)), w / 2, h / 2, false);
  }

  private rel(e: { clientX: number; clientY: number }): { x: number; y: number } {
    const r = this.vp()!.nativeElement.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  protected wheel(e: WheelEvent): void {
    if (!this.map()) return;
    e.preventDefault();
    const p = this.rel(e);
    this.zoomAt(this.z() * (e.deltaY < 0 ? Z_WHEEL : 1 / Z_WHEEL), p.x, p.y, false);
  }
  protected down(e: PointerEvent): void {
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pts.size === 2) {
      const [a, b] = [...this.pts.values()];
      this.pinch = { d: Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1, z: this.z() };
    }
  }
  protected move(e: PointerEvent): void {
    const prev = this.pts.get(e.pointerId);
    if (!prev) return;
    this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pts.size === 2 && this.pinch) {
      const [a, b] = [...this.pts.values()];
      const c = this.rel({ clientX: (a!.x + b!.x) / 2, clientY: (a!.y + b!.y) / 2 });
      this.zoomAt((this.pinch.z * Math.hypot(a!.x - b!.x, a!.y - b!.y)) / this.pinch.d, c.x, c.y, false);
    } else if (this.pts.size === 1) {
      this.anim.set(false);
      this.tx.update((v) => v + e.clientX - prev.x);
      this.ty.update((v) => v + e.clientY - prev.y);
    }
  }
  protected up(e: PointerEvent): void {
    this.pts.delete(e.pointerId);
    if (this.pts.size < 2) this.pinch = null;
  }

  protected close(): void {
    this.shops.close();
  }
  /** 在遮罩上按下、也在遮罩上放開才關閉(拖曳地圖拖出框外不會誤關) */
  private downOnOverlay = false;
  protected overlayDown(e: Event): void {
    this.downOnOverlay = e.target === this.dlg().nativeElement;
  }
  protected overlayClick(e: Event): void {
    if (this.downOnOverlay && e.target === this.dlg().nativeElement) this.close();
    this.downOnOverlay = false;
  }
}
