import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { ListStore } from '../core/list-store';
import { DATA_CENTER } from '../core/market';
import { CURRENT_PATCH, patchLabel } from '../core/patch';
import { PriceBasis } from '../core/pricing';
import { Settings } from '../core/settings';
import { CountUp } from './count-up';

const fmt = new Intl.NumberFormat('zh-TW');

/** 預估總價與分項 */
@Component({
  selector: 'app-ledger',
  imports: [CountUp],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let t = store.totals();
    <div class="ledger">
      <div class="total" [class.play]="play()">
        <div class="sheen"></div>
        <div class="lbl">預估總價</div>
        <div class="amount"><span [appCountUp]="t.all"></span><small>gil</small></div>
        <div class="sub">
          @switch (store.marketState()) {
            @case ('loading') { 正在查詢市場價格… }
            @case ('failed') { {{ store.marketError() }} }
            @default {
              @if (store.marketState() === 'partial') { 部分價格沒查到。{{ store.marketError() }} }
              @else if (t.missingKinds) { 另有 {{ t.missingKinds }} 種、{{ t.missingQty }} 件沒有價格，未計入總價 }
              @else { 所有物品都有價格 }
            }
          }
        </div>
        <div class="basis">
          <span>單價依據</span>
          <div class="seg" role="group" aria-label="單價依據">
            @for (b of bases; track b.value) {
              <button type="button" [attr.aria-pressed]="settings.basis() === b.value" (click)="settings.basis.set(b.value)">{{ b.label }}</button>
            }
          </div>
          <span>{{ fetchedText() }}</span>
          <button type="button" class="btn ghost" [disabled]="store.marketState() === 'loading'" (click)="store.refreshPrices()">重新查價</button>
        </div>
        <label class="basis server">
          <span>伺服器版本</span>
          <select (change)="setPatch($any($event.target).value)">
            <option value="" [selected]="settings.patchChoice() === null">{{ patchText(current) }}(繁中服目前)</option>
            @for (p of store.laterPatches(); track p) {
              <option [value]="p" [selected]="settings.patchChoice() === p">{{ patchText(p) }}</option>
            }
          </select>
          <span>{{ unreleasedText() }}</span>
        </label>
        @if (store.marketState() === 'loading') {
          <div class="progress" role="progressbar" aria-label="查價進度" [attr.aria-valuenow]="pct()" aria-valuemin="0" aria-valuemax="100">
            <i [style.width.%]="pct()"></i>
          </div>
        }
      </div>
      <div class="breakdown">
        @for (b of breakdown(); track b.label) {
          <div class="brow">
            <span class="t">{{ b.label }}</span><span class="c">{{ b.note }}</span><span class="n">{{ b.value }}</span>
          </div>
        }
        @if (t.bought) {
          <div class="brow got"><span class="t">已購買</span><span class="c">勾選的品項</span><span class="n">{{ fmtN(t.bought) }}</span></div>
        }
        @if (t.missingKinds) {
          <div class="brow out"><span class="t">未計入</span><span class="c">無法交易或查無價格</span><span class="n">{{ t.missingKinds }} 種</span></div>
        }
        @if (store.unreleased().length) {
          <div class="brow lockrow"><span class="t">尚未開放</span><span class="c">{{ patchText(settings.serverPatch()) }} 版之後的物品</span><span class="n">{{ store.unreleased().length }} 種</span></div>
        }
      </div>
    </div>
  `,
})
export class Ledger {
  protected readonly store = inject(ListStore);
  protected readonly settings = inject(Settings);
  protected readonly play = signal(false);
  protected readonly bases: { value: PriceBasis; label: string }[] = [
    { value: 'median', label: '7 日成交中位數' },
    { value: 'ask', label: '目前最低掛單' },
  ];
  protected readonly fmtN = (n: number) => fmt.format(n);
  protected readonly current = CURRENT_PATCH;
  protected readonly patchText = patchLabel;
  protected readonly unreleasedText = computed(() => {
    const n = this.store.unreleased().length;
    return n ? `有 ${n} 種物品尚未開放` : '清單裡的物品都已開放';
  });
  protected readonly pct = computed(() => Math.round(this.store.marketProgress() * 100));

  protected readonly fetchedText = computed(() => {
    const at = this.store.marketFetchedAt();
    if (!at) return DATA_CENTER;
    const d = new Date(at);
    return `${DATA_CENTER}・${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} 查詢`;
  });

  protected readonly breakdown = computed(() => {
    const list = this.store.list();
    const t = this.store.totals();
    if (!list) return [];
    const rows = [
      { label: '室內家具', value: t.bySection.interior, note: `${list.rows.interior.length} 種`, show: list.rows.interior.length > 0 },
      { label: '庭具', value: t.bySection.exterior, note: `${list.rows.exterior.length} 種`, show: list.rows.exterior.length > 0 },
      { label: '房屋部件', value: t.bySection.fixtures, note: `${list.rows.fixtures.length} 件`, show: list.rows.fixtures.length > 0 },
      { label: '畫框內容', value: t.bySection.materials, note: `${list.rows.materials.length} 種`, show: list.rows.materials.length > 0 },
      { label: '染劑', value: t.bySection.dyes, note: `${list.rows.dyes.length} 色`, show: list.rows.dyes.length > 0 },
    ];
    return rows.filter((r) => r.show).map((r) => ({ ...r, value: fmt.format(r.value) }));
  });

  protected setPatch(v: string): void {
    this.settings.patchChoice.set(v ? Number(v) : null);
  }

  constructor() {
    // 價格查完時,總價上的金色光澤掃過一次
    effect(() => {
      if (this.store.marketState() === 'done') {
        this.play.set(false);
        requestAnimationFrame(() => this.play.set(true));
      }
    });
  }
}
