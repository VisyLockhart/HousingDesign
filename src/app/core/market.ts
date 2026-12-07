/**
 * 市場價格(Universalis,繁中服陸行鳥資料中心)。做法沿用 eranaut 的 price-universalis:
 * 由瀏覽器直接呼叫公開 API、只計目前開放的伺服器、7 日成交中位數(NQ 與 HQ 合併)。
 */

export const DATA_CENTER = '陸行鳥';
/** 繁中服目前開放的伺服器;Universalis 仍保留已關閉的「拉姆」,要排除 */
export const WORLDS = ['伊弗利特', '利維坦', '迦樓羅', '泰坦', '巴哈姆特', '奧汀', '鳳凰'] as const;
const WORLD_SET = new Set<string>(WORLDS);

const BASE = 'https://universalis.app/api/v2';
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
/** 一次查詢的物品數;太多時 Universalis 容易逾時(實測 100 筆會 504) */
export const BATCH_SIZE = 40;
/** 每個物品最多取回的成交筆數;7 天內超過這個數就只看最近的部分 */
export const HISTORY_ENTRIES = 100;
const TIMEOUT_MS = 15000;

export interface MarketPrice {
  itemId: number;
  /** 近 7 日成交單價中位數;7 日內沒有成交為 null */
  median7d: number | null;
  /** 中位數用到的成交筆數 */
  sales: number;
  /** 成交筆數達到取回上限(實際可能更多) */
  salesCapped: boolean;
  /** 目前最低掛單單價;沒有掛單為 null */
  minListing: number | null;
  /** 最低掛單所在的伺服器 */
  minListingWorld: string;
  /** 資料最後上傳時間(毫秒) */
  lastUpload: number;
}

interface RawSale {
  pricePerUnit: number;
  timestamp: number;
  worldName?: string;
}
interface RawListing {
  pricePerUnit: number;
  worldName?: string;
}
interface RawItem {
  itemID?: number;
  recentHistory?: RawSale[];
  listings?: RawListing[];
  lastUploadTime?: number;
}

/** 中位數;偶數筆取中間兩個的平均並四捨五入 */
export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

/** 把 Universalis 的單一物品資料整理成 MarketPrice;now 以毫秒表示 */
export function summarize(itemId: number, raw: RawItem, now: number): MarketPrice {
  const since = (now - WEEK_MS) / 1000;
  const open = (w?: string) => !w || WORLD_SET.has(w);
  const history = raw.recentHistory ?? [];
  const sold = history.filter((h) => h.timestamp >= since && open(h.worldName)).map((h) => h.pricePerUnit);
  let minListing: number | null = null;
  let minListingWorld = '';
  for (const l of raw.listings ?? []) {
    if (!open(l.worldName)) continue;
    if (minListing === null || l.pricePerUnit < minListing) {
      minListing = l.pricePerUnit;
      minListingWorld = l.worldName ?? '';
    }
  }
  return {
    itemId,
    median7d: median(sold),
    sales: sold.length,
    salesCapped: history.length >= HISTORY_ENTRIES,
    minListing,
    minListingWorld,
    lastUpload: raw.lastUploadTime ?? 0,
  };
}

/** 查一批物品;回傳 itemId → MarketPrice。查不到的物品不會出現在結果裡 */
export async function fetchMarketBatch(ids: readonly number[], now = Date.now()): Promise<Map<number, MarketPrice>> {
  const out = new Map<number, MarketPrice>();
  if (!ids.length) return out;
  const url = `${BASE}/${encodeURIComponent(DATA_CENTER)}/${ids.join(',')}?listings=20&entries=${HISTORY_ENTRIES}&entriesWithin=${WEEK_MS / 1000}`;
  const json = await fetchWithRetry(url);
  // 查單一物品時回傳的是物品本身;多個物品時包在 items 裡
  if (ids.length === 1) {
    out.set(ids[0], summarize(ids[0], json as RawItem, now));
    return out;
  }
  const items = ((json as { items?: Record<string, RawItem> }).items ?? {}) as Record<string, RawItem>;
  for (const [id, raw] of Object.entries(items)) out.set(Number(id), summarize(Number(id), raw, now));
  return out;
}

export class MarketError extends Error {
  constructor(readonly kind: 'rate-limit' | 'timeout' | 'network' | 'server') {
    super(kind);
  }
}

async function fetchWithRetry(url: string): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (res.status === 429) throw new MarketError('rate-limit');
      if (res.status >= 500) throw new MarketError('server');
      if (!res.ok) throw new MarketError('network');
      return await res.json();
    } catch (e) {
      const err = e instanceof MarketError ? e : new MarketError(ctrl.signal.aborted ? 'timeout' : 'network');
      // 伺服器錯誤或網路斷線重試一次;太頻繁(429)和逾時不重試
      if (attempt === 0 && (err.kind === 'server' || err.kind === 'network')) {
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}
