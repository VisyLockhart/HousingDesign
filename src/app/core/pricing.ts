import { ItemInfo } from './game-data';
import { MarketPrice } from './market';
import { ListRow, Section } from './shopping-list';

export type PriceBasis = 'median' | 'ask';

export type PriceSource =
  | 'median' // 7 日成交中位數
  | 'ask' // 目前最低掛單
  | 'ask-fallback' // 想看中位數,但 7 日內沒有成交,改用最低掛單
  | 'median-fallback' // 想看掛單,但目前沒有掛單,改用 7 日中位數
  | 'npc' // NPC 商店價(市場不能交易,或 NPC 比較便宜)
  | 'loading' // 市場價格還在查
  | 'untradable' // 無法交易、NPC 也沒賣
  | 'none'; // 可以交易,但查不到任何價格

export interface UnitPrice {
  value: number | null;
  source: PriceSource;
  /** NPC 有賣、但市場比較便宜時,附上 NPC 價供參考 */
  npcPrice: number | null;
  /** 最低掛單所在的伺服器 */
  world: string;
}

/**
 * 決定一個物品的單價:
 * - 市場可交易:依選擇的依據(中位數或最低掛單),沒有資料就改用另一種;NPC 也有賣而且比較便宜時用 NPC 價。
 * - 市場不能交易:NPC 有賣用商店價,否則不計入總價。
 */
export function unitPrice(info: ItemInfo | null, market: MarketPrice | undefined, basis: PriceBasis, marketLoaded: boolean): UnitPrice {
  const npc = info?.npcShop && info.priceMid > 0 ? info.priceMid : null;
  const base = { npcPrice: null, world: '' };
  if (!info?.marketable) {
    return npc !== null ? { ...base, value: npc, source: 'npc' } : { ...base, value: null, source: info ? 'untradable' : 'none' };
  }
  if (!market) {
    if (npc !== null) return { ...base, value: npc, source: 'npc' };
    return { ...base, value: null, source: marketLoaded ? 'none' : 'loading' };
  }
  let value: number | null;
  let source: PriceSource;
  if (basis === 'median') {
    [value, source] = market.median7d !== null ? [market.median7d, 'median'] : [market.minListing, 'ask-fallback'];
  } else {
    [value, source] = market.minListing !== null ? [market.minListing, 'ask'] : [market.median7d, 'median-fallback'];
  }
  const world = source === 'ask' || source === 'ask-fallback' ? market.minListingWorld : '';
  if (npc !== null && (value === null || npc <= value)) return { value: npc, source: 'npc', npcPrice: null, world: '' };
  if (value === null) return { ...base, value: null, source: 'none' };
  return { value, source, npcPrice: npc, world };
}

export interface PricedRow extends ListRow {
  price: UnitPrice;
  /** 小計;沒有單價為 null */
  total: number | null;
}

export function priceRow(row: ListRow, market: Map<number, MarketPrice>, basis: PriceBasis, marketLoaded: boolean): PricedRow {
  const price = unitPrice(row.info, market.get(row.itemId), basis, marketLoaded);
  return { ...row, price, total: price.value === null ? null : price.value * row.qty };
}

export interface Totals {
  all: number;
  bySection: Record<Section, number>;
  /** 沒有價格、未計入總價的品項數與件數 */
  missingKinds: number;
  missingQty: number;
  /** 已勾選購買的品項小計 */
  bought: number;
}

export function totals(rows: readonly PricedRow[], bought: ReadonlySet<string>): Totals {
  const bySection: Record<Section, number> = { interior: 0, exterior: 0, fixtures: 0, materials: 0, dyes: 0 };
  let all = 0, missingKinds = 0, missingQty = 0, boughtSum = 0;
  for (const r of rows) {
    if (r.total === null) {
      if (r.price.source !== 'loading') {
        missingKinds++;
        missingQty += r.qty;
      }
      continue;
    }
    bySection[r.section] += r.total;
    all += r.total;
    if (bought.has(r.key)) boughtSum += r.total;
  }
  return { all, bySection, missingKinds, missingQty, bought: boughtSum };
}

/** 給畫面用的價格來源說明 */
export function sourceLabel(p: UnitPrice, market: MarketPrice | undefined): string {
  switch (p.source) {
    case 'median':
      return `7 日 ${market?.salesCapped ? `${market.sales}+` : (market?.sales ?? 0)} 筆成交`;
    case 'ask':
      return p.world ? `${p.world} 最低掛單` : '目前最低掛單';
    case 'ask-fallback':
      return `近 7 日無成交,改用${p.world ? ` ${p.world} ` : ''}最低掛單`;
    case 'median-fallback':
      return '目前無掛單,改用 7 日中位數';
    case 'npc':
      return 'NPC 商店';
    case 'loading':
      return '查詢中';
    case 'untradable':
      return '無法交易';
    case 'none':
      return '查無價格';
  }
}
