import { Injectable, signal } from '@angular/core';

/** public/data/items.json 的一筆:[名稱, 圖示編號, 旗標, 商店價, 分類, 版本] */
export type ItemTuple = [name: string, icon: number, flags: number, priceMid: number, category: number, patch?: number];
/** 繁中資料裡還沒有名稱的物品:[起始 ID, 結束 ID, 版本],依 ID 排序 */
export type UnnamedRange = [from: number, to: number, patch: number];

export const FLAG_UNTRADABLE = 1;
export const FLAG_NPC_SHOP = 2;
export const FLAG_MARKETABLE = 4;

export interface ItemInfo {
  id: number;
  name: string;
  icon: number;
  /** NPC 商店有賣(用 gil 買) */
  npcShop: boolean;
  /** 市場板可交易 */
  marketable: boolean;
  /** NPC 商店價;沒在商店賣時沒有意義 */
  priceMid: number;
  category: number;
  /** 繁中服在哪個版本開放;查不到為 null */
  patch: number | null;
}

export interface Dye {
  id: number;
  itemId: number;
  name: string;
  /** 6 碼大寫 RGB */
  hex: string;
}

export interface GameData {
  items: Map<number, ItemInfo>;
  dyes: Dye[];
  /** 繁中資料裡還沒有的物品在哪個版本加入 */
  unnamed: UnnamedRange[];
  generatedAt: string;
}

/** 物品在哪個版本開放:先看物品資料,繁中資料還沒有的看 `unnamed`;都查不到為 null */
export function patchOf(id: number, data: GameData): number | null {
  const info = data.items.get(id);
  if (info) return info.patch;
  return data.unnamed.find(([from, to]) => id >= from && id <= to)?.[2] ?? null;
}

export function toItemInfo(id: number, t: ItemTuple): ItemInfo {
  const [name, icon, flags, priceMid, category, patch] = t;
  return { id, name, icon, priceMid, category, patch: patch || null, npcShop: (flags & FLAG_NPC_SHOP) !== 0, marketable: (flags & FLAG_MARKETABLE) !== 0 };
}

/** 圖示網址(XIVAPI 的高解析度圖示);由 service worker 快取 */
export function iconUrl(icon: number): string {
  if (!icon) return '';
  const id = String(icon).padStart(6, '0');
  const folder = `${id.slice(0, 3)}000`;
  return `https://v2.xivapi.com/api/asset?path=ui/icon/${folder}/${id}_hr1.tex&format=png`;
}

export interface DyeMatch {
  dye: Dye;
  /** 檔案裡的顏色和染劑顏色不完全相同(取最接近的) */
  approximate: boolean;
}

/** 依顏色找染劑:先找完全相同的,找不到取 RGB 距離最近的 */
export function matchDye(hex: string, dyes: readonly Dye[]): DyeMatch | null {
  if (!hex || !dyes.length) return null;
  const exact = dyes.find((d) => d.hex === hex);
  if (exact) return { dye: exact, approximate: false };
  const [r, g, b] = rgb(hex);
  let best = dyes[0];
  let bestDist = Infinity;
  for (const d of dyes) {
    const [r2, g2, b2] = rgb(d.hex);
    const dist = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2;
    if (dist < bestDist) {
      best = d;
      bestDist = dist;
    }
  }
  return { dye: best, approximate: true };
}

function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** 載入物品與染劑資料(第一次開啟後由 service worker 快取,離線也能用) */
@Injectable({ providedIn: 'root' })
export class GameDataStore {
  readonly data = signal<GameData | null>(null);
  readonly error = signal('');
  private loading: Promise<GameData | null> | null = null;

  load(): Promise<GameData | null> {
    this.loading ??= this.fetchAll();
    return this.loading;
  }

  private async fetchAll(): Promise<GameData | null> {
    try {
      const [items, dyes] = (await Promise.all([fetchJson('data/items.json'), fetchJson('data/dyes.json')])) as [ItemsFile, DyesFile];
      const map = new Map<number, ItemInfo>();
      for (const [id, t] of Object.entries(items.items)) map.set(Number(id), toItemInfo(Number(id), t));
      const data: GameData = { items: map, dyes: dyes.dyes, unnamed: items.unnamed ?? [], generatedAt: items.generatedAt ?? '' };
      this.data.set(data);
      return data;
    } catch {
      this.loading = null;
      this.error.set('物品資料載入失敗。請確認網路連線後重新整理頁面。');
      return null;
    }
  }
}

interface ItemsFile {
  generatedAt?: string;
  items: Record<string, ItemTuple>;
  unnamed?: UnnamedRange[];
}
interface DyesFile {
  dyes: Dye[];
}

async function fetchJson(path: string): Promise<unknown> {
  const res = await fetch(new URL(path, document.baseURI));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
