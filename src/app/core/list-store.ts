import { Injectable, computed, inject, signal } from '@angular/core';
import { GameDataStore } from './game-data';
import { LayoutFile, LayoutFileError, decodeLayoutBytes, parseLayout } from './layout-file';
import { BATCH_SIZE, MarketError, MarketPrice, fetchMarketBatch } from './market';
import { isUnreleased, laterPatches } from './patch';
import { PricedRow, priceRow, totals } from './pricing';
import { Settings } from './settings';
import { Section, ShoppingList, buildShoppingList } from './shopping-list';
import { KEY_LAST_FILE, boughtKey, fingerprint, readJson, writeJson } from './storage';

interface LastFile {
  name: string;
  text: string;
}

export type MarketState = 'idle' | 'loading' | 'done' | 'partial' | 'failed';

const MARKET_ERROR_TEXT: Record<MarketError['kind'], string> = {
  'rate-limit': '查價太頻繁，Universalis 暫時拒絕。請等一分鐘後按「重新查價」。',
  timeout: 'Universalis 回應太慢。請稍後按「重新查價」。',
  network: '連不上 Universalis。請確認網路連線後按「重新查價」。',
  server: 'Universalis 暫時故障。請稍後按「重新查價」。',
};

/** 目前開啟的佈局檔、整理好的清單、市場價格與已購買勾選 */
@Injectable({ providedIn: 'root' })
export class ListStore {
  private readonly gameData = inject(GameDataStore);
  private readonly settings = inject(Settings);

  readonly layout = signal<LayoutFile | null>(null);
  readonly error = signal('');
  readonly market = signal<Map<number, MarketPrice>>(new Map());
  readonly marketState = signal<MarketState>('idle');
  readonly marketError = signal('');
  readonly marketProgress = signal(0);
  readonly marketFetchedAt = signal<number | null>(null);
  readonly bought = signal<ReadonlySet<string>>(new Set());
  private fp = '';

  readonly list = computed<ShoppingList | null>(() => {
    const layout = this.layout();
    const data = this.gameData.data();
    return layout && data ? buildShoppingList(layout, data) : null;
  });

  readonly priced = computed<PricedRow[]>(() => {
    const list = this.list();
    if (!list) return [];
    const market = this.market();
    const basis = this.settings.basis();
    const loaded = this.marketState() !== 'loading' && this.marketState() !== 'idle';
    const order: Section[] = ['interior', 'exterior', 'fixtures', 'materials', 'dyes'];
    return order.flatMap((s) => list.rows[s].map((r) => priceRow(r, market, basis, loaded)));
  });

  readonly totals = computed(() => totals(this.priced(), this.bought()));

  /** 在選擇的伺服器版本還沒開放的物品(所有分類) */
  readonly unreleased = computed(() => {
    const server = this.settings.serverPatch();
    return this.priced().filter((r) => isUnreleased(r.patch, server));
  });

  /** 伺服器版本選單裡,目前版本之後的選項 */
  readonly laterPatches = computed(() => {
    const data = this.gameData.data();
    if (!data) return [];
    return laterPatches([...[...data.items.values()].map((i) => i.patch ?? 0), ...data.unnamed.map((r) => r[2])]);
  });

  /** 開啟時還原上次的檔案 */
  async restore(): Promise<void> {
    const last = readJson<LastFile | null>(KEY_LAST_FILE, null);
    if (last?.text) await this.open(last.text, last.name, false);
  }

  async openFile(file: File): Promise<void> {
    if (file.size > 20 * 1024 * 1024) {
      this.error.set('檔案超過 20 MB，不像是佈局檔。請確認選對了檔案。');
      return;
    }
    // 不用 file.text():它一律當 UTF-8,讀不了 Re:MakePlace 的 UTF-16 檔
    await this.open(decodeLayoutBytes(new Uint8Array(await file.arrayBuffer())), file.name, true);
  }

  private async open(text: string, name: string, remember: boolean): Promise<void> {
    let layout: LayoutFile;
    try {
      layout = parseLayout(text, name);
    } catch (e) {
      this.error.set(e instanceof LayoutFileError ? e.message : '無法讀取這個檔案。');
      return;
    }
    this.error.set('');
    if (remember) writeJson(KEY_LAST_FILE, { name, text } satisfies LastFile);
    this.fp = fingerprint(text);
    this.bought.set(new Set(readJson<string[]>(boughtKey(this.fp), [])));
    this.layout.set(layout);
    await this.gameData.load();
    await this.refreshPrices();
  }

  close(): void {
    this.layout.set(null);
    this.market.set(new Map());
    this.marketState.set('idle');
    this.marketFetchedAt.set(null);
    writeJson(KEY_LAST_FILE, null);
  }

  toggleBought(key: string, on: boolean): void {
    const next = new Set(this.bought());
    if (on) next.add(key);
    else next.delete(key);
    this.bought.set(next);
    writeJson(boughtKey(this.fp), [...next]);
  }

  /** 查市場價格:只查市場可交易的物品,分批依序查,失敗的批次保留已查到的部分 */
  async refreshPrices(): Promise<void> {
    const list = this.list();
    if (!list || this.marketState() === 'loading') return;
    const ids = [...new Set(Object.values(list.rows).flat().filter((r) => r.info?.marketable).map((r) => r.itemId))];
    this.marketState.set('loading');
    this.marketError.set('');
    this.marketProgress.set(0);
    const result = new Map<number, MarketPrice>();
    let failed: MarketError | null = null;
    for (let i = 0; i < ids.length; i += BATCH_SIZE) {
      try {
        for (const [id, p] of await fetchMarketBatch(ids.slice(i, i + BATCH_SIZE))) result.set(id, p);
      } catch (e) {
        failed = e instanceof MarketError ? e : new MarketError('network');
        if (failed.kind === 'rate-limit') break;
      }
      this.marketProgress.set(Math.min(1, (i + BATCH_SIZE) / ids.length));
    }
    this.market.set(result);
    this.marketFetchedAt.set(Date.now());
    if (failed) {
      this.marketError.set(MARKET_ERROR_TEXT[failed.kind]);
      this.marketState.set(result.size ? 'partial' : 'failed');
    } else this.marketState.set('done');
  }
}
