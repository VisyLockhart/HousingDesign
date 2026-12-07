import { Injectable, signal } from '@angular/core';

/**
 * NPC 商店位置與地圖(參考 eranaut 配件製作的取得管道地圖)。
 * public/data/shops.json 由 tools/build-data.mjs 產生:GilShop → 賣它的 NPC → Level 的地圖與座標。
 * 地圖標示與地名的 x / y 是底圖上的 0~1 比例;NPC 的 x / y 是遊戲內地圖座標。
 */

export interface MapLabel {
  n: string;
  x: number;
  y: number;
}
export interface MapMark {
  /** 官方圖示編號,檔案在 game/map-icons/<i>.png */
  i: number;
  x: number;
  y: number;
  n?: string;
}
export interface GameMap {
  /** 底圖檔名(game/maps/<file>.webp) */
  file: string;
  /** Map.csv 的 SizeFactor(100 = 一般野外,200 = 城鎮) */
  sf: number;
  region: string;
  name: string;
  labels: MapLabel[];
  marks: MapMark[];
}

/** shops.json 的地點:[NPC 名稱, 稱號, 地圖 Id, x, y] */
export type PlaceTuple = [npc: string, title: string, map: string, x: number, y: number];

export interface ShopsFile {
  maps: Record<string, GameMap>;
  places: PlaceTuple[];
  items: Record<string, number[]>;
}

export interface ShopPlace {
  npc: string;
  title: string;
  map: GameMap | null;
  /** 地圖的繁中地名 */
  area: string;
  x: number;
  y: number;
}

/** 地圖對話框目前顯示的物品與地點;i = 選中的地點 */
export interface MapView {
  item: string;
  price: number;
  places: ShopPlace[];
  i: number;
}

/** 物品的 NPC 販售地點;同一個 NPC 在多張地圖時各算一個地點 */
export function placesOf(data: ShopsFile, itemId: number): ShopPlace[] {
  const idx = Object.hasOwn(data.items, itemId) ? data.items[itemId] : undefined;
  if (!idx) return [];
  return idx.flatMap((i) => {
    const t = data.places[i];
    if (!t) return [];
    const [npc, title, mapId, x, y] = t;
    const map = Object.hasOwn(data.maps, mapId) ? data.maps[mapId] : null;
    return [{ npc, title, map, area: map?.name ?? mapId, x, y }];
  });
}

/**
 * 遊戲內座標(左上約 1.0)→ 底圖上的 0~1 比例。
 * 遊戲座標 = 41 ÷ (SizeFactor / 100) × 比例 + 1,反過來就是 (座標 − 1) × SizeFactor / 100 / 41。
 */
export function coordToFrac(c: number, sf: number): number {
  return Math.min(1, Math.max(0, ((c - 1) * sf) / 100 / 41));
}

export const mapSrc = (m: GameMap): string => `game/maps/${m.file}.webp`;
export const iconSrc = (i: number): string => `game/map-icons/${i}.png`;

/** 載入 NPC 商店資料;地圖對話框的狀態也放這裡,清單的任何一列都能開 */
@Injectable({ providedIn: 'root' })
export class ShopStore {
  readonly data = signal<ShopsFile | null>(null);
  readonly view = signal<MapView | null>(null);
  private loading: Promise<ShopsFile | null> | null = null;

  load(): Promise<ShopsFile | null> {
    this.loading ??= fetch(new URL('data/shops.json', document.baseURI))
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<ShopsFile>;
      })
      .then(
        (d) => {
          this.data.set(d);
          return d;
        },
        () => {
          // 載入失敗時清單只是不顯示地點按鈕,下次開啟再試
          this.loading = null;
          return null;
        },
      );
    return this.loading;
  }

  places(itemId: number): ShopPlace[] {
    const d = this.data();
    return d ? placesOf(d, itemId) : [];
  }

  open(item: string, price: number, places: ShopPlace[]): void {
    if (places.length) this.view.set({ item, price, places, i: 0 });
  }

  close(): void {
    this.view.set(null);
  }
}
