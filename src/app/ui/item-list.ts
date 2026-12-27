import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toCsv, toText } from '../core/export';
import { iconUrl } from '../core/game-data';
import { ListStore } from '../core/list-store';
import { isUnreleased, patchLabel } from '../core/patch';
import { PricedRow, sourceLabel } from '../core/pricing';
import { ShopStore } from '../core/shops';
import { SECTION_LABEL, Section } from '../core/shopping-list';
import { Settings } from '../core/settings';
import { Toast } from '../core/toast';
import { ViewNav } from '../core/view-nav';

type Filter = 'all' | 'dyed' | 'issue' | 'todo';
/** 分類分頁,加上跨分類的「無法交易或查無價格」與「尚未開放」 */
type Tab = Section | 'missing' | 'unreleased';
const UNRELEASED_LABEL = '尚未開放';
const MISSING_LABEL = '無法交易或查無價格';
type Sort = 'subtotal' | 'qty' | 'name';

const fmt = new Intl.NumberFormat('zh-TW');
const DYE_PREVIEW = 3;

/** 分頁、篩選與清單 */
@Component({
  selector: 'app-item-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="tabs" role="tablist" aria-label="分類">
      @for (t of tabs(); track t.id) {
        <button type="button" role="tab" [attr.aria-selected]="tab() === t.id" (click)="tab.set(t.id)">
          {{ t.label }}<span class="cnt">{{ t.count }}</span>
        </button>
      }
    </nav>

    <div class="tools">
      <input class="search" type="search" placeholder="搜尋物品名稱" aria-label="搜尋物品名稱" [value]="query()" (input)="query.set($any($event.target).value)" />
      <div class="chips" role="group" aria-label="篩選">
        @for (f of filters; track f.id) {
          <button type="button" class="chip" [attr.aria-pressed]="filter() === f.id" (click)="filter.set(f.id)">{{ f.label }}</button>
        }
      </div>
      <select aria-label="排序" [value]="sort()" (change)="sort.set($any($event.target).value)">
        <option value="subtotal">小計高到低</option>
        <option value="qty">數量多到少</option>
        <option value="name">名稱</option>
      </select>
      <div class="exp">
        <button type="button" class="btn" (click)="exportCsv()">匯出表格(CSV)</button>
        <button type="button" class="btn" (click)="copyText()">複製文字清單</button>
      </div>
    </div>

    @if (tab() === 'missing') {
      <p class="tab-note">這些物品沒有價格，不計入總價。有兌換管道的可以點「兌換管道」看 NPC 位置與兌換用的物品。</p>
    }
    @if (tab() === 'unreleased') {
      <p class="tab-note">這些物品在 {{ patchText(settings.serverPatch()) }} 版之後才加入，目前的伺服器還拿不到。伺服器更新後，可在上方改選伺服器版本。</p>
    }
    <div class="list" role="table" [attr.aria-label]="label(tab())">
      <div class="row head" role="row">
        <span role="columnheader"><span class="sr-only">已購買</span></span><span></span>
        <span role="columnheader">物品</span><span role="columnheader" class="r">數量</span>
        <span role="columnheader">{{ tab() === 'dyes' ? '' : tab() === 'missing' ? '原因' : tab() === 'unreleased' ? '開放版本' : tab() === 'interior' || tab() === 'exterior' ? '染色' : '說明' }}</span>
        <span role="columnheader" class="r">單價</span><span role="columnheader" class="r">小計</span>
      </div>
      @for (r of rows(); track r.key) {
        <div class="row" role="row" tabindex="-1" [attr.data-key]="r.key" [class.done]="store.bought().has(r.key)" [class.locked]="locked(r)" [class.located]="located() === r.key">
          <input class="check" type="checkbox" [checked]="store.bought().has(r.key)" [attr.aria-label]="'已購買 ' + r.name" (change)="store.toggleBought(r.key, $any($event.target).checked)" />
          <span class="ico">
            @if (r.section === 'dyes') {
              <i class="bigsw" [style.background]="'#' + r.dyes[0].hex"></i>
            } @else if (r.info?.icon) {
              <img loading="lazy" alt="" width="40" height="40" [src]="icon(r.info!.icon)" />
            }
          </span>
          <span class="name" role="cell">
            <b [title]="r.name">{{ r.name }}</b><small>#{{ r.itemId }}@if (r.patch !== null && !locked(r)) {・{{ patchText(r.patch) }} 版}</small>
            @if (locked(r)) {
              <span class="lock"><svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><rect x="5" y="11" width="14" height="10" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>{{ patchText(r.patch!) }} 版・尚未開放</span>
            }
            @if (whereLabel(r); as w) {
              <button type="button" class="where" [class.ex]="!shops.hasGil(r.itemId)" (click)="openMap(r)" [attr.aria-label]="r.name + ' 的' + w">
                <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M12 22s7-7 7-12a7 7 0 0 0-14 0c0 5 7 12 7 12z" /><circle cx="12" cy="10" r="2.5" /></svg>{{ w }}
              </button>
            }
          </span>
          <span class="qty" role="cell">{{ r.qty }}</span>
          <div class="dyes" role="cell">
            @if (tab() === 'missing') {
              <span class="note"><span class="sec">{{ label(r.section) }}</span>{{ reason(r) }}</span>
            } @else if (tab() === 'unreleased') {
              <span class="note"><span class="sec">{{ label(r.section) }}</span>{{ patchText(r.patch!) }} 版加入</span>
            } @else if (r.section === 'dyes') {
              <span class="note">{{ r.note || '每染一件用 1 瓶' }}</span>
            } @else if (r.dyes.length) {
              @for (d of visibleDyes(r); track d.hex) {
                @if (d.hex) {
                  <span class="dye" [class.approx]="d.approximate" [title]="d.approximate ? '顏色和檔案不完全相同，取最接近的染劑' : (d.dye?.name ?? '')">
                    <i class="sw" [style.background]="'#' + d.hex"></i>{{ d.dye?.name ?? '#' + d.hex }}<span class="k">{{ d.qty }}</span>
                  </span>
                } @else {
                  <span class="dye none"><i class="sw"></i>不染色<span class="k">{{ d.qty }}</span></span>
                }
              }
              @if (r.dyes.length > preview && !expanded().has(r.key)) {
                <button type="button" class="more" (click)="expand(r.key)">另 {{ r.dyes.length - preview }} 色</button>
              }
            } @else {
              <span class="note">{{ r.note }}</span>
            }
          </div>
          <span class="price" role="cell">
            <span class="v">{{ r.price.value === null ? '—' : fmtN(r.price.value) }}</span>
            <span class="src" [class]="srcClass(r)">{{ src(r) }}</span>
          </span>
          <span class="subtotal" role="cell" [class.na]="r.total === null">{{ r.total === null ? (r.price.source === 'loading' ? '…' : '不計入') : fmtN(r.total) }}</span>
        </div>
      } @empty {
        <p class="empty-list">沒有符合的物品。換個關鍵字或篩選條件試試。</p>
      }
    </div>
  `,
})
export class ItemList {
  protected readonly store = inject(ListStore);
  private readonly toast = inject(Toast);

  protected readonly shops = inject(ShopStore);
  protected readonly tab = signal<Tab>('interior');
  protected readonly query = signal('');
  protected readonly filter = signal<Filter>('all');
  protected readonly sort = signal<Sort>('subtotal');
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  /** 從 3D 檢視跳過來、要標示的那一列 */
  protected readonly located = signal<string | null>(null);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly settings = inject(Settings);
  protected readonly preview = DYE_PREVIEW;
  protected readonly filters: { id: Filter; label: string }[] = [
    { id: 'all', label: '全部' },
    { id: 'dyed', label: '有染色' },
    { id: 'issue', label: '價格待確認' },
    { id: 'todo', label: '還沒買' },
  ];
  protected readonly fmtN = (n: number) => fmt.format(n);
  protected readonly icon = iconUrl;
  protected readonly label = (s: Tab) => (s === 'missing' ? MISSING_LABEL : s === 'unreleased' ? UNRELEASED_LABEL : SECTION_LABEL[s]);
  protected readonly patchText = patchLabel;
  protected readonly locked = (r: PricedRow) => isUnreleased(r.patch, this.settings.serverPatch());

  protected readonly tabs = computed(() => {
    const list = this.store.list();
    if (!list) return [];
    const order: Section[] = ['interior', 'exterior', 'fixtures', 'materials', 'dyes'];
    // 沒有內容的分類不顯示(室內家具一定顯示)
    const tabs: { id: Tab; label: string; count: number }[] = order
      .filter((s) => s === 'interior' || list.rows[s].length > 0)
      .map((s) => ({ id: s, label: SECTION_LABEL[s], count: list.rows[s].length }));
    const missing = this.missing().length;
    if (missing) tabs.push({ id: 'missing', label: MISSING_LABEL, count: missing });
    const unreleased = this.store.unreleased().length;
    if (unreleased) tabs.push({ id: 'unreleased', label: UNRELEASED_LABEL, count: unreleased });
    return tabs;
  });

  /** 沒有價格、不計入總價的物品(所有分類;還在查價的不算) */
  private readonly missing = computed(() => this.store.priced().filter((r) => r.price.source === 'untradable' || r.price.source === 'none'));

  constructor() {
    // 3D 檢視點了「在清單中查看」:清單是新建的,先回到看得到那一列的分頁與篩選,畫好後捲過去
    const key = inject(ViewNav).takeRow();
    if (key) {
      const row = this.store.priced().find((r) => r.key === key);
      if (row) {
        this.tab.set(row.section);
        this.located.set(key);
        afterNextRender(() => this.scrollTo(key));
      }
    }
    // 「無法交易或查無價格」在價格重查後、「尚未開放」在改選伺服器版本後可能消失,這時回到室內家具
    effect(() => {
      const tab = this.tab();
      if (tab !== 'interior' && !this.tabs().some((t) => t.id === tab)) untracked(() => this.tab.set('interior'));
    });
  }

  /** 換分頁、搜尋或篩選後,從 3D 跳過來的標示就不再需要(第一次執行是清單剛建立,不清) */
  private readonly clearLocated = (() => {
    let first = true;
    return effect(() => {
      this.tab();
      this.query();
      this.filter();
      if (first) first = false;
      else untracked(() => this.located.set(null));
    });
  })();

  protected readonly rows = computed(() => {
    const tab = this.tab();
    const q = this.query().trim();
    const bought = this.store.bought();
    let rows = tab === 'missing' ? this.missing() : tab === 'unreleased' ? this.store.unreleased() : this.store.priced().filter((r) => r.section === tab);
    if (q) rows = rows.filter((r) => r.name.includes(q) || String(r.itemId) === q);
    switch (this.filter()) {
      case 'dyed':
        rows = rows.filter((r) => r.section === 'dyes' || r.dyes.some((d) => d.hex));
        break;
      case 'issue':
        rows = rows.filter((r) => this.srcClass(r) === 'warn' || this.srcClass(r) === 'off');
        break;
      case 'todo':
        rows = rows.filter((r) => !bought.has(r.key));
        break;
    }
    const sort = this.sort();
    return [...rows].sort(
      sort === 'qty' ? (a, b) => b.qty - a.qty : sort === 'name' ? (a, b) => a.name.localeCompare(b.name, 'zh-Hant') : (a, b) => (b.total ?? -1) - (a.total ?? -1),
    );
  });

  private scrollTo(key: string): void {
    const row = this.el.nativeElement.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
    if (!row) return;
    const smooth = this.settings.effectiveMotion() === 'standard';
    row.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
    // 讓鍵盤與螢幕閱讀器從這一列繼續
    row.focus({ preventScroll: true });
  }

  protected reason(r: PricedRow): string {
    if (this.locked(r)) return `${patchLabel(r.patch!)} 版加入，目前的伺服器尚未開放`;
    if (!r.info) return '查不到這個物品的資料';
    const craft = this.shops.craft(r.itemId);
    const ways = [this.shops.hasExchange(r.itemId) ? '可兌換' : '', craft ? `可製作（${craft}）` : ''].filter(Boolean);
    if (r.price.source === 'untradable') return ways.length ? `無法在市場交易。${ways.join('，')}` : '無法在市場交易，也沒有 NPC 販售、兌換或配方';
    const why = '市場 7 天內沒有成交，目前也沒有掛單';
    return ways.length ? `${why}。${ways.join('，')}` : why;
  }

  /** 地點按鈕的文字:用 gil 買、兌換或兩者都有;都沒有時不顯示 */
  protected whereLabel(r: PricedRow): string {
    const gil = this.shops.hasGil(r.itemId);
    const ex = this.shops.hasExchange(r.itemId);
    return gil && ex ? 'NPC 販售與兌換地點' : gil ? 'NPC 販售地點' : ex ? '兌換管道' : '';
  }

  protected openMap(r: PricedRow): void {
    const price = this.shops.hasGil(r.itemId) ? (r.info?.priceMid ?? 0) : 0;
    this.shops.open(r.name, price, this.shops.places(r.itemId));
  }

  protected visibleDyes(r: PricedRow) {
    return this.expanded().has(r.key) ? r.dyes : r.dyes.slice(0, DYE_PREVIEW);
  }

  protected expand(key: string): void {
    this.expanded.set(new Set([...this.expanded(), key]));
  }

  protected src(r: PricedRow): string {
    const label = sourceLabel(r.price, this.store.market().get(r.itemId));
    return r.price.npcPrice !== null ? `${label}(NPC ${fmt.format(r.price.npcPrice)})` : label;
  }

  protected srcClass(r: PricedRow): string {
    switch (r.price.source) {
      case 'ask-fallback':
      case 'median-fallback':
        return 'warn';
      case 'untradable':
      case 'none':
        return 'off';
      case 'npc':
        return 'npc';
      default:
        return '';
    }
  }

  protected exportCsv(): void {
    const layout = this.store.layout();
    const blob = new Blob([toCsv(this.store.priced(), this.store.bought(), this.settings.serverPatch())], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(layout?.fileName ?? 'layout').replace(/\.json$/i, '')}-採購單.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    this.toast.show('已匯出表格');
  }

  protected async copyText(): Promise<void> {
    try {
      await navigator.clipboard.writeText(toText(this.store.priced(), this.settings.serverPatch()));
      this.toast.show('已複製文字清單');
    } catch {
      this.toast.show('無法存取剪貼簿，請改用匯出表格', { tone: 'warn' });
    }
  }
}
